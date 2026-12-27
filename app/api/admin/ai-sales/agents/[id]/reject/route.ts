import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";
import { Prisma } from "@prisma/client";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type JsonObject = { [key: string]: Prisma.JsonValue };

function isPlainObject(value: Prisma.JsonValue): value is JsonObject {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function getPayloadAgentId(payload: Prisma.JsonValue): string | null {
  if (!isPlainObject(payload)) return null;

  if (typeof payload.agentId === "string") {
    return payload.agentId;
  }

  if (isPlainObject(payload.agent) && typeof payload.agent.id === "string") {
    return payload.agent.id;
  }

  return null;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected server error.";
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const session = await auth();

    if (!session?.user?.id || !session.user.orgId) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    const role = String(session.user.role ?? "").toLowerCase();

    if (role !== "super_admin" && role !== "owner") {
      return NextResponse.json(
        { error: "You do not have permission to reject AI approvals." },
        { status: 403 }
      );
    }

    const { id: agentId } = await context.params;

    if (!agentId) {
      return NextResponse.json(
        { error: "Agent ID is required." },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const approvalId =
      body && typeof body.approvalId === "string"
        ? body.approvalId.trim()
        : "";

    if (!approvalId) {
      return NextResponse.json(
        { error: "approvalId is required." },
        { status: 400 }
      );
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: session.user.orgId,
      },
      select: {
        id: true,
        orgId: true,
        userId: true,
        actionType: true,
        description: true,
        payload: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!approval) {
      return NextResponse.json(
        { error: "Approval request not found." },
        { status: 404 }
      );
    }

    const payloadAgentId = getPayloadAgentId(approval.payload);

    if (payloadAgentId !== agentId) {
      return NextResponse.json(
        {
          error:
            "This approval is not associated with the requested AI agent.",
        },
        { status: 403 }
      );
    }

    if (approval.status !== "pending") {
      return NextResponse.json(
        {
          error: `This approval is already ${approval.status}.`,
          status: approval.status,
        },
        { status: 409 }
      );
    }

    const now = new Date();

    if (approval.expiresAt && approval.expiresAt <= now) {
      await prisma.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: session.user.orgId,
          status: "pending",
        },
        data: {
          status: "expired",
        },
      });

      return NextResponse.json(
        { error: "This approval has expired.", status: "expired" },
        { status: 410 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: session.user.orgId,
          status: "pending",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: {
          status: "rejected",
          rejectedAt: now,
        },
      });

      if (updated.count !== 1) {
        return { updated: false };
      }

      await tx.auditLog.create({
        data: {
          orgId: session.user.orgId,
          userId: session.user.id,
          action: "AI_APPROVAL_REJECTED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId,
            actionType: approval.actionType,
            description: approval.description,
            approvalOwnerId: approval.userId,
          },
        },
      });

      return { updated: true };
    });

    if (!result.updated) {
      return NextResponse.json(
        {
          error:
            "The approval was changed by another request or has expired. Refresh and try again.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Approval rejected. No action was executed.",
      approval: {
        id: approval.id,
        status: "rejected",
        rejectedAt: now.toISOString(),
      },
    });
  } catch (error) {
    console.error("[AI_SALES_AGENT_APPROVAL_REJECT]", error);

    return NextResponse.json(
      {
        error: "Failed to reject approval.",
        details:
          process.env.NODE_ENV === "development"
            ? getErrorMessage(error)
            : undefined,
      },
      { status: 500 }
    );
  }
}
