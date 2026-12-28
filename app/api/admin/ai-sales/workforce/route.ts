
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import {
  getSalesAIAgentDefinition,
  getSalesAIAgentTypes,
} from "@/shared/lib/ai-sales/agent-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_DAILY_TASK_LIMIT = 100;
const MAX_DAILY_TASK_LIMIT = 1000;

type AgentInput = {
  name?: unknown;
  slug?: unknown;
  agentType?: unknown;
  description?: unknown;
  emailAddress?: unknown;
  instructions?: unknown;
  model?: unknown;
  temperature?: unknown;
  maxTokens?: unknown;
  dailyTaskLimit?: unknown;
  requiresApproval?: unknown;
  capabilities?: unknown;
};

type AuthorizedAdmin = {
  id: string;
  organizationId: string;
};

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Only an active Super Admin belonging to the internal
 * KoniqTech platform organization may use this API.
 *
 * We verify the database user rather than relying only
 * on session role information.
 */
async function authorizeSuperAdmin(): Promise<
  AuthorizedAdmin | null
> {
  const session = await auth();

  if (!session?.user) {
    return null;
  }

  const sessionUser = session.user as typeof session.user & {
    id?: string;
    role?: string;
  };

  const userId = sessionUser.id;

  if (!userId) {
    return null;
  }

  const sessionRole = String(sessionUser.role ?? "")
    .trim()
    .toLowerCase();

  if (sessionRole !== "super_admin") {
    return null;
  }

  const platformOrganization =
    await prisma.organization.findUnique({
      where: { slug: "platform" },
      select: { id: true },
    });

  if (!platformOrganization) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      orgId: true,
      role: true,
      status: true,
    },
  });

  if (!user) {
    return null;
  }

  if (
    String(user.role).toLowerCase() !== "super_admin" ||
    user.status !== "active" ||
    user.orgId !== platformOrganization.id
  ) {
    return null;
  }

  return {
    id: user.id,
    organizationId: platformOrganization.id,
  };
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function optionalString(
  value: unknown,
  maxLength: number,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;

  if (typeof value !== "string") {
    return undefined;
  }

  const result = value.trim();

  if (result.length > maxLength) {
    return undefined;
  }

  return result || null;
}

