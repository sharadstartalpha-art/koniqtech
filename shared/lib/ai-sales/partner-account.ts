
import { prisma } from "@/shared/lib/prisma";

export const AI_SALES_PARTNER_TYPE = "ai_agent";

export type AiSalesPartnerAccountContext = {
  partnerId: string;
  partnerName: string;
  partnerAccountId: string;
  partnerMemberId: string;
  email: string;
  configId: string;
  aiAgentId: string | null;
  enabled: boolean;
  autonomousProspecting: boolean;
  autonomousOutreach: boolean;
  autonomousFollowUps: boolean;
  autonomousDemoBooking: boolean;
  dailyProspectLimit: number;
  dailyEmailLimit: number;
  dailyCallLimit: number;
  workingHoursStart: string | null;
  workingHoursEnd: string | null;
  workingTimezone: string | null;
  defaultPresenterUserId: string | null;
  markets: Array<{
    id: string;
    countryCode: string | null;
    countryName: string;
    region: string | null;
    industries: string[];
    enabled: boolean;
  }>;
  integrations: Array<{
    id: string;
    provider: string;
    integrationType: string;
    accountEmail: string | null;
    status: string;
  }>;
};

export class AiSalesPartnerError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "AiSalesPartnerError";
  }
}

/**
 * Creates or updates the AI configuration for an existing SalesPartner.
 *
 * The partner account and invitation must already exist.
 * This function does not create invitations or passwords.
 */
export async function createAiSalesPartnerConfig(params: {
  partnerId: string;
  defaultPresenterUserId: string;
  enabled?: boolean;
}) {
  const partnerId = params.partnerId.trim();
  const presenterId = params.defaultPresenterUserId.trim();

  if (!partnerId || !presenterId) {
    throw new AiSalesPartnerError(
      "Partner ID and Super Admin presenter ID are required.",
      "INVALID_CONFIGURATION",
    );
  }

  const partner = await prisma.salesPartner.findUnique({
    where: { id: partnerId },
    select: {
      id: true,
      name: true,
      partnerType: true,
      status: true,
    },
  });

  if (!partner) {
    throw new AiSalesPartnerError(
      "Sales Partner was not found.",
      "PARTNER_NOT_FOUND",
    );
  }

  if (partner.partnerType !== AI_SALES_PARTNER_TYPE) {
    throw new AiSalesPartnerError(
      "This Sales Partner is not registered as an AI agent.",
      "NOT_AI_SALES_PARTNER",
    );
  }

  if (String(partner.status).trim().toLowerCase() !== "active") {
    throw new AiSalesPartnerError(
      "The Sales Partner account is not active.",
      "PARTNER_INACTIVE",
    );
  }

  // User model does not have an accountType field.
  // Super Admin role and active status identify the presenter.
  const presenter = await prisma.user.findUnique({
    where: { id: presenterId },
    select: {
      id: true,
      role: true,
      status: true,
    },
  });

  if (
    !presenter ||
    String(presenter.role).trim().toLowerCase() !== "super_admin" ||
    String(presenter.status).trim().toLowerCase() !== "active"
  ) {
    throw new AiSalesPartnerError(
      "An active Super Admin must be selected as the default presenter.",
      "INVALID_DEFAULT_PRESENTER",
    );
  }

  return prisma.aiSalesPartnerConfig.upsert({
    where: { partnerId },
    create: {
      partnerId,
      enabled: params.enabled ?? false,
      defaultPresenterUserId: presenterId,
    },
    update: {
      defaultPresenterUserId: presenterId,
      ...(params.enabled !== undefined
        ? { enabled: params.enabled }
        : {}),
    },
    include: {
      markets: true,
      integrations: {
        select: {
          id: true,
          provider: true,
          integrationType: true,
          accountEmail: true,
          status: true,
        },
      },
    },
  });
}

/**
 * Loads and validates an AI Sales Partner using its existing
 * PartnerAccount login identity.
 *
 * Pass session.user.partnerAccountId from NextAuth.
 */
