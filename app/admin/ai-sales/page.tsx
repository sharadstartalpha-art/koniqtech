
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Compass,
  Mail,
  MessageSquareText,
  Phone,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Workflow,
  Zap,
} from "lucide-react";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

type MetricCardProps = {
  title: string;
  value: number;
  description: string;
  icon: ReactNode;
};

type RecentTask = {
  id: string;
  title: string;
  taskType: string;
  status: string;
  createdAt: Date;
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function MetricCard({
  title,
  value,
  description,
  icon,
}: MetricCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">
          {title}
        </p>
        <span className="rounded-xl bg-slate-100 p-2 text-slate-700">
          {icon}
        </span>
      </div>

      <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">
        {formatNumber(value)}
      </p>

      <p className="mt-1 text-xs text-slate-500">
        {description}
      </p>
    </div>
  );
}

function ModuleCard({
  icon,
  title,
  description,
  phase,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  phase: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-xl bg-blue-50 p-3 text-blue-700">
          {icon}
        </span>

        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {phase}
        </span>
      </div>

      <h3 className="mt-4 font-semibold text-slate-900">
        {title}
      </h3>

      <p className="mt-1 text-sm leading-6 text-slate-500">
        {description}
      </p>
    </div>
  );
}

export default async function AISalesCommandCenterPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as typeof session.user & {
    id?: string;
    role?: string;
    accountType?: string;
    status?: string;
  };

  const role = String(user.role ?? "").trim().toLowerCase();
  const accountType = String(user.accountType ?? "")
    .trim()
    .toLowerCase();
  const status = String(user.status ?? "").trim().toLowerCase();

  if (
    role !== "super_admin" ||
    accountType !== "internal" ||
    status !== "active"
  ) {
    redirect("/admin/dashboard");
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const emptyMetrics = {
    totalAgents: 0,
    activeAgents: 0,
    activeCampaigns: 0,
    pendingApprovals: 0,
    tasks24h: 0,
    conversations: 0,
    totalLeads: 0,
  };

  let metrics = { ...emptyMetrics };
  let recentTasks: RecentTask[] = [];
  let databaseAvailable = true;
  let workspaceEnabled = false;

  try {
    // The AI Sales Workforce belongs to the platform organization.
    const platformOrganization = await prisma.organization.findUnique({
      where: {
        slug: "platform",
      },
      select: {
        id: true,
      },
    });

    if (!platformOrganization) {
      throw new Error("PLATFORM_ORGANIZATION_NOT_FOUND");
    }

    const workspace = await prisma.salesAIWorkspace.findUnique({
      where: {
        organizationId: platformOrganization.id,
      },
      select: {
        id: true,
        enabled: true,
      },
    });

    if (workspace) {
      workspaceEnabled = workspace.enabled;

      const [
        totalAgents,
        activeAgents,
        activeCampaigns,
        pendingApprovals,
        tasks24h,
        conversations,
        tasks,
      ] = await Promise.all([
        prisma.salesAIAgent.count({
          where: {
            workspaceId: workspace.id,
          },
        }),

        prisma.salesAIAgent.count({
          where: {
            workspaceId: workspace.id,
            status: "active",
          },
        }),

        prisma.salesAICampaign.count({
          where: {
            workspaceId: workspace.id,
            status: "active",
          },
        }),

        prisma.salesAIApproval.count({
          where: {
            workspaceId: workspace.id,
            status: "pending",
          },
        }),

        prisma.salesAITask.count({
          where: {
            workspaceId: workspace.id,
            createdAt: {
              gte: since,
            },
          },
        }),

        prisma.salesAIConversation.count({
          where: {
            workspaceId: workspace.id,
          },
        }),

        prisma.salesAITask.findMany({
          where: {
            workspaceId: workspace.id,
          },
          take: 6,
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            title: true,
            taskType: true,
            status: true,
            createdAt: true,
          },
        }),
      ]);

      metrics = {
        ...metrics,
        totalAgents,
        activeAgents,
        activeCampaigns,
        pendingApprovals,
        tasks24h,
        conversations,
      };

      recentTasks = tasks;
    }

    // Existing CRM lead count is retained.
    metrics.totalLeads = await prisma.lead.count();
  } catch (error) {
    databaseAvailable = false;

    console.error(
      "AI Sales Command Center metrics error:",
      error,
    );
  }

  const modules = [
    {
      title: "Lead Finder & Research",
      description:
        "Discover target businesses, research prospects and identify potential customers.",
      icon: <Compass size={20} />,
      phase: "Phase 2",
    },
    {
      title: "CRM Data Agent",
      description:
        "Organize prospect records, detect duplicates and maintain sales data.",
      icon: <Workflow size={20} />,
      phase: "Phase 3",
    },
    {
      title: "Email Sales Agent",
      description:
        "Prepare personalized outreach, manage follow-ups and track replies.",
      icon: <Mail size={20} />,
      phase: "Phase 4",
    },
    {
      title: "Qualification Agent",
      description:
        "Evaluate prospect fit, buying intent and readiness for a product demo.",
      icon: <Target size={20} />,
      phase: "Phase 5",
    },
    {
      title: "Calendar & Demo Agent",
      description:
        "Check the Super Admin calendar and coordinate demo appointments.",
      icon: <CalendarDays size={20} />,
      phase: "Phase 6",
    },
    {
      title: "Voice Sales Agent",
      description:
        "Handle approved business calls, qualification and demo follow-ups.",
      icon: <Phone size={20} />,
      phase: "Phase 7",
    },
    {
      title: "LinkedIn Assistant",
      description:
        "Support compliant, human-reviewed LinkedIn prospecting and follow-ups.",
      icon: <Users size={20} />,
      phase: "Phase 8",
    },
    {
      title: "Sales Analytics",
      description:
        "Measure outreach, qualified prospects, demos, conversions and costs.",
      icon: <Activity size={20} />,
      phase: "Phase 9",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      {/* Header */}
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-sm sm:px-8">
        <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <Sparkles size={14} />
              KONIQTECH AI WORKFORCE
            </div>

            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              AI Sales Command Center
            </h1>

            <p className="mt-3 text-sm leading-6 text-slate-300">
              Your central control room to manage the AI Sales
              Director, sales agents, prospect discovery,
              approvals and business growth.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} />
                Super Admin control
              </span>

              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} />
                Protected workspace
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/admin/ai-sales/director"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
            >
              <MessageSquareText size={17} />
              Talk to AI Director
            </Link>
          </div>
        </div>
      </section>

      {/* Database warning */}
      {!databaseAvailable && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            Live metrics are temporarily unavailable.
          </p>
          <p className="mt-1">
            The dashboard is available, but database statistics
            could not be loaded. Check the server logs.
          </p>
        </div>
      )}

      {/* Workspace status */}
      <section className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-semibold text-slate-950">
            AI Sales Workforce workspace
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            The workspace and agent activation are controlled separately.
          </p>
        </div>

        <span
          className={`inline-flex w-fit items-center rounded-full px-3 py-1.5 text-xs font-semibold ${
            workspaceEnabled
              ? "bg-emerald-50 text-emerald-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          {workspaceEnabled ? "Enabled" : "Disabled"}
        </span>
      </section>

      {/* Metrics */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">
            Workforce overview
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Live metrics from the AI Sales Workforce database.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Configured AI agents"
            value={metrics.totalAgents}
            description={`${formatNumber(metrics.activeAgents)} active`}
            icon={<Bot size={18} />}
          />

          <MetricCard
            title="Active campaigns"
            value={metrics.activeCampaigns}
            description="Campaigns marked active"
            icon={<Workflow size={18} />}
          />

          <MetricCard
            title="Pending approvals"
            value={metrics.pendingApprovals}
            description="Waiting for review"
            icon={<ShieldCheck size={18} />}
          />

          <MetricCard
            title="Tasks · 24 hours"
            value={metrics.tasks24h}
            description="AI workforce tasks created"
            icon={<Zap size={18} />}
          />
        </div>
      </section>

      {/* Business data */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">
            CRM leads
          </p>
          <p className="mt-3 text-3xl font-semibold text-slate-950">
            {formatNumber(metrics.totalLeads)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Existing platform CRM lead records
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">
            AI conversations
          </p>
          <p className="mt-3 text-3xl font-semibold text-slate-950">
            {formatNumber(metrics.conversations)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Conversations in the AI Sales workspace
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">
            Active AI agents
          </p>
          <p className="mt-3 text-3xl font-semibold text-slate-950">
            {formatNumber(metrics.activeAgents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Agents with active database status
          </p>
        </div>
      </section>

      {/* Director */}
      <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-white p-3 text-blue-700 shadow-sm">
              <BrainCircuit size={25} />
            </div>

            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                AI Sales Director
              </h2>

              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
                Your central AI business assistant. Discuss
                sales strategy, review business performance
                and plan workforce operations using the
                available platform data.
              </p>

              <p className="mt-2 text-xs font-medium text-blue-800">
                Text and voice interface · Advisory mode
              </p>
            </div>
          </div>

          <Link
            href="/admin/ai-sales/director"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800"
          >
            Open Director
            <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      {/* Modules */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">
            AI Sales Workforce modules
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Planned rollout of the nine AI Sales Workforce phases.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map((module) => (
            <ModuleCard
              key={module.title}
              title={module.title}
              description={module.description}
              icon={module.icon}
              phase={module.phase}
            />
          ))}
        </div>
      </section>

      {/* Demo policy */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
            <CalendarDays size={21} />
          </div>

          <div>
            <h2 className="font-semibold text-slate-950">
              Demo appointment policy
            </h2>

            <p className="mt-1 text-sm leading-6 text-slate-600">
              The Super Admin is the default demo presenter.
              The Calendar Agent will check the Super Admin&apos;s
              availability. If unavailable, it will request
              manual presenter assignment instead of
              automatically transferring the appointment.
            </p>
          </div>
        </div>
      </section>

      {/* Recent tasks */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Recent AI workforce tasks
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Latest tasks recorded in the AI Sales workspace.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
            <Clock3 size={13} />
            Latest 6 records
          </span>
        </div>

        {recentTasks.length === 0 ? (
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-9 text-center">
            <Activity
              className="mx-auto text-slate-400"
              size={24}
            />

            <p className="mt-2 text-sm font-medium text-slate-700">
              No AI workforce tasks yet
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Tasks will appear here when the AI workforce
              begins processing approved work.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-3 py-3 font-medium">
                    Task
                  </th>
                  <th className="px-3 py-3 font-medium">
                    Type
                  </th>
                  <th className="px-3 py-3 font-medium">
                    Status
                  </th>
                  <th className="px-3 py-3 font-medium">
                    Created
                  </th>
                </tr>
              </thead>

              <tbody>
                {recentTasks.map((task) => {
                  const normalizedStatus =
                    task.status.toLowerCase();

                  const failed =
                    normalizedStatus.includes("fail") ||
                    normalizedStatus.includes("error");

                  const completed =
                    normalizedStatus === "completed";

                  const statusClass = failed
                    ? "bg-rose-50 text-rose-700"
                    : completed
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600";

                  return (
                    <tr
                      key={task.id}
                      className="border-b border-slate-50 last:border-0"
                    >
                      <td className="px-3 py-3 font-medium text-slate-800">
                        {task.title}
                      </td>

                      <td className="px-3 py-3 text-slate-500">
                        {task.taskType}
                      </td>

                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClass}`}
                        >
                          {task.status}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-slate-500">
                        {formatDate(task.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs leading-5 text-slate-400">
        Metrics are read from the platform AI Sales workspace.
        This dashboard does not activate agents, send outreach,
        place calls, book appointments or change campaign settings.
      </p>
    </div>
  );
}
