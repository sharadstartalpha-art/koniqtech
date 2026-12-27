import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

type RouteContext = {
  params: Promise<{
    id: string;
    approvalId: string;
  }>;
};

type SessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
};

function getPayloadAgentId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }

  const data = payload as Record<string, unknown>;

  if (typeof data.agentId === "string" && data.agentId.trim()) {
    return data.agentId.trim();
  }

  if (
    data.agent &&
    typeof data.agent === "object" &&
    !Array.isArray(data.agent)
  ) {
    const agent = data.agent as Record<string, unknown>;

    if (typeof agent.id === "string" && agent.id.trim()) {
      return agent.id.trim();
    }
  }

  return null;
}

/**
 * POST /api/admin/ai-sales/agents/[id]/approvals/[approvalId]/approve
 *
 * Approves a pending approval request associated with the specified agent.
 *
 * Security:
 * - Super Admin or Owner only.
 * - Agent and approval must belong to the signed-in user's organization.
 * - Approval payload must explicitly identify the requested agent.
 * - Agent must still be active.
 * - Expired or non-pending approvals cannot be approved.
 *
 * Important:
 * This records approval only. It does NOT execute the approved action.
 * Actual action execution must happen through a separate policy-enforced
 * executor that revalidates permissions, scope, limits and approval status.
 */
export async function POST(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const session = await auth();
    const user = session?.user as SessionUser | undefined;

    if (!user?.id || !user.orgId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 }
      );
    }

    const role = String(user.role || "").toLowerCase();

    if (role !== "super_admin" && role !== "owner") {
      return NextResponse.json(
        { success: false, error: "You do not have permission to approve AI actions." },
        { status: 403 }
      );
    }

    if (user.status && user.status.toLowerCase() !== "active") {
      return NextResponse.json(
        { success: false, error: "Your user account is not active." },
        { status: 403 }
      );
    }

    const { id: agentId, approvalId } = await context.params;

    if (!agentId || !approvalId) {
      return NextResponse.json(
        { success: false, error: "Agent ID and approval ID are required." },
        { status: 400 }
      );
    }

    const agent = await prisma.aiAgent.findFirst({
      where: {
        id: agentId,
        orgId: user.orgId,
      },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!agent) {
      return NextResponse.json(
        { success: false, error: "AI agent not found." },
        { status: 404 }
      );
    }

    if (agent.status !== "active") {
      return NextResponse.json(
        {
          success: false,
          error: "This AI agent is not active. Activate the agent before approving its actions.",
        },
        { status: 409 }
      );
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: user.orgId,
      },
    });

    if (!approval) {
      return NextResponse.json(
        { success: false, error: "Approval request not found." },
        { status: 404 }
      );
    }

    const payloadAgentId = getPayloadAgentId(approval.payload);

    if (!payloadAgentId || payloadAgentId !== agent.id) {
      return NextResponse.json(
        {
          success: false,
          error: "This approval is not associated with the requested agent.",
        },
        { status: 404 }
      );
    }

    if (approval.status !== "pending") {
      return NextResponse.json(
        {
          success: false,
          error: `This approval request is already ${approval.status}.`,
          status: approval.status,
        },
        { status: 409 }
      );
    }

    const now = new Date();

    if (approval.expiresAt && approval.expiresAt.getTime() <= now.getTime()) {
      await prisma.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: user.orgId,
          status: "pending",
        },
        data: {
          status: "expired",
        },
      });

      return NextResponse.json(
        {
          success: false,
          error: "This approval request has expired and can no longer be approved.",
          status: "expired",
        },
        { status: 410 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      // Conditional update prevents two administrators from approving
      // the same pending request concurrently.
      const updated = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: user.orgId,
          status: "pending",
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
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
          orgId: user.orgId!,
          userId: user.id!,
          action: "AI_APPROVAL_APPROVED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId: agent.id,
            agentName: agent.name,
            actionType: approval.actionType,
            description: approval.description,
            approvedAt: now.toISOString(),
            executionStarted: false,
          },
        },
      });

      return {
        id: approval.id,
        status: "approved",
        approvedAt: now,
        actionType: approval.actionType,
        description: approval.description,
      };
    });

    if (!result) {
      return NextResponse.json(
        {
          success: false,
          error: "This approval was changed by another request or is no longer eligible for approval.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Approval request approved successfully. The approved action has not been executed.",
      approval: result,
      agent: {
        id: agent.id,
        name: agent.name,
      },
      execution: {
        executed: false,
        message: "Approval is recorded. Action execution requires a separate policy-enforced workflow.",
      },
    });
  } catch (error) {
    console.error(
      "POST /api/admin/ai-sales/agents/[id]/approvals/[approvalId]/approve error:",
      error
    );

    return NextResponse.json(
      { success: false, error: "Unable to approve this request." },
      { status: 500 }
    );
  }
}
