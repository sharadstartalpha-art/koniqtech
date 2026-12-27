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

const executionSelect = {
  id: true,
  orgId: true,
  agentId: true,
  workflowId: true,
  conversationId: true,
  userId: true,
  feature: true,
  status: true,
  model: true,
  inputTokens: true,
  outputTokens: true,
  totalTokens: true,
  estimatedCost: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
} satisfies Prisma.AiExecutionSelect;

function errorResponse(error: string, status: number, code?: string) {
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
    return { response: errorResponse("Unauthorized.", 401) } as const;
  }

  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: errorResponse("Internal Super Admin access is required.", 403),
    } as const;
  }

  if (status !== "active") {
    return {
      response: errorResponse("Your account is not active.", 403),
    } as const;
  }

  if (!orgId) {
    return {
      response: errorResponse("Organization context is required.", 403),
    } as const;
  }

  return { userId, orgId } as const;
}

async function getAgentId(context: RouteContext) {
  const params = await context.params;
  const id = typeof params?.id === "string" ? params.id.trim() : "";
  return id.length > 0 && id.length <= 191 ? id : "";
}

function parsePositiveInteger(
  value: string | null,
  fallback: number,
  maximum: number,
): number | null {
  if (value === null || value.trim() === "") return fallback;
  if (!/^\d+$/.test(value.trim())) return null;

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;

  return Math.min(parsed, maximum);
}

/**
 * Accepts strict YYYY-MM-DD dates and returns UTC boundaries.
 * Using UTC avoids server-local timezone differences in date filtering.
 */
function parseDateBoundary(
  value: string | null,
  endOfDay = false,
): Date | null | undefined {
  if (value === null || value.trim() === "") return undefined;

  const normalized = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;

  const [year, month, day] = normalized.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

/**
 * GET /api/admin/ai-sales/agents/[id]/executions
 *
 * Lists execution history for one agent, restricted to the internal Super
 * Admin's organization. Input/output payloads are never returned.
 *
 * Query parameters:
 *   page=1
 *   limit=25 (maximum 100)
 *   status=<stored execution status>
 *   feature=lead_qualification
 *   from=2026-12-01
 *   to=2026-12-31
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return errorResponse("A valid agent ID is required.", 400);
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
        model: true,
      },
    });

    if (!agent) {
      return errorResponse("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const { searchParams } = new URL(request.url);

    const page = parsePositiveInteger(searchParams.get("page"), 1, 1_000_000);
    const limit = parsePositiveInteger(searchParams.get("limit"), 25, 100);

    if (page === null) {
      return errorResponse("page must be a positive integer.", 400);
    }

    if (limit === null) {
      return errorResponse("limit must be a positive integer.", 400);
    }

    const status = searchParams.get("status")?.trim() || "";
    const feature = searchParams.get("feature")?.trim() || "";
    const fromParam = searchParams.get("from")?.trim() || "";
    const toParam = searchParams.get("to")?.trim() || "";

    if (status.length > 60) {
      return errorResponse("status filter is too long.", 400);
    }

    if (feature.length > 120) {
      return errorResponse("feature filter is too long.", 400);
    }

    const from = parseDateBoundary(fromParam || null);
    const to = parseDateBoundary(toParam || null, true);

    if (from === null) {
      return errorResponse("from must be a valid date in YYYY-MM-DD format.", 400);
    }

    if (to === null) {
      return errorResponse("to must be a valid date in YYYY-MM-DD format.", 400);
    }

    if (from && to && from.getTime() > to.getTime()) {
      return errorResponse("'from' cannot be later than 'to'.", 400);
    }

    const startedAt: Prisma.DateTimeFilter = {};
    if (from) startedAt.gte = from;
    if (to) startedAt.lte = to;

    const where: Prisma.AiExecutionWhereInput = {
      orgId: admin.orgId,
      agentId,
      ...(status ? { status } : {}),
      ...(feature ? { feature } : {}),
      ...(from || to ? { startedAt } : {}),
    };

    const skip = (page - 1) * limit;

    const [executions, total, groupedStatuses, totals] = await Promise.all([
      prisma.aiExecution.findMany({
        where,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        skip,
        take: limit,
        select: executionSelect,
      }),
      prisma.aiExecution.count({ where }),
      prisma.aiExecution.groupBy({
        by: ["status"],
        where: {
          orgId: admin.orgId,
          agentId,
        },
        _count: { _all: true },
      }),
      prisma.aiExecution.aggregate({
        where: {
          orgId: admin.orgId,
          agentId,
        },
        _sum: {
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
          estimatedCost: true,
        },
        _count: { _all: true },
      }),
    ]);

    const safeExecutions = executions.map((execution) => ({
      ...execution,
      estimatedCost: execution.estimatedCost?.toString() ?? null,
    }));

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return NextResponse.json({
      success: true,
      agent,
      executions: safeExecutions,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPreviousPage: page > 1,
        hasNextPage: page < totalPages,
      },
      summary: {
        totalExecutions: totals._count._all,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
        totalTokens: totals._sum.totalTokens ?? 0,
        estimatedCost: totals._sum.estimatedCost?.toString() ?? "0",
        byStatus: groupedStatuses.map((item) => ({
          status: item.status,
          count: item._count._all,
        })),
      },
      filters: {
        status: status || null,
        feature: feature || null,
        from: fromParam || null,
        to: toParam || null,
      },
      note:
        "Execution input/output payloads are omitted to protect customer and operational data.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_EXECUTIONS_GET]", error);
    return errorResponse("Unable to load agent execution history.", 500);
  }
}
