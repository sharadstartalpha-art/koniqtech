/**
 * KoniqTech AI approval action registry and execution boundary.
 *
 * Security model:
 * - Only reviewed server-side handlers registered in trusted application code
 *   can execute. Database configuration and model output never define code.
 * - The caller must verify approval status, expiry, organization, actor,
 *   organization AI settings, agent permissions, and atomically claim execution.
 * - Handlers must independently scope every database operation by orgId and,
 *   where relevant, locationId.
 * - Handlers should be idempotent where possible. External side effects need
 *   their own provider idempotency keys and reconciliation strategy.
 */

export type ApprovalExecutionContext = {
  approvalId: string;
  orgId: string;
  actorUserId: string;
  locationId: string | null;
};

export type ApprovalActionInput = {
  actionType: string;
  description: string;
  payload: unknown;
};

export type ApprovalActionResult = {
  message: string;
  data?: Record<string, unknown>;
};

export type ApprovalActionHandler = (args: {
  context: Readonly<ApprovalExecutionContext>;
  description: string;
  payload: Readonly<Record<string, unknown>>;
}) => Promise<ApprovalActionResult>;

export type ApprovalActionDefinition = {
  actionType: string;
  label: string;
  maxPayloadBytes: number;
  handler: ApprovalActionHandler;
};

export type ApprovalExecutionFailureCode =
  | "INVALID_CONTEXT"
  | "INVALID_ACTION"
  | "INVALID_PAYLOAD"
  | "ACTION_NOT_ALLOWED"
  | "ACTION_FAILED";

export type ApprovalExecutionFailureStage =
  | "pre_execution_validation"
  | "handler_execution"
  | "handler_result_validation";

export type ApprovalExecutionOutcome =
  | {
      ok: true;
      actionType: string;
      message: string;
      data?: Record<string, unknown>;
    }
  | {
      ok: false;
      code: ApprovalExecutionFailureCode;
      error: string;
      failureStage: ApprovalExecutionFailureStage;
      /**
       * True means the handler may have performed a side effect before the
       * failure was observed. Callers must not automatically retry such work.
       */
      sideEffectMayHaveOccurred: boolean;
    };

type RegisteredAction = Readonly<{
  actionType: string;
  label: string;
  maxPayloadBytes: number;
  handler: ApprovalActionHandler;
}>;

const MAX_DESCRIPTION_LENGTH = 2_000;
const DEFAULT_MAX_PAYLOAD_BYTES = 32_000;
const MAX_RESULT_BYTES = 32_000;
const MAX_JSON_DEPTH = 20;
const MAX_JSON_NODES = 5_000;
const ACTION_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{2,79}$/;
const handlers = new Map<string, RegisteredAction>();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeActionType(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const normalized = value.trim().toUpperCase();
  return ACTION_TYPE_PATTERN.test(normalized) ? normalized : null;
}

function validateContext(
  context: ApprovalExecutionContext | null | undefined,
): string | null {
  if (!context) {
    return "A valid execution context is required.";
  }

  if (
    typeof context.approvalId !== "string" ||
    !context.approvalId.trim() ||
    typeof context.orgId !== "string" ||
    !context.orgId.trim() ||
    typeof context.actorUserId !== "string" ||
    !context.actorUserId.trim()
  ) {
    return "A valid approval, organization, and actor context is required.";
  }

  if (
    context.locationId !== null &&
    (typeof context.locationId !== "string" || !context.locationId.trim())
  ) {
    return "The execution location context is invalid.";
  }

  return null;
}

/**
 * Accept only JSON-compatible values. This rejects Dates, class instances,
 * functions, symbols, bigint, circular references, non-finite numbers,
 * excessive nesting, and prototype-sensitive property names.
 *
 * The node counter is shared across the entire traversal so a wide object
 * cannot bypass MAX_JSON_NODES by placing values in separate branches.
 */
