import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;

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

  if (role !== "super_admin" || accountType !== "internal") {
    return {
      response: jsonError("Internal Super Admin access is required.", 403),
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

function isPlainObject(value: unknown): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function makeSlug(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 65);
}

/**
 * POST /api/admin/ai-sales/agents/[id]/clone
 *
 * Clones an agent and its tool/workflow configuration within the same
 * organization. The clone is always created as a draft with action execution
 * disabled. Tools are copied disabled and workflows are reset to draft.
 *
 * Optional body:
 * {
 *   "name": "New Agent Name",
 *   "slug": "new-agent-slug"
 * }
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const params = await context.params;
    const sourceAgentId =
      typeof params?.id === "string" ? params.id.trim() : "";

    if (!sourceAgentId || sourceAgentId.length > 191) {
      return jsonError("A valid source agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonError("Request body is too large.", 413, "BODY_TOO_LARGE");
    }

    let body: unknown = {};
    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return jsonError("Request body is too large.", 413, "BODY_TOO_LARGE");
    }

    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return jsonError("Request body must contain valid JSON.", 400);
      }
    }

    if (!isPlainObject(body)) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const unsupportedFields = Object.keys(body).filter(
      (key) => key !== "name" && key !== "slug",
    );

    if (unsupportedFields.length > 0) {
      return jsonError(
        `Unsupported fields: ${unsupportedFields.join(", ")}`,
        400,
        "UNSUPPORTED_FIELDS",
      );
    }

    const source = await prisma.aiAgent.findFirst({
      where: {
        id: sourceAgentId,
        orgId: admin.orgId,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        instructions: true,
        model: true,
        temperature: true,
        maxTokens: true,
        config: true,
        tools: {
          orderBy: { createdAt: "asc" },
          select: {
            name: true,
            description: true,
            type: true,
            config: true,
          },
        },
        workflows: {
          orderBy: { createdAt: "asc" },
          select: {
            name: true,
            description: true,
            triggerEvent: true,
            config: true,
          },
        },
      },
    });

    if (!source) {
      return jsonError("Source AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    let cloneName = `${source.name} (Copy)`;
    if ("name" in body) {
      if (typeof body.name !== "string" || !body.name.trim()) {
        return jsonError("Name must be a non-empty string.", 400);
      }
      cloneName = body.name.trim();
    }

    if (cloneName.length > 120) {
      return jsonError("Name cannot exceed 120 characters.", 400);
    }

    if ("slug" in body && typeof body.slug !== "string") {
      return jsonError("Slug must be a string.", 400);
    }

    let cloneSlug =
      typeof body.slug === "string"
        ? makeSlug(body.slug)
        : makeSlug(`${source.slug}-copy`);

    if (!cloneSlug) {
      return jsonError("A valid slug could not be generated.", 400);
    }

    const slugExists = await prisma.aiAgent.findFirst({
      where: {
        orgId: admin.orgId,
        slug: cloneSlug,
      },
      select: { id: true },
    });

    if (slugExists) {
      if ("slug" in body) {
        return jsonError(
          "An agent with this slug already exists in your organization.",
          409,
          "DUPLICATE_AGENT_SLUG",
        );
      }

      cloneSlug = `${cloneSlug}-${randomUUID().slice(0, 8)}`;
    }

    const clone = await prisma.$transaction(async (tx) => {
      const createdAgent = await tx.aiAgent.create({
        data: {
          orgId: admin.orgId,
          name: cloneName,
          slug: cloneSlug,
          description: source.description,
          instructions: source.instructions,
          model: source.model,
          temperature: source.temperature,
          maxTokens: source.maxTokens,
          status: "draft",
          requiresApproval: true,
          canAct: false,
          config:
            source.config === null
              ? Prisma.DbNull
              : (source.config as Prisma.InputJsonValue),
          createdById: admin.userId,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          requiresApproval: true,
          canAct: true,
          createdAt: true,
        },
      });

      if (source.tools.length > 0) {
        await tx.aiAgentTool.createMany({
          data: source.tools.map((tool) => ({
            agentId: createdAgent.id,
            name: tool.name,
            description: tool.description,
            type: tool.type,
            enabled: false,
            requiresApproval: true,
            config:
              tool.config === null
                ? Prisma.DbNull
                : (tool.config as Prisma.InputJsonValue),
          })),
        });
      }

      if (source.workflows.length > 0) {
        await tx.aiWorkflow.createMany({
          data: source.workflows.map((workflow) => ({
            orgId: admin.orgId,
            agentId: createdAgent.id,
            name: workflow.name,
            description: workflow.description,
            triggerEvent: workflow.triggerEvent,
            status: "draft",
            requiresApproval: true,
            config:
              workflow.config === null
                ? Prisma.DbNull
                : (workflow.config as Prisma.InputJsonValue),
            createdById: admin.userId,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          orgId: admin.orgId,
          userId: admin.userId,
          action: "ai_agent.cloned",
          entity: "AiAgent",
          entityId: createdAgent.id,
          metadata: {
            sourceAgentId: source.id,
            sourceAgentName: source.name,
            clonedAgentName: createdAgent.name,
            clonedAgentSlug: createdAgent.slug,
            copiedToolCount: source.tools.length,
            copiedWorkflowCount: source.workflows.length,
            status: "draft",
            canAct: false,
            requiresApproval: true,
          },
        },
      });

      return createdAgent;
    });

    return NextResponse.json(
      {
        success: true,
        message:
          "AI agent cloned successfully. The new agent is a draft; copied tools are disabled and copied workflows are inactive drafts.",
        agent: clone,
        cloned: {
          tools: source.tools.length,
          workflows: source.workflows.length,
        },
        safety: {
          agentStatus: "draft",
          canAct: false,
          requiresApproval: true,
          copiedToolsEnabled: false,
          copiedWorkflowsActivated: false,
          executionHistoryCopied: false,
        },
      },
      { status: 201 },
    );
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
        "An agent with this slug already exists. Choose a different slug and try again.",
        409,
        "DUPLICATE_AGENT_SLUG",
      );
    }

    console.error("[ADMIN_AI_SALES_AGENT_CLONE]", error);
    return jsonError("Unable to clone the AI agent.", 500);
  }
}
