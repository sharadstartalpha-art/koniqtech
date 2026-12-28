
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type SessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

function jsonError(
  message: string,
  status: number,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      ...extra,
    },
    { status },
  );
}

function normalize(value: unknown): string {
  return typeof value === "string"
    ? value.trim().toLowerCase()
    : "";
}

function getPayloadAgentId(payload: unknown): string | null {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return null;
  }

  const data = payload as Record<string, unknown>;

  if (
    typeof data.agentId === "string" &&
    data.agentId.trim() &&
    data.agentId.trim().length <= 191
  ) {
    return data.agentId.trim();
  }

  if (
    data.agent &&
    typeof data.agent === "object" &&
    !Array.isArray(data.agent)
  ) {
    const agentData = data.agent as Record<string, unknown>;

    if (
      typeof agentData.id === "string" &&
      agentData.id.trim() &&
      agentData.id.trim().length <= 191
    ) {
      return agentData.id.trim();
    }
  }

  return null;
}

async function authorizeAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.id || !user.id.trim()) {
    return {
      user: null,
      response: jsonError(
        "Authentication is required.",
        401,
      ),
    };
  }

  if (normalize(user.accountType) !== "internal") {
    return {
      user: null,
      response: jsonError(
        "This account cannot reject AI approval requests.",
        403,
      ),
    };
  }

  if (normalize(user.status) !== "active") {
    return {
      user: null,
      response: jsonError(
        "Your user account is not active.",
        403,
      ),
    };
  }

  if (normalize(user.role) !== "super_admin") {
    return {
      user: null,
      response: jsonError(
        "Only the Super Admin can reject AI actions.",
        403,
      ),
    };
  }

  const orgId =
    typeof user.orgId === "string"
      ? user.orgId.trim()
      : "";

  if (!orgId) {
    return {
      user: null,
      response: jsonError(
        "An organization account is required.",
        403,
      ),
    };
  }

  return {
    user: {
      id: user.id.trim(),
      orgId,
    },
    response: null,
  };
}

/**
 * POST /api/admin/ai-sales/approvals/[id]/reject
 *
 * Records rejection of a pending AI approval request.
 *
 * Rejection does not execute the action contained in the payload.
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

    const { id: rawApprovalId } = await context.params;

    const approvalId =
      typeof rawApprovalId === "string"
        ? rawApprovalId.trim()
        : "";

    if (!approvalId || approvalId.length > 191) {
      return jsonError(
        "A valid approval ID is required.",
        400,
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
      return jsonError(
        "Approval request not found.",
        404,
      );
    }

    if (approval.status !== "pending") {
      return jsonError(
        `This approval request is already ${approval.status}.`,
        409,
        {
          status: approval.status,
        },
      );
    }

    const now = new Date();

    // Expire overdue requests before attempting rejection.
    if (
      approval.expiresAt &&
      approval.expiresAt.getTime() <= now.getTime()
    ) {
      const expired = await prisma.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId,
          status: "pending",
          expiresAt: {
            lte: now,
          },
        },
        data: {
          status: "expired",
        },
      });

      if (expired.count !== 1) {
        const latest = await prisma.aiApproval.findFirst({
          where: {
            id: approval.id,
            orgId,
          },
          select: {
            status: true,
          },
        });

        return jsonError(
          "This approval request changed while it was being processed.",
          409,
          {
            status: latest?.status ?? "unknown",
          },
        );
      }

      return jsonError(
        "This approval request has expired.",
        410,
        {
          status: "expired",
        },
      );
    }

    const agentId = getPayloadAgentId(approval.payload);

    // Agent association is optional for older approval records.
    // Rejection is allowed even if the associated agent is inactive.
    let agent: {
      id: string;
      name: string;
    } | null = null;

    if (agentId) {
      const foundAgent = await prisma.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!foundAgent) {
        return jsonError(
          "The associated AI agent could not be found in this organization.",
          409,
        );
      }

      agent = {
        id: foundAgent.id,
        name: foundAgent.name,
      };
    }

    // Atomically reject the request and create the audit record.
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId,
          status: "pending",
          OR: [
            {
              expiresAt: null,
            },
            {
              expiresAt: {
                gt: now,
              },
            },
          ],
        },
        data: {
          status: "rejected",
          rejectedAt: now,
        },
      });

      // Another request may have already processed this approval.
      if (updated.count !== 1) {
        return null;
      }

      await tx.auditLog.create({
        data: {
          orgId,
          userId: user.id,
          action: "AI_APPROVAL_REJECTED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId,
            agentName: agent?.name ?? null,
            actionType: approval.actionType,
            description: approval.description,
            rejectedAt: now.toISOString(),
            executionStarted: false,
          },
        },
      });

      return {
        id: approval.id,
        status: "rejected",
        rejectedAt: now,
        actionType: approval.actionType,
        description: approval.description,
      };
    });

    if (!result) {
      const latest = await prisma.aiApproval.findFirst({
        where: {
          id: approval.id,
          orgId,
        },
        select: {
          status: true,
        },
      });

      return jsonError(
        "This approval was changed by another request or is no longer eligible for rejection.",
        409,
        {
          status: latest?.status ?? "unknown",
        },
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Approval request rejected successfully. No action was executed.",
      approval: result,
      agent,
      execution: {
        executed: false,
        message:
          "The rejected action cannot be executed.",
      },
    });
  } catch (error) {
    console.error(
      "POST /api/admin/ai-sales/approvals/[id]/reject error:",
      error,
    );

    return jsonError(
      "Unable to reject this approval request.",
      500,
    );
  }
}
