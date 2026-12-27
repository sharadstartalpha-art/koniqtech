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
 * POST /api/admin/ai-sales/agents/[id]/deactivate
 *
 * Disables the agent for new workforce tasks and restores safe permission
 * defaults. The status change and audit record are committed together.
 * Existing provider requests are not cancelled by this endpoint.
 */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("A valid agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          canAct: true,
          requiresApproval: true,
        },
      });

      if (!existing) {
        return { error: "not_found" as const };
      }

      const update = await tx.aiAgent.updateMany({
        where: {
          id: existing.id,
          orgId: admin.orgId,
        },
        data: {
          status: "inactive",
          canAct: false,
          requiresApproval: true,
        },
      });

      if (update.count !== 1) {
        return { error: "conflict" as const };
      }

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.deactivated",
          entity: "AiAgent",
          entityId: existing.id,
          metadata: {
            agentName: existing.name,
            agentSlug: existing.slug,
            previousStatus: existing.status,
            newStatus: "inactive",
            previousCanAct: existing.canAct,
            canAct: false,
            previousRequiresApproval: existing.requiresApproval,
            requiresApproval: true,
            executionMode: "disabled",
          },
        },
      });

      const agent = await tx.aiAgent.findFirst({
        where: {
          id: existing.id,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          requiresApproval: true,
          canAct: true,
          updatedAt: true,
        },
      });

      if (!agent) {
        return { error: "not_found_after_update" as const };
      }

      return {
        error: null,
        alreadyInactive: existing.status !== "active",
        agent,
      };
    });

    if (result.error === "not_found") {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (result.error === "conflict") {
      return jsonError(
        "The AI agent could not be deactivated. Refresh and try again.",
        409,
        "AGENT_DEACTIVATION_CONFLICT",
      );
    }

    if (result.error === "not_found_after_update") {
      return jsonError("AI agent was not found after deactivation.", 404);
    }

    return NextResponse.json({
      success: true,
      alreadyInactive: result.alreadyInactive,
      message: result.alreadyInactive
        ? "AI agent is inactive. Its read-only safety settings have been enforced."
        : "AI agent deactivated. It is no longer available for new workforce tasks.",
      agent: result.agent,
      executionMode: "disabled",
      safety: {
        canAct: false,
        requiresApproval: true,
        outboundCommunicationEnabled: false,
        note:
          "The agent's configuration and history are preserved. Any running worker must also check the agent's active status before each action; this endpoint does not by itself cancel an already-running external provider request.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_DEACTIVATE]", error);
    return jsonError("Unable to deactivate the AI agent.", 500);
  }
}

/**
 * This endpoint intentionally does not expose GET, PATCH, or DELETE.
 * Agent reads and edits remain on the dedicated agent detail endpoints.
 */
