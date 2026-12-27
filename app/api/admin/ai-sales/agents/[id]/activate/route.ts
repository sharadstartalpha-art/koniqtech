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

  if (!id || id.length > 191) return "";

  return id;
}

/**
 * POST /api/admin/ai-sales/agents/[id]/activate
 *
 * Activation makes an agent available to the workforce but does not grant
 * permission to execute tools, modify CRM data, or send communications.
 * Every activation enforces the safe read-only defaults in the database
 * and records the administrative change in the audit log.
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
          requiresApproval: true,
          canAct: true,
        },
      });

      if (!existing) {
        return { error: "not_found" as const };
      }

      // Always re-apply the safe defaults, including for an already-active
      // agent that may have been changed by an older or inconsistent code path.
      const update = await tx.aiAgent.updateMany({
        where: {
          id: existing.id,
          orgId: admin.orgId,
        },
        data: {
          status: "active",
          requiresApproval: true,
          canAct: false,
        },
      });

      if (update.count !== 1) {
        return { error: "conflict" as const };
      }

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.activated",
          entity: "AiAgent",
          entityId: existing.id,
          metadata: {
            agentName: existing.name,
            agentSlug: existing.slug,
            previousStatus: existing.status,
            newStatus: "active",
            previousRequiresApproval: existing.requiresApproval,
            requiresApproval: true,
            previousCanAct: existing.canAct,
            canAct: false,
            executionMode: "read_only",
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
        alreadyActive: existing.status === "active",
        agent,
      };
    });

    if (result.error === "not_found") {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (result.error === "conflict") {
      return jsonError(
        "The AI agent could not be activated. Refresh and try again.",
        409,
        "AGENT_ACTIVATION_CONFLICT",
      );
    }

    if (result.error === "not_found_after_update") {
      return jsonError("AI agent was not found after activation.", 404);
    }

    return NextResponse.json({
      success: true,
      alreadyActive: result.alreadyActive,
      message: result.alreadyActive
        ? "AI agent is active. Its read-only safety settings have been enforced."
        : "AI agent activated successfully. It remains in read-only mode and cannot perform actions or send communications.",
      agent: result.agent,
      executionMode: "read_only",
      safety: {
        canAct: false,
        requiresApproval: true,
        outboundCommunicationEnabled: false,
        note:
          "Activation only makes this agent available to the workforce. Tool execution, external communication, and autonomous actions remain disabled until separately authorized and enforced by server-side policy.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_ACTIVATE]", error);
    return jsonError("Unable to activate the AI agent.", 500);
  }
}

/**
 * This endpoint intentionally does not expose GET, PATCH, or DELETE.
 * Use the dedicated agent detail and deactivation endpoints for those tasks.
 */
