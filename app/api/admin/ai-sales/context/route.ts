import { NextResponse } from "next/server";
import type { Session } from "next-auth";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AiSalesContextSessionUser = Session["user"] & {
  role?: string;
  status?: string;
  accountType?: string;
};

function isSuperAdmin(session: Session | null): boolean {
  const user = session?.user as AiSalesContextSessionUser | undefined;
  if (!user) return false;

  return (
    String(user.role ?? "").trim().toLowerCase() === "super_admin" &&
    String(user.status ?? "").trim().toLowerCase() === "active" &&
    String(user.accountType ?? "").trim().toLowerCase() === "internal"
  );
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (value && typeof value === "object" && "toString" in value) {
    const parsed = Number(String(value));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Please sign in to access AI Director reports." },
        { status: 401 },
      );
    }

    if (!isSuperAdmin(session as Session)) {
      return NextResponse.json(
        { error: "Only an active internal Super Admin can access these reports." },
        { status: 403 },
      );
    }

    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [
      totalOrganizations,
      activeOrganizations,
      totalUsers,
      activeUsers,
      totalCrmLeads,
      newCrmLeads,
      contactedCrmLeads,
      wonCrmLeads,
      totalProspects,
      totalDemos,
      upcomingDemos,
      completedDemos,
      activeAgents,
      draftAgents,
      inactiveAgents,
      executionsLast30Days,
      failedExecutionsLast30Days,
      usageLast30Days,
      recentExecutions,
    ] = await Promise.all([
      prisma.organization.count(),
      prisma.organization.count({ where: { active: true } }),
      prisma.user.count(),
      prisma.user.count({ where: { status: "active" } }),
      prisma.lead.count(),
      prisma.lead.count({ where: { status: "new" } }),
      prisma.lead.count({ where: { status: "contacted" } }),
      prisma.lead.count({ where: { status: "won" } }),
      prisma.companyLead.count(),
      prisma.demoSchedule.count(),
      prisma.demoSchedule.count({
        where: {
          meetingDate: { gte: now },
          status: { in: ["scheduled", "confirmed", "rescheduled"] },
        },
      }),
      prisma.demoSchedule.count({ where: { status: "completed" } }),
      prisma.aiAgent.count({ where: { status: "active" } }),
      prisma.aiAgent.count({ where: { status: "draft" } }),
      prisma.aiAgent.count({ where: { status: "inactive" } }),
      prisma.aiExecution.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      prisma.aiExecution.count({
        where: {
          createdAt: { gte: thirtyDaysAgo },
          status: { in: ["failed", "error"] },
        },
      }),
      prisma.aiUsage.aggregate({
        where: { createdAt: { gte: thirtyDaysAgo } },
        _sum: {
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
          estimatedCost: true,
        },
      }),
      prisma.aiExecution.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          feature: true,
          status: true,
          model: true,
          totalTokens: true,
          startedAt: true,
          completedAt: true,
          createdAt: true,
        },
      }),
    ]);

    const usage = usageLast30Days._sum;

    return NextResponse.json({
      generatedAt: now.toISOString(),
      period: {
        label: "Last 30 days",
        from: thirtyDaysAgo.toISOString(),
        to: now.toISOString(),
      },
      overview: {
        organizations: { total: totalOrganizations, active: activeOrganizations },
        users: { total: totalUsers, active: activeUsers },
        crmLeads: {
          total: totalCrmLeads,
          new: newCrmLeads,
          contacted: contactedCrmLeads,
          won: wonCrmLeads,
        },
        prospects: { total: totalProspects },
        demos: {
          total: totalDemos,
          upcoming: upcomingDemos,
          completed: completedDemos,
        },
        agents: {
          active: activeAgents,
          draft: draftAgents,
          inactive: inactiveAgents,
        },
        aiExecutions: {
          last30Days: executionsLast30Days,
          failedLast30Days: failedExecutionsLast30Days,
        },
        aiUsage: {
          inputTokens: toNumber(usage.inputTokens),
          outputTokens: toNumber(usage.outputTokens),
          totalTokens: toNumber(usage.totalTokens),
          estimatedCost: usage.estimatedCost?.toString() ?? "0",
        },
      },
      recentExecutions: recentExecutions.map((execution) => ({
        id: execution.id,
        feature: execution.feature,
        status: execution.status,
        model: execution.model,
        totalTokens: execution.totalTokens,
        startedAt: execution.startedAt?.toISOString() ?? null,
        completedAt: execution.completedAt?.toISOString() ?? null,
        createdAt: execution.createdAt.toISOString(),
      })),
      capabilities: {
        liveBusinessData: true,
        readOnly: true,
        canExecuteActions: false,
        source: "KoniqTech database",
      },
    });
  } catch (error) {
    console.error("AI Sales context report error:", error);
    return NextResponse.json(
      { error: "Unable to load KoniqTech reports right now." },
      { status: 500 },
    );
  }
}
