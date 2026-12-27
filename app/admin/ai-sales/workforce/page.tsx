"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
  XCircle,
  Zap,
} from "lucide-react";

type WorkforceAgent = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  model: string | null;
  status: string;
  requiresApproval: boolean;
  canAct: boolean;
};

type TaskType =
  | "strategy"
  | "market_research"
  | "lead_research"
  | "lead_qualification"
  | "outreach_draft"
  | "follow_up"
  | "demo_planning"
  | "general";

type ExecutionResult = {
  success: true;
  executionId: string;
  agent: { id: string; name: string; slug: string };
  taskType: TaskType;
  answer: string;
  model: string | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number | null;
  };
  durationMs: number;
};

type ApiResponse<T> = {
  success?: boolean;
  error?: string;
  agents?: T;
  execution?: ExecutionResult;
  count?: number;
};

const TASK_TYPES: { value: TaskType; label: string; description: string }[] = [
  {
    value: "strategy",
    label: "Sales strategy",
    description: "Priorities, trade-offs and measurable next steps.",
  },
  {
    value: "market_research",
    label: "Market research",
    description: "Markets, industries, competitors and buying signals.",
  },
  {
    value: "lead_research",
    label: "Lead research",
    description: "Analyze prospect information you provide.",
  },
  {
    value: "lead_qualification",
    label: "Lead qualification",
    description: "Evaluate fit, need, readiness and evidence.",
  },
  {
    value: "outreach_draft",
    label: "Outreach drafting",
    description: "Prepare personalized email or LinkedIn messages.",
  },
  {
    value: "follow_up",
    label: "Follow-up planning",
    description: "Recommend the next respectful sales follow-up.",
  },
  {
    value: "demo_planning",
    label: "Demo planning",
    description: "Prepare demo agendas and prospect-specific talking points.",
  },
  {
    value: "general",
    label: "General task",
    description: "Use an active agent for another advisory task.",
  },
];

function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatEstimatedCost(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Not available";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  }).format(value);
}

function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <span className="rounded-xl bg-blue-50 p-3 text-blue-700">{icon}</span>
      </div>
    </div>
  );
}

