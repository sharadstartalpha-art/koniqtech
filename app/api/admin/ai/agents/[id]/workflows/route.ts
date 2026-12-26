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

const workflowSelect = {
  id: true,
  orgId: true,
  agentId: true,
  name: true,
  description: true,
  triggerEvent: true,
  status: true,
  requiresApproval: true,
  config: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AiWorkflowSelect;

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

async function getAgentId(context: RouteContext) {
  const params = await context.params;
  return typeof params?.id === "string" ? params.id.trim() : "";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeText(
  value: unknown,
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (!normalized) return undefined;
  return normalized.slice(0, maxLength);
}

function normalizeConfig(
  value: unknown,
): Prisma.InputJsonObject | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) return undefined;

  try {
    const serialized = JSON.stringify(value);
    if (!serialized || serialized.length > 12_000) return undefined;
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

/**
 * GET /api/admin/ai/agents/[id]/workflows
 *
 * Lists workflow definitions assigned to the selected agent.
 * Optional filters:
 *   ?status=draft|active|inactive
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) return errorResponse("Agent ID is required.", 400);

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

    if (!agent) return errorResponse("AI agent not found.", 404);

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const allowedStatuses = ["draft", "active", "inactive"] as const;

    if (
      statusParam &&
      !(allowedStatuses as readonly string[]).includes(statusParam)
    ) {
      return errorResponse(
        "status must be draft, active, or inactive.",
        400,
      );
    }

    const workflows = await prisma.aiWorkflow.findMany({
      where: {
        orgId: admin.orgId,
        agentId,
        ...(statusParam
          ? { status: statusParam as (typeof allowedStatuses)[number] }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      select: workflowSelect,
    });

    return NextResponse.json({
      success: true,
      agent,
      workflows,
      count: workflows.length,
      executionEnabled: false,
      note:
        "Workflow records are definitions only. Activation and execution require a separate trusted workflow runtime.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_WORKFLOWS_GET]", error);
    return errorResponse("Unable to load agent workflows.", 500);
  }
}

/**
 * POST /api/admin/ai/agents/[id]/workflows
 *
 * Creates a workflow definition in draft status.
 *
 * Body:
 * {
 *   "name": "Qualify new inbound lead",
 *   "description": "Optional description",
 *   "triggerEvent": "lead.created",
 *   "config": { ... } // optional JSON object
 * }
 *
 * The client cannot activate a workflow or remove its approval requirement.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) return errorResponse("Agent ID is required.", 400);

    const agent = await prisma.aiAgent.findFirst({
      where: { id: agentId, orgId: admin.orgId },
      select: { id: true, status: true },
    });

    if (!agent) return errorResponse("AI agent not found.", 404);

    if (agent.status === "inactive") {
      return errorResponse(
        "A workflow cannot be created for an inactive agent.",
        409,
        "AI_AGENT_INACTIVE",
      );
    }

    let body: Record<string, unknown>;

    try {
      const parsed: unknown = await request.json();
      if (!isPlainObject(parsed)) {
        return errorResponse("Request body must be a JSON object.", 400);
      }
      body = parsed;
    } catch {
      return errorResponse("Invalid JSON request body.", 400);
    }

    const name = normalizeText(body.name, 120);
    if (!name) return errorResponse("name is required.", 400);

    const triggerEvent = normalizeText(body.triggerEvent, 160);
    if (!triggerEvent) {
      return errorResponse("triggerEvent is required.", 400);
    }

    const description =
      body.description === undefined
        ? undefined
        : normalizeText(body.description, 1_000);

    if (body.description !== undefined && !description) {
      return errorResponse(
        "description must be a non-empty string when provided.",
        400,
      );
    }

    if (body.status !== undefined && body.status !== "draft") {
      return errorResponse(
        "New workflows must be created in draft status.",
        400,
        "AI_WORKFLOW_SAFE_MODE",
      );
    }

    if (
      body.requiresApproval !== undefined &&
      body.requiresApproval !== true
    ) {
      return errorResponse(
        "requiresApproval must remain true for new workflows.",
        400,
        "AI_WORKFLOW_APPROVAL_REQUIRED",
      );
    }

    const config = normalizeConfig(body.config);
    if (body.config !== undefined && config === undefined) {
      return errorResponse(
        "config must be a JSON object no larger than 12 KB.",
        400,
      );
    }

    const workflow = await prisma.aiWorkflow.create({
      data: {
        orgId: admin.orgId,
        agentId,
        name,
        description,
        triggerEvent,
        status: "draft",
        requiresApproval: true,
        config:
          config ??
          ({
            executionEnabled: false,
            activationRequiresApproval: true,
            createdFrom: "admin_ai_agent_workflows",
            safetyMode: "draft_only",
          } satisfies Prisma.InputJsonObject),
        createdById: admin.userId,
      },
      select: workflowSelect,
    });

    return NextResponse.json(
      {
        success: true,
        workflow,
        executionEnabled: false,
        note:
          "Workflow created as a draft. It is not active and cannot execute yet.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_WORKFLOWS_POST]", error);
    return errorResponse("Unable to create the workflow.", 500);
  }
}
