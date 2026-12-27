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

/**
 * GET /api/admin/ai/approvals/[approvalId]/audit
 *
 * Returns the audit history for one approval request in the current
 * organization. This endpoint is read-only.
 */
export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const session = await auth();
    const user = session?.user as SessionUser | undefined;

    if (!user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 }
      );
    }

    const accountType = String(user.accountType ?? "").trim().toLowerCase();
    const status = String(user.status ?? "").trim().toLowerCase();
    const role = String(user.role ?? "").trim().toLowerCase();
    const orgId = String(user.orgId ?? "").trim();

    if (accountType !== "internal") {
      return NextResponse.json(
        { success: false, error: "Internal platform access is required." },
        { status: 403 }
      );
    }

    if (status !== "active") {
      return NextResponse.json(
        { success: false, error: "Your user account is not active." },
        { status: 403 }
      );
    }

    if (!orgId) {
      return NextResponse.json(
        { success: false, error: "An organization context is required." },
        { status: 403 }
      );
    }

    if (role !== "super_admin" && role !== "owner") {
      return NextResponse.json(
        {
          success: false,
          error: "You do not have permission to view AI approval audit history.",
        },
        { status: 403 }
      );
    }

    const params = await context.params;
    const approvalId = String(params?.approvalId ?? "").trim();

    if (!approvalId || approvalId.length > 191) {
      return NextResponse.json(
        { success: false, error: "A valid approval ID is required." },
        { status: 400 }
      );
    }

    // Confirm the approval belongs to this organization before returning
    // any audit records. This prevents cross-organization ID probing.
    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId,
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

    const searchParams = request.nextUrl.searchParams;

    const rawLimit = Number(searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
      : 50;

    const rawOffset = Number(searchParams.get("offset") ?? "0");
    const offset = Number.isFinite(rawOffset)
      ? Math.min(1_000_000, Math.max(0, Math.floor(rawOffset)))
      : 0;

    const auditWhere = {
      orgId,
      entity: "AiApproval",
      entityId: approval.id,
    };

    const [audit, total] = await Promise.all([
      prisma.auditLog.findMany({
        where: auditWhere,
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
        where: auditWhere,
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