function validateJsonValue(
  value: unknown,
  state: { nodes: number; ancestors: Set<object> },
  depth = 0,
): string | null {
  state.nodes += 1;

  if (state.nodes > MAX_JSON_NODES) {
    return "The payload contains too many values.";
  }

  if (depth > MAX_JSON_DEPTH) {
    return "The payload is nested too deeply.";
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value)
      ? null
      : "The payload contains an invalid number.";
  }

  if (Array.isArray(value)) {
    if (state.ancestors.has(value)) {
      return "The payload contains a circular reference.";
    }

    state.ancestors.add(value);

    for (const item of value) {
      const error = validateJsonValue(item, state, depth + 1);

      if (error) {
        state.ancestors.delete(value);
        return error;
      }
    }

    state.ancestors.delete(value);
    return null;
  }

  if (!isPlainObject(value)) {
    return "The payload must contain only plain JSON values.";
  }

  if (state.ancestors.has(value)) {
    return "The payload contains a circular reference.";
  }

  state.ancestors.add(value);

  for (const [key, child] of Object.entries(value)) {
    if (key === "__proto__" || key === "prototype" || key === "constructor") {
      state.ancestors.delete(value);
      return "The payload contains a prohibited property name.";
    }

    const error = validateJsonValue(child, state, depth + 1);

    if (error) {
      state.ancestors.delete(value);
      return error;
    }
  }

  state.ancestors.delete(value);
  return null;
}

function serializedByteLength(value: unknown): number {
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== "string") return Number.POSITIVE_INFINITY;
    return new TextEncoder().encode(serialized).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Recursively freezes a defensive JSON copy. The input has already passed
 * JSON validation, so it cannot contain cycles or non-plain object instances.
 */
function deepFreezeJson<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreezeJson(item);
    }
    return Object.freeze(value) as T;
  }

  if (isPlainObject(value)) {
    for (const child of Object.values(value)) {
      deepFreezeJson(child);
    }
    return Object.freeze(value) as T;
  }

  // Defensive fallback. Validated JSON should never reach this branch.
  return Object.freeze(value) as T;
}

function sanitizeResult(
  result: unknown,
): { message: string; data?: Record<string, unknown> } | null {
  if (!isPlainObject(result)) return null;

  if (
    typeof result.message !== "string" ||
    !result.message.trim() ||
    result.message.length > 2_000
  ) {
    return null;
  }

  if (result.data === undefined) {
    return { message: result.message.trim() };
  }

  if (!isPlainObject(result.data)) return null;

  const dataError = validateJsonValue(result.data, {
    nodes: 0,
    ancestors: new Set<object>(),
  });

  if (dataError || serializedByteLength(result.data) > MAX_RESULT_BYTES) {
    return null;
  }

  // Return a JSON round-trip copy so callers cannot retain references to
  // mutable objects owned by a handler.
  try {
    const copied = JSON.parse(JSON.stringify(result.data)) as Record<
      string,
      unknown
    >;

    return {
      message: result.message.trim(),
      data: copied,
    };
  } catch {
    return null;
  }
}

/**
 * Register one trusted server-side handler.
 *
 * Duplicate registrations are rejected. This prevents an accidental second
 * module from silently replacing a handler with different behavior.
 */
export function registerApprovalAction(
  definition: ApprovalActionDefinition,
): void {
  const actionType = normalizeActionType(definition?.actionType);

  if (!actionType || actionType !== definition.actionType) {
    throw new Error(
      "Approval actionType must be a normalized uppercase identifier.",
    );
  }

  if (
    typeof definition.label !== "string" ||
    !definition.label.trim() ||
    definition.label.length > 120
  ) {
    throw new Error(
      "Approval action label must be between 1 and 120 characters.",
    );
  }

  if (
    !Number.isInteger(definition.maxPayloadBytes) ||
    definition.maxPayloadBytes < 1 ||
    definition.maxPayloadBytes > 256_000
  ) {
    throw new Error(
      "Approval action maxPayloadBytes must be between 1 and 256000.",
    );
  }

  if (typeof definition.handler !== "function") {
    throw new Error("Approval action handler must be a server-side function.");
  }

  if (handlers.has(actionType)) {
    throw new Error(`Approval action "${actionType}" is already registered.`);
  }

  handlers.set(
    actionType,
    Object.freeze({
      actionType,
      label: definition.label.trim(),
      maxPayloadBytes: definition.maxPayloadBytes,
      handler: definition.handler,
    }),
  );
}

