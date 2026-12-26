import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
    workflowId: string;
  }>;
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
    workflowId:
      typeof params?.workflowId === "string"
        ? params.workflowId.trim()
        : "",
  };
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

function isWorkflowStatus(value: unknown): value is WorkflowStatus {
  return (
    typeof value === "string" &&
    (WORKFLOW_STATUSES as readonly string[]).includes(value)
  );
}

function normalizeConfig(
  value: unknown,
): Prisma.InputJsonObject | undefined {
  if (!isPlainObject(value)) return undefined;

  try {
    const serialized = JSON.stringify(value);
    if (!serialized || serialized.length > 12_000) return undefined;

    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch {
    return undefined;
  }
}

async function findOwnedWorkflow(
  orgId: string,
  agentId: string,
  workflowId: string,
) {
  return prisma.aiWorkflow.findFirst({
    where: {
      id: workflowId,
      orgId,
      agentId,
    },
    select: workflowSelect,
  });
}

/**
 * GET /api/admin/ai/agents/[id]/workflows/[workflowId]
 * Retrieve one workflow scoped to the selected agent and organization.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, workflowId } = await getRouteIds(context);

    if (!agentId || !workflowId) {
      return errorResponse("Agent ID and workflow ID are required.", 400);
    }

    const workflow = await findOwnedWorkflow(
      admin.orgId,
      agentId,
      workflowId,
    );

    if (!workflow) {
      return errorResponse("AI workflow not found.", 404);
    }

    return NextResponse.json({
      success: true,
      workflow,
      runtimeExecutionEnabled: false,
      note:
        "This endpoint manages workflow definitions. It does not run workflow actions.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_WORKFLOW_GET]", error);
    return errorResponse("Unable to load the workflow.", 500);
  }
}

/**
 * PATCH /api/admin/ai/agents/[id]/workflows/[workflowId]
 *
 * Editable fields:
 *   name, description, triggerEvent, config
 *
 * Status:
 *   draft -> inactive: allowed
 *   inactive -> draft: allowed
 *   draft/inactive -> active: requires { status: "active", approved: true }
 *   active -> inactive: allowed
 *   active -> draft: blocked; deactivate it first
 *
 * Activation is an administrative workflow-definition state only.
 * Runtime execution remains disabled until a separate trusted runtime exists.
 * requiresApproval is permanently enforced as true by this endpoint.
 */
export async function PATCH(
  request: Request,
  context: RouteContext,
) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, workflowId } = await getRouteIds(context);

    if (!agentId || !workflowId) {
      return errorResponse("Agent ID and workflow ID are required.", 400);
    }

    const existing = await findOwnedWorkflow(
      admin.orgId,
      agentId,
      workflowId,
    );

    if (!existing) {
      return errorResponse("AI workflow not found.", 404);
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

    const data: Prisma.AiWorkflowUpdateInput = {};
    const errors: string[] = [];

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name = normalizeText(body.name, 120);

      if (!name) {
        errors.push("name must be a non-empty string.");
      } else {
        data.name = name;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "description")) {
      if (body.description === null) {
        data.description = null;
      } else {
        const description = normalizeText(body.description, 1_000);

        if (!description) {
          errors.push(
            "description must be a non-empty string or null.",
          );
        } else {
          data.description = description;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "triggerEvent")) {
      const triggerEvent = normalizeText(body.triggerEvent, 160);

      if (!triggerEvent) {
        errors.push("triggerEvent must be a non-empty string.");
      } else {
        data.triggerEvent = triggerEvent;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "config")) {
      if (body.config === null) {
        data.config = Prisma.DbNull;
      } else {
        const config = normalizeConfig(body.config);

        if (!config) {
          errors.push(
            "config must be a JSON object no larger than 12 KB, or null.",
          );
        } else {
          data.config = config;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "requiresApproval")) {
      if (body.requiresApproval !== true) {
        errors.push(
          "requiresApproval must remain true for every AI workflow.",
        );
      } else {
        data.requiresApproval = true;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "status")) {
      if (!isWorkflowStatus(body.status)) {
        errors.push("status must be draft, active, or inactive.");
      } else {
        const requestedStatus = body.status;

        if (requestedStatus === "active") {
          if (body.approved !== true) {
            errors.push(
              'Activating a workflow requires explicit approval: include "approved": true.',
            );
          } else if (
            existing.status !== "draft" &&
            existing.status !== "inactive" &&
            existing.status !== "active"
          ) {
            errors.push("This workflow cannot be activated from its current state.");
          } else {
            data.status = "active";
            data.requiresApproval = true;
          }
        } else if (requestedStatus === "inactive") {
          data.status = "inactive";
          data.requiresApproval = true;
        } else if (requestedStatus === "draft") {
          if (existing.status === "active") {
            errors.push(
              "Deactivate an active workflow before returning it to draft.",
            );
          } else {
            data.status = "draft";
            data.requiresApproval = true;
          }
        }
      }
    }

    // Do not allow client-supplied execution flags or approval bypasses.
    if (body.executionEnabled === true || body.canAct === true) {
      errors.push(
        "Workflow runtime execution cannot be enabled through this endpoint.",
      );
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or unsupported workflow update.",
          details: errors,
        },
        { status: 400 },
      );
    }

    if (Object.keys(data).length === 0) {
      return errorResponse("No supported fields were provided.", 400);
    }

    // Keep the record scoped during the write as well as during the read.
    const updated = await prisma.aiWorkflow.updateMany({
      where: {
        id: workflowId,
        orgId: admin.orgId,
        agentId,
      },
      data,
    });

    if (updated.count !== 1) {
      return errorResponse(
        "Workflow was not found or could not be updated.",
        404,
      );
    }

    const workflow = await prisma.aiWorkflow.findFirst({
      where: {
        id: workflowId,
        orgId: admin.orgId,
        agentId,
      },
      select: workflowSelect,
    });

    if (!workflow) {
      return errorResponse("Workflow not found after update.", 404);
    }

    return NextResponse.json({
      success: true,
      workflow,
      runtimeExecutionEnabled: false,
      note:
        workflow.status === "active"
          ? "Workflow definition is active, but runtime execution remains disabled. Approval is still required for actions."
          : "Workflow updated. Runtime execution remains disabled.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_WORKFLOW_PATCH]", error);
    return errorResponse("Unable to update the workflow.", 500);
  }
}

/**
 * DELETE is intentionally not implemented.
 * Use status: "inactive" to preserve the workflow definition and its history.
 */
