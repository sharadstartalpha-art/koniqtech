import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 12_000;

type RouteContext = {
  params: Promise<{ id: string }>;
};

type SessionUser = {
  id?: string | null;
  orgId?: string | null;
  role?: string | null;
  status?: string | null;
  accountType?: string | null;
};

const AI_TOOL_TYPES = [
  "crm_read",
  "crm_write",
  "communication",
  "search",
  "knowledge",
  "analytics",
  "scheduling",
  "finance",
  "system",
] as const;

type AiToolType = (typeof AI_TOOL_TYPES)[number];

const toolSelect = {
  id: true,
  agentId: true,
  name: true,
  description: true,
  type: true,
  enabled: true,
  requiresApproval: true,
  config: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AiAgentToolSelect;

function jsonError(error: string, status: number, code?: string) {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status },
  );
}

async function getAdminContext() {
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
    return { response: jsonError("Unauthorized.", 401) } as const;
  }

  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: jsonError("Internal Super Admin access is required.", 403),
    } as const;
  }

  if (status !== "active") {
    return {
      response: jsonError("Your account is not active.", 403),
    } as const;
  }

  if (!orgId) {
    return {
      response: jsonError("Organization context is required.", 403),
    } as const;
  }

  return { userId, orgId } as const;
}

async function getAgentId(context: RouteContext) {
  const params = await context.params;
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  return id && id.length <= 191 ? id : "";
}

function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  if (!result) return null;
  return result.slice(0, maxLength);
}

function isToolType(value: unknown): value is AiToolType {
  return (
    typeof value === "string" &&
    (AI_TOOL_TYPES as readonly string[]).includes(value)
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeConfig(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isPlainObject(value)) return undefined;

  // Configuration is stored as metadata only. Executable handlers must be
  // registered in trusted server-side code, never supplied by a client.
  try {
    const serialized = JSON.stringify(value);
    if (!serialized || new TextEncoder().encode(serialized).byteLength > 8_000) {
      return undefined;
    }
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

async function readJsonBody(request: Request): Promise<
  | { success: true; body: Record<string, unknown> }
  | { success: false; response: NextResponse }
> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return {
      success: false,
      response: jsonError("Request body is too large.", 413, "BODY_TOO_LARGE"),
    };
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return {
      success: false,
      response: jsonError("Request body is too large.", 413, "BODY_TOO_LARGE"),
    };
  }

  let parsed: unknown;
  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) : null;
  } catch {
    return {
      success: false,
      response: jsonError("Invalid JSON request body.", 400),
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      success: false,
      response: jsonError("Request body must be a JSON object.", 400),
    };
  }

  return { success: true, body: parsed };
}

