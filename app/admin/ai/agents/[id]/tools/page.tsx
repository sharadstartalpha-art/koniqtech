import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  ArrowLeft,
  CheckCircle2,
  LockKeyhole,
  Plus,
  ShieldCheck,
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
};

const TOOL_TYPES = [
  { value: "crm_read", label: "CRM read", description: "Read CRM records and customer information." },
  { value: "crm_write", label: "CRM write", description: "Create or update CRM records." },
  { value: "communication", label: "Communication", description: "Send approved messages or initiate communication." },
  { value: "search", label: "Search", description: "Search approved public or connected data sources." },
  { value: "knowledge", label: "Knowledge", description: "Retrieve information from approved knowledge sources." },
  { value: "analytics", label: "Analytics", description: "Read metrics and generate reports." },
  { value: "scheduling", label: "Scheduling", description: "Manage appointments and scheduling tasks." },
  { value: "finance", label: "Finance", description: "Access financial and billing operations." },
  { value: "system", label: "System", description: "Perform approved internal system operations." },
] as const;

type ToolType = (typeof TOOL_TYPES)[number]["value"];

function isToolType(value: string): value is ToolType {
  return TOOL_TYPES.some((item) => item.value === value);
}

async function addTool(formData: FormData) {
  "use server";

  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as typeof session.user & SessionUser;
  if (
    String(user.role ?? "").trim().toLowerCase() !== "super_admin" ||
    String(user.status ?? "").trim().toLowerCase() !== "active"
  ) redirect("/unauthorized");

  if (!user.id || !user.orgId) redirect("/admin/ai/agents?error=session");

  const agentId = String(formData.get("agentId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const type = String(formData.get("type") ?? "").trim();

  if (!agentId) redirect("/admin/ai/agents");
  if (!name || name.length > 80 || description.length > 500 || !description || !isToolType(type)) {
    redirect(`/admin/ai/agents/${agentId}/tools?error=validation`);
  }

  const agent = await prisma.aiAgent.findFirst({
    where: { id: agentId, orgId: user.orgId },
    select: { id: true },
  });
  if (!agent) notFound();

  const existing = await prisma.aiAgentTool.findUnique({
    where: { agentId_name: { agentId, name } },
    select: { id: true },
  });
  if (existing) redirect(`/admin/ai/agents/${agentId}/tools?error=duplicate`);

  await prisma.aiAgentTool.create({
    data: {
      agentId,
      name,
      description,
      type,
      enabled: false,
      requiresApproval: true,
      config: {
        createdBy: user.id,
        executionConfigured: false,
        note: "Tool definition only. Connect an approved server-side handler before enabling execution.",
      },
    },
  });

  revalidatePath(`/admin/ai/agents/${agentId}`);
  revalidatePath(`/admin/ai/agents/${agentId}/tools`);
  redirect(`/admin/ai/agents/${agentId}/tools?created=1`);
}

async function updateTool(formData: FormData) {
  "use server";

  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as typeof session.user & SessionUser;
  if (
    String(user.role ?? "").trim().toLowerCase() !== "super_admin" ||
    String(user.status ?? "").trim().toLowerCase() !== "active"
  ) redirect("/unauthorized");

  if (!user.id || !user.orgId) redirect("/admin/ai/agents?error=session");

  const agentId = String(formData.get("agentId") ?? "").trim();
  const toolId = String(formData.get("toolId") ?? "").trim();
  const enabled = formData.get("enabled") === "on";
  const requiresApproval = formData.get("requiresApproval") === "on";

  const agent = await prisma.aiAgent.findFirst({
    where: { id: agentId, orgId: user.orgId },
    select: { id: true },
  });
  if (!agent) notFound();

  // This page can disable a tool, but cannot activate execution without a registered handler.
  const result = await prisma.aiAgentTool.updateMany({
    where: { id: toolId, agentId },
    data: {
      enabled: false,
      requiresApproval: true,
    },
  });

  if (result.count !== 1) notFound();

  revalidatePath(`/admin/ai/agents/${agentId}`);
  revalidatePath(`/admin/ai/agents/${agentId}/tools`);
  redirect(`/admin/ai/agents/${agentId}/tools?updated=1`);
}

export default async function AIAgentToolsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; created?: string; updated?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as typeof session.user & SessionUser;
  if (
    String(user.role ?? "").trim().toLowerCase() !== "super_admin" ||
    String(user.status ?? "").trim().toLowerCase() !== "active"
  ) redirect("/unauthorized");

  if (!user.orgId) {
    return (
      <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="font-semibold text-amber-900">Platform organization not available</h1>
        <p className="mt-2 text-sm text-amber-800">Your session does not contain an organization ID. No agent tools were loaded.</p>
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
      status: true,
      tools: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          description: true,
          type: true,
          enabled: true,
          requiresApproval: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!agent) notFound();

  const enabledCount = agent.tools.filter((tool) => tool.enabled).length;

  return (
    <main className="mx-auto max-w-7xl space-y-7 pb-12">
      <Link href={`/admin/ai/agents/${agent.id}`} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700">
        <ArrowLeft size={16} /> Back to agent profile
      </Link>

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Wrench size={24} /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">AI Workforce / Tool permissions</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{agent.name} — Tools</h1>
            <p className="mt-1 text-sm text-slate-500">Define which capabilities are assigned to this agent. Tool definitions do not automatically execute code.</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold capitalize text-slate-600">{agent.status}</span>
      </header>

      {query.created === "1" && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} /> Tool definition added. It remains disabled until a server-side handler is configured.</div>}
      {query.updated === "1" && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} /> Tool permission state updated safely.</div>}
      {query.error === "duplicate" && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">A tool with that name is already assigned to this agent.</div>}
      {query.error === "validation" && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">Check the tool name, description and capability type.</div>}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Assigned tools</p><p className="mt-2 text-3xl font-semibold text-slate-950">{agent.tools.length}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Enabled definitions</p><p className="mt-2 text-3xl font-semibold text-slate-950">{enabledCount}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Approval protected</p><p className="mt-2 text-3xl font-semibold text-slate-950">{agent.tools.filter((tool) => tool.requiresApproval).length}</p></div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-2"><Plus size={19} className="text-blue-700" /><h2 className="text-lg font-semibold text-slate-950">Assign a tool</h2></div>
          <p className="mb-5 text-sm leading-6 text-slate-500">Create a tool definition for this agent. The actual server-side implementation must be registered separately before the capability can be enabled.</p>
          <form action={addTool} className="space-y-4">
            <input type="hidden" name="agentId" value={agent.id} />
            <div><label htmlFor="tool-name" className="mb-1.5 block text-sm font-medium text-slate-700">Tool name</label><input id="tool-name" name="name" required maxLength={80} placeholder="e.g. search_crm_customers" className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></div>
            <div><label htmlFor="tool-description" className="mb-1.5 block text-sm font-medium text-slate-700">Description</label><textarea id="tool-description" name="description" required maxLength={500} rows={3} placeholder="Explain exactly what this tool is allowed to do." className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></div>
            <div><label htmlFor="tool-type" className="mb-1.5 block text-sm font-medium text-slate-700">Capability category</label><select id="tool-type" name="type" required defaultValue="crm_read" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-blue-500">{TOOL_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select><p className="mt-1.5 text-xs text-slate-500">{TOOL_TYPES.map((type) => type.value === "crm_read" ? type.description : "").join("")}</p></div>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"><Plus size={16} /> Add tool definition</button>
          </form>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-amber-900"><ShieldCheck size={20} /><h2 className="font-semibold">Execution safety</h2></div>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-amber-900">
            <li>• New tools are created disabled.</li>
            <li>• Approval is required by default.</li>
            <li>• This page does not execute tool code or call external services.</li>
            <li>• CRM writes, communication and finance operations need separate policy checks and approval flows.</li>
            <li>• Enabling a tool requires a registered server-side handler and permission review.</li>
          </ul>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-white/70 p-3 text-xs text-amber-900"><LockKeyhole size={15} /> Safe mode: execution is not enabled from this page.</div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-950">Assigned tool definitions</h2><p className="mt-1 text-sm text-slate-500">Capabilities currently registered against this agent.</p></div><span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{agent.tools.length} tools</span></div>
        {agent.tools.length ? (
          <div className="space-y-3">
            {agent.tools.map((tool) => (
              <article key={tool.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{tool.name}</h3><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{tool.type.replaceAll("_", " ")}</span></div><p className="mt-1 text-sm text-slate-500">{tool.description}</p><p className="mt-2 text-xs text-slate-400">Added {tool.createdAt.toLocaleDateString("en", { dateStyle: "medium" })}</p></div>
                  <div className="flex flex-wrap items-center gap-2 text-xs"><span className={`rounded-full px-2.5 py-1 font-semibold ${tool.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{tool.enabled ? "Enabled" : "Disabled"}</span><span className="rounded-full bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">{tool.requiresApproval ? "Approval required" : "No approval flag"}</span></div>
                </div>
                <form action={updateTool} className="mt-4 flex flex-col justify-between gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                  <input type="hidden" name="agentId" value={agent.id} /><input type="hidden" name="toolId" value={tool.id} />
                  <p className="text-xs text-slate-500">Safe action: disable this tool and restore approval protection.</p>
                  <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Force safe mode</button>
                </form>
              </article>
            ))}
          </div>
        ) : <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center"><Wrench className="mx-auto text-slate-400" size={28} /><p className="mt-3 font-medium text-slate-800">No tools assigned</p><p className="mt-1 text-sm text-slate-500">Add the first tool definition using the form above.</p></div>}
      </section>
    </main>
  );
}
