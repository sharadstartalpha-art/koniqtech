import { NextResponse } from "next/server";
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

  if (role !== "super_admin" || accountType === "partner") {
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

/**
 * POST /api/admin/ai/agents/[id]/activate
 *
 * Enables an agent's availability in the AI workforce.
 *
 * IMPORTANT: Activation is deliberately not permission to execute actions.
 * The agent is kept in read-only/dry-run mode (canAct=false) and approval is
 * forced on. Tool execution and outbound communication must be enabled later
 * through separately authorized controls and server-side policy checks.
 */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const admin = await getAdminContext();
    if ("response" in admin) return admin.response;

    const agentId = await getAgentId(context);
    if (!agentId) {
      return jsonError("Agent ID is required.", 400, "MISSING_AGENT_ID");
    }

    const existing = await prisma.aiAgent.findFirst({
      where: {
        id: agentId,
        orgId: admin.orgId,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        requiresApproval: true,
        canAct: true,
        updatedAt: true,
      },
    });

    if (!existing) {
      return jsonError("AI agent not found.", 404, "AGENT_NOT_FOUND");
    }

    if (existing.status === "active") {
      return NextResponse.json({
        success: true,
        alreadyActive: true,
        message: "This AI agent is already active.",
        agent: {
          ...existing,
          requiresApproval: true,
          canAct: false,
        },
        executionMode: "read_only",
      });
    }

    const agent = await prisma.aiAgent.update({
      where: { id: existing.id },
      data: {
        status: "active",
        requiresApproval: true,
        canAct: false,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        requiresApproval: true,
        canAct: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        "AI agent activated successfully. It remains in read-only mode and cannot perform actions or send communications.",
      agent,
      executionMode: "read_only",
      safety: {
        canAct: false,
        requiresApproval: true,
        outboundCommunicationEnabled: false,
        note:
          "Activation only makes this agent available to the workforce. Tool execution, external communication, and autonomous actions remain disabled until separately authorized and enforced by server-side policy.",
      },
    });
  } catch (error) {
    console.error("[ADMIN_AI_AGENT_ACTIVATE]", error);
    return jsonError("Unable to activate the AI agent.", 500);
  }
}

/**
 * This endpoint intentionally does not expose GET, PATCH, or DELETE.
 * Use the dedicated agent detail and deactivation endpoints for those tasks.
 */
