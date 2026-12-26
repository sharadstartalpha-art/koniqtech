import { NextResponse } from "next/server";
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

const permissionSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  canAct: true,
  requiresApproval: true,
  updatedAt: true,
} as const;

/**
 * GET /api/admin/ai/agents/[id]/permissions
 *
 * Returns the agent's action permission and its configured tool permissions.
 * This endpoint reports configuration; runtime enforcement must also happen
 * in every tool-execution API before a tool is called.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id) return jsonError("Agent ID is required.", 400);

    const agent = await prisma.aiAgent.findFirst({
      where: {
        id,
        orgId: admin.orgId,
      },
      select: {
        ...permissionSelect,
        tools: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            type: true,
            enabled: true,
            requiresApproval: true,
          },
        },
      },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      agent: {
        id: agent.id,
        name: agent.name,
        slug: agent.slug,
        status: agent.status,
        updatedAt: agent.updatedAt,
      },
      permissions: {
        canAct: agent.canAct,
        requiresApproval: true,
        tools: agent.tools.map((tool) => ({
          ...tool,
          // Never report an executable tool permission if the agent itself
          // is not allowed to act.
          effectiveEnabled: agent.canAct && tool.enabled,
          effectiveRequiresApproval: true,
        })),
      },
      safety: {
        agentMustBeActive: true,
        approvalCannotBeDisabled: true,
        outboundCommunicationRequiresSeparatePolicy: true,
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_PERMISSIONS_GET]", error);
    return jsonError("Unable to load agent permissions.", 500);
  }
}

/**
 * PATCH /api/admin/ai/agents/[id]/permissions
 *
 * Supported request:
 * { "canAct": true, "confirmEnableActions": true }
 * or
 * { "canAct": false }
 *
 * Approval is permanently enforced by this endpoint. Enabling agent actions
 * requires an active agent and an explicit confirmation field.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id) return jsonError("Agent ID is required.", 400);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("Request body must contain valid JSON.", 400);
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const input = body as Record<string, unknown>;
    const allowedKeys = new Set(["canAct", "confirmEnableActions"]);
    const unsupportedKeys = Object.keys(input).filter(
      (key) => !allowedKeys.has(key),
    );

    if (unsupportedKeys.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    if (typeof input.canAct !== "boolean") {
      return jsonError("canAct must be a boolean.", 400);
    }

    if (
      "confirmEnableActions" in input &&
      typeof input.confirmEnableActions !== "boolean"
    ) {
      return jsonError("confirmEnableActions must be a boolean.", 400);
    }

    const existing = await prisma.aiAgent.findFirst({
      where: {
        id,
        orgId: admin.orgId,
      },
      select: {
        id: true,
        name: true,
        status: true,
        canAct: true,
      },
    });

    if (!existing) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (input.canAct === true) {
      if (existing.status !== "active") {
        return jsonError(
          "Activate the agent before enabling its action capability.",
          409,
          "AGENT_NOT_ACTIVE",
        );
      }

      if (input.confirmEnableActions !== true) {
        return jsonError(
          "Explicit confirmation is required to enable agent actions.",
          400,
          "ACTION_PERMISSION_CONFIRMATION_REQUIRED",
        );
      }
    }

    const updated = await prisma.aiAgent.update({
      where: { id: existing.id },
      data: {
        canAct: input.canAct,
        // This route intentionally never allows approval to be disabled.
        requiresApproval: true,
      },
      select: permissionSelect,
    });

    return NextResponse.json({
      success: true,
      message: input.canAct
        ? "Agent action capability enabled. Human approval remains mandatory."
        : "Agent action capability disabled.",
      agent: updated,
      permissions: {
        canAct: updated.canAct,
        requiresApproval: true,
      },
      safety: {
        toolsAreNotAutomaticallyEnabled: true,
        outboundCommunicationIsNotAutomaticallyEnabled: true,
        approvalCannotBeDisabled: true,
        note:
          "This setting alone does not authorize a tool, campaign, message, call, or other external action. Each execution endpoint must independently enforce agent status, canAct, tool enablement, approval requirements, and organization scope.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_PERMISSIONS_PATCH]", error);
    return jsonError("Unable to update agent permissions.", 500);
  }
}
