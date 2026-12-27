import { NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { Resend } from "resend";

import prisma from "@/shared/lib/prisma";
import { requirePlatformSuperAdmin } from "@/shared/lib/require-platform-super-admin";

export const dynamic = "force-dynamic";

type MarketInput = {
  countryCode?: string;
  countryName?: string;
  region?: string;
  industries?: string[];
};

type NormalizedMarketInput = {
  countryCode?: string;
  countryName: string;
  region?: string;
  industries: string[];
};

type CreatePartnerInput = {
  name?: string;
  email?: string;
  country?: string;
  city?: string;
  phone?: string;
  website?: string;
  notes?: string;
  markets?: MarketInput[];
  dailyProspectLimit?: number;
  dailyEmailLimit?: number;
  dailyCallLimit?: number;
  workingHoursStart?: string;
  workingHoursEnd?: string;
  workingTimezone?: string;
};

function cleanText(value: unknown, maxLength = 200): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function boundedInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const number = Number(value);

  if (!Number.isInteger(number)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(minimum, number));
}

function validTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeMarkets(markets: unknown): NormalizedMarketInput[] {
  if (!Array.isArray(markets)) {
    return [];
  }

  const normalized: NormalizedMarketInput[] = [];

  for (const market of markets) {
    if (!market || typeof market !== "object") {
      continue;
    }

    const item = market as MarketInput;
    const countryName = cleanText(item.countryName, 100);

    if (!countryName) {
      continue;
    }

    normalized.push({
      countryCode: cleanText(item.countryCode, 5).toUpperCase() || undefined,
      countryName,
      region: cleanText(item.region, 100) || undefined,
      industries: Array.isArray(item.industries)
        ? item.industries
            .filter(
              (industry): industry is string =>
                typeof industry === "string",
            )
            .map((industry) => industry.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 30)
        : [],
    });
  }

  // Avoid duplicate country entries in the same partner configuration.
  const seen = new Set<string>();

  return normalized
    .filter((market) => {
      const key = market.countryName.toLowerCase();

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    })
    .slice(0, 30);
}

function unauthorizedResponse() {
  return NextResponse.json(
    { success: false, error: "Unauthorized. Platform Super Admin access is required." },
    { status: 401 },
  );
}

/**
 * GET /api/admin/ai-sales/partners
 *
 * Lists AI Sales Partners belonging to the current platform admin's
 * organization. Sensitive integration credentials and invitation token
 * hashes are deliberately excluded from the response.
 */
