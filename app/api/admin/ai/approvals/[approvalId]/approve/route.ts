import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

type RouteContext = {
  params: Promise<{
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
    const agentData = data.agent as Record<string, unknown>;

    if (typeof agentData.id === "string" && agentData.id.trim()) {
      return agentData.id.trim();
    }
  }

  return null;
}

async function authorizeAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.id) {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 },
      ),
    };
  }

  if (String(user.accountType ?? "").toLowerCase() !== "internal") {
    return {
      user: null,
      response: NextResponse.json(
        {
          success: false,
          error: "This account cannot approve AI actions.",
        },
        { status: 403 },
      ),
    };
  }

  if (String(user.status ?? "").toLowerCase() !== "active") {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "Your user account is not active." },
        { status: 403 },
      ),
    };
  }

  const orgId = typeof user.orgId === "string" ? user.orgId.trim() : "";
  if (!orgId) {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "An organization account is required." },
        { status: 403 },
      ),
    };
  }

  const role = String(user.role ?? "").toLowerCase();
  if (role !== "super_admin" && role !== "owner") {
    return {
      user: null,
      response: NextResponse.json(
        {
          success: false,
          error: "You do not have permission to approve AI actions.",
        },
        { status: 403 },
      ),
    };
  }

  return {
    user: { ...user, orgId },
    response: null,
  };
}

/**
 * POST /api/admin/ai/approvals/[approvalId]/approve
 *
 * Records approval for a pending request in the current organization.
 * This endpoint does not execute the action described by the payload.
 */
export async function POST(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const { user, response } = await authorizeAdmin();

    if (response || !user) {
      return response;
    }

    // The parameter name must match the dynamic folder: [approvalId].
    const { approvalId: rawApprovalId } = await context.params;
    const approvalId =
      typeof rawApprovalId === "string" ? rawApprovalId.trim() : "";

    if (!approvalId || approvalId.length > 191) {
      return NextResponse.json(
        { success: false, error: "A valid approval ID is required." },
        { status: 400 },
      );
    }

    const orgId = user.orgId;

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId,
      },
    });

    if (!approval) {
      return NextResponse.json(
        { success: false, error: "Approval request not found." },
        { status: 404 },
      );
    }

    if (approval.status !== "pending") {
      return NextResponse.json(
        {
          success: false,
          error: `This approval request is already ${approval.status}.`,
          status: approval.status,
        },
        { status: 409 },
      );
    }

    const now = new Date();

    if (approval.expiresAt && approval.expiresAt.getTime() <= now.getTime()) {
      // Compare-and-set prevents overwriting a concurrent approval/rejection.
      await prisma.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId,
          status: "pending",
          expiresAt: { lte: now },
        },
        data: {
          status: "expired",
        },
      });

      return NextResponse.json(
        {
          success: false,
          error:
            "This approval request has expired and can no longer be approved.",
          status: "expired",
        },
        { status: 410 },
      );
    }

    const agentId = getPayloadAgentId(approval.payload);

    let agent: { id: string; name: string } | null = null;

    if (agentId) {
      const foundAgent = await prisma.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId,
        },
        select: {
          id: true,
          name: true,
          status: true,
        },
      });

      if (!foundAgent) {
        return NextResponse.json(
          {
            success: false,
            error:
              "The AI agent associated with this approval could not be found in your organization.",
          },
          { status: 409 },
        );
      }

      if (foundAgent.status !== "active") {
        return NextResponse.json(
          {
            success: false,
            error:
              "The associated AI agent is not active. Activate the agent before approving this action.",
          },
          { status: 409 },
        );
      }

      agent = {
        id: foundAgent.id,
        name: foundAgent.name,
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId,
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
          orgId,
          userId: user.id!,
          action: "AI_APPROVAL_APPROVED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId,
            agentName: agent?.name ?? null,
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
          error:
            "This approval was changed by another request or is no longer eligible for approval.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Approval request approved successfully. The approved action has not been executed.",
      approval: result,
      agent,
      execution: {
        executed: false,
        message:
          "Approval is recorded. Execution must be performed by a separate policy-enforced workflow.",
      },
    });
  } catch (error) {
    console.error(
      "POST /api/admin/ai/approvals/[approvalId]/approve error:",
      error,
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to approve this request.",
      },
      { status: 500 },
    );
  }
}
