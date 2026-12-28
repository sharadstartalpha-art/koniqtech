
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock3,
  Mail,
  PauseCircle,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

function number(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function dateTime(value: Date | null) {
  if (!value) return "Never";

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "active":
    case "completed":
    case "approved":
    case "connected":
      return "bg-emerald-50 text-emerald-700";

    case "paused":
    case "pending":
    case "queued":
    case "draft":
      return "bg-amber-50 text-amber-700";

    case "disabled":
    case "cancelled":
    case "rejected":
    case "failed":
    case "error":
    case "disconnected":
      return "bg-rose-50 text-rose-700";

    case "running":
      return "bg-blue-50 text-blue-700";

    default:
      return "bg-slate-100 text-slate-600";
  }
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle(status)}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function Metric({
  title,
  value,
  detail,
  icon,
}: {
  title: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
}) {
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

      <p className="mt-4 text-3xl font-semibold text-slate-950">
        {number(value)}
      </p>

      <p className="mt-1 text-xs text-slate-500">
        {detail}
      </p>
    </div>
  );
}

export default async function AISalesWorkforcePage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const role = String(
    (session.user as { role?: unknown }).role ?? "",
  )
    .trim()
    .toLowerCase();

  if (role !== "super_admin") {
    redirect("/admin/dashboard");
  }

  /*
   * The AI Sales Workforce belongs to the internal
   * KoniqTech platform organization.
   *
   * Never fall back to a customer organization.
   */
  const platformOrganization =
    await prisma.organization.findUnique({
      where: { slug: "platform" },
      select: {
        id: true,
        name: true,
        slug: true,
      },
    });

  if (!platformOrganization) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/admin/ai-sales"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
        >
          <ArrowLeft size={16} />
          Back to AI Sales Command Center
        </Link>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-xl font-semibold text-amber-950">
            Platform organization not found
          </h1>

          <p className="mt-2 text-sm leading-6 text-amber-900">
            The internal organization with slug
            {" "}
            <strong>platform</strong>
            {" "}
            could not be found. The AI workforce will not
            load records from another organization.
          </p>

          <p className="mt-2 text-sm text-amber-800">
            Verify the internal organization configuration
            before continuing.
          </p>
        </div>
      </div>
    );
  }

  const workspace = await prisma.salesAIWorkspace.findUnique({
    where: {
      organizationId: platformOrganization.id,
    },
    select: {
      id: true,
      name: true,
      enabled: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!workspace) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/admin/ai-sales"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
        >
          <ArrowLeft size={16} />
          Back to AI Sales Command Center
        </Link>

        <section className="rounded-3xl bg-slate-950 p-7 text-white">
          <div className="flex items-center gap-3">
            <Bot size={28} />
            <div>
              <p className="text-sm text-blue-200">
                KONIQTECH AI WORKFORCE
              </p>
              <h1 className="text-2xl font-semibold">
                Workforce Management
              </h1>
            </div>
          </div>
        </section>

        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6">
          <h2 className="text-lg font-semibold text-blue-950">
            Workforce workspace has not been initialized
          </h2>

          <p className="mt-2 text-sm leading-6 text-blue-900">
            The platform organization exists, but no
            SalesAIWorkspace record has been created yet.
            No customer organization will be used as a
            fallback.
          </p>

          <p className="mt-3 text-sm font-medium text-blue-900">
            Next step: initialize the platform AI workforce
            workspace through a protected Super Admin setup
            workflow.
          </p>
        </div>
      </div>
    );
  }

  const [
    agents,
    totalAgents,
    activeAgents,
    pausedAgents,
    draftAgents,
    disabledAgents,
    totalTasks,
    runningTasks,
    queuedTasks,
    waitingApprovalTasks,
    completedTasks,
    failedTasks,
    pendingApprovals,
    totalIntegrations,
    connectedIntegrations,
  ] = await Promise.all([
    prisma.salesAIAgent.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { updatedAt: "desc" },
      take: 50,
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

    prisma.salesAITask.count({
      where: { workspaceId: workspace.id },
    }),

    prisma.salesAITask.count({
      where: {
        workspaceId: workspace.id,
        status: "running",
      },
    }),

    prisma.salesAITask.count({
      where: {
        workspaceId: workspace.id,
        status: "queued",
      },
    }),

    prisma.salesAITask.count({
      where: {
        workspaceId: workspace.id,
        status: "waiting_approval",
      },
    }),

    prisma.salesAITask.count({
      where: {
        workspaceId: workspace.id,
        status: "completed",
      },
    }),

    prisma.salesAITask.count({
      where: {
        workspaceId: workspace.id,
        status: "failed",
      },
    }),

    prisma.salesAIApproval.count({
      where: {
        workspaceId: workspace.id,
        status: "pending",
      },
    }),

    prisma.salesAIIntegration.count({
      where: { workspaceId: workspace.id },
    }),

    prisma.salesAIIntegration.count({
      where: {
        workspaceId: workspace.id,
        status: "connected",
      },
    }),
  ]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">

      {/* Header */}
      <section className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <Link
              href="/admin/ai-sales"
              className="mb-5 inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white"
            >
              <ArrowLeft size={15} />
              AI Sales Command Center
            </Link>

            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-blue-200">
              <Sparkles size={15} />
              KONIQTECH AI WORKFORCE
            </div>

            <h1 className="mt-3 text-3xl font-semibold tracking-tight">
              Agent Workforce
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
              Manage the AI agents responsible for prospect
              research, outreach, qualification, scheduling
              and sales intelligence.
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 lg:min-w-64">
            <p className="text-xs text-slate-300">
              Workspace status
            </p>

            <div className="mt-2 flex items-center gap-2">
              {workspace.enabled ? (
                <CheckCircle2
                  size={19}
                  className="text-emerald-400"
                />
              ) : (
                <PauseCircle
                  size={19}
                  className="text-amber-300"
                />
              )}

              <span className="font-semibold">
                {workspace.enabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <p className="mt-2 text-xs text-slate-400">
              {workspace.name}
            </p>

            <Link
              href="/admin/ai-sales/workforce/new"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
            >
              <Sparkles size={16} />
              Open agent setup
            </Link>
            <p className="mt-2 text-center text-[11px] text-slate-400">
              New agents remain drafts and require review.
            </p>
          </div>
        </div>
      </section>

      {/* Overview */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">
            Agent overview
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Live counts for the internal platform workforce.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            title="Total agents"
            value={totalAgents}
            detail="Configured workforce agents"
            icon={<Bot size={19} />}
          />

          <Metric
            title="Active agents"
            value={activeAgents}
            detail="Agents marked active"
            icon={<CheckCircle2 size={19} />}
          />

          <Metric
            title="Paused agents"
            value={pausedAgents}
            detail="Agents temporarily paused"
            icon={<PauseCircle size={19} />}
          />

          <Metric
            title="Draft agents"
            value={draftAgents}
            detail="Agents not yet activated"
            icon={<Sparkles size={19} />}
          />
        </div>
      </section>

      {/* Workload */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">
            Workforce activity
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Task processing and approval workload.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            title="Total tasks"
            value={totalTasks}
            detail="All recorded workforce tasks"
            icon={<Workflow size={19} />}
          />

          <Metric
            title="Running"
            value={runningTasks}
            detail="Tasks currently marked running"
            icon={<Activity size={19} />}
          />

          <Metric
            title="Queued"
            value={queuedTasks}
            detail="Tasks waiting to be processed"
            icon={<Clock3 size={19} />}
          />

          <Metric
            title="Awaiting approval"
            value={pendingApprovals + waitingApprovalTasks}
            detail="Pending approvals and task holds"
            icon={<ShieldCheck size={19} />}
          />
        </div>
      </section>

      {/* Other metrics */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">
            Completed tasks
          </p>
          <p className="mt-2 text-2xl font-semibold text-emerald-700">
            {number(completedTasks)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">
            Failed tasks
          </p>
          <p className="mt-2 text-2xl font-semibold text-rose-700">
            {number(failedTasks)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">
            Disabled agents
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-700">
            {number(disabledAgents)}
          </p>
        </div>
      </section>

      {/* Agents */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Registered AI agents
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Agent identities, responsibilities and operating limits.
            </p>
          </div>

          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
            {number(agents.length)} shown
          </span>
        </div>

        {agents.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center">
            <Bot
              size={30}
              className="mx-auto text-slate-400"
            />

            <h3 className="mt-3 font-semibold text-slate-800">
              No AI agents created yet
            </h3>

            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">
              Your workforce workspace is ready, but agent
              records have not been registered. The next
              implementation step will add a controlled
              agent creation process.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {agents.map((agent) => (
             <Link
  key={agent.id}
  href={`/admin/ai-sales/workforce/${agent.id}`}
  className="block rounded-2xl border border-slate-200 p-5 transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="rounded-xl bg-blue-50 p-3 text-blue-700">
                      <Bot size={22} />
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-950">
                        {agent.name}
                      </h3>

                      <p className="mt-0.5 text-xs text-slate-500">
                        {agent.agentType.replaceAll("_", " ")}
                      </p>
                    </div>
                  </div>

                  <StatusBadge status={agent.status} />
                </div>

                {agent.description && (
                  <p className="mt-4 text-sm leading-6 text-slate-600">
                    {agent.description}
                  </p>
                )}

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">
                      Agent identity
                    </span>
                    <span className="max-w-[65%] truncate text-right font-medium text-slate-800">
                      {agent.emailAddress || "Not assigned"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">
                      Model
                    </span>
                    <span className="font-medium text-slate-800">
                      {agent.model || "Default"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">
                      Daily task limit
                    </span>
                    <span className="font-medium text-slate-800">
                      {number(agent.dailyTaskLimit)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">
                      Approval required
                    </span>
                    <span className="font-medium text-slate-800">
                      {agent.requiresApproval ? "Yes" : "No"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">
                      Last run
                    </span>
                    <span className="text-right text-xs text-slate-600">
                      {dateTime(agent.lastRunAt)}
                    </span>
                  </div>
                </div>

                {agent.capabilities.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Capabilities
                    </p>

                    <div className="flex flex-wrap gap-2">
                      {agent.capabilities.slice(0, 8).map((capability) => (
                        <span
                          key={capability}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-600"
                        >
                          {capability.replaceAll("_", " ")}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <p className="mt-4 text-xs text-slate-400">
                  Updated {dateTime(agent.updatedAt)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Integrations and approvals */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-50 p-3 text-blue-700">
              <Mail size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                Agent integrations
              </h2>
              <p className="text-sm text-slate-500">
                Connected communication and service accounts.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">
                Total integrations
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-950">
                {number(totalIntegrations)}
              </p>
            </div>

            <div className="rounded-xl bg-emerald-50 p-4">
              <p className="text-xs text-emerald-700">
                Connected
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-800">
                {number(connectedIntegrations)}
              </p>
            </div>
          </div>

          <p className="mt-3 text-xs leading-5 text-slate-500">
            Credentials are not displayed on this page.
            Integration management will use protected
            server-side workflows.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-700">
              <ShieldCheck size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                Approval controls
              </h2>
              <p className="text-sm text-slate-500">
                Human review before sensitive actions.
              </p>
            </div>
          </div>

          <p className="mt-5 text-3xl font-semibold text-slate-950">
            {number(pendingApprovals)}
          </p>

          <p className="mt-1 text-sm text-slate-500">
            Pending approval requests
          </p>

          <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            Sending campaigns, external communications,
            booking changes and other sensitive actions
            must follow their configured approval rules.
          </div>
        </div>
      </section>

      {/* Safety notice */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck
            size={20}
            className="mt-0.5 shrink-0 text-slate-600"
          />

          <div>
            <h2 className="font-semibold text-slate-900">
              Workforce safety and control
            </h2>

            <p className="mt-1 text-sm leading-6 text-slate-600">
              This page is currently a read-only management
              view. It does not activate, pause, disable or
              create agents, and it does not execute tasks.
              Those operations will be implemented through
              authenticated APIs with audit logging and
              explicit approval controls.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <span>
          Workspace created {dateTime(workspace.createdAt)}
        </span>

        <span>
          Platform organization: {platformOrganization.slug}
        </span>
      </div>
    </div>
  );
}
