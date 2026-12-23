import {
  BillingCycle,
  CRMType,
  Industry,
  Prisma,
  SubscriptionPlan,
  SubscriptionStatus,
  
} from "@prisma/client";

import { prisma } from "@/shared/lib/prisma";
import { hashPassword } from "@/shared/lib/auth/password";

export interface RegisterInput {
  fullName: string;
  companyName: string;
  email: string;
  password: string;
  otp: string;

  industry: Industry;
  crmType: CRMType;

  phone?: string;
  website?: string;

  timezone?: string;
  currency?: string;
  language?: string;

  // Pricing is always reloaded and verified from the database.
  countryCode: string;
  billingCycle?: BillingCycle;
  plan?: SubscriptionPlan;
}

export interface RegisterResult {
  success: boolean;

  userId: string;

  organizationId: string;

  roleId: string;

  subscriptionId: string;

  slug: string;

  message: string;
  subscriptionStatus: SubscriptionStatus;
  trialDays: number;
  paymentRequired: boolean;
  currency: string;
  amount: string;
  paymentGateway: string | null;
}

export class RegisterError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "RegisterError";
  }
}

const DEFAULT_PLAN = SubscriptionPlan.starter;

const DEFAULT_TIMEZONE = "UTC";

const DEFAULT_LANGUAGE = "en";

const DEFAULT_USER_LIMIT = 5;

const DEFAULT_STORAGE_LIMIT = 20;

const DEFAULT_AI_CREDITS = 1000;

const EMAIL_REGEX =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;


async function generateUniqueSlug(
  companyName: string
): Promise<string> {
  const base = slugify(companyName);

  let slug = base;

  let exists = await prisma.organization.findUnique({
    where: {
      slug,
    },
    select: {
      id: true,
    },
  });

  while (exists) {
    slug = `${base}-${randomSuffix()}`;

    exists = await prisma.organization.findUnique({
      where: {
        slug,
      },
      select: {
        id: true,
      },
    });
  }

  return slug;
}


async function validateRegistrationInput(
  input: RegisterInput
): Promise<{
  email: string;
  passwordHash: string;
  slug: string;
  otpRecord: {
    id: string;
    email: string;
  };
}> {
  const data = prepareInput(input);

  validateName(data.fullName);

  validateCompany(data.companyName);

  validateEmail(data.email);

  validatePassword(data.password);

  if (!data.otp.trim()) {
    throw new RegisterError("OTP is required.");
  }

  const existingUser = await prisma.user.findUnique({
    where: {
      email: data.email,
    },
    select: {
      id: true,
      
    },
  });

  if (existingUser) {
    throw new RegisterError(
      "An account with this email already exists."
    );
  }

  const otpRecord = await prisma.otpCode.findFirst({
    where: {
      email: data.email,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  if (!otpRecord) {
    throw new RegisterError(
      "OTP not found. Please request a new OTP."
    );
  }

  if (otpRecord.verified) {
    throw new RegisterError(
      "This OTP has already been used."
    );
  }

  if (otpRecord.expiresAt < new Date()) {
    await prisma.otpCode.delete({
      where: {
        id: otpRecord.id,
      },
    });

    throw new RegisterError(
      "OTP has expired. Please request a new one."
    );
  }

  if (otpRecord.code !== data.otp.trim()) {
    throw new RegisterError(
      "Invalid OTP."
    );
  }

  const slug = await generateUniqueSlug(
    data.companyName
  );

  const passwordHash = await hashPassword(
    data.password
  );

  return {
    email: data.email,
    passwordHash,
    slug,
    otpRecord: {
      id: otpRecord.id,
      email: otpRecord.email,
    },
  };
}



interface RegistrationPricing {
  price: Prisma.Decimal;
  currency: string;
  paymentGateway: string | null;
}

async function resolveRegistrationPricing(
  input: RegisterInput,
  prepared: RegisterInput
): Promise<{
  pricing: RegistrationPricing;
  trial: { start: Date; end: Date } | null;
  trialDays: number;
}> {
  const countryCode = input.countryCode?.trim().toUpperCase();

  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode)) {
    throw new RegisterError("Please select a valid country.");
  }

  const country = await prisma.countryPricing.findUnique({
    where: { countryCode },
    include: {
      planPrices: {
        where: {
          plan: prepared.plan ?? DEFAULT_PLAN,
          billingCycle: prepared.billingCycle ?? BillingCycle.monthly,
          active: true,
        },
        take: 1,
      },
    },
  });

  if (!country || !country.active) {
    throw new RegisterError(
      "Registration is not currently available for this country."
    );
  }

  const countryPlanPrice = country.planPrices[0];

  if (!countryPlanPrice) {
    throw new RegisterError(
      "The selected plan and billing cycle are not available for this country."
    );
  }

  const trialSettings = await prisma.trialSettings.findUnique({
    where: { id: "global" },
  });

  const trialEnabled = trialSettings?.enabled ?? true;
  const trialDays = trialSettings?.durationDays ?? 14;

  let trial: { start: Date; end: Date } | null = null;

  if (trialEnabled) {
    const start = new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + trialDays);
    trial = { start, end };
  }

  return {
    pricing: {
      price: countryPlanPrice.price,
      currency: countryPlanPrice.currency,
      paymentGateway: country.paymentGateway,
    },
    trial,
    trialDays: trialEnabled ? trialDays : 0,
  };
}