function validateAgentInput(body: AgentInput) {
  const name =
    typeof body.name === "string" ? body.name.trim() : "";

  const rawSlug =
    typeof body.slug === "string"
      ? body.slug.trim()
      : name;

  const slug = normalizeSlug(rawSlug);

  const agentType =
    typeof body.agentType === "string"
      ? body.agentType.trim().toLowerCase()
      : "";

  const instructions =
    typeof body.instructions === "string"
      ? body.instructions.trim()
      : "";

  if (!name || name.length > 100) {
    return {
      error: "Agent name is required and must be 100 characters or fewer.",
    };
  }

  if (
    !slug ||
    slug.length > 100 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    return {
      error: "Please provide a valid agent slug.",
    };
  }

  if (
    !agentType ||
    agentType.length > 60 ||
    !/^[a-z0-9_-]+$/.test(agentType)
  ) {
    return {
      error: "A valid agent type is required.",
    };
  }

  // Keep the API aligned with the central catalogue. Custom agents remain
  // supported, but unknown specialist types are rejected.
  const knownAgentTypes = getSalesAIAgentTypes();
  const agentDefinition = getSalesAIAgentDefinition(agentType);
  const isCustomAgent = agentType === "custom";

  if (!isCustomAgent && !knownAgentTypes.some((knownType) => knownType === agentType)) {
    return {
      error: "This agent type is not available in the KoniqTech agent catalogue.",
    };
  }

  if (!instructions || instructions.length > 20000) {
    return {
      error:
        "Agent instructions are required and must be 20,000 characters or fewer.",
    };
  }

  const description = optionalString(body.description, 2000);

  if (description === undefined) {
    return { error: "Description must be 2,000 characters or fewer." };
  }

  const emailAddress = optionalString(body.emailAddress, 254);

  if (emailAddress === undefined) {
    return { error: "Invalid email address." };
  }

  if (
    emailAddress &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)
  ) {
    return { error: "Please provide a valid email address." };
  }

  const model = optionalString(body.model, 150);

  if (model === undefined) {
    return { error: "Model name is too long." };
  }

  const temperature =
    body.temperature === undefined || body.temperature === null
      ? agentDefinition?.defaultTemperature ?? null
      : body.temperature;

  if (
    temperature !== null &&
    (typeof temperature !== "number" ||
      !Number.isFinite(temperature) ||
      temperature < 0 ||
      temperature > 2)
  ) {
    return {
      error: "Temperature must be a number between 0 and 2.",
    };
  }

  const maxTokens =
    body.maxTokens === undefined || body.maxTokens === null
      ? agentDefinition?.defaultMaxTokens ?? null
      : body.maxTokens;

  if (
    maxTokens !== null &&
    (!Number.isInteger(maxTokens) ||
      typeof maxTokens !== "number" ||
      maxTokens < 1 ||
      maxTokens > 32000)
  ) {
    return {
      error: "Maximum tokens must be an integer between 1 and 32000.",
    };
  }

  const dailyTaskLimit =
    body.dailyTaskLimit === undefined
      ? agentDefinition?.defaultDailyTaskLimit ?? DEFAULT_DAILY_TASK_LIMIT
      : body.dailyTaskLimit;

  if (
    typeof dailyTaskLimit !== "number" ||
    !Number.isInteger(dailyTaskLimit) ||
    dailyTaskLimit < 1 ||
    dailyTaskLimit > MAX_DAILY_TASK_LIMIT
  ) {
    return {
      error: `Daily task limit must be between 1 and ${MAX_DAILY_TASK_LIMIT}.`,
    };
  }

  const capabilities =
    body.capabilities === undefined ? [] : body.capabilities;

  if (
    !Array.isArray(capabilities) ||
    capabilities.length > 30 ||
    !capabilities.every(
      (item) =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        item.trim().length <= 60,
    )
  ) {
    return {
      error: "Capabilities must be an array of up to 30 valid strings.",
    };
  }

  const uniqueCapabilities = [
    ...new Set(
      capabilities.map((item: string) => item.trim()),
    ),
  ];

  return {
    data: {
      name,
      slug,
      agentType,
      description,
      emailAddress,
      instructions,
      model,
      temperature,
      maxTokens,
      dailyTaskLimit,
      capabilities: uniqueCapabilities,
    },
  };
}

/**
 * GET /api/admin/ai-sales/workforce
 *
 * Returns agents and workforce summary for the internal
 * platform workspace only.
 */
export async function GET() {
  try {
    const admin = await authorizeSuperAdmin();

    if (!admin) {
      return jsonError("Unauthorized.", 401);
    }

    const workspace = await prisma.salesAIWorkspace.findUnique({
      where: {
        organizationId: admin.organizationId,
      },
      select: {
        id: true,
        name: true,
        enabled: true,
      },
    });

    if (!workspace) {
      return NextResponse.json({
        workspace: null,
        agents: [],
        summary: {
          total: 0,
          active: 0,
          paused: 0,
          draft: 0,
          disabled: 0,
          error: 0,
        },
      });
    }

    const [
      agents,
      total,
      active,
      paused,
      draft,
      disabled,
      error,
    ] = await Promise.all([
      prisma.salesAIAgent.findMany({
        where: {
          workspaceId: workspace.id,
        },
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          name: true,
          slug: true,
          agentType: true,
          description: true,
          emailAddress: true,
          status: true,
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
      }),

      prisma.salesAIAgent.count({
        where: { workspaceId: workspace.id },
      }),

      prisma.salesAIAgent.count({
        where: {
          workspaceId: workspace.id,
          status: "active",
        },
      }),

      prisma.salesAIAgent.count({
        where: {
          workspaceId: workspace.id,
          status: "paused",
        },
      }),

      prisma.salesAIAgent.count({
        where: {
          workspaceId: workspace.id,
          status: "draft",
        },
      }),

      prisma.salesAIAgent.count({
        where: {
          workspaceId: workspace.id,
          status: "disabled",
        },
      }),

      prisma.salesAIAgent.count({
        where: {
          workspaceId: workspace.id,
          status: "error",
        },
      }),
    ]);

    return NextResponse.json({
      workspace,
      agents,
      summary: {
        total,
        active,
        paused,
        draft,
        disabled,
        error,
      },
    });
  } catch (error) {
    console.error("AI Sales Workforce GET error:", error);

    return jsonError(
      "Unable to load the AI Sales Workforce.",
      500,
    );
  }
}

