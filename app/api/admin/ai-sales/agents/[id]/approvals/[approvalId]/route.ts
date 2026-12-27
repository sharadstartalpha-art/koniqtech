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
  accountType?: string;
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

function getEffectiveStatus(
  status: string,
  expiresAt: Date | null,
  now: Date
): string {
  if (status === "pending" && expiresAt && expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }

  return status;
}

/**
 * GET /api/admin/ai-sales/agents/[id]/approvals/[approvalId]
 *
 * Returns one approval only when:
 * - the signed-in user belongs to the same organization;
 * - the requested agent belongs to that organization; and
 * - the approval payload identifies that exact agent.
 *
 * This endpoint is read-only. Approval decisions are handled by the
 * centralized /api/admin/ai-sales/approvals/[approvalId]/approve and /reject routes.
 */
export async function GET(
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
        { success: false, error: "You do not have permission to view AI approvals." },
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
        slug: true,
        description: true,
        status: true,
        model: true,
      },
    });

    if (!agent) {
      return NextResponse.json(
        { success: false, error: "AI agent not found." },
        { status: 404 }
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

    // Older approvals may not contain an agent reference. Do not expose
    // them through an agent-specific URL unless the relationship is explicit.
    if (!payloadAgentId || payloadAgentId !== agent.id) {
      return NextResponse.json(
        { success: false, error: "This approval is not associated with the requested agent." },
        { status: 404 }
      );
    }

    const audit = await prisma.auditLog.findMany({
      where: {
        orgId: user.orgId,
        entity: "AiApproval",
        entityId: approval.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 50,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        metadata: true,
        createdAt: true,
        userId: true,
      },
    });

    const now = new Date();
    const effectiveStatus = getEffectiveStatus(
      approval.status,
      approval.expiresAt,
      now
    );

    return NextResponse.json({
      success: true,
      approval: {
        ...approval,
        status: effectiveStatus,
        agentId: agent.id,
      },
      agent,
      audit,
      availableActions:
        effectiveStatus === "pending"
          ? ["approve", "reject"]
          : [],
      readOnly: true,
    });
  } catch (error) {
    console.error(
      "GET /api/admin/ai-sales/agents/[id]/approvals/[approvalId] error:",
      error
    );

    return NextResponse.json(
      { success: false, error: "Unable to load this approval request." },
      { status: 500 }
    );
  }
}