/**
 * GET /api/admin/ai-sales/agents/[id]/tools
 *
 * Lists tool definitions for an agent in the authenticated organization's
 * scope. Tool definitions are configuration only, not executable permissions.
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("A valid agent ID is required.", 400, "INVALID_AGENT_ID");
    }

    const agent = await prisma.aiAgent.findFirst({
      where: { id: agentId, orgId: admin.orgId },
      select: {
        id: true,
        name: true,
        status: true,
        canAct: true,
        requiresApproval: true,
      },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const { searchParams } = new URL(request.url);
    const enabledParam = searchParams.get("enabled");
    let enabled: boolean | undefined;

    if (enabledParam === "true") enabled = true;
    else if (enabledParam === "false") enabled = false;
    else if (enabledParam !== null) {
      return jsonError("enabled must be either true or false.", 400);
    }

    const tools = await prisma.aiAgentTool.findMany({
      where: {
        agentId: agent.id,
        ...(enabled !== undefined ? { enabled } : {}),
      },
      orderBy: [{ createdAt: "asc" }, { name: "asc" }],
      select: toolSelect,
    });

    const effectiveCanAct = agent.status === "active" && agent.canAct;

    return NextResponse.json({
      success: true,
      agent,
      tools: tools.map((tool) => ({
        ...tool,
        effectiveEnabled: effectiveCanAct && tool.enabled,
        effectiveRequiresApproval: true,
      })),
      count: tools.length,
      executionEnabled: false,
      note:
        "Tool definitions are not executable until a trusted server-side handler is registered and the execution endpoint independently authorizes the action.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_TOOLS_GET]", error);
    return jsonError("Unable to load agent tools.", 500);
  }
}

/**
 * POST /api/admin/ai-sales/agents/[id]/tools
 *
 * Creates a disabled tool definition. This endpoint cannot enable execution.
 * Body: { name, description, type, config? }
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("A valid agent ID is required.", 400, "INVALID_AGENT_ID");
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.success) return parsedBody.response;

    const body = parsedBody.body;
    const allowedKeys = new Set([
      "name",
      "description",
      "type",
      "config",
      "enabled",
      "requiresApproval",
    ]);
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

    const name = normalizeText(body.name, 120);
    if (!name) return jsonError("name is required.", 400);

    const description = normalizeText(body.description, 1_000);
    if (!description) {
      return jsonError("description is required.", 400);
    }

    if (!isToolType(body.type)) {
      return jsonError(
        `type must be one of: ${AI_TOOL_TYPES.join(", ")}.`,
        400,
      );
    }
    const toolType: AiToolType = body.type;

    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      return jsonError("enabled must be a boolean.", 400);
    }

    if (body.enabled === true) {
      return jsonError(
        "New tools must remain disabled until a trusted handler is configured.",
        400,
        "AI_TOOL_SAFE_MODE",
      );
    }

    if (
      body.requiresApproval !== undefined &&
      typeof body.requiresApproval !== "boolean"
    ) {
      return jsonError("requiresApproval must be a boolean.", 400);
    }

    if (body.requiresApproval === false) {
      return jsonError(
        "Tool approval cannot be disabled.",
        400,
        "AI_TOOL_APPROVAL_REQUIRED",
      );
    }

    const config = normalizeConfig(body.config);
    if (body.config !== undefined && body.config !== null && config === undefined) {
      return jsonError(
        "config must be a plain JSON object no larger than 8 KB.",
        400,
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const agent = await tx.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          name: true,
          status: true,
        },
      });

      if (!agent) return { error: "agent_not_found" as const };

      if (agent.status === "inactive") {
        return { error: "agent_inactive" as const };
      }

      const duplicate = await tx.aiAgentTool.findUnique({
        where: {
          agentId_name: {
            agentId: agent.id,
            name,
          },
        },
        select: { id: true },
      });

      if (duplicate) return { error: "duplicate" as const };

      const tool = await tx.aiAgentTool.create({
        data: {
          agentId: agent.id,
          name,
          description,
          type: toolType,
          enabled: false,
          requiresApproval: true,
          config:
            config ??
            ({
              executionEnabled: false,
              handlerRegistered: false,
              createdBy: "admin_ai_tools_api",
              safetyMode: "definition_only",
            } satisfies Prisma.InputJsonObject),
        },
        select: toolSelect,
      });

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.tool_created",
          entity: "AiAgentTool",
          entityId: tool.id,
          metadata: {
            agentId: agent.id,
            agentName: agent.name,
            toolName: tool.name,
            toolType,
            enabled: false,
            requiresApproval: true,
            safetyMode: "definition_only",
          },
        },
      });

      return { error: null, tool };
    });

    if (result.error === "agent_not_found") {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (result.error === "agent_inactive") {
      return jsonError(
        "Tools cannot be assigned to an inactive agent.",
        409,
        "AI_AGENT_INACTIVE",
      );
    }

    if (result.error === "duplicate") {
      return jsonError(
        "A tool with this name already exists for the agent.",
        409,
        "AI_TOOL_DUPLICATE",
      );
    }

    return NextResponse.json(
      {
        success: true,
        tool: result.tool,
        note: "Tool definition created in safe mode. It cannot execute yet.",
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonError(
        "A tool with this name already exists for the agent.",
        409,
        "AI_TOOL_DUPLICATE",
      );
    }

    console.error("[ADMIN_AI_SALES_AGENT_TOOLS_POST]", error);
    return jsonError("Unable to create the tool definition.", 500);
  }
}
