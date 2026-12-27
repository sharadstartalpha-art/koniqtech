import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

type SessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

const APPROVAL_STATUSES = ["pending", "approved", "rejected", "expired"] as const;
type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

function isApprovalStatus(value: string): value is ApprovalStatus {
  return APPROVAL_STATUSES.includes(value as ApprovalStatus);
}

function getObjectAgentId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const object = value as Record<string, unknown>;

  if (typeof object.agentId === "string" && object.agentId.trim()) {
    return object.agentId.trim();
  }

  if (
    object.agent &&
    typeof object.agent === "object" &&
    !Array.isArray(object.agent)
  ) {
    const agent = object.agent as Record<string, unknown>;

    if (typeof agent.id === "string" && agent.id.trim()) {
      return agent.id.trim();
    }
  }

  return null;
}

async function authorizeAdmin() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.id) {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 }
      ),
    };
  }

  // AI approval management is restricted to internal organization accounts.
  // Partner accounts must never gain access through a forged or stale session.
  if (String(user.accountType || "").toLowerCase() !== "internal") {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "This account cannot manage AI approval requests." },
        { status: 403 }
      ),
    };
  }

  if (String(user.status || "").toLowerCase() !== "active") {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "Your user account is not active." },
        { status: 403 }
      ),
    };
  }

  const orgId = typeof user.orgId === "string" ? user.orgId.trim() : "";
  if (!orgId) {
    return {
      user: null,
      response: NextResponse.json(
        { success: false, error: "An organization account is required." },
        { status: 403 }
      ),
    };
  }

  const role = String(user.role || "").toLowerCase();

  if (role !== "super_admin" && role !== "owner") {
    return {
      user: null,
      response: NextResponse.json(
        {
          success: false,
          error: "You do not have permission to manage AI approval requests.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    user: { ...user, orgId },
    response: null,
  };
}

/**
 * GET /api/admin/ai-sales/approvals
 *
 * Lists approval requests for the current organization.
 *
 * Query parameters:
 * - status: pending | approved | rejected | expired | all
 * - page: 1-based page number
 * - limit: 1-100
 */
export async function GET(request: NextRequest) {
  try {
    const { user, response } = await authorizeAdmin();

    if (response || !user) {
      return response;
    }

    const searchParams = request.nextUrl.searchParams;
    const requestedStatus = (
      searchParams.get("status") || "all"
    ).toLowerCase();

    if (requestedStatus !== "all" && !isApprovalStatus(requestedStatus)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid status filter.",
          allowedStatuses: ["all", ...APPROVAL_STATUSES],
        },
        { status: 400 }
      );
    }

    const rawPage = Number(searchParams.get("page") || "1");
    const rawLimit = Number(searchParams.get("limit") || "20");

    const page = Number.isFinite(rawPage)
      ? Math.max(1, Math.floor(rawPage))
      : 1;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
      : 20;

    const now = new Date();
    const orgId = user.orgId;

    // Treat pending requests whose expiry has passed as expired in the inbox,
    // even if a background process has not yet persisted status = "expired".
    const effectivePendingWhere: Prisma.AiApprovalWhereInput = {
      orgId,
      status: "pending",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };

    const effectiveExpiredWhere: Prisma.AiApprovalWhereInput = {
      orgId,
      OR: [
        { status: "expired" },
        { status: "pending", expiresAt: { lte: now } },
      ],
    };

    const where: Prisma.AiApprovalWhereInput = {
      orgId,
      ...(requestedStatus === "pending"
        ? effectivePendingWhere
        : requestedStatus === "expired"
          ? effectiveExpiredWhere
          : requestedStatus !== "all"
            ? { status: requestedStatus as ApprovalStatus }
            : {}),
    };

    const [
      records,
      total,
      pendingCount,
      approvedCount,
      rejectedCount,
      expiredCount,
    ] = await Promise.all([
      prisma.aiApproval.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.aiApproval.count({ where }),
      prisma.aiApproval.count({ where: effectivePendingWhere }),
      prisma.aiApproval.count({ where: { orgId, status: "approved" } }),
      prisma.aiApproval.count({ where: { orgId, status: "rejected" } }),
      prisma.aiApproval.count({ where: effectiveExpiredWhere }),
    ]);

    const agentIds = Array.from(
      new Set(
        records
          .map((record) => getObjectAgentId(record.payload))
          .filter((id): id is string => Boolean(id))
      )
    );

    const agents = agentIds.length
      ? await prisma.aiAgent.findMany({
          where: {
            id: { in: agentIds },
            orgId: user.orgId,
          },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
          },
        })
      : [];

    const agentById = new Map(agents.map((agent) => [agent.id, agent]));

    const approvals = records.map((record) => {
      const agentId = getObjectAgentId(record.payload);
      const isExpired =
        record.status === "pending" &&
        record.expiresAt !== null &&
        record.expiresAt.getTime() <= now.getTime();

      return {
        ...record,
        status: isExpired ? "expired" : record.status,
        agentId,
        agent: agentId ? agentById.get(agentId) ?? null : null,
      };
    });

    return NextResponse.json({
      success: true,
      approvals,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
      counts: {
        all: pendingCount + approvedCount + rejectedCount + expiredCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
        expired: expiredCount,
      },
    });
  } catch (error) {
    console.error("GET /api/admin/ai-sales/approvals error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to load AI approval requests." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/ai-sales/approvals
 *
 * Creates a pending approval request. It never performs the requested action.
 *
 * Body:
 * {
 *   "actionType": "campaign.send",
 *   "description": "Send the approved campaign",
 *   "payload": { "agentId": "..." },
 *   "conversationId": "optional",
 *   "expiresInMinutes": 1440
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const { user, response } = await authorizeAdmin();

    if (response || !user) {
      return response;
    }

    const contentLength = Number(request.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > 65536) {
      return NextResponse.json(
        { success: false, error: "Request body is too large (maximum 64 KB)." },
        { status: 413 }
      );
    }

    let body: Record<string, unknown>;

    try {
      const parsed: unknown = await request.json();

      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { success: false, error: "Request body must be a JSON object." },
          { status: 400 }
        );
      }

      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const actionType =
      typeof body.actionType === "string" ? body.actionType.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";

    if (!actionType || actionType.length > 120) {
      return NextResponse.json(
        {
          success: false,
          error: "A valid actionType is required (maximum 120 characters).",
        },
        { status: 400 }
      );
    }

    if (!description || description.length > 5000) {
      return NextResponse.json(
        {
          success: false,
          error: "A valid description is required (maximum 5000 characters).",
        },
        { status: 400 }
      );
    }

    if (
      !body.payload ||
      typeof body.payload !== "object" ||
      Array.isArray(body.payload)
    ) {
      return NextResponse.json(
        { success: false, error: "Payload must be a JSON object." },
        { status: 400 }
      );
    }

    const payload = body.payload as Record<string, unknown>;

    let serializedPayload: string;
    try {
      serializedPayload = JSON.stringify(payload);
    } catch {
      return NextResponse.json(
        { success: false, error: "Payload must contain valid JSON data." },
        { status: 400 }
      );
    }

    if (
      typeof serializedPayload !== "string" ||
      serializedPayload.length > 32768
    ) {
      return NextResponse.json(
        { success: false, error: "Payload is too large (maximum 32 KB)." },
        { status: 413 }
      );
    }

    const agentId = getObjectAgentId(payload);

    let conversationId: string | null = null;

    if (body.conversationId !== undefined && body.conversationId !== null) {
      if (
        typeof body.conversationId !== "string" ||
        !body.conversationId.trim()
      ) {
        return NextResponse.json(
          { success: false, error: "conversationId must be a valid string." },
          { status: 400 }
        );
      }

      conversationId = body.conversationId.trim();

      const conversation = await prisma.aiConversation.findFirst({
        where: {
          id: conversationId,
          orgId: user.orgId,
        },
        select: { id: true },
      });

      if (!conversation) {
        return NextResponse.json(
          { success: false, error: "AI conversation not found in this organization." },
          { status: 404 }
        );
      }
    }

    let agent: { id: string; name: string } | null = null;

    if (agentId) {
      const foundAgent = await prisma.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId: user.orgId,
        },
        select: {
          id: true,
          name: true,
          status: true,
        },
      });

      if (!foundAgent) {
        return NextResponse.json(
          { success: false, error: "AI agent not found in this organization." },
          { status: 404 }
        );
      }

      if (foundAgent.status !== "active") {
        return NextResponse.json(
          { success: false, error: "The associated AI agent must be active to create an approval request." },
          { status: 409 }
        );
      }

      agent = {
        id: foundAgent.id,
        name: foundAgent.name,
      };
    }

    const rawExpiry = body.expiresInMinutes;
    let expiresAt: Date | null = null;

    if (rawExpiry !== undefined && rawExpiry !== null) {
      const expiresInMinutes = rawExpiry;

      if (
        typeof expiresInMinutes !== "number" ||
        !Number.isInteger(expiresInMinutes) ||
        expiresInMinutes < 1 ||
        expiresInMinutes > 43200
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "expiresInMinutes must be an integer between 1 and 43200.",
          },
          { status: 400 }
        );
      }

      expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);
    }

    // Normalize the payload to a JSON-compatible object and attach the
    // agent reference using the convention used by the approval endpoints.
    const normalizedPayload: Prisma.InputJsonObject = {
      ...(payload as Prisma.InputJsonObject),
      ...(agentId ? { agentId } : {}),
    };

    const created = await prisma.$transaction(async (tx) => {
      const approval = await tx.aiApproval.create({
        data: {
          orgId: user.orgId!,
          userId: user.id!,
          conversationId,
          actionType,
          description,
          payload: normalizedPayload,
          status: "pending",
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: user.orgId!,
          userId: user.id!,
          action: "AI_APPROVAL_CREATED",
          entity: "AiApproval",
          entityId: approval.id,
          metadata: {
            agentId,
            agentName: agent?.name ?? null,
            actionType,
            description,
            expiresAt: expiresAt?.toISOString() ?? null,
            executionStarted: false,
          },
        },
      });

      return approval;
    });

    return NextResponse.json(
      {
        success: true,
        message: "Approval request created and is awaiting review.",
        approval: {
          ...created,
          agentId,
          agent,
        },
        execution: {
          executed: false,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/admin/ai-sales/approvals error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to create the AI approval request." },
      { status: 500 }
    );
  }
}
