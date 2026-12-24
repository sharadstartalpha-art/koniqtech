
import { NextRequest, NextResponse } from "next/server";
import { BillingCycle, SubscriptionPlan } from "@prisma/client";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { createPayPalSubscriptionWithPrice } from "@/shared/lib/paypal";

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const orgId = session?.user?.orgId;

    if (!orgId) {
      return NextResponse.json(
        { message: "Unauthorized." },
        { status: 401 }
      );
    }

    const body = await req.json();
    const plan = body?.plan as SubscriptionPlan;
    const requestedCycle = body?.billingCycle as BillingCycle | undefined;

    if (!Object.values(SubscriptionPlan).includes(plan)) {
      return NextResponse.json(
        { message: "Invalid plan." },
        { status: 400 }
      );
    }

    if (
      requestedCycle !== undefined &&
      !Object.values(BillingCycle).includes(requestedCycle)
    ) {
      return NextResponse.json(
        { message: "Invalid billing cycle." },
        { status: 400 }
      );
    }

    const [organization, subscription] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: orgId },
        select: { id: true, country: true },
      }),

      prisma.subscription.findUnique({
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
          pendingExternalId: true,
        },
      }),
    ]);

    if (!organization) {
      return NextResponse.json(
        { message: "Organization not found." },
        { status: 404 }
      );
    }

    if (!subscription) {
      return NextResponse.json(
        {
          message:
            "No existing subscription was found. Please use the initial checkout flow.",
        },
        { status: 404 }
      );
    }

    console.log("PAYPAL RENEWAL DEBUG:", {
  orgId,
  subscriptionId: subscription.id,
  provider: subscription.provider,
  status: subscription.status,
  externalId: subscription.externalId,
  pendingExternalId: subscription.pendingExternalId,
});

    if (subscription.provider.toLowerCase() !== "paypal") {
      return NextResponse.json(
        { message: "This subscription is not managed by PayPal." },
        { status: 400 }
      );
    }

    if (!organization.country) {
      return NextResponse.json(
        {
          message:
            "Your organization country is missing. Please contact support.",
        },
        { status: 400 }
      );
    }

    if (subscription.pendingExternalId) {
      return NextResponse.json(
        {
          message:
            "A PayPal renewal approval is already pending. Complete or cancel that approval before starting another.",
        },
        { status: 409 }
      );
    }

    const billingCycle = requestedCycle ?? subscription.billingCycle;

    const countryPricing = await prisma.countryPricing.findFirst({
      where: {
        active: true,
        paymentGateway: {
          equals: "paypal",
          mode: "insensitive",
        },
        OR: [
          {
            countryCode: {
              equals: organization.country,
              mode: "insensitive",
            },
          },
          {
            countryName: {
              equals: organization.country,
              mode: "insensitive",
            },
          },
        ],
      },
      select: {
        id: true,
        currency: true,
      },
    });

    if (!countryPricing) {
      return NextResponse.json(
        {
          message: `PayPal pricing is not configured for ${organization.country}. Please contact support.`,
        },
        { status: 400 }
      );
    }

    const configuredPrice = await prisma.countryPlanPrice.findFirst({
      where: {
        countryPricingId: countryPricing.id,
        plan,
        billingCycle,
        active: true,
      },
      select: {
        price: true,
        currency: true,
      },
    });

    if (!configuredPrice) {
      return NextResponse.json(
        {
          message:
            "The selected plan and billing cycle do not have an active price for your country.",
        },
        { status: 400 }
      );
    }

    const currency =
      configuredPrice.currency || countryPricing.currency;

    const amount = configuredPrice.price.toString();

    const appUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!appUrl) {
      throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
    }

    // Create the new PayPal subscription.
    // The existing active subscription remains unchanged.
    const paypalSubscription =
      await createPayPalSubscriptionWithPrice({
        subscription: {
          id: subscription.id,
          plan,
          amount,
          currency,
          billingCycle,
        },
        returnUrl: `${appUrl}/payment/success?source=renewal`,
        cancelUrl: `${appUrl}/billing/plans`,
      });

    const approvalUrl = paypalSubscription.links?.find(
      (link: { rel: string; href: string }) => link.rel === "approve"
    )?.href;

    if (!paypalSubscription.id || !approvalUrl) {
      throw new Error(
        "PayPal did not return a subscription ID and approval URL."
      );
    }

    // Save all pending details in the existing local subscription.
    // Do not replace the current active plan yet.
    const saved = await prisma.subscription.updateMany({
      where: {
        id: subscription.id,
        orgId,
        pendingExternalId: null,
      },
      data: {
        pendingExternalId: paypalSubscription.id,
        pendingPlan: plan,
        pendingAmount: configuredPrice.price,
        pendingCurrency: currency,
        pendingBillingCycle: billingCycle,
      },
    });

    if (saved.count !== 1) {
      return NextResponse.json(
        {
          message:
            "Another renewal request was started. Please refresh the page and check your subscription.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      approvalUrl,
      paypalSubscriptionId: paypalSubscription.id,
      message: "PayPal renewal approval created.",
    });
  } catch (error) {
    console.error("PayPal renewal creation error:", error);

    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Unable to create PayPal renewal.",
      },
      { status: 500 }
    );
  }
}