export async function getAiSalesPartnerContext(
  partnerAccountId: string,
  options?: {
    requireEnabled?: boolean;
  },
): Promise<AiSalesPartnerAccountContext> {
  const accountId = partnerAccountId.trim();

  if (!accountId) {
    throw new AiSalesPartnerError(
      "Partner account ID is required.",
      "MISSING_PARTNER_ACCOUNT",
    );
  }

  const account = await prisma.partnerAccount.findUnique({
    where: { id: accountId },
    include: {
      membership: {
        include: {
          partner: {
            include: {
              aiSalesPartnerConfig: {
                include: {
                  markets: {
                    where: { enabled: true },
                    orderBy: { countryName: "asc" },
                  },
                  integrations: {
                    select: {
                      id: true,
                      provider: true,
                      integrationType: true,
                      accountEmail: true,
                      status: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!account) {
    throw new AiSalesPartnerError(
      "Partner account was not found.",
      "ACCOUNT_NOT_FOUND",
    );
  }

  if (String(account.status).trim().toLowerCase() !== "active") {
    throw new AiSalesPartnerError(
      "Partner account is inactive.",
      "ACCOUNT_INACTIVE",
    );
  }

  if (!account.membership) {
    throw new AiSalesPartnerError(
      "Partner membership was not found.",
      "MEMBERSHIP_NOT_FOUND",
    );
  }

  const membership = account.membership;
  const partner = membership.partner;

  if (
    String(membership.status).trim().toLowerCase() !== "active" ||
    String(partner.status).trim().toLowerCase() !== "active"
  ) {
    throw new AiSalesPartnerError(
      "Partner membership or partner account is inactive.",
      "PARTNER_INACTIVE",
    );
  }

  if (partner.partnerType !== AI_SALES_PARTNER_TYPE) {
    throw new AiSalesPartnerError(
      "This account is not an AI Sales Partner.",
      "NOT_AI_SALES_PARTNER",
    );
  }

  const config = partner.aiSalesPartnerConfig;

  if (!config) {
    throw new AiSalesPartnerError(
      "AI Sales Partner configuration has not been created.",
      "CONFIGURATION_NOT_FOUND",
    );
  }

  if (options?.requireEnabled !== false && !config.enabled) {
    throw new AiSalesPartnerError(
      "AI Sales Partner is currently disabled.",
      "AI_PARTNER_DISABLED",
    );
  }

  return {
    partnerId: partner.id,
    partnerName: partner.name,
    partnerAccountId: account.id,
    partnerMemberId: membership.id,
    email: account.email,
    configId: config.id,
    aiAgentId: config.aiAgentId,
    enabled: config.enabled,
    autonomousProspecting: config.autonomousProspecting,
    autonomousOutreach: config.autonomousOutreach,
    autonomousFollowUps: config.autonomousFollowUps,
    autonomousDemoBooking: config.autonomousDemoBooking,
    dailyProspectLimit: config.dailyProspectLimit,
    dailyEmailLimit: config.dailyEmailLimit,
    dailyCallLimit: config.dailyCallLimit,
    workingHoursStart: config.workingHoursStart,
    workingHoursEnd: config.workingHoursEnd,
    workingTimezone: config.workingTimezone,
    defaultPresenterUserId: config.defaultPresenterUserId,
    markets: config.markets.map((market) => ({
      id: market.id,
      countryCode: market.countryCode,
      countryName: market.countryName,
      region: market.region,
      industries: market.industries,
      enabled: market.enabled,
    })),
    integrations: config.integrations,
  };
}

/**
 * Updates the AI partner's enabled/disabled state.
 */
export async function setAiSalesPartnerEnabled(
  partnerId: string,
  enabled: boolean,
) {
  const id = partnerId.trim();

  if (!id) {
    throw new AiSalesPartnerError(
      "Partner ID is required.",
      "INVALID_PARTNER_ID",
    );
  }

  const config = await prisma.aiSalesPartnerConfig.findUnique({
    where: { partnerId: id },
    select: { id: true },
  });

  if (!config) {
    throw new AiSalesPartnerError(
      "AI Sales Partner configuration was not found.",
      "CONFIGURATION_NOT_FOUND",
    );
  }

  return prisma.aiSalesPartnerConfig.update({
    where: { partnerId: id },
    data: { enabled },
  });
}
