import type { AiCoreResult } from "@/shared/lib/ai/core";

export type AiModelPricing = {
  model: string;
  inputPerMillion: number;
  cachedInputPerMillion: number;
  outputPerMillion: number;
};

export type AiCostBreakdown = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  inputCost: number;
  cachedInputCost: number;
  outputCost: number;
  totalCost: number;
  currency: "USD";
  pricingKnown: boolean;
};

/**
 * Standard API token rates in USD per 1 million tokens.
 *
 * Rates checked against OpenAI's official API pricing page on
 * 2026-12-26. These are standard short-context rates, not Batch,
 * Flex, Fast, Ultrafast, or long-context rates.
 *
 * Source: https://developers.openai.com/api/docs/pricing
 */
const PRICING: Record<string, AiModelPricing> = {
  "gpt-5.6-luna": {
    model: "gpt-5.6-luna",
    inputPerMillion: 0.4,
    cachedInputPerMillion: 0.04,
    outputPerMillion: 1.8,
  },
  "gpt-5.6-terra": {
    model: "gpt-5.6-terra",
    inputPerMillion: 4,
    cachedInputPerMillion: 0.4,
    outputPerMillion: 18,
  },
  "gpt-5.6-sol": {
    model: "gpt-5.6-sol",
    inputPerMillion: 10,
    cachedInputPerMillion: 1,
    outputPerMillion: 45,
  },
};

const DEFAULT_MODEL = "gpt-5.6-luna";

function normalizeModel(model: string | null | undefined): string {
  const normalized = model?.trim().toLowerCase();

  if (!normalized) {
    return DEFAULT_MODEL;
  }

  if (normalized === "gpt-5.6") {
    return "gpt-5.6-sol";
  }

  return normalized;
}

/**
 * Returns pricing only when the model has an explicit pricing entry.
 * Unknown models return null; they are never silently priced as Luna.
 */
export function getAiModelPricing(
  model: string | null | undefined,
): AiModelPricing | null {
  return PRICING[normalizeModel(model)] ?? null;
}

export function hasAiModelPricing(
  model: string | null | undefined,
): boolean {
  return getAiModelPricing(model) !== null;
}

function normalizeTokenCount(value: number | null | undefined): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0
  ) {
    return 0;
  }

  return Math.floor(value);
}

function calculateTokenCost(
  tokens: number,
  pricePerMillion: number,
): number {
  return (tokens / 1_000_000) * pricePerMillion;
}

/**
 * Calculate estimated USD cost.
 *
 * Cached input tokens are a subset of inputTokens. Unknown models return
 * pricingKnown=false; callers must store/display the cost as unavailable,
 * not as a free request.
 */
export function calculateAiCost({
  model,
  inputTokens,
  outputTokens,
  cachedInputTokens = 0,
}: {
  model: string | null | undefined;
  inputTokens: number | null | undefined;
  outputTokens: number | null | undefined;
  cachedInputTokens?: number | null | undefined;
}): AiCostBreakdown {
  const normalizedModel = normalizeModel(model);
  const pricing = getAiModelPricing(normalizedModel);

  const safeInputTokens = normalizeTokenCount(inputTokens);
  const safeOutputTokens = normalizeTokenCount(outputTokens);
  const safeCachedInputTokens = Math.min(
    normalizeTokenCount(cachedInputTokens),
    safeInputTokens,
  );

  if (!pricing) {
    return {
      model: normalizedModel,
      inputTokens: safeInputTokens,
      outputTokens: safeOutputTokens,
      totalTokens: safeInputTokens + safeOutputTokens,
      inputCost: 0,
      cachedInputCost: 0,
      outputCost: 0,
      totalCost: 0,
      currency: "USD",
      pricingKnown: false,
    };
  }

  const uncachedInputTokens =
    safeInputTokens - safeCachedInputTokens;

  const inputCost = calculateTokenCost(
    uncachedInputTokens,
    pricing.inputPerMillion,
  );
  const cachedInputCost = calculateTokenCost(
    safeCachedInputTokens,
    pricing.cachedInputPerMillion,
  );
  const outputCost = calculateTokenCost(
    safeOutputTokens,
    pricing.outputPerMillion,
  );

  return {
    model: pricing.model,
    inputTokens: safeInputTokens,
    outputTokens: safeOutputTokens,
    totalTokens: safeInputTokens + safeOutputTokens,
    inputCost,
    cachedInputCost,
    outputCost,
    totalCost: inputCost + cachedInputCost + outputCost,
    currency: "USD",
    pricingKnown: true,
  };
}

export function calculateAiResultCost(
  result: AiCoreResult,
): AiCostBreakdown {
  return calculateAiCost({
    model: result.model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  });
}

export function estimateAiCost(
  model: string | null | undefined,
  inputTokens: number | null | undefined,
  outputTokens: number | null | undefined,
): number | null {
  const breakdown = calculateAiCost({
    model,
    inputTokens,
    outputTokens,
  });

  return breakdown.pricingKnown ? breakdown.totalCost : null;
}

export function roundAiCost(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Number(value.toFixed(6));
}

export function formatAiCost(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "Pricing unavailable";
  }

  if (value === 0) {
    return "$0.00";
  }

  if (Math.abs(value) < 0.01) {
    return `$${value.toFixed(6)}`;
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

export function getAllAiModelPricing(): AiModelPricing[] {
  return Object.values(PRICING).map((pricing) => ({ ...pricing }));
}
