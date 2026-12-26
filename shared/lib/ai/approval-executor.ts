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
 */
function validateJsonValue(
  value: unknown,
  state: { nodes: number; ancestors: Set<object>; depth: number },
): string | null {
  state.nodes += 1;

  if (state.nodes > MAX_JSON_NODES) {
    return "The payload contains too many values.";
  }

  if (state.depth > MAX_JSON_DEPTH) {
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
    return Number.isFinite(value) ? null : "The payload contains an invalid number.";
  }

  if (Array.isArray(value)) {
    if (state.ancestors.has(value)) {
      return "The payload contains a circular reference.";
    }

    state.ancestors.add(value);
    for (const item of value) {
      const error = validateJsonValue(item, {
        ...state,
        depth: state.depth + 1,
      });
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

    const error = validateJsonValue(child, {
      ...state,
      depth: state.depth + 1,
    });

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
    depth: 0,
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
    };
  }

  if (!args?.action || typeof args.action !== "object") {
    return {
      ok: false,
      code: "INVALID_ACTION",
      error: "A valid approved action is required.",
    };
  }

  const actionType = normalizeActionType(args.action.actionType);

  if (!actionType) {
    return {
      ok: false,
      code: "INVALID_ACTION",
      error: "The approval contains an invalid action type.",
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
    };
  }

  if (!isPlainObject(args.action.payload)) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "The action payload must be a plain JSON object.",
    };
  }

  const payloadError = validateJsonValue(args.action.payload, {
    nodes: 0,
    ancestors: new Set<object>(),
    depth: 0,
  });

  if (payloadError) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: payloadError,
    };
  }

  const definition = handlers.get(actionType);

  if (!definition) {
    return {
      ok: false,
      code: "ACTION_NOT_ALLOWED",
      error: `Action "${actionType}" is not enabled. No reviewed server-side handler is registered.`,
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
    };
  }

  // Pass defensive copies to the handler and freeze the top-level context
  // and payload. Nested values are copied so they cannot mutate caller data.
  let handlerPayload: Record<string, unknown>;

  try {
    handlerPayload = JSON.parse(
      JSON.stringify(args.action.payload),
    ) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "The action payload could not be safely copied.",
    };
  }

  const handlerContext = Object.freeze({
    approvalId: args.context.approvalId,
    orgId: args.context.orgId,
    actorUserId: args.context.actorUserId,
    locationId: args.context.locationId,
  });

  try {
    const rawResult = await definition.handler({
      context: handlerContext,
      description: args.action.description.trim(),
      payload: Object.freeze(handlerPayload),
    });

    const safeResult = sanitizeResult(rawResult);

    if (!safeResult) {
      return {
        ok: false,
        code: "ACTION_FAILED",
        error: "The action handler returned an invalid or oversized result.",
      };
    }

    return {
      ok: true,
      actionType,
      message: safeResult.message,
      ...(safeResult.data ? { data: safeResult.data } : {}),
    };
  } catch {
    // Do not expose database errors, provider responses, secrets, or stack
    // traces to the caller. The API route records this safe failure message.
    return {
      ok: false,
      code: "ACTION_FAILED",
      error:
        "The approved action handler failed. Review server logs and the execution record before retrying.",
    };
  }
}
