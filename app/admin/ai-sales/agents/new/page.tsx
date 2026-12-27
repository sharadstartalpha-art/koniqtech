import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  BrainCircuit,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { revalidatePath } from "next/cache";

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

async function createAgent(formData: FormData) {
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

  if (!user.id || !user.orgId) {
    redirect("/admin/ai-sales/agents/new?error=session");
  }

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const instructions = String(formData.get("instructions") ?? "").trim();
  const modelInput = String(formData.get("model") ?? "").trim();
  const temperatureInput = String(formData.get("temperature") ?? "0.3").trim();
  const maxTokensInput = String(formData.get("maxTokens") ?? "1200").trim();

  if (!name || name.length > 80) {
    redirect("/admin/ai-sales/agents/new?error=name");
  }
  if (!instructions || instructions.length < 20 || instructions.length > 12000) {
    redirect("/admin/ai-sales/agents/new?error=instructions");
  }
  if (description.length > 500) {
    redirect("/admin/ai-sales/agents/new?error=description");
  }

  const temperature = Number(temperatureInput);
  const maxTokens = Number(maxTokensInput);

  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1) {
    redirect("/admin/ai-sales/agents/new?error=temperature");
  }
  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 8000) {
    redirect("/admin/ai-sales/agents/new?error=tokens");
  }

  // Only allow model identifiers from this fixed allowlist.
  // Add a model here only after confirming it is enabled for your OpenAI account.
  const allowedModels = new Set([
    "gpt-5.6-luna",
    "gpt-5.6-terra",
    "gpt-5.6-sol",
  ]);

  const model = modelInput && allowedModels.has(modelInput) ? modelInput : null;
  if (modelInput && !model) {
    redirect("/admin/ai-sales/agents/new?error=model");
  }

  const baseSlug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 55) || "agent";

  let slug = baseSlug;
  let suffix = 2;

  while (
    await prisma.aiAgent.findUnique({
      where: { orgId_slug: { orgId: user.orgId, slug } },
      select: { id: true },
    })
  ) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  await prisma.aiAgent.create({
    data: {
      orgId: user.orgId,
      name,
      slug,
      description: description || null,
      instructions,
      model,
      status: "draft",
      temperature,
      maxTokens,
      requiresApproval: true,
      canAct: false,
      createdById: user.id,
      config: {
        createdFrom: "super_admin_agent_builder",
        executionEnabled: false,
        externalCommunicationEnabled: false,
        note: "Draft agent. No tools, workflows, channels, countries or execution permissions have been granted.",
      },
    },
  });

  revalidatePath("/admin/ai-sales/agents");
  revalidatePath("/admin/ai-sales/workforce");
  redirect("/admin/ai-sales/agents?created=1");
}

function FieldError({
  error,
  code,
  message,
}: {
  error?: string;
  code: string;
  message: string;
}) {
  if (error !== code) return null;
  return (
    <p className="mt-1 text-xs text-rose-600" role="alert">
      {message}
    </p>
  );
}