export async function GET() {
  try {
    const { user, response } = await requirePlatformSuperAdmin();

    if (response) {
      return response;
    }

    if (!user) {
      return unauthorizedResponse();
    }

    const partners = await prisma.salesPartner.findMany({
      where: {
        orgId: user.orgId,
        partnerType: "ai_agent",
      },
      orderBy: {
        createdAt: "desc",
      },
      include: {
        aiSalesPartnerConfig: {
          include: {
            markets: {
              orderBy: {
                countryName: "asc",
              },
            },
            integrations: {
              select: {
                id: true,
                provider: true,
                integrationType: true,
                accountEmail: true,
                accountName: true,
                status: true,
                connectedAt: true,
                lastCheckedAt: true,
              },
            },
          },
        },
        invitations: {
          select: {
            id: true,
            email: true,
            status: true,
            expiresAt: true,
            acceptedAt: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: "desc",
          },
        },
        members: {
          select: {
            id: true,
            memberRole: true,
            status: true,
            partnerAccountId: true,
            userId: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      partners,
    });
  } catch (error) {
    console.error("AI Sales Partners GET error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to load AI Sales Partners." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/admin/ai-sales/partners
 *
 * Creates an AI Sales Partner using the existing SalesPartner and
 * PartnerInvitation system. The AI partner remains disabled until the
 * invitation is accepted and integrations are configured.
 */
export async function POST(request: Request) {
  try {
    const { user, response } = await requirePlatformSuperAdmin();

    if (response) {
      return response;
    }

    if (!user) {
      return unauthorizedResponse();
    }

    if (!process.env.RESEND_API_KEY) {
      return NextResponse.json(
        {
          success: false,
          error: "Email service is not configured. RESEND_API_KEY is missing.",
        },
        { status: 503 },
      );
    }

    let body: CreatePartnerInput;

    try {
      body = (await request.json()) as CreatePartnerInput;
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid request body." },
        { status: 400 },
      );
    }

    const name = cleanText(body.name, 120);
    const email = cleanText(body.email, 254).toLowerCase();

    if (!name) {
      return NextResponse.json(
        { success: false, error: "AI Sales Partner name is required." },
        { status: 400 },
      );
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        {
          success: false,
          error: "Enter a valid AI Sales Partner email address.",
        },
        { status: 400 },
      );
    }

    const markets = normalizeMarkets(body.markets);

    if (markets.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Assign at least one valid target market or country.",
        },
        { status: 400 },
      );
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
      },
    });

    if (existingUser) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This email already belongs to an internal KoniqTech user. Use a dedicated AI partner email address.",
        },
        { status: 409 },
      );
    }

    const existingAccount = await prisma.partnerAccount.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
      },
    });

    if (existingAccount) {
      return NextResponse.json(
        {
          success: false,
          error: "A partner account already exists with this email address.",
        },
        { status: 409 },
      );
    }

    const existingPartner = await prisma.salesPartner.findFirst({
      where: {
        orgId: user.orgId,
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
      },
    });

    if (existingPartner) {
      return NextResponse.json(
        {
          success: false,
          error: "A Sales Partner with this email address already exists.",
        },
        { status: 409 },
      );
    }

    const workingHoursStart =
      cleanText(body.workingHoursStart, 5) || "09:00";
    const workingHoursEnd = cleanText(body.workingHoursEnd, 5) || "18:00";

    if (
      !validTime(workingHoursStart) ||
      !validTime(workingHoursEnd)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Working hours must use the 24-hour HH:MM format.",
        },
        { status: 400 },
      );
    }

    const workingTimezone =
      cleanText(body.workingTimezone, 100) || "UTC";

    try {
      // Validate the timezone before storing it.
      new Intl.DateTimeFormat("en", { timeZone: workingTimezone });
    } catch {
      return NextResponse.json(
        { success: false, error: "Enter a valid IANA working timezone." },
        { status: 400 },
      );
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "https://koniqtech.com"
    ).replace(/\/$/, "");

    const invitationUrl = `${appUrl}/partner-invite/${token}`;
    const safeName = escapeHtml(name);

    let partnerId: string | null = null;

    try {
      const partner = await prisma.salesPartner.create({
        data: {
          orgId: user.orgId,
          name,
          email,
          partnerType: "ai_agent",
          status: "pending",
          country: cleanText(body.country, 100) || null,
          city: cleanText(body.city, 100) || null,
          phone: cleanText(body.phone, 40) || null,
          website: cleanText(body.website, 255) || null,
          notes: cleanText(body.notes, 2000) || null,

          aiSalesPartnerConfig: {
            create: {
              enabled: false,
              autonomousProspecting: true,
              autonomousOutreach: true,
              autonomousFollowUps: true,
              autonomousDemoBooking: true,
              dailyProspectLimit: boundedInteger(
                body.dailyProspectLimit,
                50,
                1,
                1000,
              ),
              dailyEmailLimit: boundedInteger(
                body.dailyEmailLimit,
                30,
                1,
                500,
              ),
              dailyCallLimit: boundedInteger(
                body.dailyCallLimit,
                20,
                0,
                300,
              ),
              workingHoursStart,
              workingHoursEnd,
              workingTimezone,
              // The Super Admin remains the default demo presenter.
              // AI partner creation cannot assign or change the presenter.
              defaultPresenterUserId: user.id,
              markets: {
                create: markets.map((market) => ({
                  countryCode: market.countryCode,
                  countryName: market.countryName,
                  region: market.region,
                  industries: market.industries,
                  enabled: true,
                })),
              },
            },
          },

          invitations: {
            create: {
              email,
              memberRole: "owner",
              tokenHash,
              status: "pending",
              expiresAt,
            },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          partnerType: true,
          status: true,
          createdAt: true,
        },
      });

      partnerId = partner.id;

      // Initialize Resend only inside the request that actually sends mail.
      const resend = new Resend(process.env.RESEND_API_KEY);

      const emailResult = await resend.emails.send({
        from: "KoniqTech <noreply@koniqtech.com>",
        to: email,
        subject: "Activate your KoniqTech AI Sales Partner account",
        html: `
          <!DOCTYPE html>
          <html>
          <body style="margin:0;padding:30px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">
            <div style="max-width:560px;margin:auto;background:#ffffff;padding:32px;border:1px solid #e2e8f0;border-radius:14px;">
              <h2>Welcome to KoniqTech!</h2>
              <p style="line-height:1.7;color:#475569;">
                An AI Sales Partner account named
                <strong>${safeName}</strong> has been created.
              </p>
              <p style="line-height:1.7;color:#475569;">
                Complete the partner account activation using the
                dedicated email address assigned to this AI Sales Partner.
              </p>
              <p style="margin:28px 0;">
                <a href="${invitationUrl}"
                  style="display:inline-block;background:#2563eb;color:white;text-decoration:none;padding:14px 24px;border-radius:8px;font-weight:bold;">
                  Activate Partner Account
                </a>
              </p>
              <p style="font-size:13px;color:#64748b;">
                This invitation expires in seven days.
              </p>
              <p style="font-size:13px;color:#64748b;">
                The AI Sales Partner will remain disabled until account
                activation and integration setup are completed.
              </p>
              <p style="font-size:12px;color:#94a3b8;margin-top:28px;">
                KoniqTech CRM
              </p>
            </div>
          </body>
          </html>
        `,
      });

      if (emailResult.error) {
        throw new Error(emailResult.error.message);
      }

      return NextResponse.json(
        {
          success: true,
          message:
            "AI Sales Partner created. The activation invitation has been sent.",
          partner,
        },
        { status: 201 },
      );
    } catch (error) {
      // Roll back the newly created partner if invitation delivery fails.
      // Related config, markets and invitation records are cascade-deleted.
      if (partnerId) {
        await prisma.salesPartner.deleteMany({
          where: {
            id: partnerId,
            orgId: user.orgId,
            partnerType: "ai_agent",
          },
        });
      }

      console.error("AI Sales Partner creation failed:", error);

      return NextResponse.json(
        {
          success: false,
          error:
            "AI Sales Partner could not be created or its invitation could not be delivered. Check the email configuration and try again.",
        },
        { status: 500 },
      );
    }
  } catch (error) {
    console.error("AI Sales Partners POST error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to create AI Sales Partner." },
      { status: 500 },
    );
  }
}
