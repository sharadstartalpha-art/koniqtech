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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function getPayloadAgentId(payload: Prisma.JsonValue): string | null {
  if (!isPlainObject(payload)) return null;

  const directId = payload.agentId;
  if (typeof directId === "string") return directId;

  const nested = payload.agent;
  if (isPlainObject(nested) && typeof nested.id === "string") {
    return nested.id;
  }

  return null;
}

/**
 * POST /api/admin/ai-sales/agents/[id]/approve
 *
 * Approves a pending AiApproval record associated with this agent.
 *
 * Body:
 * { "approvalId": "..." }
 *
 * IMPORTANT:
 * This only changes the approval record's status. It does not execute the
 * approved action. A separate, policy-enforced executor must validate and
 * perform the action after approval.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const params = await context.params;
    const agentId = typeof params?.id === "string" ? params.id.trim() : "";

    if (!agentId) {
      return jsonError("Agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("Request body must contain valid JSON.", 400);
    }

    if (!isPlainObject(body)) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const keys = Object.keys(body);
    if (keys.some((key) => key !== "approvalId")) {
      return jsonError(
        "Only approvalId is accepted by this endpoint.",
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    if (typeof body.approvalId !== "string" || !body.approvalId.trim()) {
      return jsonError("approvalId is required.", 400, "MISSING_APPROVAL_ID");
    }

    const approvalId = body.approvalId.trim();

    const agent = await prisma.aiAgent.findFirst({
      where: {
        id: agentId,
        orgId: admin.orgId,
      },
      select: { id: true, name: true, status: true },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: admin.orgId,
      },
      select: {
        id: true,
        orgId: true,
        userId: true,
        actionType: true,
        description: true,
        payload: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    if (!approval) {
      return jsonError("Approval request not found.", 404, "APPROVAL_NOT_FOUND");
    }

    const payloadAgentId = getPayloadAgentId(approval.payload);
    if (payloadAgentId !== agent.id) {
      return jsonError(
        "This approval request is not associated with the specified agent.",
        403,
        "APPROVAL_AGENT_MISMATCH",
      );
    }

    if (approval.status !== "pending") {
      return jsonError(
        `This approval request is already ${approval.status}.`,
        409,
        "APPROVAL_NOT_PENDING",
      );
    }

    const now = new Date();
    if (approval.expiresAt && approval.expiresAt <= now) {
      await prisma.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: admin.orgId,
          status: "pending",
        },
        data: { status: "expired" },
      });

      return jsonError(
        "This approval request has expired.",
        410,
        "APPROVAL_EXPIRED",
      );
    }

    if (agent.status !== "active") {
      return jsonError(
        "The agent is not active. Activate the agent before approving its action.",
        409,
        "AGENT_NOT_ACTIVE",
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: admin.orgId,
          status: "pending",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: {
          status: "approved",
          approvedAt: now,
        },
      });

      if (updated.count !== 1) {
        return null;
      }

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "AI_AGENT_ACTION_APPROVED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId: agent.id,
            agentName: agent.name,
            actionType: approval.actionType,
            requestedByUserId: approval.userId,
            approvedAt: now.toISOString(),
          },
        },
      });

      return tx.aiApproval.findFirst({
        where: {
          id: approval.id,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          actionType: true,
          description: true,
          status: true,
          approvedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      });
    });

    if (!result) {
      return jsonError(
        "This approval was changed by another request or has expired. Refresh and try again.",
        409,
        "APPROVAL_STATE_CHANGED",
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Approval recorded successfully. The approved action has not been executed.",
      approval: result,
      agent: {
        id: agent.id,
        name: agent.name,
      },
      safety: {
        actionExecuted: false,
        externalCommunicationSent: false,
        crmRecordsChanged: false,
        note:
          "Approval is a decision record only. Before execution, a separate server-side executor must re-check the agent status, canAct setting, tool enablement, approval state, expiry, organization scope, and action-specific policy.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_APPROVE]", error);
    return jsonError("Unable to approve the AI agent action.", 500);
  }
}
