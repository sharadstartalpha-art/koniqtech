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
};

/**
 * GET /api/admin/ai/approvals/[approvalId]/audit
 *
 * Returns the audit history for one approval request in the current
 * organization. This endpoint is read-only.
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
        {
          success: false,
          error: "You do not have permission to view AI approval audit history.",
        },
        { status: 403 }
      );
    }

    if (user.status && user.status.toLowerCase() !== "active") {
      return NextResponse.json(
        { success: false, error: "Your user account is not active." },
        { status: 403 }
      );
    }

    const { approvalId } = await context.params;

    if (!approvalId) {
      return NextResponse.json(
        { success: false, error: "Approval ID is required." },
        { status: 400 }
      );
    }

    // Confirm the approval belongs to this organization before returning
    // any audit records. This prevents cross-organization ID probing.
    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: user.orgId,
      },
      select: {
        id: true,
        orgId: true,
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
      return NextResponse.json(
        { success: false, error: "Approval request not found." },
        { status: 404 }
      );
    }

    const searchParams = _request.nextUrl.searchParams;
    const rawLimit = Number(searchParams.get("limit") || "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
      : 50;

    const rawOffset = Number(searchParams.get("offset") || "0");
    const offset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.floor(rawOffset))
      : 0;

    const [audit, total] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          orgId: user.orgId,
          entity: "AiApproval",
          entityId: approval.id,
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: offset,
        take: limit,
        select: {
          id: true,
          userId: true,
          action: true,
          entity: true,
          entityId: true,
          metadata: true,
          createdAt: true,
        },
      }),
      prisma.auditLog.count({
        where: {
          orgId: user.orgId,
          entity: "AiApproval",
          entityId: approval.id,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      approval,
      audit,
      pagination: {
        limit,
        offset,
        total,
        hasMore: offset + audit.length < total,
      },
      readOnly: true,
    });
  } catch (error) {
    console.error(
      "GET /api/admin/ai/approvals/[approvalId]/audit error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to load the approval audit history.",
      },
      { status: 500 }
    );
  }
}
