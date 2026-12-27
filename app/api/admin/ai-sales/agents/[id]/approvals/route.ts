import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type SessionUser = {
  id?: string | null;
  orgId?: string | null;
  role?: string | null;
  status?: string | null;
  accountType?: string | null;
};

type JsonObject = Record<string, unknown>;

const APPROVAL_STATUSES = ["pending", "approved", "rejected", "expired"] as const;
type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

function jsonError(error: string, status: number, code?: string) {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status }
  );
}

function isPlainObject(value: unknown): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

async function getAdminContext() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  const userId = typeof user?.id === "string" ? user.id.trim() : "";
  const orgId = typeof user?.orgId === "string" ? user.orgId.trim() : "";
  const role =
    typeof user?.role === "string" ? user.role.trim().toLowerCase() : "";
  const status =
    typeof user?.status === "string" ? user.status.trim().toLowerCase() : "";
  const accountType =
    typeof user?.accountType === "string"
      ? user.accountType.trim().toLowerCase()
      : "";

  if (!userId) {
    return { response: jsonError("Unauthorized.", 401) } as const;
  }

  if (
    (role !== "super_admin" && role !== "owner") ||
    accountType === "partner"
  ) {
    return {
      response: jsonError("Super Admin or Owner access is required.", 403),
    } as const;
  }

  if (status && status !== "active") {
    return {
      response: jsonError("Your account is not active.", 403),
    } as const;
  }

  if (!orgId) {
    return {
      response: jsonError("Organization context is required.", 403),
    } as const;
  }

  return { userId, orgId } as const;
}

async function getAgentId(context: RouteContext) {
  const params = await context.params;
  return typeof params?.id === "string" ? params.id.trim() : "";
}

function parseStatus(value: string | null): ApprovalStatus | "all" | null {
  if (!value || value === "all") return "all";
  return APPROVAL_STATUSES.includes(value as ApprovalStatus)
    ? (value as ApprovalStatus)
    : null;
}

