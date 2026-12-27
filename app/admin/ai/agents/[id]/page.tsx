import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Workflow,
  Wrench,
} from "lucide-react";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SessionUser = {
  id?: string;
  orgId?: string;
  role?: string;
  status?: string;
  accountType?: string;
};

const ALLOWED_MODELS = [
  "gpt-5.6-luna",
  "gpt-5.6-terra",
  "gpt-5.6-sol",
] as const;

function dateLabel(value: Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function statusClass(status: string) {
  if (status === "active") return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  if (status === "draft") return "bg-amber-50 text-amber-700 ring-amber-600/20";
  return "bg-slate-100 text-slate-600 ring-slate-500/15";
}

async function updateAgent(formData: FormData) {
  "use server";

  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as typeof session.user & SessionUser;
  if (
    String(user.accountType ?? "").trim().toLowerCase() !== "internal" ||
    String(user.role ?? "").trim().toLowerCase() !== "super_admin" ||
    String(user.status ?? "").trim().toLowerCase() !== "active"
  ) {
    redirect("/unauthorized");
  }
  if (!user.id || !user.orgId) redirect("/admin/ai/agents?error=session");

  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const instructions = String(formData.get("instructions") ?? "").trim();
  const modelInput = String(formData.get("model") ?? "").trim();
  const temperatureInput = String(formData.get("temperature") ?? "0.3").trim();
  const maxTokensInput = String(formData.get("maxTokens") ?? "1200").trim();

  if (!id) redirect("/admin/ai/agents?error=missing-id");
  if (!name || name.length > 80) redirect(`/admin/ai/agents/${id}?error=name`);
  if (description.length > 500) redirect(`/admin/ai/agents/${id}?error=description`);
  if (!instructions || instructions.length < 20 || instructions.length > 12000) {
    redirect(`/admin/ai/agents/${id}?error=instructions`);
  }

  const temperature = Number(temperatureInput);
  const maxTokens = Number(maxTokensInput);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1) {
    redirect(`/admin/ai/agents/${id}?error=temperature`);
  }
  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 8000) {
    redirect(`/admin/ai/agents/${id}?error=tokens`);
  }

  if (id.length > 191) redirect("/admin/ai/agents?error=missing-id");

  const model = modelInput || null;

  // Update the agent and write its audit event atomically. Never copy the
  // complete system instructions into audit metadata.
  await prisma.$transaction(async (tx) => {
    const existingAgent = await tx.aiAgent.findFirst({
      where: { id, orgId: user.orgId },
      select: {
        id: true,
        name: true,
        description: true,
        instructions: true,
        model: true,
        temperature: true,
        maxTokens: true,
      },
    });

    if (!existingAgent) notFound();

    const isSupportedModel = ALLOWED_MODELS.includes(
      modelInput as (typeof ALLOWED_MODELS)[number],
    );
    const isUnchangedLegacyModel =
      Boolean(modelInput) && modelInput === (existingAgent.model ?? "");

    if (modelInput && !isSupportedModel && !isUnchangedLegacyModel) {
      redirect(`/admin/ai/agents/${encodeURIComponent(id)}?error=model`);
    }

    const nextDescription = description || null;
    const changedFields: string[] = [];
    const previous: Record<string, string | number | null> = {};
    const updated: Record<string, string | number | null> = {};

    const trackChange = (
      field: string,
      before: string | number | null,
      after: string | number | null,
    ) => {
      if (before !== after) {
        changedFields.push(field);
        previous[field] = before;
        updated[field] = after;
      }
    };

    trackChange("name", existingAgent.name, name);
    trackChange("description", existingAgent.description, nextDescription);
    trackChange("model", existingAgent.model, model);
    trackChange("temperature", existingAgent.temperature, temperature);
    trackChange("maxTokens", existingAgent.maxTokens, maxTokens);

    const instructionsChanged = existingAgent.instructions !== instructions;
    if (instructionsChanged) changedFields.push("instructions");

    const result = await tx.aiAgent.updateMany({
      where: { id, orgId: user.orgId },
      data: {
        name,
        description: nextDescription,
        instructions,
        model,
        temperature,
        maxTokens,
        // Status, permissions, tools and execution config remain unchanged.
      },
    });

    if (result.count !== 1) notFound();

    if (changedFields.length > 0) {
      await tx.auditLog.create({
        data: {
          orgId: user.orgId,
          userId: user.id,
          action: "ai_agent.updated",
          entity: "AiAgent",
          entityId: id,
          metadata: {
            changedFields,
            previous,
            updated,
            instructionsChanged,
            instructionLengths: instructionsChanged
              ? {
                  previous: existingAgent.instructions.length,
                  updated: instructions.length,
                }
              : null,
          },
        },
      });
    }
  });

  revalidatePath(`/admin/ai/agents/${id}`);
  revalidatePath("/admin/ai/agents");
  revalidatePath("/admin/ai/workforce");
  redirect(`/admin/ai/agents/${encodeURIComponent(id)}?saved=1`);
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">{icon}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}