export function listRegisteredApprovalActions(): Array<{
  actionType: string;
  label: string;
  maxPayloadBytes: number;
}> {
  return Array.from(handlers.values()).map((item) => ({
    actionType: item.actionType,
    label: item.label,
    maxPayloadBytes: item.maxPayloadBytes,
  }));
}

/**
 * Executes a registered action handler.
 *
 * This function deliberately does not read or update the database approval.
 * The API route is responsible for the authorization and atomic claim boundary.
 */
export async function executeApprovedAction(args: {
  context: ApprovalExecutionContext;
  action: ApprovalActionInput;
}): Promise<ApprovalExecutionOutcome> {
  const contextError = validateContext(args?.context);

  if (contextError) {
    return {
      ok: false,
      code: "INVALID_CONTEXT",
      error: contextError,
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  if (!args?.action || typeof args.action !== "object") {
    return {
      ok: false,
      code: "INVALID_ACTION",
      error: "A valid approved action is required.",
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  const actionType = normalizeActionType(args.action.actionType);

  if (!actionType) {
    return {
      ok: false,
      code: "INVALID_ACTION",
      error: "The approval contains an invalid action type.",
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  if (
    typeof args.action.description !== "string" ||
    !args.action.description.trim() ||
    args.action.description.length > MAX_DESCRIPTION_LENGTH
  ) {
    return {
      ok: false,
      code: "INVALID_ACTION",
      error: "The action description is missing or exceeds the allowed length.",
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  if (!isPlainObject(args.action.payload)) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "The action payload must be a plain JSON object.",
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  const payloadError = validateJsonValue(args.action.payload, {
    nodes: 0,
    ancestors: new Set<object>(),
  });

  if (payloadError) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: payloadError,
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  const definition = handlers.get(actionType);

  if (!definition) {
    return {
      ok: false,
      code: "ACTION_NOT_ALLOWED",
      error: `Action "${actionType}" is not enabled. No reviewed server-side handler is registered.`,
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  const payloadBytes = serializedByteLength(args.action.payload);
  const maxPayloadBytes =
    definition.maxPayloadBytes || DEFAULT_MAX_PAYLOAD_BYTES;

  if (!Number.isFinite(payloadBytes) || payloadBytes > maxPayloadBytes) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: `The action payload exceeds the ${maxPayloadBytes}-byte limit.`,
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  // Pass a defensive deep-frozen copy to the handler. This prevents nested
  // objects and arrays from being changed during handler execution.
  let handlerPayload: Record<string, unknown>;

  try {
    handlerPayload = JSON.parse(
      JSON.stringify(args.action.payload),
    ) as Record<string, unknown>;
    deepFreezeJson(handlerPayload);
  } catch {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "The action payload could not be safely copied.",
      failureStage: "pre_execution_validation",
      sideEffectMayHaveOccurred: false,
    };
  }

  const handlerContext = Object.freeze({
    approvalId: args.context.approvalId,
    orgId: args.context.orgId,
    actorUserId: args.context.actorUserId,
    locationId: args.context.locationId,
  });

  let rawResult: ApprovalActionResult;

  try {
    rawResult = await definition.handler({
      context: handlerContext,
      description: args.action.description.trim(),
      payload: handlerPayload,
    });
  } catch {
    // A handler may have completed a database/provider side effect before it
    // throws. Treat the outcome as uncertain and never automatically retry it.
    return {
      ok: false,
      code: "ACTION_FAILED",
      error:
        "The approved action handler failed. A side effect may have occurred; review server logs and the execution record before taking further action.",
      failureStage: "handler_execution",
      sideEffectMayHaveOccurred: true,
    };
  }

  const safeResult = sanitizeResult(rawResult);

  if (!safeResult) {
    // The handler returned, but its result was invalid. It may already have
    // completed its side effect, so callers must treat this as uncertain.
    return {
      ok: false,
      code: "ACTION_FAILED",
      error:
        "The action handler returned an invalid or oversized result. A side effect may have occurred; review the execution record before taking further action.",
      failureStage: "handler_result_validation",
      sideEffectMayHaveOccurred: true,
    };
  }

  return {
    ok: true,
    actionType,
    message: safeResult.message,
    ...(safeResult.data ? { data: safeResult.data } : {}),
  };
}
