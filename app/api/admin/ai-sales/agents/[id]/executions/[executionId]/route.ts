import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
    executionId: string;
  }>;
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
  locationId: true,
  userId: true,
  agentId: true,
  conversationId: true,
  workflowId: true,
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

  if (role !== "super_admin" || accountType === "partner") {
    return {
      response: errorResponse("Super Admin access is required.", 403),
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

async function getRouteIds(context: RouteContext) {
  const params = await context.params;

  return {
    agentId: typeof params?.id === "string" ? params.id.trim() : "",
    executionId:
      typeof params?.executionId === "string"
        ? params.executionId.trim()
        : "",
  };
}

/**
 * GET /api/admin/ai-sales/agents/[id]/executions/[executionId]
 *
 * Returns metadata for one execution belonging to the selected agent
 * and organization. Raw input/output payloads are deliberately excluded
 * because they may contain prompts, customer details or private records.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, executionId } = await getRouteIds(context);

    if (!agentId || !executionId) {
      return errorResponse(
        "Agent ID and execution ID are required.",
        400,
      );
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
      return errorResponse("AI agent not found.", 404);
    }

    const execution = await prisma.aiExecution.findFirst({
      where: {
        id: executionId,
        orgId: admin.orgId,
        agentId,
      },
      select: executionSelect,
    });

    if (!execution) {
      return errorResponse("AI execution not found.", 404);
    }

    return NextResponse.json({
      success: true,
      agent,
      execution: {
        ...execution,
        estimatedCost: execution.estimatedCost?.toString() ?? null,
      },
      payloadsAvailable: false,
      note:
        "Execution input/output payloads are not exposed by this endpoint. Use a separately authorized, audited diagnostic workflow if payload inspection becomes necessary.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_EXECUTION_GET]", error);
    return errorResponse("Unable to load the execution details.", 500);
  }
}

/**
 * PATCH is intentionally not provided.
 *
 * Execution history is an operational audit record. This endpoint does not
 * permit changing status, token counts, costs, errors, or timestamps.
 */
