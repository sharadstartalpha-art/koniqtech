import { NextRequest, NextResponse } from "next/server";
import { SubscriptionStatus } from "@prisma/client";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { getPayPalAccessToken, getPayPalBaseUrl } from "@/shared/lib/paypal";

export const runtime = "nodejs";

type PayPalSubscriptionResponse = {
  id: string;
  status: string;
  custom_id?: string;
  plan_id?: string;
  subscriber?: {
    payer_id?: string;
  };
  billing_info?: {
    next_billing_time?: string;
  };
};

export async function POST(req: NextRequest) {
  try {
    // Only accept the PayPal subscription ID from the browser.
    // The organization is always derived from the authenticated session.
    const session = await auth();
    const orgId = (session?.user as { orgId?: string } | undefined)?.orgId;

    if (!session?.user || !orgId) {
      return NextResponse.json(
        { message: "Please sign in to verify your subscription." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    const subscriptionId =
      typeof body?.subscriptionId === "string"
        ? body.subscriptionId.trim()
        : "";

    if (!subscriptionId) {
      return NextResponse.json(
        { message: "PayPal subscription ID is required." },
        { status: 400 }
      );
    }

    // Match both the authenticated organization and the ID saved
    // by the create-subscription route.
    const localSubscription = await prisma.subscription.findFirst({
      where: {
        orgId,
        externalId: subscriptionId,
        provider: "paypal",
      },
      select: {
        id: true,
        orgId: true,
        externalId: true,
        plan: true,
        status: true,
        amount: true,
        currency: true,
      },
    });

    if (!localSubscription) {
      return NextResponse.json(
        {
          message:
            "This PayPal subscription is not associated with your organization.",
        },
        { status: 404 }
      );
    }

    // Idempotent response for a previously verified subscription.
    if (localSubscription.status === SubscriptionStatus.active) {
      return NextResponse.json({
        success: true,
        status: "active",
        plan: localSubscription.plan,
      });
    }

    if (localSubscription.status !== SubscriptionStatus.pending) {
      return NextResponse.json(
        { message: "This subscription is not awaiting payment verification." },
        { status: 409 }
      );
    }

    const accessToken = await getPayPalAccessToken();
    const response = await fetch(
      `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
      }
    );

    const paypalData = (await response.json().catch(() => ({}))) as
      | PayPalSubscriptionResponse
      | { message?: string };

    if (!response.ok) {
      console.error("PayPal subscription lookup failed:", paypalData);
      return NextResponse.json(
        { message: "Unable to verify the PayPal subscription." },
        { status: 502 }
      );
    }

    const paypalSubscription = paypalData as PayPalSubscriptionResponse;

    // The create route sets custom_id to the local Subscription.id.
    // This prevents a valid PayPal subscription from being attached to
    // a different local subscription.
    if (
      paypalSubscription.id !== subscriptionId ||
      paypalSubscription.custom_id !== localSubscription.id
    ) {
      return NextResponse.json(
        { message: "PayPal subscription ownership could not be verified." },
        { status: 403 }
      );
    }

    if (paypalSubscription.status !== "ACTIVE") {
      return NextResponse.json(
        {
          message: `PayPal subscription is ${paypalSubscription.status || "not active"}.`,
          status: paypalSubscription.status || "UNKNOWN",
        },
        { status: 409 }
      );
    }

    const nextBillingDate = paypalSubscription.billing_info?.next_billing_time
      ? new Date(paypalSubscription.billing_info.next_billing_time)
      : null;

    await prisma.$transaction([
      prisma.subscription.update({
        where: { id: localSubscription.id },
        data: {
          status: SubscriptionStatus.active,
          customerId: paypalSubscription.subscriber?.payer_id ?? undefined,
          renewAt: nextBillingDate,
          nextInvoiceDate: nextBillingDate,
          // Keep amount, currency, plan, and billingCycle from KoniqTech's
          // database. Do not infer them from a possibly empty first payment.
        },
      }),
      prisma.organization.update({
        where: { id: orgId },
        data: {
          plan: localSubscription.plan,
          active: true,
          subscriptionEndsAt: nextBillingDate,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      status: "active",
      plan: localSubscription.plan,
      amount: localSubscription.amount.toString(),
      currency: localSubscription.currency,
    });
  } catch (error) {
    console.error("PayPal subscription verification failed:", error);

    return NextResponse.json(
      { message: "Unable to verify the PayPal subscription." },
      { status: 500 }
    );
  }
}
