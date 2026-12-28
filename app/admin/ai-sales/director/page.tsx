
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  ArrowUp,
  Bot,
  BrainCircuit,
  ChartNoAxesCombined,
  Clock3,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";

type ChatRole = "user" | "assistant";

type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

type SpeechRecognitionResultLike = {
  0: SpeechRecognitionAlternativeLike;
};

type SpeechRecognitionEventLike = {
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: Date;
};

type DirectorResponse = {
  reply?: string;
  message?: string;
  error?: string;
  model?: string;
  generatedAt?: string;
  reportingPeriod?: {
    label?: string;
    from?: string;
    to?: string;
  };
  capabilities?: {
    liveBusinessData?: boolean;
    dataScope?: string;
    readOnly?: boolean;
    canExecuteActions?: boolean;
  };
};

const suggestions = [
  {
    icon: ChartNoAxesCombined,
    title: "Prepare my sales report",
    description: "Review pipeline activity and sales performance.",
    prompt:
      "Prepare an executive sales report using the latest available KoniqTech data. Show leads, qualified prospects, demos, conversions and the date range covered. Clearly identify any metrics that are unavailable.",
  },
  {
    icon: Target,
    title: "Find the best market to target",
    description: "Compare our USA, GCC, Africa and India markets.",
    prompt:
      "Compare the USA, GCC, Africa and India as target markets for KoniqTech. Explain the evidence, assumptions and data needed to decide where to focus next.",
  },
  {
    icon: TrendingUp,
    title: "Get more qualified demos",
    description: "Explore channels, experiments and conversion.",
    prompt:
      "Analyze how KoniqTech could increase qualified demo bookings. Recommend practical channel experiments and the metrics we should track.",
  },
  {
    icon: Users,
    title: "Review the AI workforce",
    description: "Plan roles, capacity and operational priorities.",
    prompt:
      "Recommend how to organize and scale the KoniqTech AI sales workforce. Start lean and explain when additional agent roles are justified.",
  },
];

function createMessageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AiSalesDirectorPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sendingLock = useRef(false);

  const hasConversation = messages.length > 0;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Recognition may already have stopped.
      }

      if (
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    });
  }, []);

  async function sendMessage(overrideText?: string) {
    const prompt = (overrideText ?? input).trim();

    if (!prompt || sendingLock.current) return;

    if (prompt.length > 6000) {
      setError("Your message must be 6,000 characters or fewer.");
      return;
    }

    sendingLock.current = true;

    const userMessage: ChatMessage = {
      id: createMessageId(),
      role: "user",
      content: prompt,
      createdAt: new Date(),
    };

    // Send only the previous messages as history.
    // The API adds the current message itself.
    const previousHistory = messages.map(({ role, content }) => ({
      role,
      content,
    }));

    setMessages((current) => [...current, userMessage]);
    setInput("");
    setError("");
    setSending(true);

    scrollToBottom();

    try {
      const response = await fetch("/api/admin/ai-sales/director", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          message: prompt,
          history: previousHistory,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as DirectorResponse;

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "The AI Director could not process your request.",
        );
      }

      const reply =
        typeof data.reply === "string"
          ? data.reply
          : typeof data.message === "string"
            ? data.message
            : "";

      if (!reply.trim()) {
        throw new Error(
          "The AI Director returned an empty response.",
        );
      }

      const assistantMessage: ChatMessage = {
        id: createMessageId(),
        role: "assistant",
        content: reply,
        createdAt: new Date(),
      };

      setMessages((current) => [...current, assistantMessage]);

      if (
        speakReplies &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(reply);
        utterance.lang = "en-US";
        utterance.rate = 1;

        window.speechSynthesis.speak(utterance);
      }

      scrollToBottom();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to contact the AI Director. Please try again.",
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

  function startListening() {
    if (typeof window === "undefined") return;

    const speechWindow = window as Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };

    const SpeechRecognitionConstructor =
      speechWindow.SpeechRecognition ??
      speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionConstructor) {
      setError(
        "Voice input is not supported in this browser. Please use Chrome or type your message.",
      );
      return;
    }

    setError("");

    try {
      const recognition = new SpeechRecognitionConstructor();

      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();

        if (transcript) {
          setInput((current) =>
            current ? `${current} ${transcript}` : transcript,
          );
        }
      };

      recognition.onerror = (event) => {
        setError(
          event.error === "not-allowed"
            ? "Microphone permission was denied. Allow microphone access in your browser settings."
            : "Voice input could not be completed. Please try again or type your message.",
        );

        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError("The microphone could not be started. Please try again.");
    }
  }

  function stopListening() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already have stopped.
    }

    recognitionRef.current = null;
    setListening(false);
  }

  function toggleReplySpeech() {
    setSpeakReplies((current) => {
      if (
        current &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();
      }

      return !current;
    });
  }

  function startNewConversation() {
    if (sending) return;

    stopListening();

    if (
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      window.speechSynthesis.cancel();
    }

    setMessages([]);
    setInput("");
    setError("");

    textareaRef.current?.focus();
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-7rem)] w-full max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-wide text-indigo-600">
            <BrainCircuit className="h-4 w-4" />
            AI SALES / DIRECTOR
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            AI Sales Director
          </h1>

          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Your strategic command interface for KoniqTech sales growth,
            market planning and AI workforce operations.
          </p>
        </div>

        <button
          type="button"
          onClick={startNewConversation}
          disabled={!hasConversation || sending}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          New conversation
        </button>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Bot className="h-4 w-4 text-indigo-600" />
            Assistant
          </div>

          <p className="mt-3 text-lg font-semibold text-slate-900">
            AI Sales Director
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Connected through the Director API
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <MessageSquareText className="h-4 w-4 text-indigo-600" />
            Conversation
          </div>

          <p className="mt-3 text-lg font-semibold text-slate-900">
            {hasConversation
              ? `${messages.length} messages`
              : "New session"}
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Current browser page session
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Clock3 className="h-4 w-4 text-indigo-600" />
            Operating mode
          </div>

          <p className="mt-3 text-lg font-semibold text-slate-900">
            Advisory
          </p>

          <p className="mt-1 text-xs text-slate-500">
            No campaign, payment or account changes from this chat
          </p>
        </div>
      </section>

      <section className="flex min-h-[580px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Sparkles className="h-5 w-5" />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Talk to your AI Director
              </h2>

              <p className="text-xs text-slate-500">
                Ask questions, analyze performance and plan next steps
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleReplySpeech}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                speakReplies
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-500"
              }`}
              aria-pressed={speakReplies}
              title={
                speakReplies
                  ? "Turn off spoken replies"
                  : "Turn on spoken replies"
              }
            >
              {speakReplies ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}

              {speakReplies ? "Voice replies on" : "Voice replies off"}
            </button>

            <span className="hidden rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
              Super Admin workspace
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-7">
          {!hasConversation ? (
            <div className="mx-auto flex min-h-[420px] max-w-3xl flex-col justify-center">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-200">
                <BrainCircuit className="h-7 w-7" />
              </div>

              <h3 className="text-center text-2xl font-bold tracking-tight text-slate-900">
                What should we work on today?
              </h3>

              <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-6 text-slate-500">
                Ask the Director to review sales performance, identify
                promising markets, improve demo bookings or plan your AI
                sales workforce.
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
                      className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Icon className="mb-3 h-5 w-5 text-indigo-600" />

                      <span className="block text-sm font-semibold text-slate-800">
                        {item.title}
                      </span>

                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {item.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Lightbulb className="h-3.5 w-3.5" />
                The Director should distinguish verified business data from
                estimates and assumptions.
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-6">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-3 ${
                    message.role === "user"
                      ? "justify-end"
                      : "justify-start"
                  }`}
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
                    <p className="whitespace-pre-wrap break-words">
                      {message.content}
                    </p>

                    <div
                      className={`mt-2 text-[10px] ${
                        message.role === "user"
                          ? "text-indigo-100"
                          : "text-slate-400"
                      }`}
                    >
                      {formatTime(message.createdAt)}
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

                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Director is analyzing your request…
                  </span>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 p-4 sm:px-6">
          {error && (
            <div
              role="alert"
              className="mx-auto mb-3 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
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

              <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-400">
                    Enter to send · Shift + Enter for a new line
                  </span>

                  <button
                    type="button"
                    onClick={listening ? stopListening : startListening}
                    disabled={sending}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold transition ${
                      listening
                        ? "bg-rose-50 text-rose-700"
                        : "text-slate-500 hover:bg-slate-100 hover:text-indigo-700"
                    }`}
                    aria-pressed={listening}
                  >
                    {listening ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}

                    {listening ? "Stop recording" : "Speak"}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  aria-label="Send message"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <p className="mt-2 text-center text-[11px] text-slate-400">
              Advisory interface. Operational actions require their own
              authorized workflows and approvals.
            </p>
          </form>
        </div>
      </section>

      <footer className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
        <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />

        <p>
          Conversations are currently held in page memory and are cleared
          when you start a new conversation or leave the page. Persistent
          conversation history has not yet been implemented.
        </p>
      </footer>
    </main>
  );
}
