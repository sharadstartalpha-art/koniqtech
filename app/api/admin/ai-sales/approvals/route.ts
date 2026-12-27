
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SessionUser = {
  id?: string | null;
  role?: string | null;
};

type AdminContext = {
  userId: string;
  organizationId: string;
};

type Decision = "approved" | "rejected";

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

function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

async function authorizeSuperAdmin(): Promise<
  { admin: AdminContext } | { response: NextResponse }
> {
  const session = await auth();
  const sessionUser = session?.user as SessionUser | undefined;

  const userId =
    typeof sessionUser?.id === "string"
      ? sessionUser.id.trim()
      : "";

  if (!userId) {
    return {
      response: jsonError(
        "Unauthorized.",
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

  // Always resolve the official platform organization.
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

  // Verify the actual database user, not only session claims.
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

  if (!user) {
    return {
      response: jsonError(
        "Super Admin account could not be verified.",
        403,
        "USER_NOT_FOUND",
      ),
    };
  }

  if (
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
    };
  }

  return {
    admin: {
      userId: user.id,
      organizationId: platformOrganization.id,
    },
  };
}

async function getWorkspace(organizationId: string) {
  return prisma.salesAIWorkspace.findUnique({
    where: {
      organizationId,
    },
    select: {
      id: true,
      name: true,
      enabled: true,
    },
  });
}

/**
 * GET /api/admin/ai-sales/approvals
 *
 * Lists approval requests belonging exclusively to the
 * KoniqTech platform AI Sales Workforce.
 *
 * Optional query:
 * ?status=pending
 * ?status=approved
 * ?status=rejected
 * ?status=all
 */
export async function GET(request: NextRequest) {
  try {
    const authorization = await authorizeSuperAdmin();

    if ("response" in authorization) {
      return authorization.response;
    }

    const workspace = await getWorkspace(
      authorization.admin.organizationId,
    );

    if (!workspace) {
      return NextResponse.json({
        success: true,
        approvals: [],
        summary: {
          pending: 0,
          approved: 0,
          rejected: 0,
          expired: 0,
          cancelled: 0,
        },
      });
    }

    const requestedStatus =
      request.nextUrl.searchParams.get("status")?.trim().toLowerCase() ??
      "pending";

    const validStatuses = [
      "pending",
      "approved",
      "rejected",
      "expired",
      "cancelled",
    ] as const;

    if (
      requestedStatus !== "all" &&
      !validStatuses.includes(
        requestedStatus as (typeof validStatuses)[number],
      )
    ) {
      return jsonError(
        "Invalid approval status filter.",
        400,
        "INVALID_STATUS",
      );
    }

    const rawLimit = Number(
      request.nextUrl.searchParams.get("limit") ?? "50",
    );

    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
      : 50;

    const approvals = await prisma.salesAIApproval.findMany({
      where: {
        workspaceId: workspace.id,
        ...(requestedStatus !== "all"
          ? {
              status: requestedStatus as
                | "pending"
                | "approved"
                | "rejected"
                | "expired"
                | "cancelled",
            }
          : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
      take: limit,
      select: {
        id: true,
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

    const [
      pending,
      approved,
      rejected,
      expired,
      cancelled,
    ] = await Promise.all([
      prisma.salesAIApproval.count({
        where: {
          workspaceId: workspace.id,
          status: "pending",
        },
      }),
      prisma.salesAIApproval.count({
        where: {
          workspaceId: workspace.id,
          status: "approved",
        },
      }),
      prisma.salesAIApproval.count({
        where: {
          workspaceId: workspace.id,
          status: "rejected",
        },
      }),
      prisma.salesAIApproval.count({
        where: {
          workspaceId: workspace.id,
          status: "expired",
        },
      }),
      prisma.salesAIApproval.count({
        where: {
          workspaceId: workspace.id,
          status: "cancelled",
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      workspace,
      approvals,
      summary: {
        pending,
        approved,
        rejected,
        expired,
        cancelled,
      },
    });
  } catch (error) {
    console.error("[AI_SALES_APPROVALS_GET]", error);

    return jsonError(
      "Unable to load AI Sales approval requests.",
      500,
      "APPROVALS_LOAD_FAILED",
    );
  }
}

/**
 * PATCH /api/admin/ai-sales/approvals
 *
 * Reviews a pending approval.
 *
 * Agent activation is supported only when the approval
 * actionType is agent.activate and its payload contains
 * the corresponding agentId.
 *
 * Other action types cannot be approved by this endpoint
 * until their own execution handlers are implemented.
 */
export async function PATCH(request: NextRequest) {
  try {
    const authorization = await authorizeSuperAdmin();

    if ("response" in authorization) {
      return authorization.response;
    }

    const rawBody = await request.text();

    if (!rawBody.trim() || rawBody.length > 12_000) {
      return jsonError(
        "Invalid or oversized request body.",
        400,
        "INVALID_BODY",
      );
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError(
        "Invalid JSON request body.",
        400,
        "INVALID_JSON",
      );
    }

    if (!isPlainObject(body)) {
      return jsonError(
        "Invalid request body.",
        400,
        "INVALID_BODY",
      );
    }

    const approvalId =
      typeof body.approvalId === "string"
        ? body.approvalId.trim()
        : "";

    const decision =
      typeof body.decision === "string"
        ? body.decision.trim().toLowerCase()
        : "";

    const decisionNote =
      typeof body.decisionNote === "string"
        ? body.decisionNote.trim()
        : "";

    if (!approvalId || approvalId.length > 191) {
      return jsonError(
        "A valid approval ID is required.",
        400,
        "INVALID_APPROVAL_ID",
      );
    }

    if (
      decision !== "approved" &&
      decision !== "rejected"
    ) {
      return jsonError(
        "Decision must be approved or rejected.",
        400,
        "INVALID_DECISION",
      );
    }

    if (decisionNote.length > 4_000) {
      return jsonError(
        "Decision note is too long.",
        400,
        "NOTE_TOO_LONG",
      );
    }

    const workspace = await getWorkspace(
      authorization.admin.organizationId,
    );

    if (!workspace) {
      return jsonError(
        "AI Sales Workforce workspace was not found.",
        404,
        "WORKSPACE_NOT_FOUND",
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const approval = await tx.salesAIApproval.findFirst({
        where: {
          id: approvalId,
          workspaceId: workspace.id,
        },
        select: {
          id: true,
          workspaceId: true,
          actionType: true,
          description: true,
          payload: true,
          status: true,
          taskId: true,
          expiresAt: true,
        },
      });

      if (!approval) {
        return {
          error: "not_found" as const,
        };
      }

      if (approval.status !== "pending") {
        return {
          error: "already_decided" as const,
        };
      }

      if (
        approval.expiresAt &&
        approval.expiresAt.getTime() <= Date.now()
      ) {
        await tx.salesAIApproval.update({
          where: {
            id: approval.id,
          },
          data: {
            status: "expired",
          },
        });

        return {
          error: "expired" as const,
        };
      }

      let activatedAgentId: string | null = null;

      if (decision === "approved") {
        // Do not mark an action approved unless its execution
        // handler is explicitly supported here.
        if (approval.actionType !== "agent.activate") {
          return {
            error: "unsupported_action" as const,
          };
        }

        if (!isPlainObject(approval.payload)) {
          return {
            error: "invalid_payload" as const,
          };
        }

        const agentId =
          typeof approval.payload.agentId === "string"
            ? approval.payload.agentId.trim()
            : "";

        if (!agentId || agentId.length > 191) {
          return {
            error: "invalid_payload" as const,
          };
        }

        const agent = await tx.salesAIAgent.findFirst({
          where: {
            id: agentId,
            workspaceId: workspace.id,
          },
          select: {
            id: true,
            name: true,
            status: true,
          },
        });

        if (!agent) {
          return {
            error: "agent_not_found" as const,
          };
        }

        if (agent.status !== "draft") {
          return {
            error: "agent_not_draft" as const,
          };
        }

        const activation = await tx.salesAIAgent.updateMany({
          where: {
            id: agent.id,
            workspaceId: workspace.id,
            status: "draft",
          },
          data: {
            status: "active",
            requiresApproval: true,
          },
        });

        if (activation.count !== 1) {
          return {
            error: "agent_state_changed" as const,
          };
        }

        activatedAgentId = agent.id;
      }

      // Conditional update prevents two administrators or
      // duplicate requests from deciding the same approval.
      const updated = await tx.salesAIApproval.updateMany({
        where: {
          id: approval.id,
          workspaceId: workspace.id,
          status: "pending",
        },
        data: {
          status: decision,
          decidedById: authorization.admin.userId,
          decisionNote: decisionNote || null,
          decidedAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new Error("APPROVAL_ALREADY_DECIDED");
      }

      if (approval.taskId) {
        await tx.salesAITask.updateMany({
          where: {
            id: approval.taskId,
            workspaceId: workspace.id,
            status: "waiting_approval",
          },
          data: {
            status:
              decision === "approved"
                ? "queued"
                : "cancelled",
          },
        });
      }

      await tx.salesAIAuditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: authorization.admin.userId,
          actorType: "user",
          agentId: activatedAgentId,
          action:
            decision === "approved"
              ? "approval.approved"
              : "approval.rejected",
          resourceType: "SalesAIApproval",
          resourceId: approval.id,
          details: {
            actionType: approval.actionType,
            decision,
            decisionNote: decisionNote || null,
            activatedAgentId,
          },
        },
      });

      const updatedApproval =
        await tx.salesAIApproval.findUnique({
          where: {
            id: approval.id,
          },
          select: {
            id: true,
            actionType: true,
            description: true,
            status: true,
            decisionNote: true,
            decidedById: true,
            decidedAt: true,
            createdAt: true,
          },
        });

      return {
        approval: updatedApproval,
        activatedAgentId,
      };
    });

    if ("error" in result) {
      switch (result.error) {
        case "not_found":
          return jsonError(
            "Approval request not found.",
            404,
            "APPROVAL_NOT_FOUND",
          );

        case "already_decided":
          return jsonError(
            "This approval has already been reviewed.",
            409,
            "APPROVAL_ALREADY_DECIDED",
          );

        case "expired":
          return jsonError(
            "This approval request has expired.",
            409,
            "APPROVAL_EXPIRED",
          );

        case "unsupported_action":
          return jsonError(
            "This action does not yet have an approval execution handler.",
            400,
            "UNSUPPORTED_APPROVAL_ACTION",
          );

        case "invalid_payload":
          return jsonError(
            "The agent activation request has an invalid payload.",
            400,
            "INVALID_ACTIVATION_PAYLOAD",
          );

        case "agent_not_found":
          return jsonError(
            "The requested agent was not found in this workspace.",
            404,
            "AGENT_NOT_FOUND",
          );

        case "agent_not_draft":
          return jsonError(
            "Only draft agents can be activated through this approval.",
            409,
            "AGENT_NOT_DRAFT",
          );

        case "agent_state_changed":
          return jsonError(
            "The agent status changed before activation. Refresh and try again.",
            409,
            "AGENT_STATE_CHANGED",
          );
      }
    }

    return NextResponse.json({
      success: true,
      message:
        decision === "approved"
          ? "Approval completed successfully."
          : "Approval request rejected successfully.",
      approval: result.approval,
      activatedAgentId: result.activatedAgentId,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "APPROVAL_ALREADY_DECIDED"
    ) {
      return jsonError(
        "This approval has already been reviewed.",
        409,
        "APPROVAL_ALREADY_DECIDED",
      );
    }

    console.error("[AI_SALES_APPROVALS_PATCH]", error);

    return jsonError(
      "Unable to process this approval decision.",
      500,
      "APPROVAL_DECISION_FAILED",
    );
  }
}
