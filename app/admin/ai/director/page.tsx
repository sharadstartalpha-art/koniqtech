"use client";

import { FormEvent, KeyboardEvent, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bot,
  BrainCircuit,
  ChartNoAxesCombined,
  CheckCircle2,
  Clock3,
  Command,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
};

const suggestions = [
  {
    icon: ChartNoAxesCombined,
    title: "Prepare my sales report",
    prompt: "Prepare an executive sales report using the latest available KoniqTech data. Show leads, qualified prospects, demos, conversions and the date range covered.",
  },
  {
    icon: Target,
    title: "Find the best market to target",
    prompt: "Compare the USA, GCC, Africa and India as target markets for KoniqTech. Explain what data we need to decide where to focus next.",
  },
  {
    icon: TrendingUp,
    title: "How can we get more demos?",
    prompt: "Analyze how KoniqTech could increase qualified demo bookings. Recommend channels, experiments and the metrics we should track.",
  },
  {
    icon: Users,
    title: "Review the AI workforce plan",
    prompt: "Recommend how to organize and scale the KoniqTech AI sales workforce. Start lean and explain when additional agent roles are justified.",
  },
];

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function AiDirectorPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sendingLock = useRef(false);

  const hasConversation = messages.length > 0;
  const greeting = useMemo(
    () =>
      new Intl.DateTimeFormat("en", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date()),
    [],
  );

  async function sendMessage(text?: string) {
    const prompt = (text ?? input).trim();
    if (!prompt || sendingLock.current) return;

    sendingLock.current = true;

    const userMessage: Message = {
      id: makeId(),
      role: "user",
      content: prompt,
      createdAt: new Date(),
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");
    setError("");
    setSending(true);
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));

    try {
      // This endpoint is implemented in the next development step.
      const response = await fetch("/api/admin/ai/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: prompt,
          history: nextMessages.map(({ role, content }) => ({ role, content })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "The AI Director service is not connected yet. Please try again after setup.",
        );
      }

      const answer =
        typeof data.reply === "string"
          ? data.reply
          : typeof data.message === "string"
            ? data.message
            : "The Director returned an empty response.";

      setMessages((current) => [
        ...current,
        {
          id: makeId(),
          role: "assistant",
          content: answer,
          createdAt: new Date(),
        },
      ]);
      requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to contact the AI Director right now.",
      );
    } finally {
      setSending(false);
      sendingLock.current = false;
      textareaRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function startNewChat() {
    if (sending) return;
    setMessages([]);
    setInput("");
    setError("");
    textareaRef.current?.focus();
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-7rem)] w-full max-w-7xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
            <BrainCircuit className="h-4 w-4" /> AI WORKFORCE / DIRECTOR
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">AI Director</h1>
          <p className="mt-1 text-sm text-slate-500">
            Your strategic command interface for KoniqTech growth and sales operations.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewChat}
          disabled={!hasConversation || sending}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> New conversation
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Bot className="h-4 w-4 text-indigo-600" /> Director status
          </div>
          <div className="mt-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Connected
          </div>
          <p className="mt-1 text-xs text-slate-500">Live aggregate business data · advisory mode</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Command className="h-4 w-4 text-indigo-600" /> Control scope
          </div>
          <div className="mt-3 text-lg font-semibold text-slate-900">Super Admin</div>
          <p className="mt-1 text-xs text-slate-500">Recommendations and actions remain subject to permissions.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Clock3 className="h-4 w-4 text-indigo-600" /> Today
          </div>
          <div className="mt-3 text-lg font-semibold text-slate-900">{greeting}</div>
          <p className="mt-1 text-xs text-slate-500">Start with a report, question or growth strategy.</p>
        </div>
      </div>

      <section className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900">Talk to your AI Director</h2>
              <p className="text-xs text-slate-500">Ask, analyze, plan and request recommendations</p>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500 sm:inline-flex">
            <CheckCircle2 className="h-3.5 w-3.5" /> Approval-controlled execution
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-7">
          {!hasConversation ? (
            <div className="mx-auto flex min-h-[390px] max-w-3xl flex-col justify-center">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-200">
                <BrainCircuit className="h-7 w-7" />
              </div>
              <h3 className="text-center text-2xl font-bold tracking-tight text-slate-900">
                Good day. What should we work on?
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-6 text-slate-500">
                Ask the Director to review performance, identify promising markets, improve demo bookings or plan the next AI workforce experiment.
              </p>
              <div className="mt-8 grid gap-3 sm:grid-cols-2">
                {suggestions.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      disabled={sending}
                      className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50"
                    >
                      <Icon className="mb-3 h-5 w-5 text-indigo-600" />
                      <span className="block text-sm font-semibold text-slate-800">{item.title}</span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">Click to start this conversation</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Lightbulb className="h-3.5 w-3.5" />
                Reports will be based on connected business data, not invented figures.
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-6">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {message.role === "assistant" && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                      message.role === "user"
                        ? "rounded-br-md bg-indigo-600 text-white"
                        : "rounded-bl-md border border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    <div className={`mt-2 text-[10px] ${message.role === "user" ? "text-indigo-100" : "text-slate-400"}`}>
                      {message.createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                  {message.role === "user" && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xs font-bold text-slate-600">
                      SA
                    </div>
                  )}
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-3 text-sm text-slate-500">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                    <Bot className="h-4 w-4" />
                  </div>
                  <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Director is analyzing your request…</span>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 p-4 sm:px-6">
          {error && (
            <div role="alert" className="mx-auto mb-3 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {error}
            </div>
          )}
          <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
            <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                maxLength={6000}
                placeholder="Ask your AI Director anything about KoniqTech…"
                className="max-h-40 min-h-[56px] w-full resize-y border-0 bg-transparent px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0"
                disabled={sending}
              />
              <div className="flex items-center justify-between px-2 pb-1">
                <span className="text-[11px] text-slate-400">Enter to send · Shift + Enter for a new line</span>
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  aria-label="Send message"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] text-slate-400">
              Advisory mode only: the Director cannot launch campaigns, spend money, send messages or change configuration.
            </p>
          </form>
        </div>
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
        <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
        <p>
          The Director uses live aggregate platform metrics for its analysis. Conversations currently remain in this page session and are not saved to the database. The Director is read-only and does not execute campaigns or modify customer records.
        </p>
      </div>
    </div>
  );
}
