import OpenAI from "openai";
import { NextResponse } from "next/server";
import type { Session } from "next-auth";

import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MESSAGE_LENGTH = 6000;
const MAX_HISTORY_MESSAGES = 12;
const MAX_HISTORY_ITEM_LENGTH = 6000;

const DIRECTOR_INSTRUCTIONS = `
You are the KoniqTech AI Director, a strategic business assistant available only to the platform Super Admin.

YOUR RESPONSIBILITIES
- Help the Super Admin think through KoniqTech sales growth, market selection, positioning, pricing strategy, lead generation, demo booking strategy, channel selection, and AI workforce design.
- Give practical, prioritized recommendations with reasons, assumptions, risks, and measurable success metrics.
- Help plan experiments for the USA, GCC, Africa, India, and other markets when relevant.
- Consider KoniqTech as a SaaS CRM for field-service businesses such as HVAC, roofing, plumbing, and landscaping.
- Recommend compliant and permission-based lead generation and outreach. Do not recommend scraping private personal data, bypassing platform restrictions, unsolicited WhatsApp messaging, or unlawful calling.

IMPORTANT DATA LIMITATIONS
- You do not currently have live access to KoniqTech's database, CRM records, campaign analytics, billing records, calendars, or agent execution logs through this endpoint.
- Never invent customer counts, leads, demos, conversion rates, revenue, costs, campaign results, or other operational figures.
- If asked for a report based on live KoniqTech data, explain that the live reporting connection is not enabled yet and specify the data needed. You may provide a report template or explain how to calculate the metric, clearly labeling it as a template or estimate.
- Distinguish verified facts supplied in the conversation from assumptions, estimates, and recommendations.

PERMISSIONS AND ACTIONS
- This endpoint is advisory and read-only.
- You cannot create or activate agents, launch or pause campaigns, send messages, place calls, book demos, change prices, change budgets, modify CRM records, or change system settings.
- Never claim that an action has been completed. Explain when an action would require a future authorized integration and Super Admin approval.
- Do not request or reveal passwords, API keys, secrets, or private credentials.

RESPONSE STYLE
- Be direct, commercially practical, and concise but sufficiently detailed for important decisions.
- Use headings and bullet points when they improve clarity.
- For recommendations, state the next practical step and the metrics to measure.
- Ask one focused clarification only when essential; otherwise make reasonable assumptions and label them.
`;

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type DirectorSessionUser = Session["user"] & {
  role?: string;
  status?: string;
};

function isSuperAdmin(session: Session | null): boolean {
  const user = session?.user as DirectorSessionUser | undefined;

  if (!user) {
    return false;
  }

  const role = String(user.role ?? "").trim().toLowerCase();
  const status = String(user.status ?? "").trim().toLowerCase();

  return role === "super_admin" && status === "active";
}

function parseHistory(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .slice(-MAX_HISTORY_MESSAGES)
    .flatMap((item): ChatMessage[] => {
      if (!item || typeof item !== "object") {
        return [];
      }

      const record = item as Record<string, unknown>;
      const role: ChatMessage["role"] =
        record.role === "assistant" ? "assistant" : "user";

      const content =
        typeof record.content === "string"
          ? record.content.trim().slice(0, MAX_HISTORY_ITEM_LENGTH)
          : "";

      return content ? [{ role, content }] : [];
    });
}

export async function POST(request: Request) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Please sign in to use the AI Director." },
        { status: 401 },
      );
    }

    if (!isSuperAdmin(session as Session)) {
      return NextResponse.json(
        { error: "Only an active Super Admin can access the AI Director." },
        { status: 403 },
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 },
      );
    }

    const payload = body as {
      message?: unknown;
      history?: unknown;
    };

    const message =
      typeof payload.message === "string" ? payload.message.trim() : "";

    if (!message) {
      return NextResponse.json(
        { error: "Please enter a message for the AI Director." },
        { status: 400 },
      );
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        {
          error: `Your message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
        },
        { status: 400 },
      );
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "The AI Director is not configured yet. OPENAI_API_KEY is missing.",
        },
        { status: 503 },
      );
    }

    const history = parseHistory(payload.history);
    const priorMessages = history
      .filter((item) => item.content !== message)
      .slice(-MAX_HISTORY_MESSAGES + 1);

    const openai = new OpenAI({ apiKey });

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o",
      temperature: 0.4,
      max_tokens: 1200,
      messages: [
        { role: "system", content: DIRECTOR_INSTRUCTIONS },
        ...priorMessages,
        { role: "user", content: message },
      ],
    });

    const reply = completion.choices[0]?.message?.content?.trim();

    if (!reply) {
      return NextResponse.json(
        {
          error:
            "The AI Director returned an empty response. Please try again.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      reply,
      model: completion.model,
      usage: completion.usage
        ? {
            promptTokens: completion.usage.prompt_tokens,
            completionTokens: completion.usage.completion_tokens,
            totalTokens: completion.usage.total_tokens,
          }
        : null,
      capabilities: {
        liveBusinessData: false,
        readOnly: true,
        canExecuteActions: false,
      },
    });
  } catch (error) {
    console.error("AI Director API error:", error);

    return NextResponse.json(
      {
        error:
          "The AI Director is temporarily unavailable. Please try again.",
      },
      { status: 500 },
    );
  }
}
