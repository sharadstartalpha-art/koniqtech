import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Gauge,
  Plus,
  RefreshCw,
  ShieldCheck,
  Workflow,
} from "lucide-react";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SessionUser = {
  id?: string;
  role?: string;
  status?: string;
};

function formatDate(value: Date | null | undefined) {
  if (!value) return "Not available";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function statusClasses(status: string) {
  const normalized = status.toLowerCase();

  if (normalized === "active" || normalized === "completed" || normalized === "success") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  }

  if (normalized === "failed" || normalized === "error") {
    return "bg-rose-50 text-rose-700 ring-rose-600/20";
  }

  if (normalized === "running" || normalized === "pending") {
    return "bg-amber-50 text-amber-700 ring-amber-600/20";
  }

  return "bg-slate-100 text-slate-600 ring-slate-500/10";
}

function StatCard({
  title,
  value,
  description,
  icon,
  tone = "blue",
}: {
  title: string;
  value: string | number;
  description: string;
  icon: ReactNode;
  tone?: "blue" | "green" | "amber" | "violet";
}) {
  const tones = {
    blue: "bg-blue-50 text-blue-700",
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{description}</p>
        </div>
        <span className={`rounded-xl p-3 ${tones[tone]}`}>{icon}</span>
      </div>
    </div>
  );
}

function QuickAction({
  href,
  title,
  description,
  icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-300 hover:shadow-sm"
    >
      <span className="rounded-lg bg-blue-50 p-2.5 text-blue-700">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">
          {title}
        </span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">
          {description}
        </span>
      </span>
      <ArrowRight
        size={16}
        className="mt-1 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-700"
      />
    </Link>
  );
}

