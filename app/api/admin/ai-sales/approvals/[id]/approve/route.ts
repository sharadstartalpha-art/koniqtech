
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
  role?: string | null;
};

function jsonError(
  error: string,
  status: number,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    { success: false, error, ...extra },
    { status },
  );
}

async function authorizeSuperAdmin() {
  const session = await auth();
  const sessionUser = session?.user as
    | SessionUser
    | undefined;

  const userId =
    typeof sessionUser?.id === "string"
      ? sessionUser.id.trim()
      : "";

  if (!userId) {
    return {
      user: null,
      response: jsonError("Authentication required.", 401),
    };
  }

  if (
    String(sessionUser?.role ?? "").trim().toLowerCase() !==
    "super_admin"
  ) {
    return {
      user: null,
      response: jsonError(
        "Only the Super Admin can approve AI actions.",
        403,
      ),
    };
  }

  const platformOrganization =
    await prisma.organization.findUnique({
      where: { slug: "platform" },
      select: { id: true },
    });

  if (!platformOrganization) {
    return {
      user: null,
      response: jsonError(
        "Platform organization could not be found.",
        403,
      ),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      orgId: true,
      role: true,
      status: true,
    },
  });

  if (
    !dbUser ||
    String(dbUser.role).trim().toLowerCase() !==
      "super_admin" ||
    dbUser.status !== "active" ||
    dbUser.orgId !== platformOrganization.id
  ) {
    return {
      user: null,
      response: jsonError(
        "Active platform Super Admin access is required.",
        403,
      ),
    };
  }

  return {
    user: {
      id: dbUser.id,
      organizationId: platformOrganization.id,
    },
    response: null,
  };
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
    data.agentId.trim()
  ) {
    return data.agentId.trim();
  }

  if (
    data.agent &&
    typeof data.agent === "object" &&
    !Array.isArray(data.agent)
  ) {
    const agent = data.agent as Record<string, unknown>;

    if (
      typeof agent.id === "string" &&
      agent.id.trim()
    ) {
      return agent.id.trim();
    }
  }

  return null;
}

export async function POST(
  _request: Request,
  context: RouteContext,
) {
  try {
    const authorization = await authorizeSuperAdmin();

    if (authorization.response || !authorization.user) {
      return authorization.response;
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

    const workspace =
      await prisma.salesAIWorkspace.findUnique({
        where: {
          organizationId:
            authorization.user.organizationId,
        },
        select: { id: true },
      });

    if (!workspace) {
      return jsonError(
        "AI Sales Workforce workspace was not found.",
        404,
      );
    }

    const approval =
      await prisma.salesAIApproval.findFirst({
        where: {
          id: approvalId,
          workspaceId: workspace.id,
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
        { status: approval.status },
      );
    }

    const now = new Date();

    if (
      approval.expiresAt &&
      approval.expiresAt.getTime() <= now.getTime()
    ) {
      await prisma.$transaction(async (tx) => {
        const expired =
          await tx.salesAIApproval.updateMany({
            where: {
              id: approval.id,
              workspaceId: workspace.id,
              status: "pending",
              expiresAt: { lte: now },
            },
            data: {
              status: "expired",
            },
          });

        if (expired.count === 1) {
          await tx.salesAIAuditLog.create({
            data: {
              workspaceId: workspace.id,
              actorUserId: authorization.user!.id,
              actorType: "super_admin",
              action: "approval.expired",
              resourceType: "SalesAIApproval",
              resourceId: approval.id,
              details: {
                actionType: approval.actionType,
                reason: "Approval expired before decision.",
              },
            },
          });
        }
      });

      return jsonError(
        "This approval request has expired.",
        410,
        { status: "expired" },
      );
    }

    const agentId = getPayloadAgentId(approval.payload);

    let agent: {
      id: string;
      name: string;
      status: string;
    } | null = null;

    if (agentId) {
      const foundAgent =
        await prisma.salesAIAgent.findFirst({
          where: {
            id: agentId,
            workspaceId: workspace.id,
          },
          select: {
            id: true,
            name: true,
            status: true,
            requiresApproval: true,
          },
        });

      if (!foundAgent) {
        return jsonError(
          "The associated AI agent could not be found.",
          409,
        );
      }

      if (!foundAgent.requiresApproval) {
        return jsonError(
          "The associated agent is not configured for approval-controlled actions.",
          409,
        );
      }

      agent = {
        id: foundAgent.id,
        name: foundAgent.name,
        status: foundAgent.status,
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated =
        await tx.salesAIApproval.updateMany({
          where: {
            id: approval.id,
            workspaceId: workspace.id,
            status: "pending",
            OR: [
              { expiresAt: null },
              { expiresAt: { gt: now } },
            ],
          },
          data: {
            status: "approved",
            decidedById: authorization.user!.id,
            decidedAt: now,
            decisionNote: "Approved by Super Admin.",
          },
        });

      // Prevent concurrent duplicate approval.
      if (updated.count !== 1) {
        return null;
      }

      await tx.salesAIAuditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: authorization.user!.id,
          actorType: "super_admin",
          agentId,
          action: "approval.approved",
          resourceType: "SalesAIApproval",
          resourceId: approval.id,
          details: {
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
        decidedAt: now,
        actionType: approval.actionType,
        description: approval.description,
      };
    });

    if (!result) {
      const latest =
        await prisma.salesAIApproval.findFirst({
          where: {
            id: approval.id,
            workspaceId: workspace.id,
          },
          select: { status: true },
        });

      return jsonError(
        "This approval was changed by another request or is no longer eligible for approval.",
        409,
        { status: latest?.status ?? "unknown" },
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Approval recorded successfully. The approved action has not been executed.",
      approval: result,
      agent,
      execution: {
        executed: false,
        message:
          "Execution requires a separate policy-controlled workflow.",
      },
    });
  } catch (error) {
    console.error(
      "[AI_SALES_APPROVAL_APPROVE]",
      error,
    );

    return jsonError(
      "Unable to approve this request.",
      500,
    );
  }
}
