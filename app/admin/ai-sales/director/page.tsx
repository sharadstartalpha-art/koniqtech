
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import {
  ArrowUp,
  Bot,
  BrainCircuit,
  ChartNoAxesCombined,
  Clock3,
  History,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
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
  _count?: { messages: number };
};

type SpeechResult = {
  0: { transcript: string };
  isFinal: boolean;
};

type SpeechEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
};

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type Voice = {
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

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const SETTINGS_KEY = "koniqtech-director-voice-settings";

const languages = [
  { label: "English (India)", code: "en-IN" },
  { label: "English (US)", code: "en-US" },
  { label: "Hindi", code: "hi-IN" },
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

const SEND_COMMANDS = [
  "go ahead",
  "answer this",
  "send",
  "send it",
  "submit",
  "that's all",
  "that is all",
  "आगे बढ़ो",
  "आगे बढ़िए",
  "जवाब दो",
  "जवाब दीजिए",
  "भेजो",
  "भेज दीजिए",
  "सबमिट करो",
];

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}


function cleanMarkdownForSpeech(value: string) {
  return value
    .replace(/```[\w-]*\s*([\s\S]*?)```/g, "$1 ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, "$1")
    .replace(/(?<!_)_(?!\s)(.+?)(?<!\s)_(?!_)/g, "$1")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, " ")
    .replace(/\|/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, ". ")
    .replace(/\n/g, ". ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ")
    .replace(/\.\s*\./g, ".")
    .trim();
}

function renderInlineMarkdown(value: string, keyPrefix: string) {
  const tokenPattern = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = tokenPattern.exec(value)) !== null) {
    if (match.index > lastIndex) {
      parts.push(value.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${index++}`;

    if (token.startsWith("**") || token.startsWith("__")) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("~~")) {
      parts.push(<del key={key}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith("`")) {
      parts.push(
        <code key={key} className="rounded bg-slate-200/70 px-1 py-0.5 text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[") && match[2] && match[3]) {
      parts.push(
        <a
          key={key}
          href={match[3]}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-indigo-600 underline underline-offset-2"
        >
          {match[2]}
        </a>,
      );
    } else {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>);
    }

    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < value.length) {
    parts.push(value.slice(lastIndex));
  }

  return parts;
}

function MarkdownMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push(
        <pre
          key={`block-${index}`}
          className="my-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs leading-5 text-slate-100"
        >
          {language && (
            <span className="mb-2 block text-[10px] uppercase tracking-wide text-slate-400">
              {language}
            </span>
          )}
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const className =
        level <= 2
          ? "mt-3 mb-1 text-base font-bold text-slate-900"
          : "mt-2 mb-1 text-sm font-bold text-slate-900";
      blocks.push(
        <div key={`block-${index}`} className={className}>
          {renderInlineMarkdown(heading[2], `heading-${index}`)}
        </div>,
      );
      index += 1;
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const item = lines[index].trim().replace(/^[-*+]\s+/, "");
        items.push(
          <li key={`li-${index}`} className="pl-1">
            {renderInlineMarkdown(item, `list-${index}`)}
          </li>,
        );
        index += 1;
      }
      blocks.push(
        <ul key={`block-${index}`} className="my-2 list-disc space-y-1 pl-5">
          {items}
        </ul>,
      );
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        const item = lines[index].trim().replace(/^\d+[.)]\s+/, "");
        items.push(
          <li key={`li-${index}`} className="pl-1">
            {renderInlineMarkdown(item, `ordered-${index}`)}
          </li>,
        );
        index += 1;
      }
      blocks.push(
        <ol key={`block-${index}`} className="my-2 list-decimal space-y-1 pl-5">
          {items}
        </ol>,
      );
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote
          key={`block-${index}`}
          className="my-2 border-l-2 border-indigo-300 pl-3 text-slate-600"
        >
          {quoteLines.map((quote, quoteIndex) => (
            <p key={`quote-${quoteIndex}`}>
              {renderInlineMarkdown(quote, `quote-${index}-${quoteIndex}`)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    const paragraph: string[] = [trimmed];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6})\s+/.test(lines[index].trim()) &&
      !/^```/.test(lines[index].trim()) &&
      !/^[-*+]\s+/.test(lines[index].trim()) &&
      !/^\d+[.)]\s+/.test(lines[index].trim()) &&
      !lines[index].trim().startsWith(">")
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }

    blocks.push(
      <p key={`block-${index}`} className="my-1 whitespace-pre-wrap break-words">
        {renderInlineMarkdown(paragraph.join(" "), `paragraph-${index}`)}
      </p>,
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString([], {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function cleanTranscript(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function extractSendCommand(value: string) {
  const normalized = cleanTranscript(value).toLowerCase();

  for (const command of SEND_COMMANDS) {
    const escaped = command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = new RegExp(
      `(?:^|[\\s,，.!?।])${escaped}[\\s,，.!?।]*$`,
      "i",
    );

    if (expression.test(normalized)) {
      const message = normalized
        .replace(expression, "")
        .trim();

      return { matched: true, message };
    }
  }

  return { matched: false, message: value.trim() };
}

export default function AiSalesDirectorPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");

  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState("");

  const [voiceMode, setVoiceMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);

  const [language, setLanguage] = useState("en-IN");
  const [voices, setVoices] = useState<Voice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState("");
  const [voiceType, setVoiceType] = useState<"all" | "male" | "female">("all");
  const [speechRate, setSpeechRate] = useState(1);

  const recognitionRef = useRef<Recognition | null>(null);
  const shouldListenRef = useRef(false);
  const sendingLock = useRef(false);
  const startingRecognitionRef = useRef(false);
  const inputRef = useRef("");
  const languageRef = useRef(language);
  const voiceModeRef = useRef(false);
  const speakRepliesRef = useRef(true);
  const selectedVoiceRef = useRef("");
  const speechRateRef = useRef(1);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const hasConversation = messages.length > 0;

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);

  useEffect(() => {
    speakRepliesRef.current = speakReplies;
  }, [speakReplies]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);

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
      const response = await fetch("/api/admin/ai-sales/director", {
        method: "GET",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load conversations.");
      }

      setConversations(
        Array.isArray(data.conversations) ? data.conversations : [],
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

      stopVoiceMode();
      setLoadingHistory(true);
      setError("");

      try {
        const response = await fetch(
          `/api/admin/ai-sales/director?conversationId=${encodeURIComponent(id)}`,
          { method: "GET", cache: "no-store" },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to open this conversation.");
        }

        const loadedMessages: ChatMessage[] = (
          Array.isArray(data.messages) ? data.messages : []
        )
          .filter(
            (item: { role?: string; content?: string }) =>
              (item.role === "user" || item.role === "assistant") &&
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
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);

      if (saved) {
        const settings = JSON.parse(saved);

        if (["en-IN", "en-US", "hi-IN"].includes(settings.language)) {
          setLanguage(settings.language);
        }

        if (typeof settings.selectedVoice === "string") {
          setSelectedVoice(settings.selectedVoice);
        }

        if (["all", "male", "female"].includes(settings.voiceType)) {
          setVoiceType(settings.voiceType);
        }

        if (typeof settings.speechRate === "number") {
          setSpeechRate(
            Math.min(1.3, Math.max(0.7, settings.speechRate)),
          );
        }

        if (typeof settings.speakReplies === "boolean") {
          setSpeakReplies(settings.speakReplies);
        }
      }
    } catch {
      // Ignore invalid browser settings.
    }

    void loadConversations();

    return () => {
      shouldListenRef.current = false;

      try {
        recognitionRef.current?.abort();
      } catch {
        // Recognition may already be stopped.
      }

      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [loadConversations]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          language,
          selectedVoice,
          voiceType,
          speechRate,
          speakReplies,
        }),
      );
    } catch {
      // Browser storage may be unavailable.
    }
  }, [language, selectedVoice, voiceType, speechRate, speakReplies]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;

    const updateVoices = () => {
      const available = window.speechSynthesis.getVoices().map((voice) => ({
        voiceURI: voice.voiceURI,
        name: voice.name,
        lang: voice.lang,
        default: voice.default,
      }));

      setVoices(available);

      const savedVoice = selectedVoiceRef.current;

      if (savedVoice && available.some((voice) => voice.voiceURI === savedVoice)) {
        return;
      }

      const languagePrefix = languageRef.current.split("-")[0].toLowerCase();

      const matching = available.find(
        (voice) =>
          voice.lang.toLowerCase().startsWith(languagePrefix),
      );

      if (matching) {
        setSelectedVoice(matching.voiceURI);
      } else if (!savedVoice && available.length > 0) {
        setSelectedVoice(available[0].voiceURI);
      }
    };

    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);

    return () => {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        updateVoices,
      );
    };
  }, []);

  const filteredVoices = voices.filter((voice) => {
    const prefix = language.split("-")[0].toLowerCase();
    return voice.lang.toLowerCase().startsWith(prefix);
  });

  const availableVoices = filteredVoices.filter((voice) => {
    if (voiceType === "all") return true;

    const name = voice.name.toLowerCase();

    const femaleNames = [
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
      "google हिन्दी",
    ];

    const maleNames = [
      "male",
      "man",
      "david",
      "mark",
      "daniel",
      "ravi",
      "arjun",
      "mohan",
    ];

    const matchesFemale = femaleNames.some((word) => name.includes(word));
    const matchesMale = maleNames.some((word) => name.includes(word));

    return voiceType === "female" ? matchesFemale : matchesMale;
  });

  function stopRecognitionOnly() {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;

    try {
      recognition?.stop();
    } catch {
      // Recognition may already have stopped.
    }

    setListening(false);
  }

  function stopVoiceMode() {
    shouldListenRef.current = false;
    voiceModeRef.current = false;
    setVoiceMode(false);
    stopRecognitionOnly();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speakReply(reply: string) {
    if (!speakRepliesRef.current || !("speechSynthesis" in window)) {
      if (shouldListenRef.current) {
        window.setTimeout(() => startRecognition(), 500);
      }
      return;
    }

    window.speechSynthesis.cancel();

    const spokenReply = cleanMarkdownForSpeech(reply);
    if (!spokenReply) return;

    const utterance = new SpeechSynthesisUtterance(spokenReply);
    utterance.lang = languageRef.current;
    utterance.rate = speechRateRef.current;

    const chosenVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.voiceURI === selectedVoiceRef.current);

    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    utterance.onend = () => {
      if (shouldListenRef.current) {
        window.setTimeout(() => startRecognition(), 600);
      }
    };

    utterance.onerror = () => {
      if (shouldListenRef.current) {
        window.setTimeout(() => startRecognition(), 600);
      }
    };

    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(overrideText?: string) {
    const prompt = cleanTranscript(overrideText ?? input);

    if (!prompt || sendingLock.current) return;

    if (prompt.length > 6000) {
      setError("Your message must be 6,000 characters or fewer.");
      return;
    }

    sendingLock.current = true;
    stopRecognitionOnly();

    setMessages((current) => [
      ...current,
      {
        id: createId(),
        role: "user",
        content: prompt,
        createdAt: new Date(),
      },
    ]);

    setInput("");
    inputRef.current = "";
    setError("");
    setSending(true);
    scrollToBottom();

    try {
      const response = await fetch("/api/admin/ai-sales/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          message: prompt,
          conversationId,
          language,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as DirectorResponse;

      if (!response.ok) {
        throw new Error(
          data.error || "The AI Director could not process your request.",
        );
      }

      const reply = typeof data.reply === "string" ? data.reply : "";

      if (!reply.trim() || !data.conversationId) {
        throw new Error(
          "The Director returned an incomplete response. Please check the conversation API.",
        );
      }

      setConversationId(data.conversationId);

      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "assistant",
          content: reply,
          createdAt: new Date(),
        },
      ]);

      await loadConversations();
      scrollToBottom();
      speakReply(reply);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to contact the AI Director. Please try again.",
      );

      if (shouldListenRef.current) {
        window.setTimeout(() => startRecognition(), 800);
      }
    } finally {
      setSending(false);
      sendingLock.current = false;
    }
  }

  function startRecognition() {
    if (!shouldListenRef.current || sendingLock.current) return;
    if (recognitionRef.current || startingRecognitionRef.current) return;

    const speechWindow = window as SpeechWindow;
    const Constructor =
      speechWindow.SpeechRecognition ||
      speechWindow.webkitSpeechRecognition;

    if (!Constructor) {
      setError(
        "Voice recognition is not supported by this browser. Please use the latest Google Chrome.",
      );
      stopVoiceMode();
      return;
    }

    startingRecognitionRef.current = true;

    try {
      const recognition = new Constructor();

      recognition.lang = languageRef.current;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";

        for (
          let index = event.resultIndex;
          index < event.results.length;
          index++
        ) {
          const result = event.results[index];
          const transcript = result?.[0]?.transcript || "";

          if (result?.isFinal) {
            finalText += ` ${transcript}`;
          } else {
            interimText += ` ${transcript}`;
          }
        }

        if (finalText.trim()) {
          const combined = cleanTranscript(
            `${inputRef.current} ${finalText}`,
          );

          const command = extractSendCommand(combined);

          if (command.matched) {
            const finalMessage = command.message;

            inputRef.current = finalMessage;
            setInput(finalMessage);

            if (finalMessage.trim()) {
              void sendMessage(finalMessage);
            } else {
              setError(
                "Please speak your message first, then say Go ahead or आगे बढ़ो.",
              );
            }

            return;
          }

          inputRef.current = combined;
          setInput(combined);
        } else if (interimText.trim()) {
          const preview = cleanTranscript(
            `${inputRef.current} ${interimText}`,
          );

          setInput(preview);
        }
      };

      recognition.onerror = (event) => {
        const messages: Record<string, string> = {
          "not-allowed":
            "Microphone permission denied. Allow microphone access in Chrome site settings.",
          "audio-capture":
            "No microphone detected. Check your microphone connection.",
          "no-speech":
            "No speech detected. The Director will keep listening.",
          network:
            "Speech recognition network error. Check your internet connection.",
          "service-not-allowed":
            "The browser speech recognition service is unavailable.",
        };

        if (event.error === "no-speech" || event.error === "aborted") {
          return;
        }

        setError(
          messages[event.error || ""] ||
            "Voice recognition stopped unexpectedly.",
        );

        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          stopVoiceMode();
        }
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }

        setListening(false);
        startingRecognitionRef.current = false;

        if (shouldListenRef.current && !sendingLock.current) {
          window.setTimeout(() => startRecognition(), 500);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      startingRecognitionRef.current = false;
      setListening(false);

      setError(
        "Could not start the microphone. Check Chrome microphone permissions.",
      );
    } finally {
      startingRecognitionRef.current = false;
    }
  }

  async function startVoiceMode() {
    if (sendingLock.current || shouldListenRef.current) return;

    setError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Microphone access is unavailable. Open KoniqTech using HTTPS and allow microphone access.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      stream.getTracks().forEach((track) => track.stop());

      shouldListenRef.current = true;
      voiceModeRef.current = true;
      setVoiceMode(true);

      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      startRecognition();
    } catch (caught) {
      setError(
        caught instanceof DOMException &&
          caught.name === "NotAllowedError"
          ? "Microphone access is blocked. Click the site settings icon near the address bar, allow Microphone, and reload."
          : "Unable to access the microphone. Check your device and browser settings.",
      );
    }
  }

  function changeLanguage(nextLanguage: string) {
    if (!["en-IN", "en-US", "hi-IN"].includes(nextLanguage)) return;

    const wasListening = shouldListenRef.current;

    stopRecognitionOnly();
    setLanguage(nextLanguage);
    languageRef.current = nextLanguage;

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    if (wasListening) {
      window.setTimeout(() => startRecognition(), 400);
    }
  }

  function changeVoice(nextVoice: string) {
    setSelectedVoice(nextVoice);
    selectedVoiceRef.current = nextVoice;

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function toggleReplySpeech() {
    const next = !speakRepliesRef.current;
    speakRepliesRef.current = next;
    setSpeakReplies(next);

    if (!next && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function startNewConversation() {
    if (sending) return;

    stopVoiceMode();
    setConversationId(null);
    setMessages([]);
    setInput("");
    inputRef.current = "";
    setError("");
    textareaRef.current?.focus();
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
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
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
            {hasConversation ? `${messages.length} messages` : "New conversation"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {conversationId ? "Saved in PostgreSQL" : "Ready to start"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Clock3 className="h-4 w-4 text-indigo-600" />
            Operating mode
          </div>
          <p className="mt-3 text-lg font-semibold text-slate-900">Advisory</p>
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
                className={`h-4 w-4 ${loadingHistory ? "animate-spin" : ""}`}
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
                  English and Hindi voice conversation
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleReplySpeech}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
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
                      message.role === "user" ? "justify-end" : "justify-start"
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
                      {message.role === "assistant" ? (
                        <MarkdownMessage content={message.content} />
                      ) : (
                        <p className="whitespace-pre-wrap break-words">
                          {message.content}
                        </p>
                      )}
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

            <div className="mx-auto mb-4 grid max-w-3xl gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">
                Voice language
                <select
                  value={language}
                  onChange={(event) => changeLanguage(event.target.value)}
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
                    setVoiceType(event.target.value as "all" | "male" | "female")
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-indigo-400"
                >
                  <option value="all">All available voices</option>
                  <option value="male">Male (name-based filter)</option>
                  <option value="female">Female (name-based filter)</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Select voice
                <select
                  value={selectedVoice}
                  onChange={(event) => changeVoice(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-indigo-400"
                >
                  <option value="">Browser default voice</option>
                  {availableVoices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} — {voice.lang}
                      {voice.default ? " (Default)" : ""}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block font-normal text-slate-400">
                  {availableVoices.length} matching voices available on this device.
                  Gender labels are approximate because browsers do not provide
                  reliable voice-gender metadata.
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
                  onChange={(event) => setSpeechRate(Number(event.target.value))}
                  className="mt-2 w-full accent-indigo-600"
                />
              </label>
            </div>

            <div className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-2">
              {!voiceMode ? (
                <button
                  type="button"
                  onClick={() => void startVoiceMode()}
                  disabled={sending}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Mic className="h-4 w-4" />
                  Start Voice Conversation
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopVoiceMode}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
                >
                  <MicOff className="h-4 w-4" />
                  Stop Voice Conversation
                </button>
              )}

              <span className="text-xs text-slate-500">
                {listening
                  ? "Listening. Say Go ahead or आगे बढ़ो when finished."
                  : voiceMode
                    ? "Voice mode is active. Preparing microphone..."
                    : "Voice mode is off."}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
              <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) => {
                    inputRef.current = event.target.value;
                    setInput(event.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                  rows={2}
                  maxLength={6000}
                  placeholder="Speak or type your message..."
                  className="max-h-40 min-h-[56px] w-full resize-y border-0 bg-transparent px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0"
                  disabled={sending}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1">
                  <span className="text-[11px] text-slate-400">
                    Enter to send · Shift + Enter for a new line
                  </span>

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
          and spoken replies use the voices installed on your browser and
          device.
        </p>
      </footer>
    </main>
  );
}