async function createRegistration(
  ctx: RegistrationContext
): Promise<RegisterResult> {
  return prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: ctx.prepared.companyName,

        slug: ctx.slug,

        industry: ctx.prepared.industry,

        crmType: ctx.prepared.crmType,

        plan: ctx.prepared.plan,

        phone: ctx.prepared.phone,

        website: ctx.prepared.website,

        email: ctx.prepared.email,

        timezone: ctx.prepared.timezone,

        currency: ctx.pricing.currency,

        language: ctx.prepared.language,

        usersLimit: DEFAULT_USER_LIMIT,

        trialEndsAt: ctx.trial?.end ?? null,
      },
    });

    const ownerRole =
      await tx.organizationRole.create({
        data: {
          orgId: organization.id,

          name: "Owner",

          description:
            "Organization Owner",

          isSystem: true,

          
        },
      });


          const user = await tx.user.create({
      data: {
        orgId: organization.id,

        organizationRoleId: ownerRole.id,

       

        name: ctx.prepared.fullName,

        email: ctx.prepared.email,

        passwordHash: ctx.passwordHash,

        phone: ctx.prepared.phone,

       

        
      },
    });



        const preferences =
      await tx.userPreference.create({
        data: {
          userId: user.id,

          timezone:
            ctx.prepared.timezone ??
            DEFAULT_TIMEZONE,

          language:
            ctx.prepared.language ??
            DEFAULT_LANGUAGE,
        },
      });


    const subscription =
      await tx.subscription.create({
        data: {
          orgId: organization.id,

          // Gateway comes from the selected country's server-side setup.
          provider: ctx.pricing.paymentGateway ?? "pending",

          plan: ctx.prepared.plan ?? DEFAULT_PLAN,

          status: ctx.trial
            ? SubscriptionStatus.trial
            : SubscriptionStatus.pending,

          billingCycle: ctx.prepared.billingCycle ?? BillingCycle.monthly,

          interval:
            ctx.prepared.billingCycle === BillingCycle.quarterly
              ? "quarter"
              : ctx.prepared.billingCycle === BillingCycle.yearly
                ? "year"
                : "month",

          // Store the real price snapshot; this does not authorize a charge.
          amount: ctx.pricing.price,

          currency: ctx.pricing.currency,

          trialStart: ctx.trial?.start ?? null,

          trialEnd: ctx.trial?.end ?? null,

          nextInvoiceDate: ctx.trial?.end ?? null,

          userLimit: DEFAULT_USER_LIMIT,

          storageLimit: DEFAULT_STORAGE_LIMIT,

          aiCredits: DEFAULT_AI_CREDITS,
        },
      });


    await tx.otpCode.delete({
      where: {
        id: ctx.otpId,
      },
    });


        return {
      success: true,

      userId: user.id,

      organizationId: organization.id,

      roleId: ownerRole.id,

      subscriptionId: subscription.id,

      slug: organization.slug,

      message: ctx.trial
        ? `Account created successfully. Your ${ctx.trialDays}-day free trial has started.`
        : "Account created successfully. Complete payment to activate your subscription.",

      subscriptionStatus: subscription.status,

      trialDays: ctx.trialDays,

      paymentRequired: !ctx.trial,

      currency: ctx.pricing.currency,

      amount: ctx.pricing.price.toString(),

      paymentGateway: ctx.pricing.paymentGateway,
    };
  });
}