export default async function NewAIAgentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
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

  const params = await searchParams;
  const error = params.error;

  return (
    <main className="mx-auto max-w-5xl space-y-6 pb-12">
      <div>
        <Link
          href="/admin/ai-sales/agents"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"
        >
          <ArrowLeft size={16} />
          Back to agents
        </Link>
      </div>

      <header>
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <Bot size={25} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              AI Workforce Builder
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
              Create a new AI agent
            </h1>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
          Define one focused role for your KoniqTech AI workforce. Every new
          agent is saved as a draft and starts with execution disabled.
        </p>
      </header>

      {error ? (
        <div
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          {error === "session"
            ? "Your session is missing the required user or organization information. Please sign in again or check the NextAuth session callback."
            : error === "name"
              ? "Enter an agent name of 1–80 characters."
              : error === "instructions"
                ? "Instructions must contain at least 20 characters and no more than 12,000 characters."
                : error === "description"
                  ? "Description must be 500 characters or fewer."
                  : error === "temperature"
                    ? "Temperature must be a number between 0 and 1."
                    : error === "tokens"
                      ? "Maximum output tokens must be between 100 and 8,000."
                      : error === "model"
                        ? "Choose a model from the supported list."
                        : "The agent could not be created. Please check the details and try again."}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <form action={createAgent} className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5">
              <h2 className="text-base font-semibold text-slate-950">
                Agent identity
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Give the agent a clear name and a single measurable purpose.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Agent name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="name"
                  name="name"
                  required
                  maxLength={80}
                  placeholder="e.g. GCC HVAC Lead Researcher"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <FieldError error={error} code="name" message="Enter a name up to 80 characters." />
              </div>

              <div>
                <label htmlFor="description" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Short description
                </label>
                <textarea
                  id="description"
                  name="description"
                  rows={3}
                  maxLength={500}
                  placeholder="What should this agent be responsible for?"
                  className="w-full resize-y rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <FieldError error={error} code="description" message="Keep the description within 500 characters." />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center gap-2">
              <BrainCircuit className="text-violet-700" size={19} />
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  AI configuration
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Select the model and define the agent's operating instructions.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="model" className="mb-1.5 block text-sm font-medium text-slate-700">
                  AI model
                </label>
                <select
                  id="model"
                  name="model"
                  defaultValue="gpt-5.6-luna"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="gpt-5.6-luna">GPT-5.6 Luna · economical</option>
                  <option value="gpt-5.6-terra">GPT-5.6 Terra · advanced</option>
                  <option value="gpt-5.6-sol">GPT-5.6 Sol · highest capability</option>
                </select>
                <FieldError error={error} code="model" message="Select a supported model." />
              </div>

              <div>
                <label htmlFor="temperature" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Temperature
                </label>
                <input
                  id="temperature"
                  name="temperature"
                  type="number"
                  min="0"
                  max="1"
                  step="0.1"
                  defaultValue="0.3"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <p className="mt-1 text-xs text-slate-400">Lower values produce more consistent responses.</p>
                <FieldError error={error} code="temperature" message="Use a value from 0 to 1." />
              </div>

              <div>
                <label htmlFor="maxTokens" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Maximum output tokens
                </label>
                <input
                  id="maxTokens"
                  name="maxTokens"
                  type="number"
                  min="100"
                  max="8000"
                  step="100"
                  defaultValue="1200"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <FieldError error={error} code="tokens" message="Use a whole number from 100 to 8,000." />
              </div>
            </div>

            <div className="mt-5">
              <label htmlFor="instructions" className="mb-1.5 block text-sm font-medium text-slate-700">
                System instructions <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="instructions"
                name="instructions"
                required
                minLength={20}
                maxLength={12000}
                rows={12}
                placeholder={"You are the KoniqTech GCC HVAC Lead Researcher.\n\nYour responsibilities:\n1. Find suitable HVAC service companies using approved data sources.\n2. Identify business-level decision-maker contact channels where lawfully available.\n3. Record source and research date.\n4. Score fit against the approved ideal customer profile.\n5. Do not send messages or make calls. Submit researched prospects for review."}
                className="w-full resize-y rounded-lg border border-slate-300 px-3.5 py-3 font-mono text-sm leading-6 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <p className="mt-1 text-xs text-slate-400">
                20–12,000 characters. Define the role, scope, expected output,
                boundaries and escalation rules.
              </p>
              <FieldError error={error} code="instructions" message="Instructions must be 20–12,000 characters." />
            </div>
          </section>

          <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 shrink-0 text-amber-700" size={20} />
              <div>
                <h2 className="text-sm font-semibold text-amber-950">
                  Safe draft defaults
                </h2>
                <p className="mt-1 text-sm leading-6 text-amber-900/80">
                  This agent will be created with status Draft, approval required,
                  and action permissions disabled. This form does not grant
                  access to CRM write operations, email, WhatsApp, voice, paid
                  campaigns or external tools.
                </p>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Link
              href="/admin/ai-sales/agents"
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </Link>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              <Sparkles size={16} />
              Create draft agent
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              What happens next?
            </h2>
            <ol className="mt-4 space-y-4">
              {[
                ["01", "Create draft", "Save the role and instructions."],
                ["02", "Configure capabilities", "Choose approved tools, countries and channels."],
                ["03", "Set limits", "Define daily volume, budget and approval rules."],
                ["04", "Test and review", "Run controlled tests and inspect audit records."],
                ["05", "Activate", "Enable only after Super Admin approval."],
              ].map(([number, title, detail]) => (
                <li key={number} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">
                    {number}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{title}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">{detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
            <h2 className="text-sm font-semibold text-blue-950">
              Recommended first agent
            </h2>
            <p className="mt-2 text-sm font-medium text-blue-900">
              Market Intelligence Agent
            </p>
            <p className="mt-1 text-xs leading-5 text-blue-800/80">
              Start with research and recommendations before enabling outbound
              communication. It can help identify promising countries,
              industries and acquisition channels with lower operational risk.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
