import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";
import { executeApprovedAction } from "@/shared/lib/ai/approval-executor";

// Registers only reviewed, server-side action handlers before execution.
import "@/shared/lib/ai/approval-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  // Must match the dynamic folder name: [approvalId].
  params: Promise<{ approvalId: string }>;
};

type JsonObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is JsonObject {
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

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json(
    { success: false, error: message, code },
    { status },
  );
}

export async function POST(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const session = await auth();
    const user = session?.user;

    if (!user?.id) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHENTICATED",
      );
    }

    // Partner accounts share NextAuth but do not belong to customer organizations.
    if (user.accountType !== "internal") {
      return errorResponse(
        "Only internal KoniqTech organization accounts can execute approved AI actions.",
        403,
        "INTERNAL_ACCOUNT_REQUIRED",
      );
    }

    if (String(user.status ?? "").trim().toLowerCase() !== "active") {
      return errorResponse(
        "Your account is inactive and cannot execute approved AI actions.",
        403,
        "ACCOUNT_INACTIVE",
      );
    }

    const orgId = String(user.orgId ?? "").trim();
    if (!orgId) {
      return errorResponse(
        "An organization is required to execute this action.",
        403,
        "ORGANIZATION_REQUIRED",
      );
    }

    const role = String(user.role ?? "").trim().toLowerCase();
    if (role !== "super_admin" && role !== "owner") {
      return errorResponse(
        "You do not have permission to execute approved AI actions.",
        403,
        "FORBIDDEN",
      );
    }

    const { approvalId: rawApprovalId } = await params;
    const approvalId = String(rawApprovalId ?? "").trim();
    if (!approvalId || approvalId.length > 191) {
      return errorResponse("A valid approval ID is required.", 400, "INVALID_ID");
    }

    const approval = await prisma.aiApproval.findFirst({
      where: {
        id: approvalId,
        orgId: orgId,
      },
    });

    if (!approval) {
      return errorResponse("Approval not found.", 404, "NOT_FOUND");
    }

    if (approval.status !== "approved") {
      return errorResponse(
        `This approval cannot execute because its status is "${approval.status}".`,
        409,
        "APPROVAL_NOT_APPROVED",
      );
    }

    if (approval.expiresAt && approval.expiresAt.getTime() <= Date.now()) {
      return errorResponse("This approval has expired.", 410, "APPROVAL_EXPIRED");
    }

    if (approval.executionStatus === "succeeded") {
      return NextResponse.json({
        success: true,
        alreadyExecuted: true,
        executionStatus: approval.executionStatus,
        result: approval.executionResult,
        message: "This approved action has already been executed.",
      });
    }

    if (approval.executionStatus === "running") {
      return errorResponse(
        "This approval is already being executed. Do not retry it while execution is in progress.",
        409,
        "EXECUTION_IN_PROGRESS",
      );
    }

    if (approval.executionStatus === "failed") {
      return errorResponse(
        "This approval has a recorded failed execution attempt. Create a new approval before retrying the action.",
        409,
        "EXECUTION_FAILED_REQUIRES_NEW_APPROVAL",
      );
    }

    const settings = await prisma.organizationSettings.findUnique({
      where: { orgId: orgId },
      select: {
        aiEnabled: true,
        aiCanAct: true,
        aiRequireApproval: true,
      },
    });

    if (!settings?.aiEnabled) {
      return errorResponse(
        "AI features are disabled for this organization.",
        403,
        "AI_DISABLED",
      );
    }

    if (!settings.aiCanAct) {
      return errorResponse(
        "AI actions are disabled for this organization. Enable AI actions in organization settings first.",
        403,
        "AI_ACTIONS_DISABLED",
      );
    }

    if (!settings.aiRequireApproval) {
      return errorResponse(
        "The organization approval policy is inconsistent. Keep approval-required enabled for approved-action execution.",
        409,
        "APPROVAL_POLICY_MISMATCH",
      );
    }

    const payload = approval.payload;
    if (!isPlainObject(payload)) {
      return errorResponse(
        "The approval payload must be a JSON object.",
        422,
        "INVALID_PAYLOAD",
      );
    }

    const agentId = getAgentId(payload);
    if (!agentId) {
      return errorResponse(
        "This approval is not linked to an AI agent. It cannot be executed through the agent action endpoint.",
        422,
        "AGENT_REQUIRED",
      );
    }

    const agent = await prisma.aiAgent.findFirst({
      where: {
        id: agentId,
        orgId: orgId,
      },
      select: {
        id: true,
        name: true,
        status: true,
        canAct: true,
        requiresApproval: true,
      },
    });

    if (!agent) {
      return errorResponse(
        "The linked AI agent was not found in this organization.",
        404,
        "AGENT_NOT_FOUND",
      );
    }

    if (agent.status !== "active") {
      return errorResponse("The linked AI agent is not active.", 409, "AGENT_INACTIVE");
    }

    if (!agent.canAct) {
      return errorResponse(
        "The linked AI agent does not have permission to perform actions.",
        403,
        "AGENT_ACTIONS_DISABLED",
      );
    }

    if (!agent.requiresApproval) {
      return errorResponse(
        "The linked agent is not configured to require approval. This approval cannot be used to bypass the agent's configured policy.",
        409,
        "AGENT_APPROVAL_POLICY_MISMATCH",
      );
    }

    // If the approval is location-scoped, verify that location is still active
    // and still belongs to this organization before claiming execution.
    if (approval.locationId) {
      const location = await prisma.organizationLocation.findFirst({
        where: {
          id: approval.locationId,
          orgId: orgId,
          active: true,
        },
        select: { id: true },
      });

      if (!location) {
        return errorResponse(
          "The approval's location is inactive or no longer belongs to this organization.",
          409,
          "INVALID_APPROVAL_LOCATION",
        );
      }
    }

    const attemptId = randomUUID();
    const startedAt = new Date();

    // Atomic compare-and-set: only one request can claim not_started -> running.
    // A stale running attempt is not automatically retried because its handler
    // may already have performed a side effect before the process stopped.
    const claim = await prisma.aiApproval.updateMany({
      where: {
        id: approval.id,
        orgId: orgId,
        status: "approved",
        executionStatus: "not_started",
        OR: [{ expiresAt: null }, { expiresAt: { gt: startedAt } }],
      },
      data: {
        executionStatus: "running",
        executionAttemptId: attemptId,
        executionStartedAt: startedAt,
        executionCompletedAt: null,
        executionError: null,
        executionResult: Prisma.DbNull,
      },
    });

    if (claim.count !== 1) {
      const latest = await prisma.aiApproval.findFirst({
        where: { id: approval.id, orgId: orgId },
        select: {
          status: true,
          executionStatus: true,
          executionResult: true,
        },
      });

      if (latest?.executionStatus === "succeeded") {
        return NextResponse.json({
          success: true,
          alreadyExecuted: true,
          executionStatus: latest.executionStatus,
          result: latest.executionResult,
        });
      }

      if (latest?.executionStatus === "running") {
        return errorResponse(
          "Another request has already claimed this execution.",
          409,
          "EXECUTION_IN_PROGRESS",
        );
      }

      return errorResponse(
        "The approval changed before execution could be claimed. Refresh and review its current status.",
        409,
        "EXECUTION_CLAIM_CONFLICT",
      );
    }

    const outcome = await executeApprovedAction({
      context: {
        approvalId: approval.id,
        orgId: orgId,
        actorUserId: user.id,
        locationId: approval.locationId ?? null,
      },
      action: {
        actionType: approval.actionType,
        description: approval.description,
        payload,
      },
    });

    const completedAt = new Date();

    if (!outcome.ok) {
      const safeError = outcome.error.slice(0, 2_000);

      await prisma.$transaction([
        prisma.aiApproval.updateMany({
          where: {
            id: approval.id,
            orgId: orgId,
            executionStatus: "running",
            executionAttemptId: attemptId,
          },
          data: {
            executionStatus: "failed",
            executionCompletedAt: completedAt,
            executionError: safeError,
            executionResult: {
              ok: false,
              code: outcome.code,
              error: safeError,
            } as Prisma.InputJsonValue,
          },
        }),
        prisma.auditLog.create({
          data: {
            orgId: orgId,
            userId: user.id,
            action: "AI_APPROVAL_EXECUTION_FAILED",
            entity: "AiApproval",
            entityId: approval.id,
            metadata: {
              attemptId,
              agentId: agent.id,
              agentName: agent.name,
              actionType: approval.actionType,
              errorCode: outcome.code,
              error: safeError,
            } as Prisma.InputJsonValue,
          },
        }),
      ]);

      return NextResponse.json(
        {
          success: false,
          executionStatus: "failed",
          code: outcome.code,
          error: safeError,
          approvalId: approval.id,
          attemptId,
        },
        { status: outcome.code === "ACTION_NOT_ALLOWED" ? 422 : 500 },
      );
    }

    const safeResult = {
      ok: true,
      actionType: outcome.actionType,
      message: outcome.message,
      ...(outcome.data ? { data: outcome.data } : {}),
    };

    // If finalization fails after the handler succeeds, do not retry the side
    // effect automatically. Reconcile the running attempt using its attempt ID.
    const finalized = await prisma.$transaction(async (tx) => {
      const update = await tx.aiApproval.updateMany({
        where: {
          id: approval.id,
          orgId: orgId,
          executionStatus: "running",
          executionAttemptId: attemptId,
        },
        data: {
          executionStatus: "succeeded",
          executionCompletedAt: completedAt,
          executionError: null,
          executionResult: safeResult as Prisma.InputJsonValue,
        },
      });

      if (update.count !== 1) {
        throw new Error("Execution claim was lost before finalization.");
      }

      await tx.auditLog.create({
        data: {
          orgId: orgId,
          userId: user.id,
          action: "AI_APPROVAL_EXECUTED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            attemptId,
            agentId: agent.id,
            agentName: agent.name,
            actionType: approval.actionType,
            message: outcome.message,
          } as Prisma.InputJsonValue,
        },
      });

      return tx.aiApproval.findFirst({
        where: { id: approval.id, orgId: orgId },
        select: {
          id: true,
          executionStatus: true,
          executionStartedAt: true,
          executionCompletedAt: true,
          executionResult: true,
        },
      });
    });

    return NextResponse.json({
      success: true,
      approvalId: approval.id,
      attemptId,
      executionStatus: finalized?.executionStatus ?? "succeeded",
      startedAt: finalized?.executionStartedAt,
      completedAt: finalized?.executionCompletedAt,
      result: finalized?.executionResult,
    });
  } catch (error) {
    console.error("[AI_APPROVAL_EXECUTE]", error);

    return errorResponse(
      "The approved action could not be completed. Check the server logs and approval execution record before attempting any retry.",
      500,
      "EXECUTION_ROUTE_ERROR",
    );
  }
}
