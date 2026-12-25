
import { SubscriptionPlan } from "@prisma/client";

/**
 * Explicitly select the PayPal environment.
 * PAYPAL_MODE=sandbox for testing.
 * PAYPAL_MODE=live for real payments.
 */
function getPayPalMode(): "sandbox" | "live" {
  const mode = (process.env.PAYPAL_MODE || "sandbox")
    .trim()
    .toLowerCase();

  if (mode !== "sandbox" && mode !== "live") {
    throw new Error(
      'Invalid PAYPAL_MODE. Use "sandbox" or "live".'
    );
  }

  return mode;
}

function getPayPalApiBaseUrl(): string {
  return getPayPalMode() === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

/**
 * Get PayPal OAuth Access Token.
 */
export async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing PayPal credentials. Configure PAYPAL_CLIENT_ID and PAYPAL_SECRET."
    );
  }

  const auth = Buffer.from(
    `${clientId}:${clientSecret}`
  ).toString("base64");

  const response = await fetch(
    `${getPayPalApiBaseUrl()}/v1/oauth2/token`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(
      `PayPal authentication failed: ${await response.text()}`
    );
  }

  const json = await response.json();

  if (!json.access_token) {
    throw new Error("PayPal did not return an access token.");
  }

  return json.access_token as string;
}

/**
 * PayPal API Base URL.
 */
export function getPayPalBaseUrl(): string {
  return getPayPalApiBaseUrl();
}

/**
 * Legacy fixed-plan helper retained for existing integrations.
 */
export function getPayPalPlanId(
  plan: SubscriptionPlan
): string {
  switch (plan) {
    case SubscriptionPlan.starter:
      return process.env.PAYPAL_STARTER_PLAN_ID || "";

    case SubscriptionPlan.professional:
      return process.env.PAYPAL_PROFESSIONAL_PLAN_ID || "";

    case SubscriptionPlan.enterprise:
      return process.env.PAYPAL_ENTERPRISE_PLAN_ID || "";

    default:
      throw new Error("Invalid PayPal plan.");
  }
}

export interface CreateSubscriptionOptions {
  subscription: {
    id: string;
    plan: SubscriptionPlan;
  };
  returnUrl: string;
  cancelUrl: string;
}

/**
 * Create a subscription using a predefined PayPal plan.
 */
export async function createPayPalSubscription(
  options: CreateSubscriptionOptions
) {
  const accessToken = await getPayPalAccessToken();
  const planId = getPayPalPlanId(options.subscription.plan);

  if (!planId) {
    throw new Error(
      `Missing PayPal plan ID for ${options.subscription.plan}.`
    );
  }

  const response = await fetch(
    `${getPayPalBaseUrl()}/v1/billing/subscriptions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        plan_id: planId,
        custom_id: options.subscription.id,
        application_context: {
          brand_name: "KoniqTech",
          user_action: "SUBSCRIBE_NOW",
          return_url: options.returnUrl,
          cancel_url: options.cancelUrl,
        },
      }),
      cache: "no-store",
    }
  );

  const json = await response.json();

  if (!response.ok) {
    throw new Error(
      json.message ?? "Unable to create PayPal subscription."
    );
  }

  return json;
}

/**
 * Retrieve a PayPal subscription.
 */
export async function getPayPalSubscription(
  subscriptionId: string
) {
  const accessToken = await getPayPalAccessToken();

  const response = await fetch(
    `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(
      subscriptionId
    )}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

  const json = await response.json();

  if (!response.ok) {
    throw new Error(
      json.message ?? "Unable to fetch subscription."
    );
  }

  return json;
}

/**
 * Cancel a PayPal subscription.
 */
export async function cancelPayPalSubscription(
  subscriptionId: string,
  reason = "Cancelled by administrator."
) {
  const accessToken = await getPayPalAccessToken();

  const response = await fetch(
    `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(
      subscriptionId
    )}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reason }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return true;
}

/**
 * Activate a PayPal subscription.
 */
export async function activatePayPalSubscription(
  subscriptionId: string,
  reason = "Activated by administrator."
) {
  const accessToken = await getPayPalAccessToken();

  const response = await fetch(
    `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(
      subscriptionId
    )}/activate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reason }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return true;
}

/**
 * Validate PayPal configuration.
 * Dynamic country pricing does not require legacy fixed plan IDs.
 */
export function validatePayPalConfig(): void {
  const required = [
    "PAYPAL_CLIENT_ID",
    "PAYPAL_SECRET",
  ];

  const missing = required.filter(
    (key) => !process.env[key]
  );

  if (missing.length) {
    throw new Error(
      `Missing PayPal environment variables: ${missing.join(", ")}`
    );
  }

  getPayPalMode();
}

/**
 * Webhook signature verification options.
 *
 * webhookId is optional because the preferred source is
 * PAYPAL_WEBHOOK_ID from the server environment.
 */
export interface VerifyWebhookOptions {
  transmissionId: string;
  transmissionTime: string;
  transmissionSig: string;
  certUrl: string;
  authAlgo: string;
  webhookId?: string;
  webhookEvent: unknown;
}

/**
 * Verify that a webhook notification genuinely came from PayPal.
 */
