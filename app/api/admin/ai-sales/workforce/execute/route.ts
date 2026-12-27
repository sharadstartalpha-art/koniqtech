import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  listWorkforceAgents,
  runWorkforceTask,
  type WorkforceTaskType,
} from "@/shared/lib/ai/workforce-orchestrator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SessionUser = {
  id?: string | null;
  orgId?: string | null;
  role?: string | null;
  status?: string | null;
  accountType?: string | null;
};

type AdminContext = {
  userId: string;
  orgId: string;
};

const MAX_BODY_BYTES = 24_000;
const MAX_TASK_LENGTH = 12_000;
const MAX_CONTEXT_BYTES = 18_000;

const TASK_TYPES = new Set<WorkforceTaskType>([
  "strategy",
  "market_research",
  "lead_research",
  "lead_qualification",
  "outreach_draft",
  "follow_up",
  "demo_planning",
  "general",
]);

function jsonError(error: string, status: number, code?: string) {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status },
  );
}

async function getAdminContext(): Promise<
  { admin: AdminContext } | { response: NextResponse }
> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  const userId = typeof user?.id === "string" ? user.id.trim() : "";
  const orgId = typeof user?.orgId === "string" ? user.orgId.trim() : "";
  const role =
    typeof user?.role === "string" ? user.role.trim().toLowerCase() : "";
  const status =
    typeof user?.status === "string" ? user.status.trim().toLowerCase() : "";
  const accountType =
    typeof user?.accountType === "string"
      ? user.accountType.trim().toLowerCase()
      : "";

  if (!userId) {
    return { response: jsonError("Unauthorized.", 401, "UNAUTHORIZED") };
  }

  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: jsonError(
        "Internal Super Admin access is required.",
        403,
        "FORBIDDEN",
      ),
    };
  }

  if (status !== "active") {
    return {
      response: jsonError(
        "Your account is not active.",
        403,
        "ACCOUNT_INACTIVE",
      ),
    };
  }

  if (!orgId) {
    return {
      response: jsonError(
        "Organization context is required.",
        403,
        "ORG_CONTEXT_REQUIRED",
      ),
    };
  }

  return { admin: { userId, orgId } };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function getByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function isJsonValue(
  value: unknown,
  depth = 0,
  budget = { nodes: 0 },
): boolean {
  budget.nodes += 1;
  if (budget.nodes > 5_000 || depth > 20) return false;

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }

  if (typeof value === "number") return Number.isFinite(value);

  if (Array.isArray(value)) {
    return value.every((item) => isJsonValue(item, depth + 1, budget));
  }

  if (!isPlainObject(value)) return false;

  for (const [key, item] of Object.entries(value)) {
    if (
      key === "__proto__" ||
      key === "prototype" ||
      key === "constructor" ||
      !isJsonValue(item, depth + 1, budget)
    ) {
      return false;
    }
  }

  return true;
}

function parseTaskType(value: unknown): WorkforceTaskType | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !TASK_TYPES.has(value as WorkforceTaskType)) {
    throw new Error(
      "taskType must be one of: strategy, market_research, lead_research, lead_qualification, outreach_draft, follow_up, demo_planning, general.",
    );
  }
  return value as WorkforceTaskType;
}

/**
 * GET /api/admin/ai-sales/workforce/execute
 * Returns active agents available to the authenticated Super Admin's org.
 *
 * POST /api/admin/ai-sales/workforce/execute
 * Runs one read-only workforce task. Organization and user identifiers are
 * always derived from the authenticated session, never from request data.
 */
