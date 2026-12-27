import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_000;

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

async function getRouteIds(context: RouteContext) {
  const params = await context.params;
  const agentId = typeof params?.id === "string" ? params.id.trim() : "";
  const workflowId =
    typeof params?.workflowId === "string" ? params.workflowId.trim() : "";

  return {
    agentId: agentId && agentId.length <= 191 ? agentId : "",
    workflowId:
      workflowId && workflowId.length <= 191 ? workflowId : "",
  };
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
 * GET /api/admin/ai-sales/agents/[id]/workflows/[workflowId]
 * Retrieves one workflow scoped to the selected agent and organization.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, workflowId } = await getRouteIds(context);
    if (!agentId || !workflowId) {
      return errorResponse(
        "Valid agent ID and workflow ID are required.",
        400,
        "INVALID_ROUTE_ID",
      );
    }

    const workflow = await findOwnedWorkflow(
      admin.orgId,
      agentId,
      workflowId,
    );

    if (!workflow) {
      return errorResponse("AI workflow not found.", 404, "WORKFLOW_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      workflow,
      runtimeExecutionEnabled: false,
      note:
        "This endpoint manages workflow definitions. It does not run workflow actions.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_WORKFLOW_GET]", error);
    return errorResponse("Unable to load the workflow.", 500);
  }
}

/**
 * PATCH /api/admin/ai-sales/agents/[id]/workflows/[workflowId]
 *
 * Editable fields: name, description, triggerEvent, config.
 * Status changes are administrative definition-state changes only.
 *
 * Activation requires an explicit { status: "active", approved: true }.
 * This does not enable runtime execution. requiresApproval is always true.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const { agentId, workflowId } = await getRouteIds(context);
    if (!agentId || !workflowId) {
      return errorResponse(
        "Valid agent ID and workflow ID are required.",
        400,
        "INVALID_ROUTE_ID",
      );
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
      "approved",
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

    const existing = await findOwnedWorkflow(
      admin.orgId,
      agentId,
      workflowId,
    );

    if (!existing) {
      return errorResponse("AI workflow not found.", 404, "WORKFLOW_NOT_FOUND");
    }

    const data: Prisma.AiWorkflowUpdateManyMutationInput = {};
    const errors: string[] = [];

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name = normalizeText(body.name, 120);
      if (!name) errors.push("name must be a non-empty string.");
      else data.name = name;
    }

    if (Object.prototype.hasOwnProperty.call(body, "description")) {
      if (body.description === null) {
        data.description = null;
      } else {
        const description = normalizeText(body.description, 1_000);
        if (!description) {
          errors.push("description must be a non-empty string or null.");
        } else {
          data.description = description;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "triggerEvent")) {
      const triggerEvent = normalizeText(body.triggerEvent, 160);
      if (!triggerEvent) {
        errors.push("triggerEvent must be a non-empty string.");
      } else if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(triggerEvent)) {
        errors.push("triggerEvent contains unsupported characters.");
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
            "config must be a plain JSON object no larger than 12 KB, or null.",
          );
        } else {
          data.config = config;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "requiresApproval")) {
      if (body.requiresApproval !== true) {
        errors.push("requiresApproval must remain true for every AI workflow.");
      } else {
        data.requiresApproval = true;
      }
    }

    let requestedStatus: WorkflowStatus | undefined;
    if (Object.prototype.hasOwnProperty.call(body, "status")) {
      if (!isWorkflowStatus(body.status)) {
        errors.push("status must be draft, active, or inactive.");
      } else {
        requestedStatus = body.status;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "approved")) {
      if (body.approved !== true) {
        errors.push("approved may only be true when explicitly confirming activation.");
      } else if (requestedStatus !== "active") {
        errors.push('approved: true is only valid with status: "active".');
      }
    }

    if (requestedStatus === "active") {
      if (body.approved !== true) {
        errors.push(
          'Activating a workflow requires explicit confirmation: include "approved": true.',
        );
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

    const result = await prisma.$transaction(async (tx) => {
      // A workflow definition may only be marked active while its parent
      // agent is active in the same organization. This is a configuration
      // safeguard; runtime execution remains disabled.
      if (requestedStatus === "active") {
        const parentAgent = await tx.aiAgent.findFirst({
          where: {
            id: agentId,
            orgId: admin.orgId,
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!parentAgent || parentAgent.status !== "active") {
          return { error: "agent_not_active" as const };
        }
      }

      const updated = await tx.aiWorkflow.updateMany({
        where: {
          id: workflowId,
          orgId: admin.orgId,
          agentId,
          status: existing.status,
          updatedAt: existing.updatedAt,
        },
        data,
      });

      if (updated.count !== 1) {
        return { error: "conflict" as const };
      }

      const workflow = await tx.aiWorkflow.findFirst({
        where: {
          id: workflowId,
          orgId: admin.orgId,
          agentId,
        },
        select: workflowSelect,
      });

      if (!workflow) return { error: "not_found" as const };

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action:
            requestedStatus === "active"
              ? "ai_agent.workflow_activated"
              : requestedStatus === "inactive"
                ? "ai_agent.workflow_deactivated"
                : "ai_agent.workflow_updated",
          entity: "AiWorkflow",
          entityId: workflow.id,
          metadata: {
            agentId,
            workflowName: workflow.name,
            previousStatus: existing.status,
            status: workflow.status,
            previousRequiresApproval: existing.requiresApproval,
            requiresApproval: true,
            runtimeExecutionEnabled: false,
            activationConfirmed: requestedStatus === "active",
            changedFields: Object.keys(data),
          },
        },
      });

      return { error: null, workflow };
    });

    if (result.error === "agent_not_active") {
      return errorResponse(
        "Activate the parent AI agent before activating this workflow.",
        409,
        "AI_AGENT_NOT_ACTIVE",
      );
    }

    if (result.error === "conflict") {
      return errorResponse(
        "The workflow changed while you were updating it. Refresh and try again.",
        409,
        "WORKFLOW_UPDATE_CONFLICT",
      );
    }

    if (result.error === "not_found") {
      return errorResponse(
        "Workflow was not found after update.",
        404,
        "WORKFLOW_NOT_FOUND",
      );
    }

    return NextResponse.json({
      success: true,
      workflow: result.workflow,
      runtimeExecutionEnabled: false,
      note:
        result.workflow.status === "active"
          ? "Workflow definition is active, but runtime execution remains disabled. Approval is still required for actions."
          : "Workflow updated. Runtime execution remains disabled.",
    });
  } catch (error) {
    console.error("[ADMIN_AI_SALES_AGENT_WORKFLOW_PATCH]", error);
    return errorResponse("Unable to update the workflow.", 500);
  }
}

/**
 * DELETE is intentionally not implemented.
 * Use status: "inactive" to preserve the workflow definition and its history.
 */
