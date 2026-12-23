
import { NextResponse } from "next/server";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [countries, trialSettings] = await Promise.all([
      prisma.countryPricing.findMany({
        where: { active: true },
        include: {
          planPrices: {
            where: { active: true },
            orderBy: [{ plan: "asc" }, { billingCycle: "asc" }],
          },
        },
        orderBy: { countryName: "asc" },
      }),

      prisma.trialSettings.findUnique({
        where: { id: "global" },
      }),
    ]);

    const result = countries.map((country) => ({
      countryCode: country.countryCode,
      countryName: country.countryName,
      region: country.region,
      currency: country.currency,
      paymentGateway: country.paymentGateway,
      planPrices: country.planPrices.map((item) => ({
        plan: item.plan,
        billingCycle: item.billingCycle,
        price: item.price.toString(),
        currency: item.currency,
      })),
    }));

    return NextResponse.json({
      success: true,
      countries: result,
      trial: {
        enabled: trialSettings?.enabled ?? true,
        durationDays: trialSettings?.durationDays ?? 14,
      },
    });
  } catch (error) {
    console.error("Registration options error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to load registration pricing.",
      },
      { status: 500 }
    );
  }
}
