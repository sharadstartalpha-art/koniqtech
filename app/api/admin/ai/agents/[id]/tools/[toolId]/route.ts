import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
    toolId: string;
  }>;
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

function errorResponse(
  error: string,
  status: number,
  code?: string,
) {
  return NextResponse.json(
    {
      success: false,
      error,
      ...(code ? { code } : {}),
    },
    { status },
  );
}

async function getAdminContext() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  const userId =
    typeof user?.id === "string" ? user.id.trim() : "";
  const orgId =
    typeof user?.orgId === "string" ? user.orgId.trim() : "";
  const role =
    typeof user?.role === "string"
      ? user.role.trim().toLowerCase()
      : "";
  const status =
    typeof user?.status === "string"
      ? user.status.trim().toLowerCase()
      : "";
  const accountType =
    typeof user?.accountType === "string"
      ? user.accountType.trim().toLowerCase()
      : "";

  if (!userId) {
    return { response: errorResponse("Unauthorized.", 401) } as const;
  }

  if (role !== "super_admin" || accountType === "partner") {
    return {
      response: errorResponse("Super Admin access is required.", 403),
    } as const;
  }

  if (status !== "active") {
    return {
      response: errorResponse("Your account is not active.", 403),
    } as const;
  }

  if (!orgId) {
    return {
      response: errorResponse("Organization context is required.", 403),
    } as const;
  }

  return { userId, orgId } as const;
}

async function getRouteIds(context: RouteContext) {
  const params = await context.params;

  return {
    agentId:
      typeof params?.id === "string" ? params.id.trim() : "",
    toolId:
      typeof params?.toolId === "string"
        ? params.toolId.trim()
        : "",
  };
}

function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeText(
  value: unknown,
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") return undefined;

  const normalized = value.trim();
  if (!normalized) return undefined;

  return normalized.slice(0, maxLength);
}

function isToolType(value: unknown): value is AiToolType {
  return (
    typeof value === "string" &&
    (AI_TOOL_TYPES as readonly string[]).includes(value)
  );
}

function normalizeConfig(
  value: unknown,
): Prisma.InputJsonObject | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  if (!isPlainObject(value)) return undefined;

  try {
    const serialized = JSON.stringify(value);
    if (!serialized || serialized.length > 8_000) return undefined;

    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

async function findOwnedTool(
  orgId: string,
  agentId: string,
  toolId: string,
) {
  // The relation filter ensures a tool cannot be accessed by guessing
  // another organization's agent or tool ID.
  return prisma.aiAgentTool.findFirst({
    where: {
      id: toolId,
      agentId,
      agent: {
        orgId,
      },
    },
    select: toolSelect,
  });
}

/**
 * GET /api/admin/ai/agents/[id]/tools/[toolId]
 * Returns one tool definition belonging to the agent and organization.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, toolId } = await getRouteIds(context);
    if (!agentId || !toolId) {
      return errorResponse("Agent ID and tool ID are required.", 400);
    }

    const tool = await findOwnedTool(
      admin.orgId,
      agentId,
      toolId,
    );

    if (!tool) {
      return errorResponse("AI agent tool not found.", 404);
    }

    return NextResponse.json({
      success: true,
      tool,
      executionEnabled: false,
      note: "This endpoint manages tool definitions only. It does not execute tools.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_TOOL_GET]", error);
    return errorResponse("Unable to load the AI agent tool.", 500);
  }
}

/**
 * PATCH /api/admin/ai/agents/[id]/tools/[toolId]
 *
 * Supported fields:
 *   name, description, type, config
 *   enabled: false only (safe disable)
 *   requiresApproval: true only
 *
 * Enabling tools or removing the approval requirement is deliberately
 * blocked until a trusted server-side handler and approval workflow exist.
 */
export async function PATCH(
  request: Request,
  context: RouteContext,
) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, toolId } = await getRouteIds(context);
    if (!agentId || !toolId) {
      return errorResponse("Agent ID and tool ID are required.", 400);
    }

    const existing = await findOwnedTool(
      admin.orgId,
      agentId,
      toolId,
    );

    if (!existing) {
      return errorResponse("AI agent tool not found.", 404);
    }

    let body: Record<string, unknown>;

    try {
      const parsed: unknown = await request.json();

      if (!isPlainObject(parsed)) {
        return errorResponse("Request body must be a JSON object.", 400);
      }

      body = parsed;
    } catch {
      return errorResponse("Invalid JSON request body.", 400);
    }

    const data: Prisma.AiAgentToolUpdateInput = {};
    const errors: string[] = [];

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name = normalizeText(body.name, 120);

      if (!name) {
        errors.push("name must be a non-empty string.");
      } else {
        data.name = name;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "description")) {
      const description = normalizeText(body.description, 1_000);

      if (!description) {
        errors.push("description must be a non-empty string.");
      } else {
        data.description = description;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "type")) {
      if (!isToolType(body.type)) {
        errors.push(`type must be one of: ${AI_TOOL_TYPES.join(", ")}.`);
      } else {
        data.type = body.type;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "enabled")) {
      if (body.enabled !== false) {
        errors.push(
          "Tools cannot be enabled through this endpoint. A trusted server-side handler must be registered first.",
        );
      } else {
        data.enabled = false;
      }
    }

    if (
      Object.prototype.hasOwnProperty.call(
        body,
        "requiresApproval",
      )
    ) {
      if (body.requiresApproval !== true) {
        errors.push(
          "requiresApproval must remain true until the approved execution framework is implemented.",
        );
      } else {
        data.requiresApproval = true;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "config")) {
      const config = normalizeConfig(body.config);

      if (config === undefined) {
        errors.push(
          "config must be a JSON object no larger than 8 KB, or null.",
        );
      } else {
        data.config = config;
      }
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or unsupported tool update.",
          details: errors,
        },
        { status: 400 },
      );
    }

    if (Object.keys(data).length === 0) {
      return errorResponse(
        "No supported fields were provided.",
        400,
      );
    }

    const tool = await prisma.aiAgentTool.update({
      where: { id: existing.id },
      data,
      select: toolSelect,
    });

    return NextResponse.json({
      success: true,
      tool,
      executionEnabled: false,
      note: "Tool settings updated. Execution remains disabled.",
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return errorResponse(
        "A tool with this name already exists for this agent.",
        409,
        "AI_TOOL_NAME_EXISTS",
      );
    }

    console.error("[ADMIN_AI_AGENT_TOOL_PATCH]", error);
    return errorResponse("Unable to update the AI agent tool.", 500);
  }
}

/**
 * DELETE is intentionally not exposed here.
 * Disable a tool with PATCH { "enabled": false } instead, preserving
 * configuration and auditability while the execution framework is built.
 */
