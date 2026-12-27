import { NextResponse } from "next/server";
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

function jsonError(error: string, status: number, code?: string) {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status },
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
  if (role !== "super_admin" || accountType === "partner") {
    return {
      response: jsonError("Super Admin access is required.", 403),
    } as const;
  }
  if (status !== "active") {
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

/**
 * GET /api/admin/ai-sales/agents/[id]/audit
 *
 * Returns a unified, read-only timeline from the existing AuditLog,
 * AiExecution, and AiToolCall tables. This route does not create or modify
 * audit records.
 *
 * Query parameters:
 *   page=1
 *   limit=25 (maximum 100)
 *   type=all|changes|executions|tool_calls
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const params = await context.params;
    const agentId = typeof params?.id === "string" ? params.id.trim() : "";

    if (!agentId) {
      return jsonError("Agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const agent = await prisma.aiAgent.findFirst({
      where: {
        id: agentId,
        orgId: admin.orgId,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const url = new URL(request.url);
    const pageValue = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
    const limitValue = Number.parseInt(
      url.searchParams.get("limit") ?? "25",
      10,
    );
    const type = (url.searchParams.get("type") ?? "all").toLowerCase();

    if (!["all", "changes", "executions", "tool_calls"].includes(type)) {
      return jsonError(
        "type must be all, changes, executions, or tool_calls.",
        400,
      );
    }

    const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
    const limit =
      Number.isFinite(limitValue) && limitValue > 0
        ? Math.min(limitValue, 100)
        : 25;
    const skip = (page - 1) * limit;

    const includeChanges = type === "all" || type === "changes";
    const includeExecutions = type === "all" || type === "executions";
    const includeToolCalls = type === "all" || type === "tool_calls";

    // Fetch the requested page from each source, then merge chronologically.
    // The combined result is capped to `limit` after sorting.
    const [changes, executions, toolCalls, changeCount, executionCount, toolCallCount] =
      await Promise.all([
        includeChanges
          ? prisma.auditLog.findMany({
              where: {
                orgId: admin.orgId,
                entity: "AiAgent",
                entityId: agentId,
              },
              orderBy: { createdAt: "desc" },
              take: limit,
              skip,
              select: {
                id: true,
                userId: true,
                action: true,
                entity: true,
                entityId: true,
                metadata: true,
                createdAt: true,
              },
            })
          : Promise.resolve([]),
        includeExecutions
          ? prisma.aiExecution.findMany({
              where: {
                orgId: admin.orgId,
                agentId,
              },
              orderBy: { createdAt: "desc" },
              take: limit,
              skip,
              select: {
                id: true,
                userId: true,
                feature: true,
                status: true,
                model: true,
                inputTokens: true,
                outputTokens: true,
                totalTokens: true,
                estimatedCost: true,
                error: true,
                startedAt: true,
                completedAt: true,
                createdAt: true,
              },
            })
          : Promise.resolve([]),
        includeToolCalls
          ? prisma.aiToolCall.findMany({
              where: {
                orgId: admin.orgId,
                agentId,
              },
              orderBy: { createdAt: "desc" },
              take: limit,
              skip,
              select: {
                id: true,
                userId: true,
                toolName: true,
                toolType: true,
                status: true,
                error: true,
                startedAt: true,
                completedAt: true,
                createdAt: true,
              },
            })
          : Promise.resolve([]),
        includeChanges
          ? prisma.auditLog.count({
              where: {
                orgId: admin.orgId,
                entity: "AiAgent",
                entityId: agentId,
              },
            })
          : Promise.resolve(0),
        includeExecutions
          ? prisma.aiExecution.count({
              where: {
                orgId: admin.orgId,
                agentId,
              },
            })
          : Promise.resolve(0),
        includeToolCalls
          ? prisma.aiToolCall.count({
              where: {
                orgId: admin.orgId,
                agentId,
              },
            })
          : Promise.resolve(0),
      ]);

    const timeline = [
      ...changes.map((item) => ({
        id: `audit:${item.id}`,
        type: "change" as const,
        action: item.action,
        actorUserId: item.userId,
        metadata: item.metadata,
        createdAt: item.createdAt,
      })),
      ...executions.map((item) => ({
        id: `execution:${item.id}`,
        type: "execution" as const,
        action: item.feature,
        actorUserId: item.userId,
        status: item.status,
        model: item.model,
        usage: {
          inputTokens: item.inputTokens,
          outputTokens: item.outputTokens,
          totalTokens: item.totalTokens,
          estimatedCost: item.estimatedCost?.toString() ?? null,
        },
        error: item.error,
        startedAt: item.startedAt,
        completedAt: item.completedAt,
        createdAt: item.createdAt,
      })),
      ...toolCalls.map((item) => ({
        id: `tool_call:${item.id}`,
        type: "tool_call" as const,
        action: item.toolName,
        actorUserId: item.userId,
        toolType: item.toolType,
        status: item.status,
        error: item.error,
        startedAt: item.startedAt,
        completedAt: item.completedAt,
        createdAt: item.createdAt,
      })),
    ].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    const items = timeline.slice(0, limit);
    const total = changeCount + executionCount + toolCallCount;

    return NextResponse.json({
      success: true,
      agent,
      audit: {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
          hasNextPage: page * limit < total,
          hasPreviousPage: page > 1,
        },
        counts: {
          changes: changeCount,
          executions: executionCount,
          toolCalls: toolCallCount,
          total,
        },
        sources: [
          "AuditLog",
          "AiExecution",
          "AiToolCall",
        ],
        note:
          "This timeline shows records currently stored in these tables. Configuration changes made before AuditLog recording was added will not appear as change events.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_AUDIT_GET]", error);
    return jsonError("Unable to load the AI agent audit history.", 500);
  }
}
