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
  if (
    role !== "super_admin" ||
    accountType !== "internal"
  ) {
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

async function getAgentId(context: RouteContext) {
  const params = await context.params;
  return typeof params?.id === "string" ? params.id.trim() : "";
}

function isPlainObject(value: unknown): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

const ALLOWED_MODELS = [
  "gpt-5.6-luna",
  "gpt-5.6-terra",
  "gpt-5.6-sol",
] as const;

const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 1;
const MIN_MAX_TOKENS = 100;
const MAX_MAX_TOKENS = 8000;

const agentSelect = {
  id: true,
  orgId: true,
  name: true,
  slug: true,
  description: true,
  instructions: true,
  model: true,
  status: true,
  temperature: true,
  maxTokens: true,
  requiresApproval: true,
  canAct: true,
  config: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * GET /api/admin/ai/agents/[id]
 * Returns one agent and its configured tools/workflows.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id || id.length > 191) {
      return jsonError("A valid agent ID is required.", 400);
    }

    const agent = await prisma.aiAgent.findFirst({
      where: { id, orgId: admin.orgId },
      select: {
        ...agentSelect,
        tools: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            description: true,
            type: true,
            enabled: true,
            requiresApproval: true,
            config: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        workflows: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            description: true,
            triggerEvent: true,
            status: true,
            requiresApproval: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        _count: {
          select: {
            tools: true,
            workflows: true,
            AiToolCall: true,
          },
        },
      },
    });

    if (!agent) return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");

    return NextResponse.json({ success: true, agent });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_GET]", error);
    return jsonError("Unable to load the AI agent.", 500);
  }
}