/**
 * GET /api/admin/ai-sales/agents/[id]/approvals
 *
 * Lists approval requests belonging to the selected agent.
 * The agent relationship is stored in the AiApproval JSON payload because
 * AiApproval does not have a dedicated agentId column.
 *
 * Query parameters:
 *   status=pending|approved|rejected|expired|all
 *   page=1
 *   limit=20 (maximum 100)
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("Agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const agent = await prisma.aiAgent.findFirst({
      where: { id: agentId, orgId: admin.orgId },
      select: { id: true, name: true, status: true },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const url = new URL(request.url);
    const requestedStatus = parseStatus(url.searchParams.get("status"));

    if (requestedStatus === null) {
      return jsonError(
        "Invalid status filter. Use pending, approved, rejected, expired, or all.",
        400,
        "INVALID_STATUS"
      );
    }

    const pageRaw = Number(url.searchParams.get("page") ?? "1");
    const limitRaw = Number(url.searchParams.get("limit") ?? "20");

    const page = Number.isFinite(pageRaw)
      ? Math.max(1, Math.floor(pageRaw))
      : 1;
    const limit = Number.isFinite(limitRaw)
      ? Math.min(100, Math.max(1, Math.floor(limitRaw)))
      : 20;

    const where: Prisma.AiApprovalWhereInput = {
      orgId: admin.orgId,
      payload: {
        path: ["agentId"],
        equals: agent.id,
      },
      ...(requestedStatus !== "all" ? { status: requestedStatus } : {}),
    };

    const [approvals, total, grouped] = await prisma.$transaction([
      prisma.aiApproval.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          orgId: true,
          locationId: true,
          conversationId: true,
          userId: true,
          actionType: true,
          description: true,
          payload: true,
          status: true,
          approvedAt: true,
          rejectedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
      prisma.aiApproval.count({ where }),
      prisma.aiApproval.groupBy({
        by: ["status"],
        where: {
          orgId: admin.orgId,
          payload: {
            path: ["agentId"],
            equals: agent.id,
          },
        },
        
        orderBy: {
          status: "asc",
        },
        _count: { _all: true },
      }),
    ]);

    const counts: Record<ApprovalStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      expired: 0,
    };

    for (const item of grouped) {
      if (APPROVAL_STATUSES.includes(item.status as ApprovalStatus)) {
       counts[item.status as ApprovalStatus] =
          typeof item._count === "object" && item._count !== null
            ? (item._count._all ?? 0)
            : 0;
      }
    }

    return NextResponse.json({
      success: true,
      agent,
      approvals: approvals.map((approval) => ({
        ...approval,
        agentId: agent.id,
      })),
      counts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_APPROVALS_GET]", error);
    return jsonError("Unable to load this agent's approval requests.", 500);
  }
}

/**
 * POST /api/admin/ai-sales/agents/[id]/approvals
 *
 * Creates a pending approval request for an agent.
 *
 * Body:
 * {
 *   "actionType": "SEND_EMAIL",
 *   "description": "Send the proposed email to the prospect.",
 *   "payload": { "recipient": "...", "subject": "...", "body": "..." },
 *   "conversationId": "optional",
 *   "expiresInMinutes": 30
 * }
 *
 * The route always injects the verified agentId into payload. It never
 * executes the proposed action.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("Agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const agent = await prisma.aiAgent.findFirst({
      where: { id: agentId, orgId: admin.orgId },
      select: {
        id: true,
        name: true,
        status: true,
        requiresApproval: true,
        canAct: true,
      },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (agent.status !== "active") {
      return jsonError(
        "Only active AI agents can create approval requests.",
        409,
        "AGENT_NOT_ACTIVE"
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("Request body must contain valid JSON.", 400);
    }

    if (!isPlainObject(body)) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const allowedKeys = new Set([
      "actionType",
      "description",
      "payload",
      "conversationId",
      "expiresInMinutes",
    ]);
    const unsupportedKeys = Object.keys(body).filter(
      (key) => !allowedKeys.has(key)
    );

    if (unsupportedKeys.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS"
      );
    }

    const actionType =
      typeof body.actionType === "string" ? body.actionType.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";

    if (!actionType || actionType.length > 120) {
      return jsonError(
        "actionType is required and must be 120 characters or fewer.",
        400,
        "INVALID_ACTION_TYPE"
      );
    }

    if (!description || description.length > 5000) {
      return jsonError(
        "description is required and must be 5,000 characters or fewer.",
        400,
        "INVALID_DESCRIPTION"
      );
    }

    if (!isPlainObject(body.payload)) {
      return jsonError("payload must be a JSON object.", 400, "INVALID_PAYLOAD");
    }

    const conversationId =
      typeof body.conversationId === "string" && body.conversationId.trim()
        ? body.conversationId.trim()
        : null;

    if (
      body.conversationId !== undefined &&
      body.conversationId !== null &&
      typeof body.conversationId !== "string"
    ) {
      return jsonError("conversationId must be a string or null.", 400);
    }

    if (conversationId) {
      const conversation = await prisma.aiConversation.findFirst({
        where: {
          id: conversationId,
          orgId: admin.orgId,
        },
        select: { id: true },
      });

      if (!conversation) {
        return jsonError(
          "The specified conversation was not found in this organization.",
          404,
          "CONVERSATION_NOT_FOUND"
        );
      }
    }

    let expiresInMinutes = 30;
    if (body.expiresInMinutes !== undefined) {
      if (
        typeof body.expiresInMinutes !== "number" ||
        !Number.isInteger(body.expiresInMinutes) ||
        body.expiresInMinutes < 1 ||
        body.expiresInMinutes > 10080
      ) {
        return jsonError(
          "expiresInMinutes must be an integer between 1 and 10080.",
          400,
          "INVALID_EXPIRY"
        );
      }
      expiresInMinutes = body.expiresInMinutes;
    }

    const payload: Prisma.InputJsonObject = {
      ...(body.payload as Prisma.InputJsonObject),
      agentId: agent.id,
    };

    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInMinutes * 60_000);

    const result = await prisma.$transaction(async (tx) => {
      const approval = await tx.aiApproval.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          conversationId: conversationId ?? undefined,
          actionType,
          description,
          payload,
          status: "pending",
          expiresAt,
        },
        select: {
          id: true,
          orgId: true,
          locationId: true,
          conversationId: true,
          userId: true,
          actionType: true,
          description: true,
          payload: true,
          status: true,
          approvedAt: true,
          rejectedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "AI_APPROVAL_CREATED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId: agent.id,
            agentName: agent.name,
            actionType,
            description,
            expiresAt: expiresAt.toISOString(),
            executionStarted: false,
          },
        },
      });

      return approval;
    });

    return NextResponse.json(
      {
        success: true,
        executed: false,
        requiresApproval: true,
        approval: {
          ...result,
          agentId: agent.id,
        },
        message:
          "Approval request created. The proposed action has not been executed.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_APPROVALS_POST]", error);
    return jsonError("Unable to create the approval request.", 500);
  }
}
