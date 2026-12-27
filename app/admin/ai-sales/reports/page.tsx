import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock3,
  Database,
  FileBarChart2,
  Globe2,
  Layers3,
  ShieldCheck,
  Users,
} from "lucide-react";

import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

const RANGE_OPTIONS = [7, 30, 90] as const;
type RangeDays = (typeof RANGE_OPTIONS)[number];

type PageProps = {
  searchParams: Promise<{ range?: string }>;
};

function getRangeDays(value?: string): RangeDays {
  const parsed = Number(value);
  return RANGE_OPTIONS.includes(parsed as RangeDays)
    ? (parsed as RangeDays)
    : 30;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatPercent(value: number, total: number) {
  if (!total) return "0%";
  return `${Math.round((value / total) * 100)}%`;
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

function normalizeStatus(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function isSuccessfulStatus(value: string) {
  return ["success", "succeeded", "completed", "complete"].includes(
    normalizeStatus(value),
  );
}

function isFailedStatus(value: string) {
  return ["failed", "failure", "error", "cancelled", "canceled"].includes(
    normalizeStatus(value),
  );
}

function MetricCard({
  label,
  value,
  description,
  icon,
}: {
  label: string;
  value: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="rounded-xl bg-slate-100 p-2 text-slate-700">{icon}</span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const normalized = normalizeStatus(status);
  const successful = isSuccessfulStatus(status);
  const failed = isFailedStatus(status);
  const classes = successful
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : failed
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : "border-amber-200 bg-amber-50 text-amber-700";

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${classes}`}
    >
      {normalized.replace(/_/g, " ") || "unknown"}
    </span>
  );
}

export default async function AiSalesReportsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const rangeDays = getRangeDays(params.range);
  const since = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

  let databaseAvailable = true;
  let loadError = "";
  let metrics = {
    executions: 0,
    successfulExecutions: 0,
    failedExecutions: 0,
    pendingApprovals: 0,
    totalAgents: 0,
    activeAgents: 0,
    totalLeads: 0,
    totalConversations: 0,
    activeWorkflows: 0,
  };
  let recentExecutions: Array<{
    id: string;
    feature: string;
    status: string;
    model: string | null;
    createdAt: Date;
    error: string | null;
  }> = [];
  let featureBreakdown: Array<{ feature: string; count: number }> = [];

  try {
    const [
      executions,
      totalExecutions,
      pendingApprovals,
      totalAgents,
      activeAgents,
      totalLeads,
      totalConversations,
      activeWorkflows,
    ] = await Promise.all([
      prisma.aiExecution.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: 500,
        select: {
          id: true,
          feature: true,
          status: true,
          model: true,
          createdAt: true,
          error: true,
        },
      }),
      prisma.aiExecution.count({ where: { createdAt: { gte: since } } }),
      prisma.aiApproval.count({ where: { status: "pending" } }),
      prisma.aiAgent.count(),
      prisma.aiAgent.count({ where: { status: "active" } }),
      prisma.lead.count(),
      prisma.aiConversation.count(),
      prisma.aiWorkflow.count({ where: { status: "active" } }),
    ]);

    recentExecutions = executions.slice(0, 12);
    const successfulExecutions = executions.filter((item) =>
      isSuccessfulStatus(item.status),
    ).length;
    const failedExecutions = executions.filter((item) =>
      isFailedStatus(item.status),
    ).length;

    const featureCounts = new Map<string, number>();
    for (const execution of executions) {
      const feature = execution.feature?.trim() || "Unspecified";
      featureCounts.set(feature, (featureCounts.get(feature) ?? 0) + 1);
    }
    featureBreakdown = Array.from(featureCounts.entries())
      .map(([feature, count]) => ({ feature, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    metrics = {
      executions: totalExecutions,
      successfulExecutions,
      failedExecutions,
      pendingApprovals,
      totalAgents,
      activeAgents,
      totalLeads,
      totalConversations,
      activeWorkflows,
    };
  } catch (error) {
    databaseAvailable = false;
    loadError =
      error instanceof Error
        ? error.message
        : "The report data could not be loaded.";
    console.error("AI Sales reports could not be loaded:", error);
  }

  const successRate = formatPercent(
    metrics.successfulExecutions,
    metrics.successfulExecutions + metrics.failedExecutions,
  );
  const classifiedExecutions =
    metrics.successfulExecutions + metrics.failedExecutions;
  const maxFeatureCount = Math.max(
    1,
    ...featureBreakdown.map((item) => item.count),
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <FileBarChart2 size={14} /> AI Sales Analytics
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Reports &amp; performance
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
              Review AI workforce activity, execution outcomes, approvals and
              the wider sales-operation footprint using the existing KoniqTech
              database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {RANGE_OPTIONS.map((days) => (
              <Link
                key={days}
                href={`/admin/ai-sales/reports?range=${days}`}
                aria-current={rangeDays === days ? "page" : undefined}
                className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                  rangeDays === days
                    ? "border-white bg-white text-slate-950"
                    : "border-white/20 bg-white/10 text-white hover:bg-white/15"
                }`}
              >
                {days} days
              </Link>
            ))}
          </div>
        </div>
      </section>

      {!databaseAvailable && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Database size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Report data is temporarily unavailable.</p>
            <p className="mt-1 text-amber-800">
              The page is available, but the database query did not complete.
              Check the server logs before relying on any report figures.
            </p>
            {loadError ? (
              <p className="mt-2 break-words text-xs text-amber-700">
                Details: {loadError}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={`AI executions · ${rangeDays} days`}
          value={formatNumber(metrics.executions)}
          description="Recorded executions in the selected period"
          icon={<Activity size={18} />}
        />
        <MetricCard
          label="Execution success rate"
          value={successRate}
          description={`${formatNumber(metrics.successfulExecutions)} successful · ${formatNumber(metrics.failedExecutions)} failed`}
          icon={<CheckCircle2 size={18} />}
        />
        <MetricCard
          label="Pending approvals"
          value={formatNumber(metrics.pendingApprovals)}
          description="Approval requests currently awaiting review"
          icon={<ShieldCheck size={18} />}
        />
        <MetricCard
          label="Active AI agents"
          value={formatNumber(metrics.activeAgents)}
          description={`${formatNumber(metrics.totalAgents)} configured agents in total`}
          icon={<Bot size={18} />}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                Execution activity by feature
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Distribution across the latest {rangeDays} days. Based on up to
                500 retrieved execution records.
              </p>
            </div>
            <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
              <Layers3 size={18} />
            </span>
          </div>

          {featureBreakdown.length ? (
            <div className="mt-6 space-y-5">
              {featureBreakdown.map((item) => (
                <div key={item.feature}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-slate-700">
                      {item.feature}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {formatNumber(item.count)}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{
                        width: `${Math.max(3, (item.count / maxFeatureCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center">
              <Activity className="mx-auto text-slate-300" size={28} />
              <p className="mt-3 text-sm font-medium text-slate-700">
                No execution activity found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Feature usage will appear here when AI executions are recorded.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-950">
            Sales operations snapshot
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Current database totals, independent of the selected date range.
          </p>
          <div className="mt-5 divide-y divide-slate-100">
            <div className="flex items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-violet-50 p-2 text-violet-700">
                  <Users size={17} />
                </span>
                <span className="text-sm text-slate-600">Total leads</span>
              </div>
              <span className="font-semibold tabular-nums text-slate-950">
                {formatNumber(metrics.totalLeads)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-cyan-50 p-2 text-cyan-700">
                  <Globe2 size={17} />
                </span>
                <span className="text-sm text-slate-600">AI conversations</span>
              </div>
              <span className="font-semibold tabular-nums text-slate-950">
                {formatNumber(metrics.totalConversations)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
                  <Activity size={17} />
                </span>
                <span className="text-sm text-slate-600">Active workflows</span>
              </div>
              <span className="font-semibold tabular-nums text-slate-950">
                {formatNumber(metrics.activeWorkflows)}
              </span>
            </div>
          </div>
          <div className="mt-4 rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <ShieldCheck size={16} /> Execution outcome coverage
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {formatNumber(classifiedExecutions)} of {formatNumber(metrics.executions)}
              {" "}retrieved-period executions have a recognized success or failure
              status. Other statuses are not included in the success-rate calculation.
            </p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Recent AI executions
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest execution records within the selected reporting period.
            </p>
          </div>
          <Link
            href="/admin/ai-sales/workforce"
            className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800"
          >
            View workforce <ArrowRight size={15} />
          </Link>
        </div>

        {recentExecutions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3 font-semibold">Feature</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Model</th>
                  <th className="px-6 py-3 font-semibold">Created</th>
                  <th className="px-6 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentExecutions.map((execution) => (
                  <tr key={execution.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <span className="font-medium text-slate-900">
                        {execution.feature || "Unspecified"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <StatusPill status={execution.status} />
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      {execution.model || "—"}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                      {formatDate(execution.createdAt)}
                    </td>
                    <td className="max-w-[260px] px-6 py-4">
                      {execution.error ? (
                        <span className="inline-flex items-start gap-1.5 text-xs text-rose-700">
                          <AlertCircle size={14} className="mt-0.5 shrink-0" />
                          <span className="line-clamp-2">{execution.error}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">No error recorded</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center">
            <Clock3 className="mx-auto text-slate-300" size={28} />
            <p className="mt-3 text-sm font-medium text-slate-700">
              No recent executions
            </p>
            <p className="mt-1 text-xs text-slate-500">
              There are no AI execution records in this reporting period.
            </p>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h2 className="font-semibold text-slate-900">Need a deeper review?</h2>
          <p className="mt-1 text-sm text-slate-500">
            Open approvals to review pending decisions or the AI Director to ask
            for an operational analysis.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/ai-sales/approvals"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ShieldCheck size={16} /> Approvals
          </Link>
          <Link
            href="/admin/ai-sales/director"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            AI Director <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </div>
  );
}