/**
 * PATCH /api/admin/ai/agents/[id]
 * Updates editable agent configuration.
 *
 * Status changes must use the dedicated activate/deactivate endpoints.
 * canAct is deliberately not writable through this general-purpose route.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id || id.length > 191) {
      return jsonError("A valid agent ID is required.", 400);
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

    const allowedFields = new Set([
      "name",
      "slug",
      "description",
      "instructions",
      "model",
      "temperature",
      "maxTokens",
      "requiresApproval",
      "config",
    ]);

    const unsupportedFields = Object.keys(body).filter(
      (field) => !allowedFields.has(field),
    );
    if (unsupportedFields.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedFields.join(", ")}. Use the dedicated activation endpoints for status changes.`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const existing = await prisma.aiAgent.findFirst({
      where: { id, orgId: admin.orgId },
      select: { id: true, status: true, model: true },
    });
    if (!existing) return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");

    const data: {
      name?: string;
      slug?: string;
      description?: string | null;
      instructions?: string;
      model?: string | null;
      temperature?: number | null;
      maxTokens?: number | null;
      requiresApproval?: boolean;
      config?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
    } = {};

    if ("name" in body) {
      if (typeof body.name !== "string" || !body.name.trim()) {
        return jsonError("Name must be a non-empty string.", 400);
      }
      if (body.name.trim().length > 80) {
        return jsonError("Name cannot exceed 80 characters.", 400);
      }
      data.name = body.name.trim();
    }

    if ("slug" in body) {
      if (
        typeof body.slug !== "string" ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug.trim())
      ) {
        return jsonError(
          "Slug must contain lowercase letters, numbers, and single hyphens only.",
          400,
        );
      }
      if (body.slug.trim().length > 80) {
        return jsonError("Slug cannot exceed 80 characters.", 400);
      }
      data.slug = body.slug.trim();
    }

    if ("description" in body) {
      if (
        body.description !== null &&
        typeof body.description !== "string"
      ) {
        return jsonError("Description must be a string or null.", 400);
      }
      if (typeof body.description === "string" && body.description.trim().length > 500) {
        return jsonError("Description cannot exceed 500 characters.", 400);
      }
      data.description =
        typeof body.description === "string"
          ? body.description.trim() || null
          : null;
    }

    if ("instructions" in body) {
      if (
        typeof body.instructions !== "string" ||
        !body.instructions.trim()
      ) {
        return jsonError("Instructions must be a non-empty string.", 400);
      }
      if (body.instructions.trim().length < 20 || body.instructions.trim().length > 12000) {
        return jsonError("Instructions must contain 20 to 12,000 characters.", 400);
      }
      data.instructions = body.instructions.trim();
    }

    if ("model" in body) {
      if (body.model !== null && typeof body.model !== "string") {
        return jsonError("Model must be a string or null.", 400);
      }

      const requestedModel =
        typeof body.model === "string" ? body.model.trim() || null : null;
      const isSupportedModel =
        requestedModel === null ||
        ALLOWED_MODELS.includes(requestedModel as (typeof ALLOWED_MODELS)[number]);
      const isUnchangedLegacyModel =
        requestedModel !== null && requestedModel === (existing.model ?? "");

      if (!isSupportedModel && !isUnchangedLegacyModel) {
        return jsonError(
          "Choose GPT-5.6 Luna, Terra, Sol, or keep the existing legacy model unchanged.",
          400,
          "UNSUPPORTED_MODEL",
        );
      }

      data.model = requestedModel;
    }

    if ("temperature" in body) {
      if (
        body.temperature !== null &&
        (typeof body.temperature !== "number" ||
          !Number.isFinite(body.temperature) ||
          body.temperature < MIN_TEMPERATURE ||
          body.temperature > MAX_TEMPERATURE)
      ) {
        return jsonError("Temperature must be between 0 and 1, or null.", 400);
      }
      data.temperature =
        typeof body.temperature === "number" ? body.temperature : null;
    }

    if ("maxTokens" in body) {
      if (
        body.maxTokens !== null &&
        (typeof body.maxTokens !== "number" ||
          !Number.isInteger(body.maxTokens) ||
          body.maxTokens < MIN_MAX_TOKENS ||
          body.maxTokens > MAX_MAX_TOKENS)
      ) {
        return jsonError(
          "maxTokens must be a whole number between 100 and 8000, or null.",
          400,
        );
      }
      data.maxTokens =
        typeof body.maxTokens === "number" ? body.maxTokens : null;
    }

    if ("requiresApproval" in body) {
      if (typeof body.requiresApproval !== "boolean") {
        return jsonError("requiresApproval must be a boolean.", 400);
      }
      // Do not allow the general edit route to weaken approval safeguards.
      data.requiresApproval = true;
      if (body.requiresApproval === false) {
        return jsonError(
          "Approval cannot be disabled through this endpoint.",
          403,
          "APPROVAL_POLICY_LOCKED",
        );
      }
    }

    if ("config" in body) {
      if (body.config !== null && !isPlainObject(body.config)) {
        return jsonError("Config must be a JSON object or null.", 400);
      }
      data.config = body.config === null
        ? Prisma.DbNull
        : (body.config as Prisma.InputJsonValue);
    }

    if (Object.keys(data).length === 0) {
      return jsonError("No valid fields were supplied for update.", 400);
    }

    const agent = await prisma.$transaction(async (tx) => {
      const updated = await tx.aiAgent.updateMany({
        where: { id: existing.id, orgId: admin.orgId },
        data,
      });

      if (updated.count !== 1) return null;

      return tx.aiAgent.findFirst({
        where: { id: existing.id, orgId: admin.orgId },
        select: agentSelect,
      });
    });

    if (!agent) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    return NextResponse.json({
      success: true,
      message: "AI agent configuration updated.",
      agent,
    });
  } catch (error) {
    const prismaCode =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : "";

    if (prismaCode === "P2002") {
      return jsonError(
        "An agent with this slug already exists in your organization.",
        409,
        "DUPLICATE_AGENT_SLUG",
      );
    }

    console.error("[ADMIN_AI_AGENT_PATCH]", error);
    return jsonError("Unable to update the AI agent.", 500);
  }
}

/**
 * DELETE /api/admin/ai/agents/[id]
 * Permanently removes a non-active agent. Execution/tool-call history is
 * retained because AiToolCall.agentId uses onDelete: SetNull in the schema.
 */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const id = await getAgentId(context);
    if (!id || id.length > 191) {
      return jsonError("A valid agent ID is required.", 400);
    }

    const deletion = await prisma.$transaction(async (tx) => {
      const existing = await tx.aiAgent.findFirst({
        where: { id, orgId: admin.orgId },
        select: {
          id: true,
          name: true,
          status: true,
          workflows: {
            where: { status: "active" },
            select: { id: true },
            take: 1,
          },
        },
      });

      if (!existing) return { error: "not_found" as const };
      if (existing.status === "active") {
        return { error: "agent_active" as const };
      }
      if (existing.workflows.length > 0) {
        return { error: "active_workflows" as const };
      }

      const deleted = await tx.aiAgent.deleteMany({
        where: {
          id: existing.id,
          orgId: admin.orgId,
          status: { not: "active" },
        },
      });

      if (deleted.count !== 1) return { error: "not_found" as const };

      return {
        error: null,
        deletedAgent: { id: existing.id, name: existing.name },
      };
    });

    if (deletion.error === "not_found") {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }
    if (deletion.error === "agent_active") {
      return jsonError(
        "Deactivate the agent before deleting it.",
        409,
        "AGENT_MUST_BE_INACTIVE",
      );
    }
    if (deletion.error === "active_workflows") {
      return jsonError(
        "This agent has active workflows. Deactivate those workflows before deleting the agent.",
        409,
        "ACTIVE_WORKFLOWS_EXIST",
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "AI agent deleted. Its tool configuration and linked workflows were removed; execution/tool-call history is retained without the agent link.",
      deletedAgent: deletion.deletedAgent,
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_DELETE]", error);
    return jsonError("Unable to delete the AI agent.", 500);
  }
}