export async function verifyPayPalWebhookSignature(
  options: VerifyWebhookOptions
): Promise<boolean> {
  validatePayPalConfig();

  const webhookId =
    options.webhookId || process.env.PAYPAL_WEBHOOK_ID;

  if (!webhookId) {
    throw new Error(
      "Missing PAYPAL_WEBHOOK_ID environment variable."
    );
  }

  const requiredHeaders = [
    options.transmissionId,
    options.transmissionTime,
    options.transmissionSig,
    options.certUrl,
    options.authAlgo,
  ];

  if (requiredHeaders.some((value) => !value)) {
    throw new Error(
      "Missing required PayPal webhook signature headers."
    );
  }

  const accessToken = await getPayPalAccessToken();

  const response = await fetch(
    `${getPayPalBaseUrl()}/v1/notifications/verify-webhook-signature`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transmission_id: options.transmissionId,
        transmission_time: options.transmissionTime,
        transmission_sig: options.transmissionSig,
        cert_url: options.certUrl,
        auth_algo: options.authAlgo,
        webhook_id: webhookId,
        webhook_event: options.webhookEvent,
      }),
      cache: "no-store",
    }
  );

  const json = await response.json();

  if (!response.ok) {
    throw new Error(
      json.message ?? "Unable to verify PayPal webhook."
    );
  }

  return json.verification_status === "SUCCESS";
}

/**
 * Dynamic subscription creation using country-configured pricing.
 */
export interface CreatePayPalSubscriptionWithPriceOptions {
  subscription: {
    id: string;
    plan: SubscriptionPlan;
    amount: string | number;
    currency: string;
    billingCycle: "monthly" | "quarterly" | "yearly";
  };
  returnUrl: string;
  cancelUrl: string;
}

/**
 * Convert KoniqTech billing cycles into PayPal frequencies.
 */
function getPayPalBillingFrequency(
  billingCycle:
    CreatePayPalSubscriptionWithPriceOptions["subscription"]["billingCycle"]
) {
  switch (billingCycle) {
    case "monthly":
      return {
        interval_unit: "MONTH",
        interval_count: 1,
      };

    case "quarterly":
      return {
        interval_unit: "MONTH",
        interval_count: 3,
      };

    case "yearly":
      return {
        interval_unit: "YEAR",
        interval_count: 1,
      };

    default:
      throw new Error("Unsupported billing cycle.");
  }
}

/**
 * Shared PayPal POST request helper.
 */
async function paypalRequest<T>(
  path: string,
  accessToken: string,
  body: unknown
): Promise<T> {
  const response = await fetch(
    `${getPayPalBaseUrl()}${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    }
  );

  const json = await response.json();

  if (!response.ok) {
    throw new Error(
      json.message ??
        json.details?.[0]?.description ??
        `PayPal request failed (${response.status}).`
    );
  }

  return json as T;
}

/**
 * Creates a PayPal product, billing plan, and subscription
 * using the database-configured amount and currency.
 *
 * Product and billing plan reuse is not yet cached.
 */
export async function createPayPalSubscriptionWithPrice(
  options: CreatePayPalSubscriptionWithPriceOptions
) {
  const amount = Number(options.subscription.amount);
  const currency = options.subscription.currency
    .trim()
    .toUpperCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Invalid subscription amount.");
  }

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Invalid subscription currency.");
  }

  const accessToken = await getPayPalAccessToken();

  const frequency = getPayPalBillingFrequency(
    options.subscription.billingCycle
  );

  // Step 1: Create PayPal product.
  const product = await paypalRequest<{
    id: string;
  }>(
    "/v1/catalogs/products",
    accessToken,
    {
      name: `KoniqTech ${options.subscription.plan} subscription`,
      description: `KoniqTech ${options.subscription.billingCycle} subscription`,
      type: "SERVICE",
      category: "SOFTWARE",
    }
  );

  // Step 2: Create PayPal billing plan.
  const billingPlan = await paypalRequest<{
    id: string;
  }>(
    "/v1/billing/plans",
    accessToken,
    {
      product_id: product.id,
      name: `KoniqTech ${options.subscription.plan} ${options.subscription.billingCycle}`,
      description: `Subscription ${options.subscription.id}`,
      status: "ACTIVE",
      billing_cycles: [
        {
          frequency,
          tenure_type: "REGULAR",
          sequence: 1,
          total_cycles: 0,
          pricing_scheme: {
            fixed_price: {
              value: amount.toFixed(2),
              currency_code: currency,
            },
          },
        },
      ],
      payment_preferences: {
        auto_bill_outstanding: true,
        setup_fee_failure_action: "CONTINUE",
        payment_failure_threshold: 3,
      },
    }
  );

  // Step 3: Create PayPal subscription.
  const paypalSubscription = await paypalRequest<{
    id: string;
    status: string;
    links?: Array<{
      href: string;
      rel: string;
      method: string;
    }>;
  }>(
    "/v1/billing/subscriptions",
    accessToken,
    {
      plan_id: billingPlan.id,
      custom_id: options.subscription.id,
      application_context: {
        brand_name: "KoniqTech",
        user_action: "SUBSCRIBE_NOW",
        return_url: options.returnUrl,
        cancel_url: options.cancelUrl,
      },
    }
  );

  return {
    ...paypalSubscription,
    productId: product.id,
    billingPlanId: billingPlan.id,
  };
}