/**
 * POST /api/admin/ai-sales/workforce
 *
 * Creates an AI agent in draft status.
 *
 * Agent activation and external actions are deliberately
 * not supported by this endpoint.
 */
export async function POST(request: NextRequest) {
  try {
    const admin = await authorizeSuperAdmin();

    if (!admin) {
      return jsonError("Unauthorized.", 401);
    }

    let body: AgentInput;

    try {
      body = await request.json();
    } catch {
      return jsonError("Invalid JSON request body.", 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonError("Invalid request body.", 400);
    }

    const validation = validateAgentInput(body);

   if ("error" in validation) {
  return jsonError(
    validation.error ?? "Invalid agent input.",
    400
  );
}

    const input = validation.data;

    const result = await prisma.$transaction(async (tx) => {
      const workspace = await tx.salesAIWorkspace.upsert({
        where: {
          organizationId: admin.organizationId,
        },
        update: {},
        create: {
          organizationId: admin.organizationId,
          name: "KoniqTech AI Sales Workforce",
          enabled: false,
          createdById: admin.id,
        },
        select: {
          id: true,
          name: true,
          enabled: true,
        },
      });

      const existingAgent = await tx.salesAIAgent.findUnique({
        where: {
          workspaceId_slug: {
            workspaceId: workspace.id,
            slug: input.slug,
          },
        },
        select: { id: true },
      });

      if (existingAgent) {
        throw new Error("AGENT_SLUG_ALREADY_EXISTS");
      }

      const agent = await tx.salesAIAgent.create({
        data: {
          workspaceId: workspace.id,
          name: input.name,
          slug: input.slug,
          agentType: input.agentType,
          description: input.description,
          emailAddress: input.emailAddress,
          instructions: input.instructions,
          model: input.model,
          temperature: input.temperature,
          maxTokens: input.maxTokens,
          dailyTaskLimit: input.dailyTaskLimit,
          requiresApproval: true,
          capabilities: input.capabilities,

          // New agents always require an explicit activation workflow.
          status: "draft",
        },
        select: {
          id: true,
          name: true,
          slug: true,
          agentType: true,
          description: true,
          emailAddress: true,
          status: true,
          model: true,
          dailyTaskLimit: true,
          requiresApproval: true,
          capabilities: true,
          createdAt: true,
        },
      });

      await tx.salesAIAuditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: admin.id,
          actorType: "user",
          agentId: agent.id,
          action: "agent.created",
          resourceType: "SalesAIAgent",
          resourceId: agent.id,
          details: {
            name: agent.name,
            slug: agent.slug,
            agentType: agent.agentType,
            initialStatus: "draft",
            requiresApproval: true,
          },
        },
      });

      return {
        workspace,
        agent,
      };
    });

    return NextResponse.json(
      {
        success: true,
        message:
          "AI agent created successfully in draft status.",
        workspace: result.workspace,
        agent: result.agent,
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "AGENT_SLUG_ALREADY_EXISTS"
    ) {
      return jsonError(
        "An agent with this slug already exists in the platform workforce.",
        409,
      );
    }

    console.error("AI Sales Workforce POST error:", error);

    return jsonError(
      "Unable to create the AI agent. Please try again.",
      500,
    );
  }
}