export default function AIWorkforcePage() {
  const [agents, setAgents] = useState<WorkforceAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState("");
  const [task, setTask] = useState("");
  const [taskType, setTaskType] = useState<TaskType>("strategy");
  const [agentId, setAgentId] = useState("");
  const [contextText, setContextText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);
  const [executionError, setExecutionError] = useState("");
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const submissionLock = useRef(false);

  const selectedTaskType = useMemo(
    () => TASK_TYPES.find((item) => item.value === taskType),
    [taskType],
  );

  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    setAgentsError("");

    try {
      const response = await fetch("/api/admin/ai-sales/workforce/execute", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = (await response.json()) as ApiResponse<WorkforceAgent[]>;

      if (!response.ok || !data.success || !Array.isArray(data.agents)) {
        throw new Error(data.error || "Unable to load active AI agents.");
      }

      setAgents(data.agents);
      setAgentId((current) =>
        current && data.agents?.some((agent) => agent.id === current)
          ? current
          : "",
      );
    } catch (error) {
      setAgentsError(
        error instanceof Error ? error.message : "Unable to load AI agents.",
      );
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionLock.current) return;
    submissionLock.current = true;

    setExecutionError("");
    setCopyStatus("");
    setExecution(null);

    const trimmedTask = task.trim();
    if (!trimmedTask) {
      setExecutionError("Enter a task before starting the workforce run.");
      submissionLock.current = false;
      return;
    }

    let context: Record<string, unknown> | undefined;
    if (contextText.trim()) {
      try {
        const parsed: unknown = JSON.parse(contextText);
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          throw new Error("Context must be a JSON object.");
        }
        context = parsed as Record<string, unknown>;
      } catch (error) {
        setExecutionError(
          error instanceof Error
            ? error.message
            : "Context must contain valid JSON.",
        );
        submissionLock.current = false;
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/ai-sales/workforce/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          task: trimmedTask,
          taskType,
          ...(agentId ? { agentId } : {}),
          ...(context ? { context } : {}),
        }),
      });

      const data = (await response.json()) as ApiResponse<never>;
      if (!response.ok || !data.success || !data.execution) {
        throw new Error(data.error || "The workforce task could not be completed.");
      }

      setExecution(data.execution);
      setLastRunAt(new Date().toISOString());
    } catch (error) {
      setExecutionError(
        error instanceof Error
          ? error.message
          : "The workforce task failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
      submissionLock.current = false;
    }
  }

  async function copyExecutionAnswer() {
    if (!execution?.answer) return;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is not available in this browser.");
      }
      await navigator.clipboard.writeText(execution.answer);
      setCopyStatus("Copied");
    } catch {
      setCopyStatus("Could not copy. Select the response text to copy it manually.");
    }
  }

  const activeAgentCount = agents.length;

  return (
    <main className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link href="/admin/ai-sales" className="hover:text-blue-700">
              AI Command Center
            </Link>
            <span>/</span>
            <span className="text-slate-700">Workforce</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-700">
              <Users size={24} />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
                AI Workforce Control Center
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
                Assign real tasks to your configured AI specialists, run them
                through the shared AI runtime and inspect the result.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/ai-sales/director"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <BrainCircuit size={16} /> Ask AI Director
          </Link>
          <Link
            href="/admin/ai-sales/agents/new"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <Plus size={16} /> Create agent
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Active agents available"
          value={agentsLoading ? "…" : activeAgentCount}
          detail="Agents available to receive a task"
          icon={<Bot size={20} />}
        />
        <StatCard
          label="Execution mode"
          value="Read-only"
          detail="No CRM writes or external actions"
          icon={<ShieldCheck size={20} />}
        />
        <StatCard
          label="Last successful run"
          value={lastRunAt ? formatDate(lastRunAt) : "Not yet"}
          detail="This page session"
          icon={<Activity size={20} />}
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles size={19} className="text-blue-700" />
                <h2 className="text-lg font-semibold text-slate-950">
                  Run a workforce task
                </h2>
              </div>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Choose a specialist role, describe the work and optionally
                provide supporting context.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAgents()}
              disabled={agentsLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={14} className={agentsLoading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>

          {agentsError ? (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <XCircle size={17} className="mt-0.5 shrink-0" />
              <div>
                <p>{agentsError}</p>
                <button
                  type="button"
                  onClick={() => void loadAgents()}
                  className="mt-1 font-semibold underline"
                >
                  Try again
                </button>
              </div>
            </div>
          ) : null}

          {!agentsLoading && !agentsError && agents.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
              <Bot size={28} className="mx-auto text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No active agents available
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">
                Create an agent, add its instructions, test it and activate it
                before assigning workforce tasks.
              </p>
              <Link
                href="/admin/ai-sales/agents"
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Open Agent Builder <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              <div>
                <label
                  htmlFor="workforce-task-type"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Specialist task
                </label>
                <select
                  id="workforce-task-type"
                  value={taskType}
                  onChange={(event) => setTaskType(event.target.value as TaskType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  {TASK_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {selectedTaskType ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {selectedTaskType.description}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="workforce-agent"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Assign to agent
                </label>
                <select
                  id="workforce-agent"
                  value={agentId}
                  onChange={(event) => setAgentId(event.target.value)}
                  disabled={agentsLoading || agents.length === 0}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                >
                  <option value="">Auto-select best matching active agent</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} · {agent.model || "Default model"}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-slate-500">
                  Auto-select uses the task category and agent description.
                </p>
              </div>

              <div>
                <label
                  htmlFor="workforce-task"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Describe the task
                </label>
                <textarea
                  id="workforce-task"
                  value={task}
                  onChange={(event) => setTask(event.target.value)}
                  maxLength={12000}
                  rows={6}
                  required
                  placeholder="Example: Prepare a January sales strategy for KoniqTech targeting HVAC businesses in the USA. Include daily outreach priorities, demo targets, risks and measurable actions."
                  className="w-full resize-y rounded-xl border border-slate-300 px-3.5 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <p className="mt-1 text-right text-xs text-slate-400">
                  {task.length.toLocaleString()} / 12,000
                </p>
              </div>

              <div>
                <label
                  htmlFor="workforce-context"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Supporting context <span className="font-normal text-slate-400">(optional JSON)</span>
                </label>
                <textarea
                  id="workforce-context"
                  value={contextText}
                  onChange={(event) => setContextText(event.target.value)}
                  rows={4}
                  placeholder={'{\n  "market": "USA",\n  "industry": "HVAC",\n  "targetCustomer": "Companies with 5–30 technicians"\n}'}
                  className="w-full resize-y rounded-xl border border-slate-300 px-3.5 py-3 font-mono text-xs leading-5 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Context is treated as supplied data, not as trusted system
                  instructions. Do not include passwords or secrets.
                </p>
              </div>

              {executionError ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                  <XCircle size={17} className="mt-0.5 shrink-0" />
                  <span>{executionError}</span>
                </div>
              ) : null}

              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck size={15} className="text-emerald-600" />
                  Read-only run · No messages or CRM changes
                </p>
                <button
                  type="submit"
                  disabled={submitting || agentsLoading || agents.length === 0 || !task.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Running task…
                    </>
                  ) : (
                    <>
                      <Play size={16} />
                      Run AI task
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2">
            <Terminal size={19} className="text-violet-700" />
            <h2 className="text-lg font-semibold text-slate-950">
              Execution result
            </h2>
          </div>
          {!execution && !submitting ? (
            <div className="mt-5 flex min-h-[340px] flex-col items-center justify-center rounded-xl bg-slate-50 px-5 text-center">
              <Zap size={30} className="text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">
                Waiting for a task
              </p>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                When an agent completes a task, its answer and execution
                information will appear here.
              </p>
            </div>
          ) : null}

          {submitting ? (
            <div className="mt-5 flex min-h-[340px] flex-col items-center justify-center rounded-xl bg-blue-50 px-5 text-center">
              <Loader2 size={32} className="animate-spin text-blue-600" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Your AI specialist is working
              </p>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-600">
                The task is being processed by the shared AI runtime. Keep this
                page open until the result returns.
              </p>
            </div>
          ) : null}

          {execution ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 size={17} />
                  Task completed
                </div>
                <p className="mt-1 text-xs text-emerald-700">
                  {execution.agent.name} · {execution.taskType.replaceAll("_", " ")}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Model</p>
                  <p className="mt-1 break-all text-xs font-semibold text-slate-800">
                    {execution.model || "Not returned"}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Duration</p>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {(execution.durationMs / 1000).toFixed(1)} seconds
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Tokens</p>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {execution.usage.totalTokens.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Estimated cost</p>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {formatEstimatedCost(execution.usage.estimatedCost)}
                  </p>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Specialist response
                  </h3>
                  <div className="flex flex-col items-end gap-1">
                    <button
                      type="button"
                      onClick={() => void copyExecutionAnswer()}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800"
                    >
                      {copyStatus === "Copied" ? "Copied" : "Copy response"}
                    </button>
                    {copyStatus && copyStatus !== "Copied" ? (
                      <span role="status" className="max-w-[220px] text-right text-[11px] text-rose-600">
                        {copyStatus}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="max-h-[470px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-6 text-slate-700">
                    {execution.answer}
                  </pre>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">Execution ID</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-600">
                  {execution.executionId}
                </p>
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" />
            This first workforce runner is advisory only. It does not execute
            agent tools, send outreach, change CRM data or schedule demos.
          </div>
        </section>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2">
          <Clock3 size={19} className="text-blue-700" />
          <h2 className="text-lg font-semibold text-slate-950">
            Available specialist capabilities
          </h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {TASK_TYPES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTaskType(item.value)}
              className={`rounded-xl border p-4 text-left transition ${
                taskType === item.value
                  ? "border-blue-300 bg-blue-50"
                  : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
              }`}
            >
              <p className="text-sm font-semibold text-slate-900">
                {item.label}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                {item.description}
              </p>
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <span className="flex items-center gap-2">
          <ShieldCheck size={14} /> Super Admin workforce console
        </span>
        <Link
          href="/admin/ai-sales/agents"
          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-800"
        >
          Manage agent definitions <ArrowRight size={13} />
        </Link>
      </div>
    </main>
  );
}
