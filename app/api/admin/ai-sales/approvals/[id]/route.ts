
import { NextRequest, NextResponse } from "next/server";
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

function getPayloadAgentId(payload: unknown): string | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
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
    typeof data.agent === "object" &&
    data.agent !== null &&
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

async function authorizeSuperAdmin() {
  const session = await auth();
  const sessionUser = session?.user as SessionUser | undefined;

  const userId =
    typeof sessionUser?.id === "string"
      ? sessionUser.id.trim()
      : "";

  if (!userId) {
    return {
      response: jsonError(
        "Authentication required.",
        401,
        "UNAUTHORIZED",
      ),
    } as const;
  }

  if (
    String(sessionUser?.role ?? "").trim().toLowerCase() !==
    "super_admin"
  ) {
    return {
      response: jsonError(
        "Platform Super Admin access is required.",
        403,
        "FORBIDDEN",
      ),
    } as const;
  }

  const platformOrganization =
    await prisma.organization.findUnique({
      where: {
        slug: "platform",
      },
      select: {
        id: true,
      },
    });

  if (!platformOrganization) {
    return {
      response: jsonError(
        "Platform organization could not be found.",
        403,
        "PLATFORM_NOT_FOUND",
      ),
    } as const;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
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
    } as const;
  }

  return {
    userId: user.id,
    organizationId: platformOrganization.id,
  } as const;
}

/**
 * GET /api/admin/ai-sales/approvals/[id]
 *
 * Retrieves one AI Sales Workforce approval request.
 * This endpoint is read-only.
 */
export async function GET(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const admin = await authorizeSuperAdmin();

    if ("response" in admin) {
      return admin.response;
    }

    const params = await context.params;

    const approvalId =
      typeof params?.id === "string"
        ? params.id.trim()
        : "";

    if (!approvalId || approvalId.length > 191) {
      return jsonError(
        "A valid approval ID is required.",
        400,
        "INVALID_APPROVAL_ID",
      );
    }

    const workspace = await prisma.salesAIWorkspace.findUnique({
      where: {
        organizationId: admin.organizationId,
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

    const approval = await prisma.salesAIApproval.findFirst({
      where: {
        id: approvalId,
        workspaceId: workspace.id,
      },
      select: {
        id: true,
        workspaceId: true,
        taskId: true,
        requestedById: true,
        decidedById: true,
        actionType: true,
        description: true,
        payload: true,
        status: true,
        decisionNote: true,
        expiresAt: true,
        decidedAt: true,
        createdAt: true,
        updatedAt: true,

        requestedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },

        decidedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },

        task: {
          select: {
            id: true,
            title: true,
            taskType: true,
            status: true,
          },
        },
      },
    });

    if (!approval) {
      return jsonError(
        "Approval request not found.",
        404,
        "APPROVAL_NOT_FOUND",
      );
    }

    const agentId = getPayloadAgentId(approval.payload);

    let agent = null;

    if (agentId) {
      agent = await prisma.salesAIAgent.findFirst({
        where: {
          id: agentId,
          workspaceId: workspace.id,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          agentType: true,
          status: true,
        },
      });
    }

    const isExpired =
      approval.status === "pending" &&
      approval.expiresAt !== null &&
      approval.expiresAt.getTime() <= Date.now();

    const effectiveStatus = isExpired
      ? "expired"
      : approval.status;

    return NextResponse.json({
      success: true,
      workspace,
      approval: {
        ...approval,
        status: effectiveStatus,
        agentId,
        agent,
      },
      access: {
        readOnly: true,
        canApprove: false,
        canReject: false,
        canExecute: false,
      },
    });
  } catch (error) {
    console.error(
      "[AI_SALES_APPROVAL_DETAIL_GET]",
      error,
    );

    return jsonError(
      "Unable to retrieve this AI Sales approval request.",
      500,
      "APPROVAL_DETAIL_FAILED",
    );
  }
}
