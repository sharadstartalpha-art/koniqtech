import { NextRequest, NextResponse } from "next/server";
import { SubscriptionStatus } from "@prisma/client";

import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import {
  getPayPalAccessToken,
  getPayPalBaseUrl,
} from "@/shared/lib/paypal";

export const runtime = "nodejs";

type PayPalSubscriptionResponse = {
  id: string;
  status: string;
  custom_id?: string;
  subscriber?: {
    payer_id?: string;
  };
  billing_info?: {
    next_billing_time?: string;
  };
};

export async function POST(req: NextRequest) {
  try {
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

    // Find the agreement by its ID, regardless of the current provider.
    // Trial conversions have provider="pending" until verification succeeds.
    const localSubscription = await prisma.subscription.findFirst({
      where: {
        orgId,
        OR: [
          { externalId: subscriptionId },
          { pendingExternalId: subscriptionId },
        ],
      },
      select: {
        id: true,
        orgId: true,
        provider: true,
        externalId: true,
        pendingExternalId: true,
        plan: true,
        status: true,
        amount: true,
        currency: true,
        billingCycle: true,
        pendingPlan: true,
        pendingAmount: true,
        pendingCurrency: true,
        pendingBillingCycle: true,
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

    const isPendingCheckout =
      localSubscription.pendingExternalId === subscriptionId;

    // Already verified initial checkout.
    if (
      !isPendingCheckout &&
      localSubscription.status === SubscriptionStatus.active
    ) {
      return NextResponse.json({
        success: true,
        status: "active",
        plan: localSubscription.plan,
        message: "Subscription is already active.",
      });
    }

    if (
      !isPendingCheckout &&
      localSubscription.status !== SubscriptionStatus.pending
    ) {
      return NextResponse.json(
        {
          message:
            "This subscription is not awaiting payment verification.",
        },
        { status: 409 }
      );
    }

    if (
      isPendingCheckout &&
      (
        !localSubscription.pendingPlan ||
        localSubscription.pendingAmount === null ||
        !localSubscription.pendingCurrency ||
        !localSubscription.pendingBillingCycle
      )
    ) {
      return NextResponse.json(
        {
          message:
            "Pending checkout details are incomplete. Please contact support.",
        },
        { status: 409 }
      );
    }

    const accessToken = await getPayPalAccessToken();

    const response = await fetch(
      `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(
        subscriptionId
      )}`,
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

    // Confirm the PayPal agreement belongs to this local subscription.
    if (
      paypalSubscription.id !== subscriptionId ||
      paypalSubscription.custom_id !== localSubscription.id
    ) {
      return NextResponse.json(
        {
          message: "PayPal subscription ownership could not be verified.",
        },
        { status: 403 }
      );
    }

    if (paypalSubscription.status !== "ACTIVE") {
      return NextResponse.json(
        {
          message: `PayPal subscription is ${
            paypalSubscription.status || "not active"
          }.`,
          status: paypalSubscription.status || "UNKNOWN",
        },
        { status: 409 }
      );
    }

    const nextBillingDate =
      paypalSubscription.billing_info?.next_billing_time
        ? new Date(paypalSubscription.billing_info.next_billing_time)
        : null;

    const oldPayPalSubscriptionId = isPendingCheckout
      ? localSubscription.externalId
      : null;

    const finalPlan = isPendingCheckout
      ? localSubscription.pendingPlan!
      : localSubscription.plan;

    const finalAmount = isPendingCheckout
      ? localSubscription.pendingAmount!
      : localSubscription.amount;

    const finalCurrency = isPendingCheckout
      ? localSubscription.pendingCurrency!
      : localSubscription.currency;

    // Promote pending checkout details only after PayPal confirms ACTIVE.
    await prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { id: localSubscription.id },
        data: isPendingCheckout
          ? {
              provider: "paypal",
              externalId: subscriptionId,
              plan: localSubscription.pendingPlan!,
              amount: localSubscription.pendingAmount!,
              currency: localSubscription.pendingCurrency!,
              billingCycle: localSubscription.pendingBillingCycle!,
              status: SubscriptionStatus.active,
              customerId:
                paypalSubscription.subscriber?.payer_id ?? undefined,
              renewAt: nextBillingDate,
              nextInvoiceDate: nextBillingDate,

              pendingExternalId: null,
              pendingPlan: null,
              pendingAmount: null,
              pendingCurrency: null,
              pendingBillingCycle: null,
            }
          : {
              provider: "paypal",
              status: SubscriptionStatus.active,
              customerId:
                paypalSubscription.subscriber?.payer_id ?? undefined,
              renewAt: nextBillingDate,
              nextInvoiceDate: nextBillingDate,
            },
      });

      await tx.organization.update({
        where: { id: orgId },
        data: {
          plan: finalPlan,
          active: true,
          subscriptionEndsAt: nextBillingDate,
        },
      });
    });

    // Cancel a previous PayPal agreement only when replacing one.
    // Trial conversions have no previous PayPal agreement to cancel.
    let oldSubscriptionCancellationWarning: string | undefined;

    if (
      isPendingCheckout &&
      oldPayPalSubscriptionId &&
      oldPayPalSubscriptionId !== subscriptionId
    ) {
      try {
        const cancelResponse = await fetch(
          `${getPayPalBaseUrl()}/v1/billing/subscriptions/${encodeURIComponent(
            oldPayPalSubscriptionId
          )}/cancel`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              reason: "Replaced by a new KoniqTech subscription.",
            }),
          }
        );

        if (!cancelResponse.ok) {
          const cancelError = await cancelResponse.text();
          console.error(
            "Old PayPal subscription cancellation failed:",
            cancelError
          );

          oldSubscriptionCancellationWarning =
            "Your new plan is active, but the previous PayPal subscription could not be cancelled automatically. Please contact support to avoid duplicate billing.";
        }
      } catch (cancelError) {
        console.error(
          "Old PayPal subscription cancellation error:",
          cancelError
        );

        oldSubscriptionCancellationWarning =
          "Your new plan is active, but cancellation of the previous PayPal subscription needs attention.";
      }
    }

    return NextResponse.json({
      success: true,
      status: "active",
      plan: finalPlan,
      amount: finalAmount?.toString(),
      currency: finalCurrency,
      renewal: isPendingCheckout,
      message: isPendingCheckout
        ? "Your selected subscription plan has been activated."
        : "Your subscription is now active.",
      warning: oldSubscriptionCancellationWarning,
    });
  } catch (error) {
    console.error("PayPal subscription verification failed:", error);

    return NextResponse.json(
      { message: "Unable to verify the PayPal subscription." },
      { status: 500 }
    );
  }
}