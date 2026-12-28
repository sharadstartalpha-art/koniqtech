import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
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
  | {
      admin: {
        userId: string;
        organizationId: string;
      };
    }
  | {
      response: NextResponse;
    }
> {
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
      response: jsonError(
        "Authentication required.",
        401,
        "UNAUTHORIZED",
      ),
    };
  }

  if (
    String(sessionUser?.role ?? "")
      .trim()
      .toLowerCase() !== "super_admin"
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
    };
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
    String(user.role).trim().toLowerCase() !==
      "super_admin" ||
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
 * GET /api/admin/ai-sales/approvals/[id]/audit
 *
 * Returns the audit history for one AI Sales Workforce
 * approval request.
 *
 * This endpoint is read-only.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const authorization = await authorizeSuperAdmin();

    if ("response" in authorization) {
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
        "INVALID_APPROVAL_ID",
      );
    }

    const workspace =
      await prisma.salesAIWorkspace.findUnique({
        where: {
          organizationId:
            authorization.admin.organizationId,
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

    const approval =
      await prisma.salesAIApproval.findFirst({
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
        },
      });

    if (!approval) {
      return jsonError(
        "Approval request not found.",
        404,
        "APPROVAL_NOT_FOUND",
      );
    }

    const auditLogs =
      await prisma.salesAIAuditLog.findMany({
        where: {
          workspaceId: workspace.id,
          resourceType: "SalesAIApproval",
          resourceId: approval.id,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 100,
        select: {
          id: true,
          actorUserId: true,
          actorType: true,
          agentId: true,
          action: true,
          resourceType: true,
          resourceId: true,
          details: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,

          actor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

    return NextResponse.json({
      success: true,

      workspace,

      approval,

      // auditLogs is the canonical property used by the
      // approval audit page.
      auditLogs,

      // Keep this alias for compatibility with existing
      // consumers that may read "audit".
      audit: auditLogs,

      summary: {
        totalEvents: auditLogs.length,
        latestEventAt:
          auditLogs[0]?.createdAt ?? null,
      },
    });
  } catch (error) {
    console.error(
      "[AI_SALES_APPROVAL_AUDIT_GET]",
      error,
    );

    return jsonError(
      "Unable to retrieve approval audit history.",
      500,
      "APPROVAL_AUDIT_FAILED",
    );
  }
}