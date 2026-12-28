
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  ArrowUp,
  Bot,
  BrainCircuit,
  ChartNoAxesCombined,
  Clock3,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  History,
  RefreshCw,
} from "lucide-react";

type ChatRole = "user" | "assistant";

type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: Date;
};

type Conversation = {
  id: string;
  title: string | null;
  status: string;
  channel: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    messages: number;
  };
};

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
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechVoice = {
  voiceURI: string;
  name: string;
  lang: string;
  default: boolean;
};

type DirectorResponse = {
  success?: boolean;
  reply?: string;
  error?: string;
  conversationId?: string;
  conversationTitle?: string | null;
};

const languages = [
  { label: "English (US)", code: "en-US" },
  { label: "English (India)", code: "en-IN" },
  { label: "Malayalam", code: "ml-IN" },
  { label: "Hindi", code: "hi-IN" },
  { label: "Tamil", code: "ta-IN" },
  { label: "Telugu", code: "te-IN" },
  { label: "Kannada", code: "kn-IN" },
  { label: "Arabic", code: "ar-SA" },
  { label: "French", code: "fr-FR" },
];

const suggestions = [
  {
    icon: ChartNoAxesCombined,
    title: "Prepare my sales report",
    description: "Review pipeline activity and sales performance.",
    prompt:
      "Prepare an executive sales report using the latest available KoniqTech data. Show leads, qualified prospects, demos, conversions and the date range covered. Clearly identify unavailable metrics.",
  },
  {
    icon: Target,
    title: "Find the best market",
    description: "Compare USA, GCC, Africa and India.",
    prompt:
      "Compare the USA, GCC, Africa and India as target markets for KoniqTech. Explain the evidence, assumptions and data needed to decide where to focus next.",
  },
  {
    icon: TrendingUp,
    title: "Get more qualified demos",
    description: "Explore channels and conversion.",
    prompt:
      "Analyze how KoniqTech could increase qualified demo bookings. Recommend practical channel experiments and metrics we should track.",
  },
  {
    icon: Users,
    title: "Review the AI workforce",
    description: "Plan roles and operational priorities.",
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

function formatDate(date: string) {
  return new Date(date).toLocaleDateString([], {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function AiSalesDirectorPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");

  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState("");

  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);

  const [language, setLanguage] = useState("en-US");
  const [voices, setVoices] = useState<SpeechVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState("");
  const [voiceType, setVoiceType] = useState<"all" | "male" | "female">("all");
  const [speechRate, setSpeechRate] = useState(1);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sendingLock = useRef(false);

  const hasConversation = messages.length > 0;

  const filteredVoices = voices.filter((voice) => {
    const voiceLanguage = voice.lang.toLowerCase();
    const wantedLanguage = language.toLowerCase();

    return (
      voiceLanguage === wantedLanguage ||
      voiceLanguage.startsWith(wantedLanguage.split("-")[0])
    );
  });

  const availableVoices = filteredVoices.filter((voice) => {
    if (voiceType === "all") return true;

    // Browsers do not expose a reliable voice-gender property.
    // These name checks are only suggestions, not guaranteed identification.
    const name = voice.name.toLowerCase();

    const femaleWords = [
      "female",
      "woman",
      "zira",
      "samantha",
      "susan",
      "karen",
      "veena",
      "priya",
      "heera",
      "lekha",
      "swara",
    ];

    const maleWords = [
      "male",
      "man",
      "david",
      "mark",
      "daniel",
      "ravi",
      "arjun",
      "mohan",
      "microsoft rishi",
    ];

    const matchesFemale = femaleWords.some((word) =>
      name.includes(word),
    );

    const matchesMale = maleWords.some((word) =>
      name.includes(word),
    );

    return voiceType === "female" ? matchesFemale : matchesMale;
  });

  const selectedVoiceObject = voices.find(
    (voice) => voice.voiceURI === selectedVoice,
  );

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    });
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const response = await fetch(
        "/api/admin/ai-sales/director",
        {
          method: "GET",
          cache: "no-store",
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to load conversations.",
        );
      }

      setConversations(
        Array.isArray(data.conversations)
          ? data.conversations
          : [],
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load conversation history.",
      );
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const loadConversation = useCallback(
    async (id: string) => {
      if (sendingLock.current) return;

      setLoadingHistory(true);
      setError("");

      try {
        const response = await fetch(
          `/api/admin/ai-sales/director?conversationId=${encodeURIComponent(id)}`,
          {
            method: "GET",
            cache: "no-store",
          },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to open this conversation.",
          );
        }

        const loadedMessages: ChatMessage[] = (
          Array.isArray(data.messages) ? data.messages : []
        )
          .filter(
            (item: {
              role?: string;
              content?: string;
            }) =>
              (item.role === "user" ||
                item.role === "assistant") &&
              typeof item.content === "string",
          )
          .map(
            (item: {
              id: string;
              role: ChatRole;
              content: string;
              createdAt: string;
            }) => ({
              id: item.id,
              role: item.role,
              content: item.content,
              createdAt: new Date(item.createdAt),
            }),
          );

        setConversationId(id);
        setMessages(loadedMessages);
        setInput("");
        scrollToBottom();
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to open conversation.",
        );
      } finally {
        setLoadingHistory(false);
      }
    },
    [scrollToBottom],
  );

  useEffect(() => {
    void loadConversations();

    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Recognition may already have stopped.
      }

      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;

    const updateVoices = () => {
      const available = window.speechSynthesis
        .getVoices()
        .map((voice) => ({
          voiceURI: voice.voiceURI,
          name: voice.name,
          lang: voice.lang,
          default: voice.default,
        }));

      setVoices(available);

      if (!selectedVoice && available.length > 0) {
        const matching = available.find((voice) =>
          voice.lang.toLowerCase().startsWith("en"),
        );

        setSelectedVoice(
          (matching || available[0]).voiceURI,
        );
      }
    };

    updateVoices();
    window.speechSynthesis.addEventListener(
      "voiceschanged",
      updateVoices,
    );

    return () => {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        updateVoices,
      );
    };
  }, [selectedVoice]);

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

    setMessages((current) => [...current, userMessage]);
    setInput("");
    setError("");
    setSending(true);

    scrollToBottom();

    try {
      const response = await fetch(
        "/api/admin/ai-sales/director",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          cache: "no-store",
          body: JSON.stringify({
            message: prompt,
            conversationId,
          }),
        },
      );

      const data =
        (await response.json().catch(() => ({}))) as DirectorResponse;

      if (!response.ok) {
        throw new Error(
          data.error ||
            "The AI Director could not process your request.",
        );
      }

      const reply =
        typeof data.reply === "string" ? data.reply : "";

      if (!reply.trim() || !data.conversationId) {
        throw new Error(
          "The Director returned an incomplete response. Please refresh and check your saved conversation.",
        );
      }

      setConversationId(data.conversationId);

      const assistantMessage: ChatMessage = {
        id: createMessageId(),
        role: "assistant",
        content: reply,
        createdAt: new Date(),
      };

      setMessages((current) => [
        ...current,
        assistantMessage,
      ]);

      await loadConversations();

      if (
        speakReplies &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(reply);
        utterance.lang = language;
        utterance.rate = speechRate;

        const voice = voices.find(
          (item) => item.voiceURI === selectedVoice,
        );

        if (voice) {
          const browserVoice =
            window.speechSynthesis
              .getVoices()
              .find(
                (item) => item.voiceURI === voice.voiceURI,
              );

          if (browserVoice) {
            utterance.voice = browserVoice;
          }
        }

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

  function handleKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  async function startListening() {
    if (typeof window === "undefined") return;

    const speechWindow = window as Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };

    const SpeechRecognitionConstructor =
      speechWindow.SpeechRecognition ||
      speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionConstructor) {
      setError(
        "Voice input is not supported by this browser. Please use an up-to-date Chrome browser or type your message.",
      );
      return;
    }

    setError("");

    try {
      // Check microphone access before starting recognition.
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });

        stream.getTracks().forEach((track) => track.stop());
      }

      const recognition = new SpeechRecognitionConstructor();

      recognition.lang = language;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let transcript = "";

        for (
          let index = 0;
          index < event.results.length;
          index++
        ) {
          transcript +=
            event.results[index]?.[0]?.transcript || "";
        }

        const cleanTranscript = transcript.trim();

        if (cleanTranscript) {
          setInput(cleanTranscript);
        }
      };

      recognition.onerror = (event) => {
        const errorMessages: Record<string, string> = {
          "not-allowed":
            "Microphone permission was denied. Allow microphone access for this website in Chrome settings.",
          "audio-capture":
            "No microphone was detected. Check your microphone connection.",
          "no-speech":
            "No speech was detected. Please speak clearly and try again.",
          network:
            "Speech recognition network error. Check your internet connection.",
          "service-not-allowed":
            "The browser speech recognition service is unavailable.",
          aborted:
            "Voice recording was stopped.",
        };

        setError(
          errorMessages[event.error || ""] ||
            "Voice input could not be completed. Please try again.",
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
    } catch (caught) {
      recognitionRef.current = null;
      setListening(false);

      if (
        caught instanceof DOMException &&
        caught.name === "NotAllowedError"
      ) {
        setError(
          "Microphone permission is blocked. Click the site settings icon near the address bar and allow microphone access.",
        );
      } else {
        setError(
          "The microphone could not be started. Check microphone permissions and try again.",
        );
      }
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
      if (current && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      return !current;
    });
  }

  function startNewConversation() {
    if (sending) return;

    stopListening();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    // Do not delete the existing database conversation.
    setConversationId(null);
    setMessages([]);
    setInput("");
    setError("");

    textareaRef.current?.focus();
  }

  function changeLanguage(nextLanguage: string) {
    setLanguage(nextLanguage);

    if (listening) {
      stopListening();
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setSelectedVoice("");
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
              : "New conversation"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {conversationId
              ? "Saved in PostgreSQL"
              : "Ready to start"}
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
            Operational actions require separate approvals
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <History className="h-4 w-4 text-indigo-600" />
              Conversation history
            </h2>

            <button
              type="button"
              onClick={() => void loadConversations()}
              disabled={loadingHistory}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              title="Refresh conversation history"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  loadingHistory ? "animate-spin" : ""
                }`}
              />
            </button>
          </div>

          <div className="max-h-[460px] space-y-2 overflow-y-auto">
            {loadingHistory && conversations.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400">
                Loading conversations...
              </p>
            ) : conversations.length === 0 ? (
              <p className="py-5 text-center text-xs leading-5 text-slate-400">
                Your saved conversations will appear here.
              </p>
            ) : (
              conversations.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void loadConversation(item.id)}
                  disabled={sending || loadingHistory}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    conversationId === item.id
                      ? "border-indigo-300 bg-indigo-50"
                      : "border-slate-100 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <p className="line-clamp-2 text-sm font-semibold text-slate-800">
                    {item.title || "Untitled conversation"}
                  </p>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400">
                      {formatDate(item.updatedAt)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {item._count?.messages ?? 0} messages
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="flex min-h-[580px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <Sparkles className="h-5 w-5" />
              </div>

              <div>
                <h2 className="font-semibold text-slate-900">
                  Talk to your AI Director
                </h2>
                <p className="text-xs text-slate-500">
                  Text and multilingual voice interface
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleReplySpeech}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                speakReplies
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-500"
              }`}
              aria-pressed={speakReplies}
            >
              {speakReplies ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              {speakReplies ? "Voice replies on" : "Voice replies off"}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-7">
            {loadingHistory && conversationId ? (
              <div className="flex min-h-[350px] items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                Loading saved conversation...
              </div>
            ) : !hasConversation ? (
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
                        className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50"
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
                      Director is analyzing your request...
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

            <div className="mx-auto mb-3 grid max-w-3xl gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">
                Voice language
                <select
                  value={language}
                  onChange={(event) =>
                    changeLanguage(event.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-indigo-400"
                >
                  {languages.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                Voice type
                <select
                  value={voiceType}
                  onChange={(event) =>
                    setVoiceType(
                      event.target.value as
                        | "all"
                        | "male"
                        | "female",
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-indigo-400"
                >
                  <option value="all">All available voices</option>
                  <option value="male">Male (name-based suggestions)</option>
                  <option value="female">Female (name-based suggestions)</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Select available voice
                <select
                  value={selectedVoice}
                  onChange={(event) =>
                    setSelectedVoice(event.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-indigo-400"
                >
                  <option value="">
                    Browser default voice
                  </option>
                  {availableVoices.map((voice) => (
                    <option
                      key={voice.voiceURI}
                      value={voice.voiceURI}
                    >
                      {voice.name} — {voice.lang}
                      {voice.default ? " (Default)" : ""}
                    </option>
                  ))}
                </select>

                <span className="mt-1 block font-normal text-slate-400">
                  {availableVoices.length} matching browser voices found.
                  Voice availability depends on your device.
                </span>
              </label>

              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Speaking speed: {speechRate.toFixed(1)}x
                <input
                  type="range"
                  min="0.7"
                  max="1.3"
                  step="0.1"
                  value={speechRate}
                  onChange={(event) =>
                    setSpeechRate(Number(event.target.value))
                  }
                  className="mt-2 w-full accent-indigo-600"
                />
              </label>
            </div>

            <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
              <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) =>
                    setInput(event.target.value)
                  }
                  onKeyDown={handleKeyDown}
                  rows={2}
                  maxLength={6000}
                  placeholder="Ask your AI Director anything about KoniqTech..."
                  className="max-h-40 min-h-[56px] w-full resize-y border-0 bg-transparent px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0"
                  disabled={sending}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-slate-400">
                      Enter to send · Shift + Enter for a new line
                    </span>

                    <button
                      type="button"
                      onClick={
                        listening
                          ? stopListening
                          : () => void startListening()
                      }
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
      </div>

      <footer className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
        <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
        <p>
          Conversations are saved in the platform database. You can reopen
          previous conversations from the history panel. Voice recognition
          and spoken replies use the voices supported by your browser.
        </p>
      </footer>
    </main>
  );
}
