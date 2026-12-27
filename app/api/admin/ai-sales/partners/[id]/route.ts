import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma";
import { requirePlatformSuperAdmin } from "@/shared/lib/require-platform-super-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const db = prisma as any;

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

function responseError(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateString(
  value: unknown,
  field: string,
  maxLength = 200,
): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be text.`);
  }

  const result = value.trim();
  if (result.length > maxLength) {
    throw new ValidationError(`${field} cannot exceed ${maxLength} characters.`);
  }
  return result || null;
}

function validateMarkets(value: unknown) {
  if (!Array.isArray(value)) {
    throw new ValidationError("Markets must be an array.");
  }
  if (value.length > 100) {
    throw new ValidationError("Maximum 100 markets allowed.");
  }

  const seen = new Set<string>();

  return value.map((item) => {
    if (!isObject(item)) {
      throw new ValidationError("Invalid market entry.");
    }

    const countryName = validateString(item.countryName, "Country name", 120);
    if (!countryName) {
      throw new ValidationError("Country name is required.");
    }

    const key = countryName.toLowerCase();
    if (seen.has(key)) {
      throw new ValidationError(`Duplicate market: ${countryName}`);
    }
    seen.add(key);

    const industries = item.industries ?? [];
    if (
      !Array.isArray(industries) ||
      !industries.every((industry) => typeof industry === "string")
    ) {
      throw new ValidationError("Market industries must be an array of strings.");
    }

    if (item.enabled !== undefined && typeof item.enabled !== "boolean") {
      throw new ValidationError("Market enabled must be true or false.");
    }

    const normalizedIndustries = [
      ...new Set(
        industries
          .map((industry: string) => industry.trim())
          .filter(Boolean),
      ),
    ].slice(0, 100);

    if (normalizedIndustries.some((industry) => industry.length > 100)) {
      throw new ValidationError("Industry names cannot exceed 100 characters.");
    }

    return {
      countryName,
      countryCode: validateString(item.countryCode, "Country code", 10),
      region: validateString(item.region, "Region", 120),
      industries: normalizedIndustries,
      enabled: item.enabled ?? true,
    };
  });
}

function validateTime(value: unknown, field: string) {
  if (value === null || value === "") return null;

  if (
    typeof value !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  ) {
    throw new ValidationError(`${field} must use HH:mm format.`);
  }

  return value;
}

/**
 * Loads an AI Sales Partner belonging to the authenticated admin's org.
 * Invitation token hashes and integration secrets are deliberately excluded.
 */
async function getPartner(id: string, orgId: string) {
  return db.salesPartner.findFirst({
    where: {
      id,
      orgId,
      partnerType: "ai_agent",
    },
    include: {
      aiSalesPartnerConfig: {
        include: {
          markets: {
            orderBy: { countryName: "asc" },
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
              createdAt: true,
              updatedAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      invitations: {
        select: {
          id: true,
          email: true,
          memberRole: true,
          status: true,
          expiresAt: true,
          acceptedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      members: {
        select: {
          id: true,
          memberRole: true,
          status: true,
          partnerAccountId: true,
          userId: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      _count: {
        select: {
          leads: true,
          commissions: true,
          payouts: true,
        },
      },
    },
  });
}

function hasAcceptedInvitation(partner: any) {
  return (
    partner.invitations?.some(
      (invitation: any) =>
        String(invitation.status).toLowerCase() === "accepted" &&
        Boolean(invitation.acceptedAt),
    ) ?? false
  );
}

function hasActiveMember(partner: any) {
  return (
    partner.members?.some(
      (member: any) =>
        String(member.status).toLowerCase() === "active" &&
        Boolean(member.partnerAccountId || member.userId),
    ) ?? false
  );
}

function hasConnectedIntegration(partner: any) {
  return (
    partner.aiSalesPartnerConfig?.integrations?.some(
      (integration: any) =>
        String(integration.status).toLowerCase() === "connected",
    ) ?? false
  );
}

/**
 * GET /api/admin/ai-sales/partners/[id]
 */
export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const admin = await requirePlatformSuperAdmin();
    if (admin.response) return admin.response;

    const { id } = await params;
    if (!id?.trim()) return responseError("Partner ID is required.");

    const partner = await getPartner(id, admin.user.orgId);
    if (!partner) {
      return responseError("AI Sales Partner not found.", 404);
    }

    return NextResponse.json({ success: true, partner });
  } catch (error) {
    console.error("[AI Sales Partner GET]", error);
    return responseError("Unable to load AI Sales Partner.", 500);
  }
}

/**
 * PATCH /api/admin/ai-sales/partners/[id]
 *
 * Updates editable partner profile fields, AI permissions, limits,
 * schedule and assigned markets. Presenter assignment is intentionally
 * not an accepted field: it is managed through the Super Admin workflow.
 */
export async function PATCH(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const admin = await requirePlatformSuperAdmin();
    if (admin.response) return admin.response;

    const { id } = await params;
    if (!id?.trim()) return responseError("Partner ID is required.");

    const existing = await getPartner(id, admin.user.orgId);
    if (!existing) {
      return responseError("AI Sales Partner not found.", 404);
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!isObject(parsed)) {
        return responseError("Invalid request body.");
      }
      body = parsed;
    } catch {
      return responseError("Invalid JSON request body.");
    }

    const allowedFields = new Set([
      "name",
      "email",
      "country",
      "city",
      "phone",
      "website",
      "notes",
      "enabled",
      "autonomousProspecting",
      "autonomousOutreach",
      "autonomousFollowUps",
      "autonomousDemoBooking",
      "dailyProspectLimit",
      "dailyEmailLimit",
      "dailyCallLimit",
      "workingHoursStart",
      "workingHoursEnd",
      "workingTimezone",
      "markets",
    ]);

    const unknownFields = Object.keys(body).filter(
      (key) => !allowedFields.has(key),
    );
    if (unknownFields.length > 0) {
      return responseError(
        `Unsupported fields: ${unknownFields.join(", ")}`,
      );
    }

    const partnerData: Record<string, unknown> = {};

    for (const field of [
      "name",
      "email",
      "country",
      "city",
      "phone",
      "website",
      "notes",
    ]) {
      if (!(field in body)) continue;

      const value = validateString(
        body[field],
        field,
        field === "notes" ? 10000 : field === "website" ? 500 : 500,
      );

      if ((field === "name" || field === "email") && !value) {
        return responseError(`${field} is required.`);
      }

      if (
        field === "email" &&
        value &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ) {
        return responseError("Invalid email address.");
      }

      partnerData[field] = value;
    }

    const configData: Record<string, unknown> = {};

    for (const field of [
      "enabled",
      "autonomousProspecting",
      "autonomousOutreach",
      "autonomousFollowUps",
      "autonomousDemoBooking",
    ]) {
      if (!(field in body)) continue;
      if (typeof body[field] !== "boolean") {
        return responseError(`${field} must be true or false.`);
      }
      configData[field] = body[field];
    }

    const limits: Record<string, number> = {
      dailyProspectLimit: 1000,
      dailyEmailLimit: 500,
      dailyCallLimit: 300,
    };

    for (const [field, maximum] of Object.entries(limits)) {
      if (!(field in body)) continue;

      const value = body[field];
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > maximum
      ) {
        return responseError(
          `${field} must be an integer between 0 and ${maximum}.`,
        );
      }
      configData[field] = value;
    }

    if ("workingHoursStart" in body) {
      configData.workingHoursStart = validateTime(
        body.workingHoursStart,
        "Working start time",
      );
    }

    if ("workingHoursEnd" in body) {
      configData.workingHoursEnd = validateTime(
        body.workingHoursEnd,
        "Working end time",
      );
    }

    if ("workingTimezone" in body) {
      configData.workingTimezone = validateString(
        body.workingTimezone,
        "Working timezone",
        100,
      );
    }

    const markets =
      "markets" in body ? validateMarkets(body.markets) : undefined;

    // Server-side activation guard. An accepted invitation OR an active
    // linked member establishes account activation, matching the profile UI.
    const willEnable =
      typeof body.enabled === "boolean"
        ? body.enabled
        : Boolean(existing.aiSalesPartnerConfig?.enabled);

    if (willEnable) {
      const accountActivated =
        hasAcceptedInvitation(existing) || hasActiveMember(existing);

      if (!accountActivated) {
        return responseError(
          "Accept the partner invitation and activate the partner account before enabling the AI partner.",
          409,
        );
      }

      if (!hasConnectedIntegration(existing)) {
        return responseError(
          "Connect at least one integration before enabling the AI partner.",
          409,
        );
      }
    }

    if (
      Object.keys(partnerData).length === 0 &&
      Object.keys(configData).length === 0 &&
      markets === undefined
    ) {
      return responseError("No changes were provided.");
    }

    await prisma.$transaction(async (tx) => {
      const transactionDb = tx as any;

      if (Object.keys(partnerData).length > 0) {
        await transactionDb.salesPartner.update({
          where: { id: existing.id },
          data: partnerData,
        });
      }

      if (Object.keys(configData).length > 0 || markets !== undefined) {
        let config = existing.aiSalesPartnerConfig;

        if (!config) {
          config = await transactionDb.aiSalesPartnerConfig.create({
            data: {
              partnerId: existing.id,
              // Super Admin remains the default presenter.
              defaultPresenterUserId: admin.user.id,
            },
          });
        }

        if (Object.keys(configData).length > 0) {
          await transactionDb.aiSalesPartnerConfig.update({
            where: { id: config.id },
            data: configData,
          });
        }

        if (markets !== undefined) {
          // The migration defines the FK as configId (not
          // aiSalesPartnerConfigId). Keep this aligned with the DB schema.
          await transactionDb.aiSalesPartnerMarket.deleteMany({
            where: { configId: config.id },
          });

          if (markets.length > 0) {
            await transactionDb.aiSalesPartnerMarket.createMany({
              data: markets.map((market) => ({
                configId: config.id,
                ...market,
              })),
            });
          }
        }
      }
    });

    const updated = await getPartner(id, admin.user.orgId);
    if (!updated) {
      return responseError("Partner was updated but could not be reloaded.", 500);
    }

    return NextResponse.json({
      success: true,
      message: "AI Sales Partner updated successfully.",
      partner: updated,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return responseError(error.message, 400);
    }

    console.error("[AI Sales Partner PATCH]", error);
    return responseError("Unable to update AI Sales Partner.", 500);
  }
}