export async function GET() {
  try {
    const result = await getAdminContext();
    if ("response" in result) return result.response;

    const agents = await listWorkforceAgents(result.admin.orgId);

    return NextResponse.json({
      success: true,
      agents,
      count: agents.length,
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_WORKFORCE_LIST]", error);
    return jsonError(
      "Unable to load workforce agents. Check the server logs.",
      500,
      "WORKFORCE_LIST_FAILED",
    );
  }
}

export async function POST(request: Request) {
  try {
    const result = await getAdminContext();
    if ("response" in result) return result.response;

    const rawBody = await request.text();

    if (!rawBody.trim()) {
      return jsonError("Request body is required.", 400, "BODY_REQUIRED");
    }

    if (getByteLength(rawBody) > MAX_BODY_BYTES) {
      return jsonError(
        `Request body cannot exceed ${MAX_BODY_BYTES} bytes.`,
        413,
        "BODY_TOO_LARGE",
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError(
        "Request body must contain valid JSON.",
        400,
        "INVALID_JSON",
      );
    }

    if (!isPlainObject(body)) {
      return jsonError(
        "Request body must be a JSON object.",
        400,
        "INVALID_BODY",
      );
    }

    const allowedKeys = new Set(["task", "taskType", "agentId", "context"]);
    const unsupportedKeys = Object.keys(body).filter(
      (key) => !allowedKeys.has(key),
    );

    if (unsupportedKeys.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const task = typeof body.task === "string" ? body.task.trim() : "";
    if (!task) {
      return jsonError("Workforce task cannot be empty.", 400, "TASK_REQUIRED");
    }

    if (task.length > MAX_TASK_LENGTH) {
      return jsonError(
        `Workforce task cannot exceed ${MAX_TASK_LENGTH} characters.`,
        400,
        "TASK_TOO_LONG",
      );
    }

    let taskType: WorkforceTaskType | undefined;
    try {
      taskType = parseTaskType(body.taskType);
    } catch (error) {
      return jsonError(
        error instanceof Error ? error.message : "Invalid task type.",
        400,
        "INVALID_TASK_TYPE",
      );
    }

    let agentId: string | undefined;
    if (body.agentId !== undefined && body.agentId !== null) {
      if (typeof body.agentId !== "string" || !body.agentId.trim()) {
        return jsonError(
          "agentId must be a non-empty string when provided.",
          400,
          "INVALID_AGENT_ID",
        );
      }
      agentId = body.agentId.trim();
      if (agentId.length > 191) {
        return jsonError("agentId is too long.", 400, "INVALID_AGENT_ID");
      }
    }

    let context: Record<string, unknown> | undefined;
    if (body.context !== undefined) {
      if (!isPlainObject(body.context)) {
        return jsonError(
          "context must be a plain JSON object.",
          400,
          "INVALID_CONTEXT",
        );
      }

      if (!isJsonValue(body.context)) {
        return jsonError(
          "context contains unsupported JSON values or is too deeply nested.",
          400,
          "INVALID_CONTEXT",
        );
      }

      let serializedContext: string;
      try {
        serializedContext = JSON.stringify(body.context);
      } catch {
        return jsonError("context must be valid JSON data.", 400, "INVALID_CONTEXT");
      }

      if (getByteLength(serializedContext) > MAX_CONTEXT_BYTES) {
        return jsonError(
          `context cannot exceed ${MAX_CONTEXT_BYTES} bytes.`,
          413,
          "CONTEXT_TOO_LARGE",
        );
      }

      context = body.context;
    }

    const execution = await runWorkforceTask({
      // Never accept orgId or userId from the client.
      orgId: result.admin.orgId,
      userId: result.admin.userId,
      task,
      ...(taskType ? { taskType } : {}),
      ...(agentId ? { agentId } : {}),
      ...(context ? { context } : {}),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Workforce task completed.",
        execution,
        safety: {
          mode: "read_only",
          toolsExecuted: false,
          externalMessagesSent: false,
          crmRecordsChanged: false,
          meetingsScheduled: false,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown workforce error.";

    console.error("[ADMIN_AI_SALES_WORKFORCE_EXECUTE]", error);

    if (message.includes("OPENAI_API_KEY is not configured")) {
      return jsonError(
        "AI provider is not configured. Set OPENAI_API_KEY on the server.",
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
      );
    }

    if (
      message.includes("No active AI agents") ||
      message.includes("not active or does not belong") ||
      message.includes("does not have instructions configured")
    ) {
      return jsonError(message, 409, "WORKFORCE_NOT_READY");
    }

    if (
      message.includes("Workforce task cannot") ||
      message.includes("Workforce context must")
    ) {
      return jsonError(message, 400, "INVALID_WORKFORCE_INPUT");
    }

    return jsonError(
      "The workforce task failed. Check the execution history and server logs.",
      500,
      "WORKFORCE_EXECUTION_FAILED",
    );
  }
}
