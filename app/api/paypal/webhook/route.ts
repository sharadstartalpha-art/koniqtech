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
  return NextResponse.json({ success: false, message }, { status });
}

function getString(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : null;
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

    const verified = await verifyPayPalWebhookSignature(parsed.data);
    if (!verified) {
      return jsonError("Webhook signature verification failed.", 400);
    }

    const event = parsed.data.webhookEvent as PayPalWebhookEvent;

    if (
      !event ||
      !getString(event.id) ||
      !getString(event.event_type) ||
      !event.resource ||
      typeof event.resource !== "object"
    ) {
      return jsonError("Invalid PayPal event structure.", 400);
    }

    if (
      !SUPPORTED_EVENTS.includes(
        event.event_type as (typeof SUPPORTED_EVENTS)[number]
      )
    ) {
      return NextResponse.json(
        { success: true, message: "Event ignored." },
        { status: 200 }
      );
    }

    // Avoid processing a successfully handled delivery twice.
    const existingDelivery = await prisma.webhookDelivery.findFirst({
      where: {
        event: event.event_type,
        payload: {
          equals: event as unknown as Prisma.InputJsonValue,
        },
        success: true,
      },
      select: { id: true },
    });

    if (existingDelivery) {
      return NextResponse.json(
        { success: true, message: "Webhook already processed." },
        { status: 200 }
      );
    }

    const webhook = await prisma.webhook.findFirst({
      where: { active: true },
      select: { id: true },
    });

    if (!webhook) {
      return jsonError("No active webhook configuration found.", 400);
    }

    delivery = await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event: event.event_type,
        payload: event as unknown as Prisma.InputJsonObject,
        retryCount: 0,
        success: false,
      },
    });

    const resource = event.resource;
    const paypalSubscriptionId =
      getString(resource.id) ??
      getString(resource.billing_agreement_id);

    if (
      event.event_type.startsWith("BILLING.SUBSCRIPTION.") &&
      !paypalSubscriptionId
    ) {
      throw new Error("PayPal subscription ID is missing from the event.");
    }

    if (paypalSubscriptionId) {
      const localSubscription = await prisma.subscription.findFirst({
        where: {
          externalId: paypalSubscriptionId,
          provider: "paypal",
        },
        select: {
          id: true,
          orgId: true,
          plan: true,
          status: true,
        },
      });

      // Do not create a local subscription from webhook data. The checkout
      // route must have created and associated it first.
      if (!localSubscription) {
        throw new Error(
          `No KoniqTech subscription matches PayPal ID ${paypalSubscriptionId}.`
        );
      }

      if (event.event_type === "BILLING.SUBSCRIPTION.ACTIVATED") {
        const billingInfo =
          resource.billing_info &&
          typeof resource.billing_info === "object"
            ? (resource.billing_info as Record<string, unknown>)
            : null;

        const nextBillingTime = getString(
          billingInfo?.next_billing_time
        );

        const nextBillingDate = nextBillingTime
          ? new Date(nextBillingTime)
          : null;

        if (nextBillingDate && Number.isNaN(nextBillingDate.getTime())) {
          throw new Error("PayPal returned an invalid next billing date.");
        }

        await prisma.$transaction([
          prisma.subscription.update({
            where: { id: localSubscription.id },
            data: {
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

      if (event.event_type === "BILLING.SUBSCRIPTION.CANCELLED") {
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

      // CREATED must not turn a pending subscription into a trial.
      // ACTIVATED is the authoritative PayPal activation event.
      // SALE events are retained in the delivery log; payment failures and
      // refunds should not silently rewrite the contracted plan price/status.
    }

    await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        success: true,
        responseCode: 200,
        responseBody: JSON.stringify({ success: true }),
        deliveredAt: new Date(),
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("PayPal webhook processing failed:", error);

    if (delivery) {
      try {
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            success: false,
            retryCount: { increment: 1 },
            responseCode: 500,
            responseBody:
              error instanceof Error ? error.message : "Unknown error",
          },
        });
      } catch (logError) {
        console.error("Unable to update PayPal webhook delivery:", logError);
      }
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return jsonError("Database operation failed.", 500);
    }

    return jsonError("Unable to process PayPal webhook.", 500);
  }
}
