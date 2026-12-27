import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 12_000;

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

function errorResponse(error: string, status: number, code?: string) {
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
    return { response: errorResponse("Unauthorized.", 401) } as const;
  }

  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: errorResponse("Internal Super Admin access is required.", 403),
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
  const agentId = typeof params?.id === "string" ? params.id.trim() : "";
  const toolId =
    typeof params?.toolId === "string" ? params.toolId.trim() : "";

  return {
    agentId: agentId && agentId.length <= 191 ? agentId : "",
    toolId: toolId && toolId.length <= 191 ? toolId : "",
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeText(value: unknown, maxLength: number): string | undefined {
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
  if (value === null) return Prisma.DbNull;
  if (!isPlainObject(value)) return undefined;

  try {
    const serialized = JSON.stringify(value);
    if (
      !serialized ||
      new TextEncoder().encode(serialized).byteLength > 8_000
    ) {
      return undefined;
    }
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

async function readJsonBody(
  request: Request,
): Promise<
  | { success: true; body: Record<string, unknown> }
  | { success: false; response: NextResponse }
> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_BODY_BYTES
    ) {
      return {
        success: false,
        response: errorResponse(
          "Request body is too large.",
          413,
          "BODY_TOO_LARGE",
        ),
      };
    }
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return {
      success: false,
      response: errorResponse(
        "Request body is too large.",
        413,
        "BODY_TOO_LARGE",
      ),
    };
  }

  let parsed: unknown;
  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) : null;
  } catch {
    return {
      success: false,
      response: errorResponse("Invalid JSON request body.", 400),
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      success: false,
      response: errorResponse("Request body must be a JSON object.", 400),
    };
  }

  return { success: true, body: parsed };
}

async function findOwnedTool(
  orgId: string,
  agentId: string,
  toolId: string,
) {
  return prisma.aiAgentTool.findFirst({
    where: {
      id: toolId,
      agentId,
      agent: { orgId },
    },
    select: toolSelect,
  });
}

/**
 * GET /api/admin/ai-sales/agents/[id]/tools/[toolId]
 * Returns one tool definition belonging to the agent and organization.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, toolId } = await getRouteIds(context);
    if (!agentId || !toolId) {
      return errorResponse(
        "Valid agent ID and tool ID are required.",
        400,
        "INVALID_ROUTE_ID",
      );
    }

    const tool = await findOwnedTool(admin.orgId, agentId, toolId);
    if (!tool) {
      return errorResponse("AI agent tool not found.", 404, "TOOL_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      tool,
      executionEnabled: false,
      note:
        "This endpoint manages tool definitions only. It does not execute tools.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_TOOL_GET]", error);
    return errorResponse("Unable to load the AI agent tool.", 500);
  }
}

/**
 * PATCH /api/admin/ai-sales/agents/[id]/tools/[toolId]
 *
 * Editable fields: name, description, type, config.
 * Safe changes: enabled=false and requiresApproval=true only.
 * Tool execution remains disabled through this endpoint.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, toolId } = await getRouteIds(context);
    if (!agentId || !toolId) {
      return errorResponse(
        "Valid agent ID and tool ID are required.",
        400,
        "INVALID_ROUTE_ID",
      );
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
      return errorResponse(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const existing = await findOwnedTool(admin.orgId, agentId, toolId);
    if (!existing) {
      return errorResponse("AI agent tool not found.", 404, "TOOL_NOT_FOUND");
    }

    const data: Prisma.AiAgentToolUpdateManyMutationInput = {};
    const errors: string[] = [];

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name = normalizeText(body.name, 120);
      if (!name) errors.push("name must be a non-empty string.");
      else data.name = name;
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

    if (Object.prototype.hasOwnProperty.call(body, "requiresApproval")) {
      if (body.requiresApproval !== true) {
        errors.push("requiresApproval must remain true.");
      } else {
        data.requiresApproval = true;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "config")) {
      const config = normalizeConfig(body.config);
      if (config === undefined) {
        errors.push(
          "config must be a plain JSON object no larger than 8 KB, or null.",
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
      return errorResponse("No supported fields were provided.", 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedCount = await tx.aiAgentTool.updateMany({
        where: {
          id: existing.id,
          agentId,
          agent: { orgId: admin.orgId },
          updatedAt: existing.updatedAt,
        },
        data,
      });

      if (updatedCount.count !== 1) {
        return { error: "conflict" as const };
      }

      const tool = await tx.aiAgentTool.findFirst({
        where: {
          id: existing.id,
          agentId,
          agent: { orgId: admin.orgId },
        },
        select: toolSelect,
      });

      if (!tool) return { error: "not_found" as const };

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.tool_updated",
          entity: "AiAgentTool",
          entityId: tool.id,
          metadata: {
            agentId,
            toolName: tool.name,
            previousName: existing.name,
            previousType: existing.type,
            type: tool.type,
            previousEnabled: existing.enabled,
            enabled: tool.enabled,
            previousRequiresApproval: existing.requiresApproval,
            requiresApproval: true,
            executionEnabled: false,
            changedFields: Object.keys(data),
          },
        },
      });

      return { error: null, tool };
    });

    if (result.error === "conflict") {
      return errorResponse(
        "The tool changed while you were updating it. Refresh and try again.",
        409,
        "TOOL_UPDATE_CONFLICT",
      );
    }

    if (result.error === "not_found") {
      return errorResponse("AI agent tool not found.", 404, "TOOL_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      tool: result.tool,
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

    console.error("[ADMIN_AI_SALES_AGENT_TOOL_PATCH]", error);
    return errorResponse("Unable to update the AI agent tool.", 500);
  }
}

/**
 * DELETE is intentionally not exposed.
 * Disable a tool with PATCH { "enabled": false } instead.
 */
