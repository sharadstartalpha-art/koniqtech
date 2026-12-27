
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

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
  code?: string,
) {
  return NextResponse.json(
    {
      success: false,
      error,
      ...(code ? { code } : {}),
    },
    { status },
  );
}

async function authorizeSuperAdmin(): Promise<
  | { admin: { userId: string; organizationId: string } }
  | { response: NextResponse }
> {
  const session = await auth();
  const sessionUser = session?.user as SessionUser | undefined;

  const userId =
    typeof sessionUser?.id === "string"
      ? sessionUser.id.trim()
      : "";

  if (!userId) {
    return {
      response: jsonError("Authentication required.", 401, "UNAUTHORIZED"),
    };
  }

  if (
    String(sessionUser?.role ?? "").trim().toLowerCase() !==
    "super_admin"
  ) {
    return {
      response: jsonError(
        "Internal Super Admin access is required.",
        403,
        "FORBIDDEN",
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
      response: jsonError(
        "Platform organization could not be found.",
        403,
        "PLATFORM_NOT_FOUND",
      ),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      orgId: true,
      role: true,
      status: true,
    },
  });

  if (
    !user ||
    String(user.role).trim().toLowerCase() !== "super_admin" ||
    user.status !== "active" ||
    user.orgId !== platformOrganization.id
  ) {
    return {
      response: jsonError(
        "Active platform Super Admin access is required.",
        403,
        "PLATFORM_ACCESS_DENIED",
      ),
    };
  }

  return {
    admin: {
      userId: user.id,
      organizationId: platformOrganization.id,
    },
  };
}

/**
 * POST /api/admin/ai-sales/workforce/[id]/activate
 *
 * Creates a pending human approval request.
 * Does not activate the agent directly.
 */
export async function POST(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const authorization = await authorizeSuperAdmin();

    if ("response" in authorization) {
      return authorization.response;
    }

    const { id } = await params;

    if (!id || id.length > 100) {
      return jsonError(
        "Invalid agent ID.",
        400,
        "INVALID_AGENT_ID",
      );
    }

    const workspace = await prisma.salesAIWorkspace.findUnique({
      where: {
        organizationId: authorization.admin.organizationId,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!workspace) {
      return jsonError(
        "AI Sales Workforce workspace was not found.",
        404,
        "WORKSPACE_NOT_FOUND",
      );
    }

    const agent = await prisma.salesAIAgent.findFirst({
      where: {
        id,
        workspaceId: workspace.id,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        agentType: true,
        status: true,
        emailAddress: true,
        dailyTaskLimit: true,
        requiresApproval: true,
        capabilities: true,
      },
    });

    if (!agent) {
      return jsonError(
        "AI agent was not found in this workspace.",
        404,
        "AGENT_NOT_FOUND",
      );
    }

    if (agent.status !== "draft") {
      return jsonError(
        "Only draft agents can request activation.",
        409,
        "AGENT_NOT_DRAFT",
      );
    }

    if (!agent.requiresApproval) {
      return jsonError(
        "Human approval must remain enabled for agent activation.",
        403,
        "APPROVAL_REQUIRED",
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingApprovals =
        await tx.salesAIApproval.findMany({
          where: {
            workspaceId: workspace.id,
            actionType: "agent.activate",
            status: "pending",
          },
          select: {
            id: true,
            payload: true,
          },
        });

      const duplicate = existingApprovals.find((approval) => {
        const payload = approval.payload;

        return (
          typeof payload === "object" &&
          payload !== null &&
          !Array.isArray(payload) &&
          "agentId" in payload &&
          payload.agentId === agent.id
        );
      });

      if (duplicate) {
        return {
          duplicate: true as const,
          approvalId: duplicate.id,
        };
      }

      const approval = await tx.salesAIApproval.create({
        data: {
          workspaceId: workspace.id,
          requestedById: authorization.admin.userId,
          actionType: "agent.activate",
          description:
            `Approve activation of ${agent.name} (${agent.agentType}). ` +
            `The agent will have a daily task limit of ${agent.dailyTaskLimit}.`,
          payload: {
            agentId: agent.id,
            agentName: agent.name,
            agentSlug: agent.slug,
            agentType: agent.agentType,
            emailAddress: agent.emailAddress,
            dailyTaskLimit: agent.dailyTaskLimit,
            capabilities: agent.capabilities,
          },
          status: "pending",
          expiresAt: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000,
          ),
        },
        select: {
          id: true,
          actionType: true,
          description: true,
          status: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      await tx.salesAIAuditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: authorization.admin.userId,
          actorType: "super_admin",
          agentId: agent.id,
          action: "agent.activation_requested",
          resourceType: "SalesAIApproval",
          resourceId: approval.id,
          details: {
            agentId: agent.id,
            agentName: agent.name,
            approvalId: approval.id,
          },
        },
      });

      return {
        duplicate: false as const,
        approval,
      };
    });

    if (result.duplicate) {
      return NextResponse.json(
        {
          success: true,
          alreadyPending: true,
          approvalId: result.approvalId,
          message:
            "An activation request for this agent is already awaiting approval.",
        },
      );
    }

    return NextResponse.json(
      {
        success: true,
        message:
          "Agent activation request submitted for Super Admin approval.",
        approval: result.approval,
        agent: {
          id: agent.id,
          name: agent.name,
          status: agent.status,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[AI_SALES_AGENT_ACTIVATION_REQUEST]", error);

    return jsonError(
      "Unable to submit the agent activation request.",
      500,
      "ACTIVATION_REQUEST_FAILED",
    );
  }
}