export async function emailExists(
  email: string
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: {
      email: normalizeEmail(email),
    },
    select: {
      id: true,
    },
  });

  return !!user;
}


export async function registerUser(
  input: RegisterInput
): Promise<RegisterResult> {
  try {
    const context =
      await buildRegistrationContext(input);

    return await createRegistration(context);
  } catch (error) {
    if (error instanceof RegisterError) {
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError
    ) {
      switch (error.code) {
        case "P2002":
          throw new RegisterError(
            "A record with the same unique value already exists."
          );

        case "P2025":
          throw new RegisterError(
            "Required record was not found."
          );

        default:
          throw new RegisterError(
            "Database operation failed."
          );
      }
    }

    if (error instanceof Error) {
      throw new RegisterError(error.message);
    }

    throw new RegisterError(
      "Unable to complete registration."
    );
  }
}









  function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeCompany(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function validateEmail(email: string) {
  if (!EMAIL_REGEX.test(email)) {
    throw new RegisterError("Invalid email address.");
  }
}

function validateName(name: string) {
  if (!name.trim()) {
    throw new RegisterError("Full name is required.");
  }

  if (name.trim().length < 2) {
    throw new RegisterError(
      "Full name must contain at least 2 characters."
    );
  }
}

function validateCompany(name: string) {
  if (!name.trim()) {
    throw new RegisterError(
      "Company name is required."
    );
  }

  if (name.trim().length < 2) {
    throw new RegisterError(
      "Company name is too short."
    );
  }
}


function validatePassword(password: string) {
  if (password.length < 8) {
    throw new RegisterError(
      "Password must be at least 8 characters."
    );
  }

  if (!/[A-Z]/.test(password)) {
    throw new RegisterError(
      "Password must contain an uppercase letter."
    );
  }

  if (!/[a-z]/.test(password)) {
    throw new RegisterError(
      "Password must contain a lowercase letter."
    );
  }

  if (!/[0-9]/.test(password)) {
    throw new RegisterError(
      "Password must contain a number."
    );
  }

  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    throw new RegisterError(
      "Password must contain a special character."
    );
  }
}


function slugify(company: string) {
  return company
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/g, "")
    .replace(/-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function randomSuffix(length = 5) {
  return Math.random()
    .toString(36)
    .substring(2, 2 + length);
}




function validateBillingCycle(cycle: unknown): BillingCycle {
  if (
    typeof cycle !== "string" ||
    !Object.values(BillingCycle).includes(cycle as BillingCycle)
  ) {
    throw new RegisterError("Please select a valid billing cycle.");
  }

  return cycle as BillingCycle;
}

function validatePlan(plan: unknown): SubscriptionPlan {
  if (
    typeof plan !== "string" ||
    !Object.values(SubscriptionPlan).includes(
      plan as SubscriptionPlan
    )
  ) {
    throw new RegisterError("Please select a valid subscription plan.");
  }

  return plan as SubscriptionPlan;
}



function prepareInput(
  input: RegisterInput
): RegisterInput {
  return {
    ...input,

    fullName: input.fullName.trim(),

    companyName: normalizeCompany(
      input.companyName
    ),

    email: normalizeEmail(input.email),

    timezone:
      input.timezone ?? DEFAULT_TIMEZONE,

    currency:
    input.currency ?? "USD",

    language:
      input.language ?? DEFAULT_LANGUAGE,

    countryCode: input.countryCode?.trim().toUpperCase(),

    billingCycle: validateBillingCycle(
      input.billingCycle ?? BillingCycle.monthly
    ),

    plan: validatePlan(input.plan ?? DEFAULT_PLAN),
  };
}


interface RegistrationContext {
  input: RegisterInput;

  prepared: RegisterInput;

  slug: string;

  passwordHash: string;

  otpId: string;

  pricing: RegistrationPricing;

  trial: {
    start: Date;
    end: Date;
  } | null;

  trialDays: number;
}

async function buildRegistrationContext(
  input: RegisterInput
): Promise<RegistrationContext> {
 
const prepared = prepareInput(input);
  const validation =
    await validateRegistrationInput(prepared);

  const resolved = await resolveRegistrationPricing(input, prepared);

  return {
    input,

    prepared,

    slug: validation.slug,

    passwordHash: validation.passwordHash,

    otpId: validation.otpRecord.id,

    pricing: resolved.pricing,

    trial: resolved.trial,

    trialDays: resolved.trialDays,
  };
}