export default async function AIWorkforcePage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as typeof session.user & SessionUser;
  const role = String(user.role ?? "").toLowerCase();
  const accountStatus = String(user.status ?? "").toLowerCase();

  if (role !== "super_admin" || accountStatus !== "active") {
    redirect("/unauthorized");
  }

  const now = new Date();
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    totalAgents,
    activeAgents,
    draftAgents,
    inactiveAgents,
    recentAgents,
    executionsLast30Days,
    failedExecutionsLast30Days,
    runningExecutions,
    recentExecutions,
    usageLast30Days,
  ] = await Promise.all([
    prisma.aiAgent.count(),
    prisma.aiAgent.count({ where: { status: "active" } }),
    prisma.aiAgent.count({ where: { status: "draft" } }),
    prisma.aiAgent.count({ where: { status: "inactive" } }),
    prisma.aiAgent.findMany({
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        model: true,
        status: true,
        requiresApproval: true,
        canAct: true,
        updatedAt: true,
        organization: {
          select: { name: true },
        },
        _count: {
          select: {
            tools: true,
            workflows: true,
          },
        },
      },
    }),
    prisma.aiExecution.count({
      where: { createdAt: { gte: thirtyDaysAgo } },
    }),
    prisma.aiExecution.count({
      where: {
        createdAt: { gte: thirtyDaysAgo },
        status: { in: ["failed", "error"] },
      },
    }),
    prisma.aiExecution.count({
      where: { status: "running" },
    }),
    prisma.aiExecution.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        agentId: true,
        feature: true,
        status: true,
        model: true,
        totalTokens: true,
        createdAt: true,
      },
    }),
    prisma.aiUsage.aggregate({
      where: { createdAt: { gte: thirtyDaysAgo } },
      _sum: {
        totalTokens: true,
        estimatedCost: true,
      },
    }),
  ]);

  const agentNames = new Map(recentAgents.map((agent) => [agent.id, agent.name]));
  const usage = usageLast30Days._sum;
  const failedRate =
    executionsLast30Days > 0
      ? Math.round((failedExecutionsLast30Days / executionsLast30Days) * 100)
      : 0;

  return (
    <main className="space-y-7 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link href="/admin/ai" className="hover:text-blue-700">
              AI Workforce
            </Link>
            <span>/</span>
            <span className="text-slate-700">Workforce Overview</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            AI Workforce
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
            Monitor the AI agents configured across KoniqTech, review execution
            activity and manage the next stage of your AI sales workforce.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/ai/director"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <BrainCircuit size={16} />
            Ask AI Director
          </Link>
          <Link
            href="/admin/ai/agents"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <Plus size={16} />
            Manage agents
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total configured agents"
          value={totalAgents}
          description="Across all platform organizations"
          icon={<Bot size={20} />}
          tone="blue"
        />
        <StatCard
          title="Active agents"
          value={activeAgents}
          description={`${draftAgents} draft · ${inactiveAgents} inactive`}
          icon={<CheckCircle2 size={20} />}
          tone="green"
        />
        <StatCard
          title="Executions · 30 days"
          value={executionsLast30Days}
          description={`${runningExecutions} currently marked as running`}
          icon={<Activity size={20} />}
          tone="violet"
        />
        <StatCard
          title="Failed execution rate"
          value={`${failedRate}%`}
          description={`${failedExecutionsLast30Days} failed or errored executions in 30 days`}
          icon={<ArrowDownRight size={20} />}
          tone="amber"
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                Agent directory
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Latest updated agent configurations from the database.
              </p>
            </div>
            <Link
              href="/admin/ai/agents"
              className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800"
            >
              View all <ArrowRight size={14} />
            </Link>
          </div>

          {recentAgents.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <Bot className="mx-auto text-slate-400" size={28} />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No AI agents configured yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">
                Your existing AI tables are ready to be managed here. Create
                agent definitions after the Agent Builder and approval flow are
                implemented.
              </p>
              <Link
                href="/admin/ai/agents"
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Open agent management <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {recentAgents.map((agent) => (
                <div
                  key={agent.id}
                  className="rounded-xl border border-slate-100 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 gap-3">
                      <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
                        <Bot size={19} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {agent.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {agent.organization.name} · {agent.model || "Model not set"}
                        </p>
                        {agent.description ? (
                          <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">
                            {agent.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <span
                      className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${statusClasses(agent.status)}`}
                    >
                      {agent.status}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>{agent._count.tools} tools</span>
                    <span>{agent._count.workflows} workflows</span>
                    <span>{agent.requiresApproval ? "Approval required" : "No approval requirement"}</span>
                    <span>{agent.canAct ? "Actions permitted by configuration" : "Advisory configuration"}</span>
                    <span className="sm:ml-auto">Updated {formatDate(agent.updatedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2">
              <Gauge className="text-blue-700" size={19} />
              <h2 className="text-lg font-semibold text-slate-950">
                Workforce health
              </h2>
            </div>
            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-2 flex justify-between text-sm">
                  <span className="text-slate-600">Active agents</span>
                  <span className="font-semibold text-slate-900">
                    {activeAgents} / {totalAgents}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${totalAgents ? (activeAgents / totalAgents) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Draft agents</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {draftAgents}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Inactive agents</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {inactiveAgents}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                This page is monitoring-only. Agent activation and permissions
                must be handled through a separate approval-controlled workflow.
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2">
              <Cpu className="text-violet-700" size={19} />
              <h2 className="text-lg font-semibold text-slate-950">
                AI usage · 30 days
              </h2>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Tokens</p>
                <p className="mt-1 break-all text-lg font-semibold text-slate-900">
                  {(usage.totalTokens ?? 0).toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Estimated cost</p>
                <p className="mt-1 break-all text-lg font-semibold text-slate-900">
                  {usage.estimatedCost?.toString() ?? "0"}
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Cost is the sum recorded in AiUsage. It may not equal the final
              provider invoice.
            </p>
            <Link
              href="/admin/ai-analytics"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800"
            >
              Open AI analytics <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Recent execution activity
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest AI execution records across the platform.
            </p>
          </div>
          <Link
            href="/admin/ai-runtime"
            className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800"
          >
            Open AI runtime <ArrowRight size={14} />
          </Link>
        </div>

        {recentExecutions.length === 0 ? (
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
            <Activity className="mx-auto text-slate-400" size={24} />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No execution records found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              New records will appear here when existing AI features execute.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-3 py-3 font-medium">Agent / feature</th>
                  <th className="px-3 py-3 font-medium">Model</th>
                  <th className="px-3 py-3 font-medium">Tokens</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {recentExecutions.map((execution) => (
                  <tr key={execution.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-800">
                        {execution.agentId
                          ? agentNames.get(execution.agentId) || "Agent execution"
                          : execution.feature}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {execution.feature}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {execution.model || "—"}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-600">
                      {execution.totalTokens.toLocaleString()}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${statusClasses(execution.status)}`}
                      >
                        {execution.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {formatDate(execution.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">
            Workforce management
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Continue building the Director-controlled workforce capabilities.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <QuickAction
            href="/admin/ai/agents"
            title="Agent Builder"
            description="Review and configure agent definitions."
            icon={<Bot size={18} />}
          />
          <QuickAction
            href="/admin/ai/director"
            title="AI Director"
            description="Ask for strategy, analysis and business reports."
            icon={<BrainCircuit size={18} />}
          />
          <QuickAction
            href="/admin/ai/approvals"
            title="Approvals"
            description="Review pending AI actions before activation."
            icon={<ShieldCheck size={18} />}
          />
          <QuickAction
            href="/admin/ai-analytics"
            title="Workforce analytics"
            description="Review performance and usage trends."
            icon={<Workflow size={18} />}
          />
        </div>
      </section>

      <p className="flex items-center gap-2 text-xs text-slate-400">
        <RefreshCw size={13} />
        Data is loaded from the database when this page is requested. Last page
        render: {formatDate(now)}
      </p>
    </main>
  );
}
