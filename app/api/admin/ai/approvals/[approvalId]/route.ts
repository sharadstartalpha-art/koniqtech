import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ approvalId: string }>;
};

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json(
    { success: false, error: message, code },
    { status },
  );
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

  if (typeof payload.agentId === "string" && payload.agentId.trim()) {
    return payload.agentId.trim();
  }

  if (
    isPlainObject(payload.agent) &&
    typeof payload.agent.id === "string" &&
    payload.agent.id.trim()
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

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const session = await auth();
    const user = session?.user;

    if (!user?.id || !user.orgId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHENTICATED",
      );
    }

    const role = String(user.role ?? "").toLowerCase();
    if (role !== "super_admin" && role !== "owner") {
      return errorResponse(
        "You do not have permission to view this approval.",
        403,
        "FORBIDDEN",
      );
    }

    const { approvalId } = await params;
    if (!approvalId || typeof approvalId !== "string") {
      return errorResponse(
        "A valid approval ID is required.",
        400,
        "INVALID_ID",
      );
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: user.orgId,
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
              orgId: user.orgId,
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
          orgId: user.orgId,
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
        Boolean(agent?.id && agent.status === "active" && agent.canAct),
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
