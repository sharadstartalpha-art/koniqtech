import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_000;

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

const WORKFLOW_STATUSES = ["draft", "active", "inactive"] as const;
type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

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
  return id && id.length <= 191 ? id : "";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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
  if (!isPlainObject(value)) return undefined;

  try {
    const serialized = JSON.stringify(value);
    if (
      !serialized ||
      new TextEncoder().encode(serialized).byteLength > 12_000
    ) {
      return undefined;
    }
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

async function readJsonBody(
  request: Request,
): Promise<
  | { success: true; body: Record<string, unknown> }
  | { success: false; response: NextResponse }
> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return {
      success: false,
      response: errorResponse("Request body is too large.", 413, "BODY_TOO_LARGE"),
    };
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return {
      success: false,
      response: errorResponse("Request body is too large.", 413, "BODY_TOO_LARGE"),
    };
  }

  let parsed: unknown;
  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) : null;
  } catch {
    return {
      success: false,
      response: errorResponse("Invalid JSON request body.", 400),
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      success: false,
      response: errorResponse("Request body must be a JSON object.", 400),
    };
  }

  return { success: true, body: parsed };
}

/**
 * GET /api/admin/ai-sales/agents/[id]/workflows
 *
 * Lists workflow definitions assigned to the selected agent.
 * Optional filter: ?status=draft|active|inactive
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return errorResponse("A valid agent ID is required.", 400, "INVALID_AGENT_ID");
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
      return errorResponse("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");

    if (
      statusParam !== null &&
      !(WORKFLOW_STATUSES as readonly string[]).includes(statusParam)
    ) {
      return errorResponse("status must be draft, active, or inactive.", 400);
    }

    const status = statusParam as WorkflowStatus | null;

    const workflows = await prisma.aiWorkflow.findMany({
      where: {
        orgId: admin.orgId,
        agentId: agent.id,
        ...(status ? { status } : {}),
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
    console.error("[ADMIN_AI_SALES_AGENT_WORKFLOWS_GET]", error);
    return errorResponse("Unable to load agent workflows.", 500);
  }
}

/**
 * POST /api/admin/ai-sales/agents/[id]/workflows
 *
 * Creates a workflow definition in draft status. This endpoint cannot
 * activate a workflow or disable its approval requirement.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return errorResponse("A valid agent ID is required.", 400, "INVALID_AGENT_ID");
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.success) return parsedBody.response;

    const body = parsedBody.body;
    const allowedKeys = new Set([
      "name",
      "description",
      "triggerEvent",
      "config",
      "status",
      "requiresApproval",
    ]);
    const unsupportedKeys = Object.keys(body).filter(
      (key) => !allowedKeys.has(key),
    );

    if (unsupportedKeys.length > 0) {
      return errorResponse(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const name = normalizeText(body.name, 120);
    if (!name) return errorResponse("name is required.", 400);

    const triggerEvent = normalizeText(body.triggerEvent, 160);
    if (!triggerEvent) {
      return errorResponse("triggerEvent is required.", 400);
    }

    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(triggerEvent)) {
      return errorResponse(
        "triggerEvent contains unsupported characters.",
        400,
      );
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

    const config =
      body.config === undefined ? undefined : normalizeConfig(body.config);

    if (body.config !== undefined && config === undefined) {
      return errorResponse(
        "config must be a plain JSON object no larger than 12 KB.",
        400,
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const agent = await tx.aiAgent.findFirst({
        where: {
          id: agentId,
          orgId: admin.orgId,
        },
        select: {
          id: true,
          name: true,
          status: true,
        },
      });

      if (!agent) return { error: "agent_not_found" as const };

      if (agent.status === "inactive") {
        return { error: "agent_inactive" as const };
      }

      const workflow = await tx.aiWorkflow.create({
        data: {
          orgId: admin.orgId,
          agentId: agent.id,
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

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.workflow_created",
          entity: "AiWorkflow",
          entityId: workflow.id,
          metadata: {
            agentId: agent.id,
            agentName: agent.name,
            workflowName: workflow.name,
            triggerEvent: workflow.triggerEvent,
            status: "draft",
            requiresApproval: true,
            executionEnabled: false,
          },
        },
      });

      return { error: null, workflow };
    });

    if (result.error === "agent_not_found") {
      return errorResponse("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (result.error === "agent_inactive") {
      return errorResponse(
        "A workflow cannot be created for an inactive agent.",
        409,
        "AI_AGENT_INACTIVE",
      );
    }

    return NextResponse.json(
      {
        success: true,
        workflow: result.workflow,
        executionEnabled: false,
        note:
          "Workflow created as a draft. It is not active and cannot execute yet.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_WORKFLOWS_POST]", error);
    return errorResponse("Unable to create the workflow.", 500);
  }
}
