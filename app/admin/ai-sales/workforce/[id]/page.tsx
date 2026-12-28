
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type AgentStatus = "draft" | "active" | "paused" | "disabled" | "error";

type Agent = {
  id: string;
  name: string;
  slug: string;
  agentType: string;
  description: string | null;
  emailAddress: string | null;
  status: AgentStatus;
  instructions: string;
  model: string | null;
  temperature: number | null;
  maxTokens: number | null;
  dailyTaskLimit: number;
  requiresApproval: boolean;
  capabilities: string[];
  configuration?: unknown;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ApiResponse = {
  success?: boolean;
  error?: string;
  message?: string;
  agent?: Agent;
};

const STATUS_STYLES: Record<AgentStatus, string> = {
  draft: "bg-amber-50 text-amber-700 border-amber-200",
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  paused: "bg-orange-50 text-orange-700 border-orange-200",
  disabled: "bg-gray-100 text-gray-600 border-gray-200",
  error: "bg-red-50 text-red-700 border-red-200",
};

function formatDate(value: string | null | undefined) {
  if (!value) return "Never";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-gray-700">
        {label}
      </label>
      {children}
      {hint && (
        <p className="text-xs leading-5 text-gray-500">{hint}</p>
      )}
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-800 outline-none transition focus:border-orange-400 focus:ring-4 focus:ring-orange-100";

export default function WorkforceAgentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const id = params.id;

  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [agentType, setAgentType] = useState("");
  const [description, setDescription] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [instructions, setInstructions] = useState("");
  const [model, setModel] = useState("");
  const [temperature, setTemperature] = useState("0.7");
  const [maxTokens, setMaxTokens] = useState("2000");
  const [dailyTaskLimit, setDailyTaskLimit] = useState("100");
  const [capabilitiesText, setCapabilitiesText] = useState("");

  const [dirty, setDirty] = useState(false);

  const loadAgent = useCallback(async () => {
    if (!id) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/workforce/${encodeURIComponent(id)}`,
        {
          method: "GET",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        },
      );

      const data = (await response.json()) as ApiResponse;

      if (!response.ok || !data.success || !data.agent) {
        throw new Error(data.error || "Unable to load this AI agent.");
      }

      const current = data.agent;

      setAgent(current);
      setName(current.name);
      setSlug(current.slug);
      setAgentType(current.agentType);
      setDescription(current.description ?? "");
      setEmailAddress(current.emailAddress ?? "");
      setInstructions(current.instructions);
      setModel(current.model ?? "");
      setTemperature(String(current.temperature ?? 0.7));
      setMaxTokens(String(current.maxTokens ?? 2000));
      setDailyTaskLimit(String(current.dailyTaskLimit));
      setCapabilitiesText((current.capabilities ?? []).join(", "));
      setDirty(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load this AI agent.",
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadAgent();
  }, [loadAgent]);

  const capabilities = useMemo(
    () =>
      capabilitiesText
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    [capabilitiesText],
  );

  function markDirty() {
    setDirty(true);
    setSuccess("");
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!agent || saving) return;

    setError("");
    setSuccess("");

    if (!name.trim()) {
      setError("Agent name is required.");
      return;
    }

    if (!instructions.trim()) {
      setError("Agent instructions are required.");
      return;
    }

    const parsedTemperature = Number(temperature);
    const parsedMaxTokens = Number(maxTokens);
    const parsedDailyLimit = Number(dailyTaskLimit);

    if (
      !Number.isFinite(parsedTemperature) ||
      parsedTemperature < 0 ||
      parsedTemperature > 2
    ) {
      setError("Temperature must be between 0 and 2.");
      return;
    }

    if (
      !Number.isInteger(parsedMaxTokens) ||
      parsedMaxTokens < 1 ||
      parsedMaxTokens > 32000
    ) {
      setError("Maximum tokens must be between 1 and 32,000.");
      return;
    }

    if (
      !Number.isInteger(parsedDailyLimit) ||
      parsedDailyLimit < 1 ||
      parsedDailyLimit > 1000
    ) {
      setError("Daily task limit must be between 1 and 1,000.");
      return;
    }

    if (capabilities.length > 30) {
      setError("You can configure up to 30 capabilities.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `/api/admin/ai-sales/workforce/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            agentType: agentType.trim(),
            description: description.trim() || null,
            emailAddress: emailAddress.trim() || null,
            instructions: instructions.trim(),
            model: model.trim() || null,
            temperature: parsedTemperature,
            maxTokens: parsedMaxTokens,
            dailyTaskLimit: parsedDailyLimit,
            requiresApproval: true,
            capabilities,
          }),
        },
      );

      const data = (await response.json()) as ApiResponse;

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to save agent settings.");
      }

      if (data.agent) {
        setAgent(data.agent);
      }

      setDirty(false);
      setSuccess("Agent configuration saved successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save agent settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(
    nextStatus: "paused" | "disabled",
  ) {
    if (!agent || statusUpdating) return;

    const action = nextStatus === "paused" ? "pause" : "disable";

    const confirmed = window.confirm(
      nextStatus === "paused"
        ? "Pause this AI agent? It will no longer be available for new work."
        : "Disable this AI agent? This is a restricted action and cannot be reversed from this page.",
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setStatusUpdating(true);

    try {
      const response = await fetch(
        `/api/admin/ai-sales/workforce/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            status: nextStatus,
          }),
        },
      );

      const data = (await response.json()) as ApiResponse;

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || `Unable to ${action} this agent.`,
        );
      }

      await loadAgent();

      setSuccess(
        nextStatus === "paused"
          ? "Agent paused successfully."
          : "Agent disabled successfully.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${action} this agent.`,
      );
    } finally {
      setStatusUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <div className="animate-pulse space-y-5">
          <div className="h-8 w-64 rounded-lg bg-gray-200" />
          <div className="h-36 rounded-2xl bg-gray-200" />
          <div className="h-96 rounded-2xl bg-gray-100" />
        </div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <button
          type="button"
          onClick={() => router.push("/admin/ai-sales/workforce")}
          className="mb-6 text-sm font-semibold text-gray-600 hover:text-orange-600"
        >
          ← Back to Workforce
        </button>

        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <h2 className="text-lg font-bold text-red-800">
            Unable to load agent
          </h2>
          <p className="mt-2 text-sm text-red-700">
            {error || "This agent may not exist or you may not have access."}
          </p>

          <button
            type="button"
            onClick={() => void loadAgent()}
            className="mt-4 rounded-xl bg-red-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const canPause = agent.status === "active";
  const canDisable = ["draft", "active", "paused", "error"].includes(
    agent.status,
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 pb-12 sm:p-6">
      {/* Breadcrumb and navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-gray-500">
            <button
              type="button"
              onClick={() => router.push("/admin/ai-sales")}
              className="hover:text-orange-600"
            >
              AI Sales
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={() => router.push("/admin/ai-sales/workforce")}
              className="hover:text-orange-600"
            >
              Workforce
            </button>
            <span>/</span>
            <span className="font-medium text-gray-700">Agent details</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Agent Management
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Review identity, instructions and operating configuration.
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push("/admin/ai-sales/workforce")}
          className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
        >
          ← Back to Workforce
        </button>
      </div>

      {/* Agent hero */}
      <section className="overflow-hidden rounded-2xl bg-slate-950 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-2xl">
              ✦
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold">{agent.name}</h2>

                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold capitalize ${STATUS_STYLES[agent.status]}`}
                >
                  {agent.status}
                </span>
              </div>

              <p className="mt-2 text-sm text-slate-300">
                {agent.description || "No description has been added."}
              </p>

              <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-300">
                <span>Agent type: {agent.agentType}</span>
                <span>Slug: {agent.slug}</span>
                <span>Created: {formatDate(agent.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="min-w-48 rounded-xl border border-white/10 bg-white/10 p-4">
            <p className="text-xs font-medium text-slate-300">
              Daily task allowance
            </p>
            <p className="mt-1 text-3xl font-bold">
              {agent.dailyTaskLimit}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Tasks per day
            </p>
          </div>
        </div>
      </section>

      {/* Messages */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          {success}
        </div>
      )}

      {/* Agent metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Agent status",
            value: agent.status.toUpperCase(),
            detail: "Current operating state",
          },
          {
            label: "Daily task limit",
            value: String(agent.dailyTaskLimit),
            detail: "Maximum configured daily tasks",
          },
          {
            label: "Capabilities",
            value: String(agent.capabilities.length),
            detail: "Configured agent capabilities",
          },
          {
            label: "Last execution",
            value: agent.lastRunAt
              ? formatDate(agent.lastRunAt)
              : "Never",
            detail: "Most recent recorded run",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-3 break-words text-xl font-bold text-gray-900">
              {item.value}
            </p>
            <p className="mt-1 text-xs text-gray-500">{item.detail}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Configuration form */}
        <form onSubmit={handleSave} className="space-y-6">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Agent identity
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Configure the name and identity used by this AI agent.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Agent name">
                <input
                  className={inputClass}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    markDirty();
                  }}
                  maxLength={100}
                  required
                />
              </Field>

              <Field label="Agent slug">
                <input
                  className={inputClass}
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value);
                    markDirty();
                  }}
                  maxLength={100}
                  required
                />
              </Field>

              <Field
                label="Agent type"
                hint="Agent type is assigned from the approved workforce catalogue and cannot be changed here."
              >
                <input
                  className={`${inputClass} cursor-not-allowed bg-gray-50 text-gray-500`}
                  value={agentType.replaceAll("_", " ")}
                  readOnly
                  aria-readonly="true"
                />
              </Field>

              <Field
                label="Assigned email identity"
                hint="This is an agent identity, not a human employee login."
              >
                <input
                  type="email"
                  className={inputClass}
                  placeholder="sales@koniqtech.com"
                  value={emailAddress}
                  onChange={(e) => {
                    setEmailAddress(e.target.value);
                    markDirty();
                  }}
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="Description">
                  <textarea
                    className={inputClass}
                    rows={3}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      markDirty();
                    }}
                    placeholder="Describe the responsibilities of this agent..."
                  />
                </Field>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-lg font-bold text-gray-900">
                AI configuration
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Configure the model and its operating behavior.
              </p>
            </div>

            <div className="space-y-5">
              <Field
                label="AI model"
                hint="Leave blank to use the default model configured by the AI runtime."
              >
                <input
                  className={inputClass}
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    markDirty();
                  }}
                  maxLength={150}
                  placeholder="Default"
                />
              </Field>

              <div className="grid gap-5 md:grid-cols-3">
                <Field
                  label="Temperature"
                  hint="Allowed range: 0–2."
                >
                  <input
                    type="number"
                    min="0"
                    max="2"
                    step="0.1"
                    className={inputClass}
                    value={temperature}
                    onChange={(e) => {
                      setTemperature(e.target.value);
                      markDirty();
                    }}
                  />
                </Field>

                <Field
                  label="Maximum tokens"
                  hint="1–32,000."
                >
                  <input
                    type="number"
                    min="1"
                    max="32000"
                    className={inputClass}
                    value={maxTokens}
                    onChange={(e) => {
                      setMaxTokens(e.target.value);
                      markDirty();
                    }}
                  />
                </Field>

                <Field
                  label="Daily task limit"
                  hint="1–1,000 tasks."
                >
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    className={inputClass}
                    value={dailyTaskLimit}
                    onChange={(e) => {
                      setDailyTaskLimit(e.target.value);
                      markDirty();
                    }}
                  />
                </Field>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Agent instructions
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Define what the agent is responsible for and how it should
                perform its work.
              </p>
            </div>

            <Field
              label="System instructions"
              hint="These instructions guide the agent. Actual execution still depends on configured tools, integrations and approval policies."
            >
              <textarea
                className={`${inputClass} min-h-64 resize-y font-mono text-sm leading-6`}
                value={instructions}
                onChange={(e) => {
                  setInstructions(e.target.value);
                  markDirty();
                }}
                maxLength={20000}
                required
              />
            </Field>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Capabilities
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Add the capability labels assigned to this agent.
              </p>
            </div>

            <Field
              label="Capabilities"
              hint="Separate each capability with a comma. Maximum 30 capabilities."
            >
              <textarea
                className={inputClass}
                rows={3}
                value={capabilitiesText}
                onChange={(e) => {
                  setCapabilitiesText(e.target.value);
                  markDirty();
                }}
                placeholder="research, qualification, reporting"
              />
            </Field>

            <div className="mt-4 flex flex-wrap gap-2">
              {capabilities.map((capability) => (
                <span
                  key={capability}
                  className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
                >
                  {capability}
                </span>
              ))}

              {capabilities.length === 0 && (
                <p className="text-xs text-gray-400">
                  No capabilities configured.
                </p>
              )}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">
              {dirty
                ? "You have unsaved changes."
                : "All displayed changes are saved."}
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  if (dirty && !window.confirm("Discard unsaved changes?")) {
                    return;
                  }
                  void loadAgent();
                }}
                disabled={saving}
                className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Reset
              </button>

              <button
                type="submit"
                disabled={saving || !dirty}
                className="rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </form>

        {/* Side panel */}
        <aside className="space-y-6">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-gray-900">
              Approval policy
            </h2>

            <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <span className="text-xl text-emerald-700">✓</span>
              <div>
                <p className="text-sm font-bold text-emerald-800">
                  Human approval required
                </p>
                <p className="mt-1 text-xs leading-5 text-emerald-700">
                  Sensitive actions must be reviewed by the Super Admin.
                  This setting cannot be disabled here.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-gray-900">
              Agent controls
            </h2>

            <p className="mt-2 text-xs leading-5 text-gray-500">
              These controls affect the agent's operating status. Activation
              is never available here and must use the separate approval-controlled workflow.
            </p>

            {dirty && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                Save or reset your configuration changes before changing the agent status.
              </div>
            )}

            <div className="mt-5 space-y-3">
              {canPause && (
                <button
                  type="button"
                  onClick={() => void handleStatusChange("paused")}
                  disabled={statusUpdating || dirty}
                  className="w-full rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                >
                  {statusUpdating ? "Updating..." : "Ⅱ Pause agent"}
                </button>
              )}

              {canDisable && (
                <button
                  type="button"
                  onClick={() => void handleStatusChange("disabled")}
                  disabled={statusUpdating || dirty}
                  className="w-full rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {statusUpdating ? "Updating..." : "Disable agent"}
                </button>
              )}

              {agent.status === "disabled" && (
                <div className="rounded-xl bg-gray-100 p-4 text-center text-sm text-gray-600">
                  This agent is disabled. Reactivation is not available from
                  this page.
                </div>
              )}

              {agent.status === "draft" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-800">
                  This agent is still a draft. It cannot execute tasks, contact prospects,
                  or access external services until the separate activation and approval
                  workflow has been completed.
                </div>
              )}

              {agent.status === "error" && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-5 text-red-700">
                  This agent is in an error state. Review its configuration
                  before requesting any further action.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-gray-900">
              Activity information
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs text-gray-500">Created</p>
                <p className="mt-1 text-sm font-medium text-gray-800">
                  {formatDate(agent.createdAt)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Last updated</p>
                <p className="mt-1 text-sm font-medium text-gray-800">
                  {formatDate(agent.updatedAt)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Last execution</p>
                <p className="mt-1 text-sm font-medium text-gray-800">
                  {formatDate(agent.lastRunAt)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Agent ID</p>
                <p className="mt-1 break-all font-mono text-xs text-gray-700">
                  {agent.id}
                </p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
