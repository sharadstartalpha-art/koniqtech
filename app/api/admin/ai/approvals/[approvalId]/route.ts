import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ approvalId: string }>;
};

type SessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json(
    { success: false, error: message, code },
    { status },
  );
}

function normalize(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function getAgentId(payload: unknown): string | null {
  if (!isPlainObject(payload)) return null;

  if (
    typeof payload.agentId === "string" &&
    payload.agentId.trim() &&
    payload.agentId.trim().length <= 191
  ) {
    return payload.agentId.trim();
  }

  if (
    isPlainObject(payload.agent) &&
    typeof payload.agent.id === "string" &&
    payload.agent.id.trim() &&
    payload.agent.id.trim().length <= 191
  ) {
    return payload.agent.id.trim();
  }

  return null;
}

function effectiveStatus(approval: {
  status: string;
  expiresAt: Date | null;
}) {
  if (
    approval.status === "pending" &&
    approval.expiresAt &&
    approval.expiresAt.getTime() <= Date.now()
  ) {
    return "expired";
  }

  return approval.status;
}

async function authorizeAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.id || !user.id.trim()) {
    return {
      user: null,
      response: errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHENTICATED",
      ),
    };
  }

  if (normalize(user.accountType) !== "internal") {
    return {
      user: null,
      response: errorResponse(
        "This account cannot access AI approval requests.",
        403,
        "FORBIDDEN_ACCOUNT",
      ),
    };
  }

  if (normalize(user.status) !== "active") {
    return {
      user: null,
      response: errorResponse(
        "Your user account is not active.",
        403,
        "INACTIVE_ACCOUNT",
      ),
    };
  }

  const orgId = typeof user.orgId === "string" ? user.orgId.trim() : "";
  if (!orgId) {
    return {
      user: null,
      response: errorResponse(
        "An organization account is required.",
        403,
        "ORGANIZATION_REQUIRED",
      ),
    };
  }

  const role = normalize(user.role);
  if (role !== "super_admin" && role !== "owner") {
    return {
      user: null,
      response: errorResponse(
        "You do not have permission to view this approval.",
        403,
        "FORBIDDEN",
      ),
    };
  }

  return {
    user: { ...user, orgId },
    response: null,
  };
}

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const { user, response } = await authorizeAdmin();

    if (response || !user) {
      return response;
    }

    const { approvalId: rawApprovalId } = await params;
    const approvalId =
      typeof rawApprovalId === "string" ? rawApprovalId.trim() : "";

    if (!approvalId || approvalId.length > 191) {
      return errorResponse(
        "A valid approval ID is required.",
        400,
        "INVALID_ID",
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
      return errorResponse("Approval not found.", 404, "NOT_FOUND");
    }

    const agentId = getAgentId(approval.payload);

    const [agent, audit] = await Promise.all([
      agentId
        ? prisma.aiAgent.findFirst({
            where: {
              id: agentId,
              orgId,
            },
            select: {
              id: true,
              name: true,
              slug: true,
              description: true,
              status: true,
              canAct: true,
              requiresApproval: true,
            },
          })
        : Promise.resolve(null),
      prisma.auditLog.findMany({
        where: {
          orgId,
          entity: "AiApproval",
          entityId: approval.id,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 50,
        select: {
          id: true,
          action: true,
          entity: true,
          entityId: true,
          metadata: true,
          createdAt: true,
          userId: true,
        },
      }),
    ]);

    const status = effectiveStatus(approval);
    const executionStatus = approval.executionStatus;

    const availableActions = {
      canApprove: status === "pending",
      canReject: status === "pending",
      canExecute:
        status === "approved" &&
        executionStatus === "not_started" &&
        Boolean(
          agent?.id &&
            agent.status === "active" &&
            agent.canAct &&
            agent.requiresApproval,
        ),
      // Failed or ambiguous executions must be reconciled, never retried
      // automatically from this detail endpoint.
      canRetry: false,
    };

    return NextResponse.json({
      success: true,
      approval: {
        ...approval,
        status,
        agentId,
      },
      agent,
      audit,
      availableActions,
    });
  } catch (error) {
    console.error("[AI_APPROVAL_DETAIL_GET]", error);

    return errorResponse(
      "Unable to load approval details.",
      500,
      "APPROVAL_DETAIL_ERROR",
    );
  }
}
