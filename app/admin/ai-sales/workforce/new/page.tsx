
"use client";

import {
  FormEvent,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Info,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

type AgentType =
  | "lead_finder"
  | "research"
  | "email"
  | "qualification"
  | "calendar"
  | "voice"
  | "linkedin_assistant"
  | "follow_up"
  | "custom";

const AGENT_TYPES: {
  value: AgentType;
  label: string;
  description: string;
}[] = [
  {
    value: "lead_finder",
    label: "Lead Finder Agent",
    description: "Find and identify potential business prospects.",
  },
  {
    value: "research",
    label: "Research Agent",
    description: "Research companies, industries and decision-makers.",
  },
  {
    value: "email",
    label: "Email Agent",
    description: "Prepare and manage personalized email outreach.",
  },
  {
    value: "qualification",
    label: "Qualification Agent",
    description: "Evaluate prospects and identify sales opportunities.",
  },
  {
    value: "calendar",
    label: "Calendar Agent",
    description: "Assist with demo scheduling and availability.",
  },
  {
    value: "voice",
    label: "Voice Agent",
    description: "Support voice-based prospect conversations.",
  },
  {
    value: "linkedin_assistant",
    label: "LinkedIn Assistant",
    description: "Prepare LinkedIn research and human-reviewed outreach.",
  },
  {
    value: "follow_up",
    label: "Follow-up Agent",
    description: "Prepare follow-ups and track prospect responses.",
  },
  {
    value: "custom",
    label: "Custom Agent",
    description: "Create a specialist with your own responsibilities.",
  },
];

const DEFAULT_INSTRUCTIONS: Record<string, string> = {
  lead_finder:
    "Identify suitable business prospects for KoniqTech. Focus on the selected countries and industries. Collect relevant business information from permitted sources. Do not contact prospects or create external accounts without authorization.",

  research:
    "Research companies and their business requirements. Identify relevant decision-makers, business size, industry and potential CRM needs. Clearly distinguish verified information from assumptions.",

  email:
    "Prepare personalized and professional sales emails for KoniqTech prospects. Adapt the message to the prospect's industry and business requirements. Do not send emails without the required approval and verified consent or lawful basis.",

  qualification:
    "Evaluate prospects using business fit, industry, company size, requirements, interest and buying readiness. Explain the qualification score and supporting evidence. Do not invent prospect information.",

  calendar:
    "Assist the Super Admin with demo scheduling. The Super Admin is the default demo presenter. Check authorized calendar availability and request human direction when the Super Admin is unavailable. Never automatically reassign a demo.",

  voice:
    "Support authorized sales conversations using approved scripts and provider integrations. Identify the caller appropriately, respect opt-out requests and applicable calling restrictions, and escalate sensitive questions to a human.",

  linkedin_assistant:
    "Research relevant LinkedIn prospects and prepare personalized connection requests and messages for human review. Do not scrape LinkedIn or perform unauthorized automated actions.",

  follow_up:
    "Prepare timely and relevant follow-up messages based on the prospect's previous interactions. Respect communication preferences, opt-outs and configured outreach limits.",

  custom:
    "Describe the agent's responsibilities, operating boundaries, expected outputs and escalation requirements.",
};

function createSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function NewAISalesAgentPage() {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

  const [agentType, setAgentType] =
    useState<AgentType>("lead_finder");

  const [description, setDescription] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [instructions, setInstructions] = useState(
    DEFAULT_INSTRUCTIONS.lead_finder,
  );

  const [model, setModel] = useState("");
  const [temperature, setTemperature] = useState("0.3");
  const [maxTokens, setMaxTokens] = useState("2000");
  const [dailyTaskLimit, setDailyTaskLimit] = useState("100");

  const [capabilitiesText, setCapabilitiesText] = useState(
    "research, qualification, reporting",
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedType = useMemo(
    () => AGENT_TYPES.find((item) => item.value === agentType),
    [agentType],
  );

  function handleNameChange(value: string) {
    setName(value);

    if (!slugManuallyEdited) {
      setSlug(createSlug(value));
    }
  }

  function handleAgentTypeChange(value: AgentType) {
    setAgentType(value);
    setInstructions(DEFAULT_INSTRUCTIONS[value]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!name.trim()) {
      setError("Please enter an agent name.");
      return;
    }

    if (!slug.trim()) {
      setError("Please enter a valid agent slug.");
      return;
    }

    if (!instructions.trim()) {
      setError("Agent instructions are required.");
      return;
    }

    const taskLimit = Number(dailyTaskLimit);
    const temp = Number(temperature);
    const tokens = Number(maxTokens);

    if (
      !Number.isInteger(taskLimit) ||
      taskLimit < 1 ||
      taskLimit > 1000
    ) {
      setError("Daily task limit must be between 1 and 1000.");
      return;
    }

    if (
      !Number.isFinite(temp) ||
      temp < 0 ||
      temp > 2
    ) {
      setError("Temperature must be between 0 and 2.");
      return;
    }

    if (
      !Number.isInteger(tokens) ||
      tokens < 1 ||
      tokens > 32000
    ) {
      setError("Maximum tokens must be between 1 and 32000.");
      return;
    }

    const capabilities = [
      ...new Set(
        capabilitiesText
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ];

    if (capabilities.length > 30) {
      setError("You can add a maximum of 30 capabilities.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        "/api/admin/ai-sales/workforce",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            name: name.trim(),
            slug: createSlug(slug),
            agentType,
            description: description.trim() || null,
            emailAddress: emailAddress.trim() || null,
            instructions: instructions.trim(),
            model: model.trim() || null,
            temperature: temp,
            maxTokens: tokens,
            dailyTaskLimit: taskLimit,
            requiresApproval: true,
            capabilities,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to create AI agent.",
        );
      }

      setSuccess(
        `${data.agent.name} was created successfully. Its status is Draft.`,
      );

      setName("");
      setSlug("");
      setSlugManuallyEdited(false);
      setAgentType("lead_finder");
      setDescription("");
      setEmailAddress("");
      setInstructions(DEFAULT_INSTRUCTIONS.lead_finder);
      setModel("");
      setTemperature("0.3");
      setMaxTokens("2000");
      setDailyTaskLimit("100");
      setCapabilitiesText(
        "research, qualification, reporting",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while creating the agent.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  const labelClass =
    "text-sm font-semibold text-slate-800";

  return (
    <main className="mx-auto max-w-5xl space-y-6 pb-12">

      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <Link
          href="/admin/ai-sales"
          className="hover:text-blue-700"
        >
          AI Sales
        </Link>

        <span>/</span>

        <Link
          href="/admin/ai-sales/workforce"
          className="hover:text-blue-700"
        >
          Workforce
        </Link>

        <span>/</span>

        <span className="font-medium text-slate-800">
          Create Agent
        </span>
      </div>

      {/* Header */}
      <section className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <Link
          href="/admin/ai-sales/workforce"
          className="mb-5 inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to Workforce
        </Link>

        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-white/10 p-3">
            <Bot size={30} />
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-blue-200">
              <Sparkles size={14} />
              AI SALES WORKFORCE
            </div>

            <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">
              Create AI Agent
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
              Create a specialist AI agent and define its
              responsibilities, instructions, model settings
              and operating limits.
            </p>
          </div>
        </div>
      </section>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <Info size={18} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          <CheckCircle2
            size={18}
            className="mt-0.5 shrink-0"
          />

          <div>
            <p className="font-semibold">
              Agent created successfully
            </p>
            <p className="mt-1">{success}</p>
            <Link
              href="/admin/ai-sales/workforce"
              className="mt-2 inline-block font-semibold underline"
            >
              View Workforce
            </Link>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* Basic information */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
              <Bot size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                Basic information
              </h2>
              <p className="text-sm text-slate-500">
                Define the identity and purpose of your agent.
              </p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className={labelClass}>
                Agent name *
              </label>

              <input
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Example: Lead Finder Agent"
                maxLength={100}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>
                Agent slug *
              </label>

              <input
                value={slug}
                onChange={(e) => {
                  setSlug(e.target.value);
                  setSlugManuallyEdited(true);
                }}
                placeholder="lead-finder-agent"
                maxLength={100}
                required
                className={inputClass}
              />

              <p className="mt-1 text-xs text-slate-400">
                Unique internal identifier. Automatically generated from the name.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>
                Agent type *
              </label>

              <select
                value={agentType}
                onChange={(e) =>
                  handleAgentTypeChange(e.target.value as AgentType)
                }
                className={inputClass}
              >
                {AGENT_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>

              {selectedType && (
                <p className="mt-2 text-xs text-slate-500">
                  {selectedType.description}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>
                Description
              </label>

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what this AI agent is responsible for..."
                rows={3}
                maxLength={2000}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>
                Assigned email identity
              </label>

              <input
                type="email"
                value={emailAddress}
                onChange={(e) => setEmailAddress(e.target.value)}
                placeholder="agent@koniqtech.com"
                className={inputClass}
              />

              <p className="mt-1 text-xs text-slate-400">
                Optional. This is an identity reference, not an email account connection.
              </p>
            </div>
          </div>
        </section>

        {/* Instructions */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-violet-50 p-2.5 text-violet-700">
              <Sparkles size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                Agent intelligence and instructions
              </h2>

              <p className="text-sm text-slate-500">
                Define how this agent should behave.
              </p>
            </div>
          </div>

          <label className={labelClass}>
            System instructions *
          </label>

          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={9}
            maxLength={20000}
            required
            placeholder="Describe the agent's role, responsibilities, boundaries and expected output..."
            className={inputClass}
          />

          <p className="mt-2 text-xs text-slate-400">
            {instructions.length.toLocaleString()} / 20,000 characters
          </p>

          <div className="mt-5">
            <label className={labelClass}>
              Capabilities
            </label>

            <input
              value={capabilitiesText}
              onChange={(e) => setCapabilitiesText(e.target.value)}
              placeholder="research, qualification, reporting"
              className={inputClass}
            />

            <p className="mt-1 text-xs text-slate-400">
              Separate capabilities with commas. Maximum 30.
            </p>
          </div>
        </section>

        {/* Model settings */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
              <Sparkles size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                AI model configuration
              </h2>

              <p className="text-sm text-slate-500">
                Configure the model preferences and response limits.
              </p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass}>
                Model name
              </label>

              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Leave blank to use the configured default model"
                maxLength={150}
                className={inputClass}
              />

              <p className="mt-1 text-xs text-slate-400">
                The selected model must be supported by your AI runtime.
              </p>
            </div>

            <div>
              <label className={labelClass}>
                Temperature
              </label>

              <input
                type="number"
                min="0"
                max="2"
                step="0.1"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
                className={inputClass}
              />

              <p className="mt-1 text-xs text-slate-400">
                Lower values produce more consistent responses.
              </p>
            </div>

            <div>
              <label className={labelClass}>
                Maximum tokens
              </label>

              <input
                type="number"
                min="1"
                max="32000"
                step="1"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Operating limits */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700">
              <ShieldCheck size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-950">
                Operating limits and approval
              </h2>

              <p className="text-sm text-slate-500">
                Set conservative limits before the agent is activated.
              </p>
            </div>
          </div>

          <div>
            <label className={labelClass}>
              Maximum tasks per day
            </label>

            <input
              type="number"
              min="1"
              max="1000"
              step="1"
              value={dailyTaskLimit}
              onChange={(e) => setDailyTaskLimit(e.target.value)}
              className={inputClass}
            />

            <p className="mt-1 text-xs text-slate-400">
              Maximum allowed value: 1,000 tasks per day.
            </p>
          </div>

          <div className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <ShieldCheck
              size={21}
              className="mt-0.5 shrink-0 text-emerald-700"
            />

            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Human approval is mandatory
              </p>

              <p className="mt-1 text-xs leading-5 text-emerald-800">
                All newly created agents require approval.
                Creating this agent will not activate it,
                send messages, make calls or execute campaigns.
              </p>
            </div>
          </div>
        </section>

        {/* Final status */}
        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <div className="flex items-start gap-3">
            <Info
              size={20}
              className="mt-0.5 shrink-0 text-blue-700"
            />

            <div>
              <h3 className="font-semibold text-blue-950">
                Initial agent status: Draft
              </h3>

              <p className="mt-1 text-sm leading-6 text-blue-900">
                After saving, the agent will appear in your
                Workforce dashboard. Activation, integration
                connections and task execution will be handled
                through separate protected workflows.
              </p>
            </div>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/admin/ai-sales/workforce"
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                Creating agent...
              </>
            ) : (
              <>
                <Save size={17} />
                Create AI Agent
              </>
            )}
          </button>
        </div>
      </form>
    </main>
  );
}
