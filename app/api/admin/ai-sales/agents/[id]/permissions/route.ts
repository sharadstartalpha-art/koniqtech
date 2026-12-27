import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;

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

const permissionSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  canAct: true,
  requiresApproval: true,
  updatedAt: true,
} as const;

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

/**
 * GET /api/admin/ai-sales/agents/[id]/permissions
 *
 * Reports the configured and effective agent/tool permissions.
 * Runtime enforcement must also happen in every tool-execution API.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id) {
      return jsonError("A valid agent ID is required.", 400, "MISSING_AGENT_ID");
    }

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

    const effectiveCanAct = agent.status === "active" && agent.canAct;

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
          effectiveEnabled: effectiveCanAct && tool.enabled,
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
    console.error("[ADMIN_AI_SALES_AGENT_PERMISSIONS_GET]", error);
    return jsonError("Unable to load agent permissions.", 500);
  }
}

/**
 * PATCH /api/admin/ai-sales/agents/[id]/permissions
 *
 * Supported request:
 * { "canAct": true, "confirmEnableActions": true }
 * or
 * { "canAct": false }
 *
 * Approval is permanently enforced by this endpoint. Enabling actions
 * requires an active agent and explicit confirmation by an internal
 * Super Admin. Every change is written to the audit log transactionally.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id) {
      return jsonError("A valid agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonError("Request body is too large.", 413, "BODY_TOO_LARGE");
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return jsonError("Request body is too large.", 413, "BODY_TOO_LARGE");
    }

    let body: unknown;
    try {
      body = rawBody.trim() ? JSON.parse(rawBody) : null;
    } catch {
      return jsonError("Request body must contain valid JSON.", 400);
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body) ||
      Object.getPrototypeOf(body) !== Object.prototype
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

    const canAct: boolean = input.canAct;

    if (
      "confirmEnableActions" in input &&
      typeof input.confirmEnableActions !== "boolean"
    ) {
      return jsonError("confirmEnableActions must be a boolean.", 400);
    }

    if (
      canAct === false &&
      input.confirmEnableActions === true
    ) {
      return jsonError(
        "Action confirmation is only valid when enabling actions.",
        400,
      );
    }

    if (canAct === true && input.confirmEnableActions !== true) {
      return jsonError(
        "Explicit confirmation is required to enable agent actions.",
        400,
        "ACTION_PERMISSION_CONFIRMATION_REQUIRED",
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.aiAgent.findFirst({
        where: {
          id,
          orgId: admin.orgId,
        },
        select: {
          ...permissionSelect,
          name: true,
        },
      });

      if (!existing) return { error: "not_found" as const };

      if (canAct === true && existing.status !== "active") {
        return { error: "not_active" as const };
      }

      // Avoid creating audit noise when the requested permission state is
      // already in place and approval is already enforced.
      if (existing.canAct === canAct && existing.requiresApproval === true) {
        return { error: null, agent: existing, unchanged: true as const };
      }

      const updatedCount = await tx.aiAgent.updateMany({
        where: {
          id: existing.id,
          orgId: admin.orgId,
          status: existing.status,
          canAct: existing.canAct,
          requiresApproval: existing.requiresApproval,
        },
        data: {
          canAct: canAct,
          requiresApproval: true,
        },
      });

      if (updatedCount.count !== 1) {
        return { error: "conflict" as const };
      }

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: canAct
            ? "ai_agent.actions_enabled"
            : "ai_agent.actions_disabled",
          entity: "AiAgent",
          entityId: existing.id,
          metadata: {
            agentName: existing.name,
            previousStatus: existing.status,
            status: existing.status,
            previousCanAct: existing.canAct,
            canAct: canAct,
            previousRequiresApproval: existing.requiresApproval,
            requiresApproval: true,
            explicitConfirmation: canAct === true,
          },
        },
      });

      const agent = await tx.aiAgent.findFirst({
        where: {
          id: existing.id,
          orgId: admin.orgId,
        },
        select: permissionSelect,
      });

      if (!agent) return { error: "not_found_after_update" as const };

      return { error: null, agent, unchanged: false as const };
    });

    if (result.error === "not_found") {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (result.error === "not_active") {
      return jsonError(
        "Activate the agent before enabling its action capability.",
        409,
        "AGENT_NOT_ACTIVE",
      );
    }

    if (result.error === "conflict") {
      return jsonError(
        "The AI agent permissions changed concurrently. Refresh and try again.",
        409,
        "AGENT_PERMISSION_CONFLICT",
      );
    }

    if (result.error === "not_found_after_update") {
      return jsonError("AI agent was not found after the permission update.", 404);
    }

    return NextResponse.json({
      success: true,
      message: canAct
        ? "Agent action capability enabled. Human approval remains mandatory."
        : "Agent action capability disabled.",
      agent: result.agent,
      permissions: {
        canAct: result.agent.canAct,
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
    console.error("[ADMIN_AI_SALES_AGENT_PERMISSIONS_PATCH]", error);
    return jsonError("Unable to update agent permissions.", 500);
  }
}
