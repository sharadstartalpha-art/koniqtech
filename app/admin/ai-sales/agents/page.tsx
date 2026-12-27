import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Layers3,
  Plus,
  ShieldCheck,
  Workflow,
  Wrench,
  XCircle,
} from "lucide-react";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type DirectorSessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "active":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
    case "inactive":
      return "bg-slate-100 text-slate-600 ring-slate-500/15";
    case "draft":
      return "bg-amber-50 text-amber-700 ring-amber-600/20";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/15";
  }
}

function Metric({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <span className="rounded-xl bg-blue-50 p-3 text-blue-700">{icon}</span>
      </div>
    </div>
  );
}

export default async function AIAgentsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const sessionUser = session.user as typeof session.user & DirectorSessionUser;
  const role = String(sessionUser.role ?? "").trim().toLowerCase();
  const accountStatus = String(sessionUser.status ?? "").trim().toLowerCase();
  const accountType = String(sessionUser.accountType ?? "").trim().toLowerCase();

  if (
    role !== "super_admin" ||
    accountStatus !== "active" ||
    accountType !== "internal"
  ) {
    redirect("/unauthorized");
  }

  // AI agents belong to an organization in the existing schema.
  // Restrict this Super Admin view to the platform organization in the
  // authenticated session; never list agents from customer organizations.
  const orgId = sessionUser.orgId;
  if (!orgId) {
    return (
      <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-lg font-semibold text-amber-900">
          Platform organization not available
        </h1>
        <p className="mt-2 text-sm leading-6 text-amber-800">
          Your authenticated session does not contain an organization ID.
          Please check the NextAuth session callback before enabling agent
          management. No cross-organization agent data has been loaded.
        </p>
      </main>
    );
  }

  const [total, active, draft, inactive, agents] = await Promise.all([
    prisma.aiAgent.count({ where: { orgId } }),
    prisma.aiAgent.count({ where: { orgId, status: "active" } }),
    prisma.aiAgent.count({ where: { orgId, status: "draft" } }),
    prisma.aiAgent.count({ where: { orgId, status: "inactive" } }),
    prisma.aiAgent.findMany({
      where: { orgId },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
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
        createdAt: true,
        updatedAt: true,
        createdBy: {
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
  ]);

  return (
    <main className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link href="/admin/ai-sales" className="hover:text-blue-700">
              AI Workforce
            </Link>
            <span>/</span>
            <Link href="/admin/ai-sales/workforce" className="hover:text-blue-700">
              Workforce
            </Link>
            <span>/</span>
            <span className="text-slate-700">Agents</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            Agent Builder & Management
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
            Manage the AI agent definitions assigned to the KoniqTech platform.
            Configure each agent's purpose, model, instructions, tools and
            approval boundaries before it is allowed to operate.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/ai-sales/director"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <BrainCircuit size={16} />
            Ask AI Director
          </Link>
          <Link
            href="/admin/ai-sales/agents/new"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Plus size={16} />
            Create agent
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Total agents"
          value={total}
          detail="In the platform organization"
          icon={<Bot size={20} />}
        />
        <Metric
          label="Active"
          value={active}
          detail="Configured as active"
          icon={<CheckCircle2 size={20} />}
        />
        <Metric
          label="Draft"
          value={draft}
          detail="Not yet activated"
          icon={<Clock3 size={20} />}
        />
        <Metric
          label="Inactive"
          value={inactive}
          detail="Currently disabled"
          icon={<XCircle size={20} />}
        />
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 shrink-0 text-blue-700" size={21} />
          <div>
            <h2 className="text-sm font-semibold text-blue-950">
              Super Admin control and safe activation
            </h2>
            <p className="mt-1 text-sm leading-6 text-blue-900/80">
              Creating an agent definition does not give it permission to send
              messages, place calls, change CRM data or spend money. Keep new
              agents in draft until their tools, country access, channel access,
              budgets and approval rules have been reviewed.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Configured agents
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Showing the latest {agents.length} agent definitions for this
              platform organization.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
            <Layers3 size={14} />
            Existing Prisma AI models
          </span>
        </div>

        {agents.length === 0 ? (
          <div className="px-5 py-14 text-center sm:px-8">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
              <Bot size={27} />
            </span>
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              Your AI workforce starts here
            </h3>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
              No agent definitions exist in the platform organization yet.
              Start with a small set of focused roles, then expand as lead
              volume and demo demand increase. New agents should begin in draft
              and require Super Admin review.
            </p>
            <Link
              href="/admin/ai-sales/agents/new"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus size={16} />
              Create the first agent
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {agents.map((agent) => (
              <article key={agent.id} className="p-5 sm:p-6">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div className="flex min-w-0 gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                      <Bot size={21} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-950">
                          {agent.name}
                        </h3>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${statusStyle(agent.status)}`}
                        >
                          {agent.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {agent.slug} · {agent.model || "No model selected"}
                      </p>
                      {agent.description ? (
                        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
                          {agent.description}
                        </p>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          No description provided.
                        </p>
                      )}
                    </div>
                  </div>

                  <Link
                    href={`/admin/ai-sales/agents/${agent.id}`}
                    className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700"
                  >
                    View configuration
                    <ArrowRight size={15} />
                  </Link>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Wrench size={14} />
                      Tools
                    </div>
                    <p className="mt-1 text-lg font-semibold text-slate-900">
                      {agent._count.tools}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Workflow size={14} />
                      Workflows
                    </div>
                    <p className="mt-1 text-lg font-semibold text-slate-900">
                      {agent._count.workflows}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <ShieldCheck size={14} />
                      Approval
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {agent.requiresApproval ? "Required" : "Not required"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <BrainCircuit size={14} />
                      Execution permission
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {agent.canAct ? "Configured to act" : "Advisory only"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
                  <span>Created by: {agent.createdBy?.name || "System"}</span>
                  <span>Created: {formatDate(agent.createdAt)}</span>
                  <span>Updated: {formatDate(agent.updatedAt)}</span>
                  {agent.maxTokens ? <span>Max tokens: {agent.maxTokens}</span> : null}
                  {agent.temperature !== null ? (
                    <span>Temperature: {agent.temperature}</span>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Recommended initial workforce
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Start with seven focused roles rather than creating twenty separate
            continuously running agents.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {[
              "AI Sales Director",
              "Market Intelligence",
              "Lead Research",
              "Lead Qualification",
              "Outreach & Conversation",
              "Voice & Messaging",
              "Demo Booking & Follow-up",
            ].map((name) => (
              <li key={name} className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600" />
                {name}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Before activating an agent
          </h2>
          <ul className="mt-4 space-y-3 text-sm leading-5 text-slate-600">
            <li>Define its exact role, instructions and allowed tools.</li>
            <li>Set country, channel, daily volume and budget limits.</li>
            <li>Require approval for external communication and paid activity.</li>
            <li>Test with sample data and review its audit trail.</li>
            <li>Keep a global and per-agent emergency stop available.</li>
          </ul>
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            The agent creation and activation workflow is being built
            separately. This page currently displays existing records only.
          </p>
        </div>
      </section>
    </main>
  );
}
