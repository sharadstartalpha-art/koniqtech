
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SessionUser = {
  id?: string | null;
  orgId?: string | null;
  role?: string | null;
  status?: string | null;
  accountType?: string | null;
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

function jsonError(
  error: string,
  status: number,
  code?: string
) {
  return NextResponse.json(
    {
      success: false,
      error,
      ...(code ? { code } : {}),
    },
    { status }
  );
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

async function authorizeSuperAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  const userId =
    typeof user?.id === "string" ? user.id.trim() : "";

  const orgId =
    typeof user?.orgId === "string" ? user.orgId.trim() : "";

  const role =
    typeof user?.role === "string"
      ? user.role.trim().toLowerCase()
      : "";

  const status =
    typeof user?.status === "string"
      ? user.status.trim().toLowerCase()
      : "";

  const accountType =
    typeof user?.accountType === "string"
      ? user.accountType.trim().toLowerCase()
      : "";

  if (!userId) {
    return {
      response: jsonError("Unauthorized.", 401, "UNAUTHORIZED"),
    } as const;
  }

  // Only the internal platform Super Admin can access
  // the AI Sales Workforce approval inbox.
  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: jsonError(
        "Super Admin access is required.",
        403,
        "FORBIDDEN"
      ),
    } as const;
  }

  if (status !== "active") {
    return {
      response: jsonError(
        "Your user account is not active.",
        403,
        "ACCOUNT_INACTIVE"
      ),
    } as const;
  }

  if (!orgId) {
    return {
      response: jsonError(
        "Organization context is required.",
        403,
        "MISSING_ORGANIZATION"
      ),
    } as const;
  }

  return {
    userId,
    orgId,
  } as const;
}

/**
 * GET /api/admin/ai-sales/approvals/[id]
 *
 * Retrieves one approval request belonging to the
 * authenticated Super Admin's organization.
 *
 * This endpoint is read-only.
 * It does not approve, reject, or execute actions.
 */
export async function GET(
  _request: NextRequest,
  context: RouteContext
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
        "INVALID_APPROVAL_ID"
      );
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: admin.orgId,
      },
    });

    if (!approval) {
      return jsonError(
        "Approval request not found.",
        404,
        "APPROVAL_NOT_FOUND"
      );
    }

    const agentId = getPayloadAgentId(approval.payload);

    let agent = null;

    if (agentId) {
      agent = await prisma.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          description: true,
        },
      });
    }

    const now = new Date();

    const isExpired =
      approval.status === "pending" &&
      approval.expiresAt !== null &&
      approval.expiresAt.getTime() <= now.getTime();

    const effectiveStatus = isExpired
      ? "expired"
      : approval.status;

    return NextResponse.json({
      success: true,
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
      "GET /api/admin/ai-sales/approvals/[id] error:",
      error
    );

    return jsonError(
      "Unable to retrieve this approval request.",
      500,
      "APPROVAL_DETAIL_FAILED"
    );
  }
}
