import { NextRequest, NextResponse } from "next/server";
import { SubscriptionStatus } from "@prisma/client";

import { auth } from "@/auth";
import { prisma } from "@/shared/lib/prisma";
import { createPayPalSubscriptionWithPrice } from "@/shared/lib/paypal";

export const runtime = "nodejs";

export async function POST(_req: NextRequest) {
  try {
    // The organization is taken from the authenticated session.
    // Never accept orgId, plan, amount, or currency from the browser.
    const session = await auth();
    const orgId = (session?.user as { orgId?: string } | undefined)?.orgId;

    if (!session?.user || !orgId) {
      return NextResponse.json(
        { message: "Please sign in to continue with payment." },
        { status: 401 }
      );
    }

    const subscription = await prisma.subscription.findUnique({
      where: { orgId },
      select: {
        id: true,
        orgId: true,
        provider: true,
        plan: true,
        status: true,
        billingCycle: true,
        amount: true,
        currency: true,
        externalId: true,
      },
    });

    if (!subscription) {
      return NextResponse.json(
        { message: "Subscription not found." },
        { status: 404 }
      );
    }

    // A trial must not trigger an immediate PayPal charge.
    if (subscription.status === SubscriptionStatus.trial) {
      return NextResponse.json(
        {
          message:
            "Your free trial is active. Payment is not required at this time.",
        },
        { status: 409 }
      );
    }

    if (subscription.status !== SubscriptionStatus.pending) {
      return NextResponse.json(
        { message: "This subscription is not awaiting payment." },
        { status: 409 }
      );
    }

    if (subscription.provider.toLowerCase() !== "paypal") {
      return NextResponse.json(
        { message: "PayPal is not the configured payment gateway for this subscription." },
        { status: 400 }
      );
    }

    if (subscription.externalId) {
      return NextResponse.json(
        {
          message:
            "A PayPal subscription has already been created for this account. Please continue from the existing checkout or contact support.",
        },
        { status: 409 }
      );
    }

    const amount = Number(subscription.amount);
    const currency = subscription.currency.trim().toUpperCase();

    if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency)) {
      return NextResponse.json(
        { message: "The saved subscription price or currency is invalid." },
        { status: 400 }
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
    if (!appUrl) {
      console.error("NEXT_PUBLIC_APP_URL is not configured.");
      return NextResponse.json(
        { message: "Payment configuration is incomplete." },
        { status: 500 }
      );
    }

    const paypalSubscription = await createPayPalSubscriptionWithPrice({
      subscription: {
        id: subscription.id,
        plan: subscription.plan,
        amount: subscription.amount.toString(),
        currency,
        billingCycle: subscription.billingCycle,
      },
      returnUrl: `${appUrl}/payment/success`,
      cancelUrl: `${appUrl}/register`,
    });

    const approvalLink = paypalSubscription.links?.find(
      (link) => link.rel === "approve"
    );

    if (!paypalSubscription.id || !approvalLink?.href) {
      console.error("PayPal response did not include an ID and approval URL.");
      return NextResponse.json(
        { message: "PayPal did not return a valid approval link." },
        { status: 502 }
      );
    }

    // Save the PayPal subscription ID, but do not activate the local
    // subscription here. Activation must happen after server-side verification.
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: { externalId: paypalSubscription.id },
    });

    return NextResponse.json({
      approvalUrl: approvalLink.href,
      paypalSubscriptionId: paypalSubscription.id,
    });
  } catch (error) {
    console.error("PayPal subscription creation failed:", error);

    return NextResponse.json(
      { message: "Unable to create PayPal subscription. Please try again." },
      { status: 500 }
    );
  }
}
