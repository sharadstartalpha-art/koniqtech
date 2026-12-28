
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { getSalesAIAgentTypes } from "@/shared/lib/ai-sales/agent-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type AdminContext = {
  userId: string;
  organizationId: string;
};

type AgentStatus = "draft" | "active" | "paused" | "disabled" | "error";

const MAX_BODY_BYTES = 30_000;
const MAX_CAPABILITIES = 30;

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

async function getAdminContext(): Promise<
  | { admin: AdminContext }
  | { response: ReturnType<typeof jsonError> }
> {
  const session = await auth();

  if (!session?.user) {
    return {
      response: jsonError(
        "Authentication required.",
        401,
        "UNAUTHORIZED",
      ),
    };
  }

  const sessionUser = session.user as typeof session.user & {
    id?: string;
    role?: string;
  };

  const userId = sessionUser.id;

  if (!userId) {
    return {
      response: jsonError(
        "User session is invalid.",
        401,
        "INVALID_SESSION",
      ),
    };
  }

  // Verify the Super Admin role from the session first.
  if (
    String(sessionUser.role ?? "").trim().toLowerCase() !==
    "super_admin"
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
  // Do not rely on the session organization ID.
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

  // Verify the actual database user.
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

function getByteLength(value: string) {
  return new TextEncoder().encode(value).byteLength;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isAgentStatus(value: unknown): value is AgentStatus {
  return (
    value === "draft" ||
    value === "active" ||
    value === "paused" ||
    value === "disabled" ||
    value === "error"
  );
}

async function getAgent(
  organizationId: string,
  id: string,
) {
  const workspace = await prisma.salesAIWorkspace.findUnique({
    where: {
      organizationId,
    },
    select: {
      id: true,
    },
  });

  if (!workspace) {
    return null;
  }

  return prisma.salesAIAgent.findFirst({
    where: {
      id,
      workspaceId: workspace.id,
    },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      slug: true,
      agentType: true,
      description: true,
      emailAddress: true,
      status: true,
      instructions: true,
      model: true,
      temperature: true,
      maxTokens: true,
      dailyTaskLimit: true,
      requiresApproval: true,
      capabilities: true,
      configuration: true,
      lastRunAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * GET /api/admin/ai-sales/workforce/[id]
 *
 * Returns one agent belonging to the authenticated platform workspace.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const context = await getAdminContext();

    if ("response" in context) {
      return context.response;
    }

    const { id } = await params;

    if (!id || id.length > 100) {
      return jsonError("Invalid agent ID.", 400, "INVALID_ID");
    }

    const agent = await getAgent(
      context.admin.organizationId,
      id,
    );

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      agent,
    });
  } catch (error) {
    console.error("[AI_SALES_AGENT_GET]", error);

    return jsonError(
      "Unable to load this AI agent.",
      500,
      "AGENT_LOAD_FAILED",
    );
  }
}

/**
 * PATCH /api/admin/ai-sales/workforce/[id]
 *
 * Updates agent configuration.
 *
 * Status changes are deliberately restricted:
 * - Draft agents cannot be activated through this endpoint.
 * - Active agents may be paused or disabled.
 * - Paused agents may remain paused or be disabled.
 * - Disabled agents cannot be reactivated here.
 */
export async function PATCH(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const context = await getAdminContext();

    if ("response" in context) {
      return context.response;
    }

    const { id } = await params;

    if (!id || id.length > 100) {
      return jsonError("Invalid agent ID.", 400, "INVALID_ID");
    }

    const rawBody = await request.text();

    if (!rawBody.trim()) {
      return jsonError(
        "Request body is required.",
        400,
        "BODY_REQUIRED",
      );
    }

    if (getByteLength(rawBody) > MAX_BODY_BYTES) {
      return jsonError(
        "Request body is too large.",
        413,
        "BODY_TOO_LARGE",
      );
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError(
        "Request body must contain valid JSON.",
        400,
        "INVALID_JSON",
      );
    }

    if (!isPlainObject(body)) {
      return jsonError(
        "Request body must be a JSON object.",
        400,
        "INVALID_BODY",
      );
    }

    const allowedKeys = new Set([
      "name",
      "slug",
      "agentType",
      "description",
      "emailAddress",
      "instructions",
      "model",
      "temperature",
      "maxTokens",
      "dailyTaskLimit",
      "requiresApproval",
      "capabilities",
      "status",
    ]);

    const unsupportedKeys = Object.keys(body).filter(
      (key) => !allowedKeys.has(key),
    );

    if (unsupportedKeys.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedKeys.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const existing = await getAgent(
      context.admin.organizationId,
      id,
    );

    if (!existing) {
      return jsonError(
        "AI agent not found.",
        404,
        "AGENT_NOT_FOUND",
      );
    }

    const data: Prisma.SalesAIAgentUpdateInput = {};
    const changedFields: string[] = [];

    function markChanged(field: string) {
      changedFields.push(field);
    }

    if ("name" in body) {
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.trim().length > 100
      ) {
        return jsonError(
          "Agent name must contain 1 to 100 characters.",
          400,
          "INVALID_NAME",
        );
      }

      data.name = body.name.trim();
      markChanged("name");
    }

    if ("slug" in body) {
      if (
        typeof body.slug !== "string" ||
        !normalizeSlug(body.slug) ||
        normalizeSlug(body.slug).length > 100
      ) {
        return jsonError(
          "Please provide a valid agent slug.",
          400,
          "INVALID_SLUG",
        );
      }

      data.slug = normalizeSlug(body.slug);
      markChanged("slug");
    }

    if ("agentType" in body) {
      if (
        typeof body.agentType !== "string" ||
        !body.agentType.trim() ||
        body.agentType.trim().length > 80
      ) {
        return jsonError(
          "Invalid agent type.",
          400,
          "INVALID_AGENT_TYPE",
        );
      }

      const normalizedAgentType = body.agentType.trim().toLowerCase();
      const knownAgentTypes = getSalesAIAgentTypes();
      const isKnownAgentType =
        normalizedAgentType === "custom" ||
        knownAgentTypes.some((knownType) => knownType === normalizedAgentType);

      if (!isKnownAgentType) {
        return jsonError(
          "Agent type is not available in the KoniqTech agent catalogue.",
          400,
          "UNKNOWN_AGENT_TYPE",
        );
      }

      data.agentType = normalizedAgentType;
      markChanged("agentType");
    }

    if ("description" in body) {
      if (
        body.description !== null &&
        (
          typeof body.description !== "string" ||
          body.description.length > 2000
        )
      ) {
        return jsonError(
          "Description cannot exceed 2,000 characters.",
          400,
          "INVALID_DESCRIPTION",
        );
      }

      data.description = body.description as string | null;
      markChanged("description");
    }

    if ("emailAddress" in body) {
      if (
        body.emailAddress !== null &&
        (
          typeof body.emailAddress !== "string" ||
          body.emailAddress.length > 254 ||
          !isValidEmail(body.emailAddress)
        )
      ) {
        return jsonError(
          "Please provide a valid email address or null.",
          400,
          "INVALID_EMAIL",
        );
      }

      data.emailAddress = body.emailAddress as string | null;
      markChanged("emailAddress");
    }

    if ("instructions" in body) {
      if (
        typeof body.instructions !== "string" ||
        !body.instructions.trim() ||
        body.instructions.length > 20000
      ) {
        return jsonError(
          "Instructions must contain 1 to 20,000 characters.",
          400,
          "INVALID_INSTRUCTIONS",
        );
      }

      data.instructions = body.instructions.trim();
      markChanged("instructions");
    }

    if ("model" in body) {
      if (
        body.model !== null &&
        (
          typeof body.model !== "string" ||
          body.model.length > 150
        )
      ) {
        return jsonError(
          "Model must be a string of at most 150 characters or null.",
          400,
          "INVALID_MODEL",
        );
      }

      data.model = body.model as string | null;
      markChanged("model");
    }

    if ("temperature" in body) {
      if (
        body.temperature !== null &&
        (
          typeof body.temperature !== "number" ||
          !Number.isFinite(body.temperature) ||
          body.temperature < 0 ||
          body.temperature > 2
        )
      ) {
        return jsonError(
          "Temperature must be between 0 and 2.",
          400,
          "INVALID_TEMPERATURE",
        );
      }

      data.temperature = body.temperature as number | null;
      markChanged("temperature");
    }

    if ("maxTokens" in body) {
      if (
        body.maxTokens !== null &&
        (
          !Number.isInteger(body.maxTokens) ||
          (body.maxTokens as number) < 1 ||
          (body.maxTokens as number) > 32000
        )
      ) {
        return jsonError(
          "Maximum tokens must be between 1 and 32,000.",
          400,
          "INVALID_MAX_TOKENS",
        );
      }

      data.maxTokens = body.maxTokens as number | null;
      markChanged("maxTokens");
    }

    if ("dailyTaskLimit" in body) {
      if (
        !Number.isInteger(body.dailyTaskLimit) ||
        (body.dailyTaskLimit as number) < 1 ||
        (body.dailyTaskLimit as number) > 1000
      ) {
        return jsonError(
          "Daily task limit must be between 1 and 1,000.",
          400,
          "INVALID_TASK_LIMIT",
        );
      }

      data.dailyTaskLimit = body.dailyTaskLimit as number;
      markChanged("dailyTaskLimit");
    }

    if ("requiresApproval" in body) {
      if (typeof body.requiresApproval !== "boolean") {
        return jsonError(
          "requiresApproval must be true or false.",
          400,
          "INVALID_APPROVAL_SETTING",
        );
      }

      // Approval cannot be disabled through this endpoint.
      if (body.requiresApproval !== true) {
        return jsonError(
          "Human approval is mandatory for this workforce stage.",
          403,
          "APPROVAL_REQUIRED",
        );
      }

      data.requiresApproval = true;
      markChanged("requiresApproval");
    }

    if ("capabilities" in body) {
      if (
        !Array.isArray(body.capabilities) ||
        body.capabilities.length > MAX_CAPABILITIES ||
        !body.capabilities.every(
          (item) =>
            typeof item === "string" &&
            item.trim().length > 0 &&
            item.trim().length <= 80,
        )
      ) {
        return jsonError(
          "Capabilities must be an array of up to 30 non-empty strings.",
          400,
          "INVALID_CAPABILITIES",
        );
      }

      data.capabilities = [
        ...new Set(
          (body.capabilities as string[]).map((item) => item.trim()),
        ),
      ];

      markChanged("capabilities");
    }

    if ("status" in body) {
      if (!isAgentStatus(body.status)) {
        return jsonError(
          "Invalid agent status.",
          400,
          "INVALID_STATUS",
        );
      }

      const requestedStatus = body.status;

      if (requestedStatus === "active") {
        return jsonError(
          "Agent activation requires the separate approval-controlled activation workflow.",
          403,
          "ACTIVATION_REQUIRES_APPROVAL",
        );
      }

      if (!isAgentStatus(existing.status)) {
        return jsonError(
          "The agent has an unsupported stored status and requires administrator review.",
          409,
          "UNKNOWN_CURRENT_STATUS",
        );
      }

      const currentStatus = existing.status;
      const allowedTransitions: Record<AgentStatus, readonly AgentStatus[]> = {
        draft: ["draft", "disabled"],
        active: ["paused", "disabled"],
        paused: ["paused", "disabled"],
        disabled: ["disabled"],
        error: ["disabled"],
      };

      if (!allowedTransitions[currentStatus].includes(requestedStatus)) {
        const code =
          currentStatus === "draft"
            ? "DRAFT_ACTIVATION_REQUIRED"
            : currentStatus === "disabled"
              ? "DISABLED_AGENT_LOCKED"
              : currentStatus === "error"
                ? "ERROR_AGENT_REVIEW_REQUIRED"
                : "INVALID_STATUS_TRANSITION";

        return jsonError(
          currentStatus === "draft"
            ? "Draft agents must complete the separate activation approval workflow before operating."
            : currentStatus === "disabled"
              ? "A disabled agent cannot be re-enabled through this endpoint."
              : currentStatus === "error"
                ? "An agent in error state must be reviewed through the restricted recovery workflow."
                : "This agent status transition is not permitted.",
          403,
          code,
        );
      }

      if (requestedStatus !== currentStatus) {
        data.status = requestedStatus;
        markChanged("status");
      }
    }

    if (changedFields.length === 0) {
      return jsonError(
        "No supported changes were provided.",
        400,
        "NO_CHANGES",
      );
    }

    const workspace = await prisma.salesAIWorkspace.findUnique({
      where: {
        organizationId: context.admin.organizationId,
      },
      select: {
        id: true,
      },
    });

    if (!workspace || workspace.id !== existing.workspaceId) {
      return jsonError(
        "Agent workspace could not be verified.",
        404,
        "WORKSPACE_NOT_FOUND",
      );
    }

    const updatedAgent = await prisma.$transaction(async (tx) => {
      const updated = await tx.salesAIAgent.update({
        where: {
          id: existing.id,
        },
        data,
        select: {
          id: true,
          name: true,
          slug: true,
          agentType: true,
          description: true,
          emailAddress: true,
          status: true,
          instructions: true,
          model: true,
          temperature: true,
          maxTokens: true,
          dailyTaskLimit: true,
          requiresApproval: true,
          capabilities: true,
          lastRunAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.salesAIAuditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: context.admin.userId,
          actorType: "super_admin",
          agentId: existing.id,
          action: "agent.updated",
          resourceType: "SalesAIAgent",
          resourceId: existing.id,
          details: {
            changedFields,
            previousStatus: existing.status,
            newStatus: updated.status,
          },
        },
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: "AI agent updated successfully.",
      agent: updatedAgent,
      changedFields,
    });
  } catch (error) {
    const prismaError = error as {
      code?: string;
    };

    if (prismaError.code === "P2002") {
      return jsonError(
        "An agent with this slug already exists in the workspace.",
        409,
        "DUPLICATE_AGENT_SLUG",
      );
    }

    if (prismaError.code === "P2025") {
      return jsonError(
        "AI agent not found.",
        404,
        "AGENT_NOT_FOUND",
      );
    }

    console.error("[AI_SALES_AGENT_UPDATE]", error);

    return jsonError(
      "Unable to update this AI agent.",
      500,
      "AGENT_UPDATE_FAILED",
    );
  }
}
