import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Compass,
  Database,
  Globe2,
  MessageSquareText,
  Radio,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Workflow,
  Zap,
} from "lucide-react";

import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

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
  label,
  value,
  description,
  icon,
  href,
}: {
  label: string;
  value: string;
  description: string;
  icon: ReactNode;
  href?: string;
}) {
  const content = (
    <div className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="rounded-xl bg-slate-100 p-2 text-slate-700">{icon}</span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );

  return href ? <Link href={href} className="block">{content}</Link> : content;
}

function QuickLink({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-sm"
    >
      <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">{title}</span>
          <ArrowRight size={15} className="shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-blue-600" />
        </span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>
      </span>
    </Link>
  );
}

export default async function AICommandCenterPage() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  let metrics = {
    totalAgents: 0,
    activeAgents: 0,
    activeWorkflows: 0,
    pendingApprovals: 0,
    executions24h: 0,
    conversations: 0,
    totalLeads: 0,
  };

  let recentExecutions: Array<{
    id: string;
    feature: string;
    status: string;
    model: string | null;
    createdAt: Date;
    error: string | null;
  }> = [];

  let databaseAvailable = true;

  try {
    const [
      totalAgents,
      activeAgents,
      activeWorkflows,
      pendingApprovals,
      executions24h,
      conversations,
      totalLeads,
      executions,
    ] = await Promise.all([
      prisma.aiAgent.count(),
      prisma.aiAgent.count({ where: { status: "active" } }),
      prisma.aiWorkflow.count({ where: { status: "active" } }),
      prisma.aiApproval.count({ where: { status: "pending" } }),
      prisma.aiExecution.count({ where: { createdAt: { gte: since } } }),
      prisma.aiConversation.count(),
      prisma.lead.count(),
      prisma.aiExecution.findMany({
        take: 6,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          feature: true,
          status: true,
          model: true,
          createdAt: true,
          error: true,
        },
      }),
    ]);

    metrics = {
      totalAgents,
      activeAgents,
      activeWorkflows,
      pendingApprovals,
      executions24h,
      conversations,
      totalLeads,
    };
    recentExecutions = executions;
  } catch (error) {
    databaseAvailable = false;
    console.error("AI Sales Command Center metrics could not be loaded:", error);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <Sparkles size={14} /> KoniqTech AI Workforce
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">AI Sales Command Center</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
              Your central control room for AI sales operations, prospect discovery, approvals, workforce activity and growth decisions.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/admin/ai-sales/director"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
            >
              <MessageSquareText size={17} /> Talk to AI Director
            </Link>
            <Link
              href="/admin/ai-sales/workforce"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
            >
              <Users size={17} /> View workforce
            </Link>
          </div>
        </div>
      </section>

      {!databaseAvailable && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Database size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Live AI metrics are temporarily unavailable.</p>
            <p className="mt-1 text-amber-800">The page is still available, but the database metrics could not be loaded. Check the server logs before relying on the figures.</p>
          </div>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Configured AI agents" value={formatNumber(metrics.totalAgents)} description={`${formatNumber(metrics.activeAgents)} currently active`} icon={<Bot size={18} />} href="/admin/ai-sales/workforce" />
        <MetricCard label="Active AI workflows" value={formatNumber(metrics.activeWorkflows)} description="Workflows marked active in the database" icon={<Workflow size={18} />} />
        <MetricCard label="Pending approvals" value={formatNumber(metrics.pendingApprovals)} description="Actions waiting for review" icon={<ShieldCheck size={18} />} />
        <MetricCard label="AI executions · 24 hours" value={formatNumber(metrics.executions24h)} description="Recorded execution activity" icon={<Activity size={18} />} href="/admin/ai-runtime" />
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.35fr_0.85fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">AI operations overview</h2>
              <p className="mt-1 text-sm text-slate-500">Live totals from the existing KoniqTech database.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 size={13} /> Database metrics
            </span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-slate-500"><Users size={15} /><span className="text-xs">CRM leads</span></div>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{formatNumber(metrics.totalLeads)}</p>
              <p className="mt-1 text-xs text-slate-500">Across all organizations</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-slate-500"><MessageSquareText size={15} /><span className="text-xs">AI conversations</span></div>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{formatNumber(metrics.conversations)}</p>
              <p className="mt-1 text-xs text-slate-500">Recorded conversations</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-slate-500"><Zap size={15} /><span className="text-xs">Active workers</span></div>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{formatNumber(metrics.activeAgents)}</p>
              <p className="mt-1 text-xs text-slate-500">Agents with active status</p>
            </div>
          </div>
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 p-4">
            <div className="flex items-start gap-3">
              <BrainCircuit className="mt-0.5 text-blue-700" size={19} />
              <div>
                <p className="text-sm font-semibold text-slate-900">AI Director intelligence layer</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  The AI Director is available for business analysis and operational questions. It uses platform data and distinguishes measured results from recommendations.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-950">Control priorities</h2>
          <p className="mt-1 text-sm text-slate-500">The controls planned for the AI Workforce rollout.</p>
          <div className="mt-5 space-y-4">
            <div className="flex gap-3">
              <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><ShieldCheck size={17} /></span>
              <div><p className="text-sm font-medium text-slate-900">Super Admin approvals</p><p className="mt-0.5 text-xs leading-5 text-slate-500">Review campaigns, spending and high-impact actions before activation.</p></div>
            </div>
            <div className="flex gap-3">
              <span className="rounded-lg bg-blue-50 p-2 text-blue-700"><Globe2 size={17} /></span>
              <div><p className="text-sm font-medium text-slate-900">Country-level controls</p><p className="mt-0.5 text-xs leading-5 text-slate-500">Configure markets, local rules, languages and regional limits.</p></div>
            </div>
            <div className="flex gap-3">
              <span className="rounded-lg bg-violet-50 p-2 text-violet-700"><Radio size={17} /></span>
              <div><p className="text-sm font-medium text-slate-900">Channel-level controls</p><p className="mt-0.5 text-xs leading-5 text-slate-500">Enable and pause approved communication channels independently.</p></div>
            </div>
            <div className="flex gap-3">
              <span className="rounded-lg bg-amber-50 p-2 text-amber-700"><Clock3 size={17} /></span>
              <div><p className="text-sm font-medium text-slate-900">Emergency stop and audit</p><p className="mt-0.5 text-xs leading-5 text-slate-500">Stop execution and retain an auditable record of actions.</p></div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-950">AI workforce tools</h2>
          <p className="mt-1 text-sm text-slate-500">Manage the migrated AI Sales modules and open the existing supporting tools.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <QuickLink href="/admin/ai-sales/lead-discovery" icon={<Compass size={18} />} title="Lead Finder" description="Discover prospective businesses using the existing lead research workflow." />
          <QuickLink href="/admin/ai-sales/qualification" icon={<Target size={18} />} title="Lead Qualification" description="Review and qualify potential customers." />
          <QuickLink href="/admin/ai-sales/workforce" icon={<Users size={18} />} title="AI Workforce" description="Review the existing AI worker dashboard." />
          <QuickLink href="/admin/ai-analytics" icon={<Activity size={18} />} title="AI Analytics" description="Open the current AI analytics module." />
          <QuickLink href="/admin/ai-runtime" icon={<Zap size={18} />} title="AI Runtime" description="Inspect the existing runtime page; its metrics will be upgraded later." />
          <QuickLink href="/admin/sales/demo-requests" icon={<MessageSquareText size={18} />} title="Demo Requests" description="Review the existing sales demo request records." />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Recent AI executions</h2>
            <p className="mt-1 text-sm text-slate-500">Latest execution records across the platform.</p>
          </div>
          <Link href="/admin/ai-runtime" className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800">Open runtime <ArrowRight size={14} /></Link>
        </div>

        {recentExecutions.length === 0 ? (
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
            <Activity className="mx-auto text-slate-400" size={22} />
            <p className="mt-2 text-sm font-medium text-slate-700">No AI execution records yet</p>
            <p className="mt-1 text-xs text-slate-500">When existing AI features record executions, they will appear here.</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-3 py-3 font-medium">Feature</th>
                  <th className="px-3 py-3 font-medium">Model</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {recentExecutions.map((execution) => {
                  const status = execution.status.toLowerCase();
                  const isError = status.includes("fail") || status.includes("error");
                  return (
                    <tr key={execution.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-3 py-3 font-medium text-slate-800">{execution.feature}</td>
                      <td className="px-3 py-3 text-slate-500">{execution.model || "—"}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${isError ? "bg-rose-50 text-rose-700" : status === "completed" || status === "success" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {execution.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-500">{formatDate(execution.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs leading-5 text-slate-400">
        Platform-wide totals include records belonging to all organizations. AI agents and workflows shown here are existing database records; this page does not start agents, send messages or change campaign settings.
      </p>
    </div>
  );
}