export default async function AIAgentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as typeof session.user & SessionUser;
  if (
    String(user.accountType ?? "").trim().toLowerCase() !== "internal" ||
    String(user.role ?? "").trim().toLowerCase() !== "super_admin" ||
    String(user.status ?? "").trim().toLowerCase() !== "active"
  ) {
    redirect("/unauthorized");
  }

  if (!user.orgId) {
    return (
      <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="font-semibold text-amber-900">Platform organization not available</h1>
        <p className="mt-2 text-sm text-amber-800">
          Your session does not contain an organization ID. No agent data was loaded.
        </p>
      </main>
    );
  }

  const [{ id }, query] = await Promise.all([params, searchParams]);
  const agent = await prisma.aiAgent.findFirst({
    where: { id, orgId: user.orgId },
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
      createdBy: { select: { name: true, email: true } },
      tools: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          description: true,
          type: true,
          enabled: true,
          requiresApproval: true,
        },
      },
      workflows: {
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          triggerEvent: true,
          status: true,
          requiresApproval: true,
          updatedAt: true,
        },
      },
      _count: { select: { AiToolCall: true } },
    },
  });

  if (!agent) notFound();

  const recentCalls = await prisma.aiToolCall.findMany({
    where: { orgId: user.orgId, agentId: agent.id },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: {
      id: true,
      toolName: true,
      status: true,
      error: true,
      createdAt: true,
      completedAt: true,
    },
  });

  const errorMessages: Record<string, string> = {
    name: "Enter an agent name (maximum 80 characters).",
    description: "Description must be 500 characters or fewer.",
    instructions: "Instructions must contain 20–12,000 characters.",
    temperature: "Temperature must be between 0 and 1.",
    tokens: "Maximum tokens must be a whole number between 100 and 8,000.",
    model: "Choose a supported model from the list.",
  };

  return (
    <main className="mx-auto max-w-7xl space-y-7 pb-12">
      <Link
        href="/admin/ai/agents"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"
      >
        <ArrowLeft size={16} /> Back to agents
      </Link>

      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <Bot size={25} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              AI Workforce / Agent profile
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              {agent.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{agent.description || agent.slug}</p>
          </div>
        </div>
        <span className={`inline-flex w-fit items-center rounded-full px-3 py-1.5 text-xs font-semibold capitalize ring-1 ${statusClass(agent.status)}`}>
          {agent.status}
        </span>
      </header>

      {query.saved === "1" && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 size={17} /> Agent settings saved successfully.
        </div>
      )}
      {query.error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessages[query.error] || "The agent settings could not be saved. Please try again."}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Configured tools" value={agent.tools.length} icon={<Wrench size={19} />} />
        <Metric label="Workflows" value={agent.workflows.length} icon={<Workflow size={19} />} />
        <Metric label="Tool calls recorded" value={agent._count.AiToolCall} icon={<Clock3 size={19} />} />
        <Metric label="Approval required" value={agent.requiresApproval ? 1 : 0} icon={<ShieldCheck size={19} />} />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.8fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-slate-950">Agent configuration</h2>
            <p className="mt-1 text-sm text-slate-500">
              Update the agent’s role and model settings. Saving does not activate the agent or grant new permissions.
            </p>
          </div>

          <form action={updateAgent} className="space-y-5">
            <input type="hidden" name="id" value={agent.id} />
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">Agent name</label>
              <input id="name" name="name" required maxLength={80} defaultValue={agent.name}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </div>
            <div>
              <label htmlFor="description" className="mb-1.5 block text-sm font-medium text-slate-700">Description</label>
              <textarea id="description" name="description" rows={2} maxLength={500} defaultValue={agent.description ?? ""}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </div>
            <div>
              <label htmlFor="instructions" className="mb-1.5 block text-sm font-medium text-slate-700">System instructions</label>
              <textarea id="instructions" name="instructions" required minLength={20} maxLength={12000} rows={10} defaultValue={agent.instructions}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm leading-6 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              <p className="mt-1 text-xs text-slate-500">20–12,000 characters. Define the agent’s role, boundaries and expected outputs.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="model" className="mb-1.5 block text-sm font-medium text-slate-700">Model</label>
                <select id="model" name="model" defaultValue={agent.model ?? ""}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500">
                  <option value="">Use system default</option>
                  {agent.model && !ALLOWED_MODELS.includes(agent.model as (typeof ALLOWED_MODELS)[number]) && (
                    <option value={agent.model}>
                      {agent.model} (existing legacy model — unchanged only)
                    </option>
                  )}
                  {ALLOWED_MODELS.map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="temperature" className="mb-1.5 block text-sm font-medium text-slate-700">Temperature</label>
                <input id="temperature" name="temperature" type="number" min="0" max="1" step="0.1" required defaultValue={agent.temperature ?? 0.3}
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500" />
              </div>
              <div>
                <label htmlFor="maxTokens" className="mb-1.5 block text-sm font-medium text-slate-700">Max tokens</label>
                <input id="maxTokens" name="maxTokens" type="number" min="100" max="8000" step="100" required defaultValue={agent.maxTokens ?? 1200}
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500" />
              </div>
            </div>
            <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center">
              <p className="text-xs text-slate-500">Last updated: {dateLabel(agent.updatedAt)}</p>
              <button type="submit" className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
                Save agent settings
              </button>
            </div>
          </form>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-950">Safety & permissions</h2>
            <p className="mt-1 text-sm text-slate-500">Current permission state. These controls are intentionally not editable on this page.</p>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="text-slate-600">Can execute actions</span><strong className={agent.canAct ? "text-rose-700" : "text-emerald-700"}>{agent.canAct ? "Enabled" : "Disabled"}</strong></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-600">Approval required</span><strong className="text-slate-900">{agent.requiresApproval ? "Yes" : "No"}</strong></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-600">Created by</span><strong className="max-w-[55%] truncate text-right text-slate-900">{agent.createdBy?.name || agent.createdBy?.email || "System"}</strong></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-600">Created</span><strong className="text-right text-slate-900">{dateLabel(agent.createdAt)}</strong></div>
            </div>
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
              Agent activation, external communication and write permissions must be configured through a dedicated approval-controlled workflow. Editing this profile does not grant those permissions.
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-950">Configured tools</h2>
            {agent.tools.length ? (
              <div className="mt-4 space-y-3">
                {agent.tools.map((tool) => (
                  <div key={tool.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{tool.name}</p>
                      <span className={`text-xs font-semibold ${tool.enabled ? "text-emerald-700" : "text-slate-500"}`}>{tool.enabled ? "Enabled" : "Disabled"}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{tool.description}</p>
                    <p className="mt-2 text-[11px] text-slate-400">{tool.type} · {tool.requiresApproval ? "Approval required" : "No approval flag"}</p>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">No tools assigned yet.</p>}
          </section>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Assigned workflows</h2>
            <p className="mt-1 text-sm text-slate-500">Workflows currently linked to this agent.</p>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{agent.workflows.length} total</span>
        </div>
        {agent.workflows.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3 pr-4 font-medium">Workflow</th><th className="py-3 pr-4 font-medium">Trigger</th><th className="py-3 pr-4 font-medium">Status</th><th className="py-3 font-medium">Approval</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {agent.workflows.map((workflow) => (
                  <tr key={workflow.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900">{workflow.name}</td>
                    <td className="py-3 pr-4 text-slate-600">{workflow.triggerEvent}</td>
                    <td className="py-3 pr-4 capitalize text-slate-600">{workflow.status}</td>
                    <td className="py-3 text-slate-600">{workflow.requiresApproval ? "Required" : "Not required"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-4 text-sm text-slate-500">No workflows assigned to this agent yet.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-slate-950">Recent tool activity</h2>
        <p className="mt-1 text-sm text-slate-500">Latest recorded tool calls for this agent.</p>
        {recentCalls.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3 pr-4 font-medium">Tool</th><th className="py-3 pr-4 font-medium">Status</th><th className="py-3 pr-4 font-medium">Created</th><th className="py-3 font-medium">Result</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {recentCalls.map((call) => (
                  <tr key={call.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900">{call.toolName}</td>
                    <td className="py-3 pr-4 capitalize text-slate-600">{call.status}</td>
                    <td className="py-3 pr-4 text-slate-600">{dateLabel(call.createdAt)}</td>
                    <td className="max-w-xs truncate py-3 text-slate-500">{call.error || (call.completedAt ? "Completed" : "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-4 text-sm text-slate-500">No tool calls have been recorded for this agent.</p>}
      </section>
    </main>
  );
}
