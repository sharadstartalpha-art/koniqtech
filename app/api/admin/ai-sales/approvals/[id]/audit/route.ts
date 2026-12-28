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
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    { status },
  );
}

function normalize(value: unknown): string {
  return typeof value === "string"
    ? value.trim().toLowerCase()
    : "";
}

async function authorizeAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.id?.trim()) {
    return {
      user: null,
      response: jsonError("Authentication is required.", 401),
    };
  }

  if (normalize(user.accountType) !== "internal") {
    return {
      user: null,
      response: jsonError(
        "This account cannot access AI approval audit records.",
        403,
      ),
    };
  }

  if (normalize(user.status) !== "active") {
    return {
      user: null,
      response: jsonError("Your user account is not active.", 403),
    };
  }

  const orgId =
    typeof user.orgId === "string" ? user.orgId.trim() : "";

  if (!orgId) {
    return {
      user: null,
      response: jsonError(
        "An organization account is required.",
        403,
      ),
    };
  }

  const role = normalize(user.role);

  if (role !== "super_admin" && role !== "owner") {
    return {
      user: null,
      response: jsonError(
        "You do not have permission to view AI approval audit records.",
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
 * GET /api/admin/ai-sales/approvals/[id]/audit
 *
 * Returns the audit history for a specific AI approval request.
 * This endpoint is read-only.
 */
export async function GET(
  _request: Request,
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
      return jsonError("A valid approval ID is required.", 400);
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: user.orgId,
      },
      select: {
        id: true,
        actionType: true,
        description: true,
        status: true,
        createdAt: true,
        approvedAt: true,
        rejectedAt: true,
        expiresAt: true,
      },
    });

    if (!approval) {
      return jsonError("Approval request not found.", 404);
    }

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        orgId: user.orgId,
        entity: "AiApproval",
        entityId: approvalId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 100,
      select: {
        id: true,
        userId: true,
        action: true,
        entity: true,
        entityId: true,
        metadata: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      approval,
      audit: auditLogs,
      summary: {
        totalEvents: auditLogs.length,
        latestEventAt: auditLogs[0]?.createdAt ?? null,
      },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/ai-sales/approvals/[id]/audit error:",
      error,
    );

    return jsonError(
      "Unable to retrieve approval audit history.",
      500,
    );
  }
}