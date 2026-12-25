
import { NextRequest, NextResponse } from "next/server";
import { Prisma, SubscriptionStatus } from "@prisma/client";

import { prisma } from "@/shared/lib/prisma";
import { verifyPayPalWebhookSignature } from "@/shared/lib/paypal";
import { webhookVerificationSchema } from "@/shared/lib/validators/paypal";

export const runtime = "nodejs";

type PayPalWebhookEvent = {
  id: string;
  event_type: string;
  resource: Record<string, unknown>;
};

const SUPPORTED_EVENTS = [
  "BILLING.SUBSCRIPTION.CREATED",
  "BILLING.SUBSCRIPTION.ACTIVATED",
  "BILLING.SUBSCRIPTION.CANCELLED",
  "PAYMENT.SALE.COMPLETED",
  "PAYMENT.SALE.DENIED",
  "PAYMENT.SALE.REFUNDED",
] as const;

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

function getString(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : null;
}

function getObject(
  value: unknown
): Record<string, unknown> | null {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function getPayPalSubscriptionId(
  event: PayPalWebhookEvent
): string | null {
  const resource = event.resource;

  return (
    getString(resource.id) ??
    getString(resource.billing_agreement_id) ??
    getString(resource.billing_agreement)
  );
}

export async function POST(request: NextRequest) {
  let delivery:
    | Awaited<ReturnType<typeof prisma.webhookDelivery.create>>
    | null = null;

  try {
    const body: unknown = await request.json();

    const parsed = webhookVerificationSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError("Invalid webhook payload.", 400);
    }

    // Always verify that this notification genuinely came from PayPal.
    const verified = await verifyPayPalWebhookSignature(
      parsed.data
    );

    if (!verified) {
      return jsonError(
        "PayPal webhook signature verification failed.",
        400
      );
    }

    const event =
      parsed.data.webhookEvent as PayPalWebhookEvent;

    if (
      !event ||
      !getString(event.id) ||
      !getString(event.event_type) ||
      !getObject(event.resource)
    ) {
      return jsonError(
        "Invalid PayPal event structure.",
        400
      );
    }

    const eventId = getString(event.id)!;
    const eventType = getString(event.event_type)!;

    if (
      !SUPPORTED_EVENTS.includes(
        eventType as (typeof SUPPORTED_EVENTS)[number]
      )
    ) {
      return NextResponse.json(
        {
          success: true,
          message: "Event ignored.",
        },
        { status: 200 }
      );
    }

    // Prevent successful duplicate deliveries from being processed again.
    const existingDelivery =
      await prisma.webhookDelivery.findFirst({
        where: {
          event: eventType,
          payload: {
            equals: event as unknown as Prisma.InputJsonValue,
          },
          success: true,
        },
        select: { id: true },
      });

    if (existingDelivery) {
      return NextResponse.json(
        {
          success: true,
          message: "Webhook already processed.",
        },
        { status: 200 }
      );
    }

    const webhook = await prisma.webhook.findFirst({
      where: { active: true },
      select: { id: true },
    });

    if (!webhook) {
      return jsonError(
        "No active webhook configuration found.",
        400
      );
    }

    delivery = await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event: eventType,
        payload: event as unknown as Prisma.InputJsonObject,
        retryCount: 0,
        success: false,
      },
    });

    const paypalSubscriptionId =
      getPayPalSubscriptionId(event);

    if (
      eventType.startsWith("BILLING.SUBSCRIPTION.") &&
      !paypalSubscriptionId
    ) {
      throw new Error(
        "PayPal subscription ID is missing from the event."
      );
    }

    if (paypalSubscriptionId) {
      // Match both the currently active PayPal ID and a newly
      // created checkout waiting in pendingExternalId.
      const localSubscription =
        await prisma.subscription.findFirst({
          where: {
            provider: "paypal",
            OR: [
              { externalId: paypalSubscriptionId },
              { pendingExternalId: paypalSubscriptionId },
            ],
          },
          select: {
            id: true,
            orgId: true,
            provider: true,
            plan: true,
            status: true,
            externalId: true,
            pendingExternalId: true,
            pendingPlan: true,
            pendingAmount: true,
            pendingCurrency: true,
            pendingBillingCycle: true,
          },
        });

      // Never create a local subscription from an unassociated
      // PayPal event. The checkout flow must associate it first.
      if (!localSubscription) {
        throw new Error(
          `No KoniqTech subscription matches PayPal ID ${paypalSubscriptionId}.`
        );
      }

      const isPendingCheckout =
        localSubscription.pendingExternalId ===
        paypalSubscriptionId;

      if (eventType === "BILLING.SUBSCRIPTION.ACTIVATED") {
        const billingInfo = getObject(
          event.resource.billing_info
        );

        const nextBillingTime = getString(
          billingInfo?.next_billing_time
        );

        const nextBillingDate = nextBillingTime
          ? new Date(nextBillingTime)
          : null;

        if (
          nextBillingDate &&
          Number.isNaN(nextBillingDate.getTime())
        ) {
          throw new Error(
            "PayPal returned an invalid next billing date."
          );
        }

        // A pending checkout becomes the active subscription only
        // after PayPal confirms activation.
        if (isPendingCheckout) {
          if (
            !localSubscription.pendingPlan ||
            !localSubscription.pendingAmount ||
            !localSubscription.pendingCurrency ||
            !localSubscription.pendingBillingCycle
          ) {
            throw new Error(
              "Pending checkout details are incomplete."
            );
          }

          await prisma.$transaction([
            prisma.subscription.update({
              where: { id: localSubscription.id },
              data: {
                provider: "paypal",
                externalId: paypalSubscriptionId,
                plan: localSubscription.pendingPlan,
                amount: localSubscription.pendingAmount,
                currency: localSubscription.pendingCurrency,
                billingCycle:
                  localSubscription.pendingBillingCycle,
                status: SubscriptionStatus.active,
                renewAt: nextBillingDate,
                nextInvoiceDate: nextBillingDate,
                cancelAtPeriodEnd: false,

                pendingExternalId: null,
                pendingPlan: null,
                pendingAmount: null,
                pendingCurrency: null,
                pendingBillingCycle: null,
              },
            }),

            prisma.organization.update({
              where: { id: localSubscription.orgId },
              data: {
                plan: localSubscription.pendingPlan,
                active: true,
                subscriptionEndsAt: nextBillingDate,
              },
            }),
          ]);
        } else {
          // Existing active PayPal subscription.
          await prisma.$transaction([
            prisma.subscription.update({
              where: { id: localSubscription.id },
              data: {
                provider: "paypal",
                status: SubscriptionStatus.active,
                renewAt: nextBillingDate,
                nextInvoiceDate: nextBillingDate,
                cancelAtPeriodEnd: false,
              },
            }),

            prisma.organization.update({
              where: { id: localSubscription.orgId },
              data: {
                plan: localSubscription.plan,
                active: true,
                subscriptionEndsAt: nextBillingDate,
              },
            }),
          ]);
        }
      }

      if (eventType === "BILLING.SUBSCRIPTION.CANCELLED") {
        if (isPendingCheckout) {
          // A cancelled pending checkout must not cancel an
          // existing active subscription.
          await prisma.subscription.update({
            where: { id: localSubscription.id },
            data: {
              pendingExternalId: null,
              pendingPlan: null,
              pendingAmount: null,
              pendingCurrency: null,
              pendingBillingCycle: null,
            },
          });
        } else {
          // This is the currently active PayPal subscription.
          await prisma.$transaction([
            prisma.subscription.update({
              where: { id: localSubscription.id },
              data: {
                status: SubscriptionStatus.cancelled,
                cancelAtPeriodEnd: false,
              },
            }),

            prisma.organization.update({
              where: { id: localSubscription.orgId },
              data: {
                active: false,
              },
            }),
          ]);
        }
      }

      // CREATED does not activate a subscription.
      // SALE events are logged here; they do not independently
      // change the contracted plan or subscription status.
    }

    await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        success: true,
        responseCode: 200,
        responseBody: JSON.stringify({
          success: true,
          eventId,
          eventType,
        }),
        deliveredAt: new Date(),
      },
    });

    return NextResponse.json(
      { success: true },
      { status: 200 }
    );
  } catch (error) {
    console.error(
      "PayPal webhook processing failed:",
      error
    );

    if (delivery) {
      try {
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            success: false,
            retryCount: { increment: 1 },
            responseCode: 500,
            responseBody:
              error instanceof Error
                ? error.message
                : "Unknown error",
          },
        });
      } catch (logError) {
        console.error(
          "Unable to update PayPal webhook delivery:",
          logError
        );
      }
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError
    ) {
      return jsonError(
        "Database operation failed.",
        500
      );
    }

    return jsonError(
      "Unable to process PayPal webhook.",
      500
    );
  }
}
