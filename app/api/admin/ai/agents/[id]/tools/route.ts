import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const role = typeof user?.role === "string" ? user.role.trim().toLowerCase() : "";
  const status =
    typeof user?.status === "string" ? user.status.trim().toLowerCase() : "";
  const accountType =
    typeof user?.accountType === "string"
      ? user.accountType.trim().toLowerCase()
      : "";

  if (!userId) {
    return { response: jsonError("Unauthorized.", 401) } as const;
  }

  if (role !== "super_admin" || accountType === "partner") {
    return {
      response: jsonError("Super Admin access is required.", 403),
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
  return typeof params?.id === "string" ? params.id.trim() : "";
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
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeConfig(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isPlainObject(value)) return undefined;

  // Tool configuration is metadata only. Executable handlers must be
  // registered server-side; clients cannot submit code or handler functions.
  try {
    const serialized = JSON.stringify(value);
    if (!serialized || serialized.length > 8_000) return undefined;
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

/**
 * GET /api/admin/ai/agents/[id]/tools
 * Lists the tool definitions belonging to an agent in the Super Admin's org.
 *
 * Optional query string: ?enabled=true or ?enabled=false
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) return jsonError("Agent ID is required.", 400);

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

    if (!agent) return jsonError("AI agent not found.", 404);

    const { searchParams } = new URL(request.url);
    const enabledParam = searchParams.get("enabled");
    let enabled: boolean | undefined;

    if (enabledParam === "true") enabled = true;
    if (enabledParam === "false") enabled = false;

    const tools = await prisma.aiAgentTool.findMany({
      where: {
        agentId,
        ...(enabled !== undefined ? { enabled } : {}),
      },
      orderBy: [{ createdAt: "asc" }, { name: "asc" }],
      select: toolSelect,
    });

    return NextResponse.json({
      success: true,
      agent,
      tools,
      count: tools.length,
      executionEnabled: false,
      note: "Tool definitions are not executable until a trusted server-side handler is registered.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_TOOLS_GET]", error);
    return jsonError("Unable to load agent tools.", 500);
  }
}

/**
 * POST /api/admin/ai/agents/[id]/tools
 * Creates a disabled tool definition. Enabling execution is intentionally
 * blocked until a trusted server-side handler and approval flow exist.
 *
 * Body: { name, description, type, config? }
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) return jsonError("Agent ID is required.", 400);

    const agent = await prisma.aiAgent.findFirst({
      where: { id: agentId, orgId: admin.orgId },
      select: { id: true, status: true },
    });

    if (!agent) return jsonError("AI agent not found.", 404);

    if (agent.status === "inactive") {
      return jsonError(
        "Tools cannot be assigned to an inactive agent.",
        409,
        "AI_AGENT_INACTIVE",
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!isPlainObject(parsed)) {
        return jsonError("Request body must be a JSON object.", 400);
      }
      body = parsed;
    } catch {
      return jsonError("Invalid JSON request body.", 400);
    }

    const name = normalizeText(body.name, 120);
    if (!name) return jsonError("name is required.", 400);

    const description = normalizeText(body.description, 1_000);
    if (!description) return jsonError("description is required.", 400);

    if (!isToolType(body.type)) {
      return jsonError(
        `type must be one of: ${AI_TOOL_TYPES.join(", ")}.`,
        400,
      );
    }

    // Never allow a client request to activate a tool through this endpoint.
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

    const config = normalizeConfig(body.config);
    if (body.config !== undefined && config === undefined) {
      return jsonError(
        "config must be a JSON object no larger than 8 KB.",
        400,
      );
    }

    const duplicate = await prisma.aiAgentTool.findUnique({
      where: {
        agentId_name: {
          agentId,
          name,
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      return jsonError("A tool with this name already exists for the agent.", 409);
    }

    const tool = await prisma.aiAgentTool.create({
      data: {
        agentId,
        name,
        description,
        type: body.type,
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

    return NextResponse.json(
      {
        success: true,
        tool,
        note: "Tool definition created in safe mode. It cannot execute yet.",
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonError("A tool with this name already exists for the agent.", 409);
    }

    console.error("[ADMIN_AI_AGENT_TOOLS_POST]", error);
    return jsonError("Unable to create the tool definition.", 500);
  }
}
