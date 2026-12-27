/**
 * KoniqTech built-in AI approval actions.
 *
 * Only reviewed, server-owned handlers belong in this file. Never load handler
 * code from AiAgentTool.config, an approval payload, an LLM response, or a URL.
 *
 * Import this module from the approved-action execution route so registration
 * happens before executeApprovedAction() is called.
 */

import { Industry, LeadStatus, Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";
import {
  registerApprovalAction,
  type ApprovalActionHandler,
} from "@/shared/lib/ai/approval-executor";

type JsonObject = Record<string, unknown>;

const MAX_TEXT = 500;
const MAX_NOTES = 4_000;

const ALLOWED_LEAD_STATUS_TRANSITIONS: Readonly<
  Record<LeadStatus, readonly LeadStatus[]>
> = {
  [LeadStatus.new]: [LeadStatus.contacted, LeadStatus.lost],
  [LeadStatus.contacted]: [LeadStatus.estimate, LeadStatus.lost],
  [LeadStatus.estimate]: [LeadStatus.won, LeadStatus.lost],
  [LeadStatus.won]: [LeadStatus.converted],
  [LeadStatus.lost]: [],
  [LeadStatus.converted]: [],
};

function isPlainObject(value: unknown): value is JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function requiredString(
  payload: JsonObject,
  key: string,
  maxLength = MAX_TEXT,
): string {
  const value = payload[key];

  if (typeof value !== "string") {
    throw new Error(`${key} must be a string.`);
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new Error(`${key} is required.`);
  }

  if (normalized.length > maxLength) {
    throw new Error(`${key} must not exceed ${maxLength} characters.`);
  }

  return normalized;
}

function optionalString(
  payload: JsonObject,
  key: string,
  maxLength = MAX_TEXT,
): string | undefined {
  const value = payload[key];

  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`${key} must be a string.`);
  }

  const normalized = value.trim();

  if (normalized.length > maxLength) {
    throw new Error(`${key} must not exceed ${maxLength} characters.`);
  }

  return normalized || undefined;
}

function optionalIndustry(value: unknown): Industry | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    !Object.values(Industry).includes(value as Industry)
  ) {
    throw new Error(
      `industry must be one of: ${Object.values(Industry).join(", ")}.`,
    );
  }

  return value as Industry;
}

function requiredLeadStatus(value: unknown): LeadStatus {
  if (
    typeof value !== "string" ||
    !Object.values(LeadStatus).includes(value as LeadStatus)
  ) {
    throw new Error(
      `status must be one of: ${Object.values(LeadStatus).join(", ")}.`,
    );
  }

  return value as LeadStatus;
}

/**
 * Resolve the effective location without allowing an approved location scope
 * to be widened or changed by the action payload.
 */
async function resolveLocationId(
  context: { orgId: string; locationId: string | null },
  payload: JsonObject,
): Promise<string> {
  const payloadLocationId = optionalString(payload, "locationId", 128);

  if (
    context.locationId &&
    payloadLocationId &&
    payloadLocationId !== context.locationId
  ) {
    throw new Error(
      "The requested location does not match the location authorized by this approval.",
    );
  }

  const requestedLocationId = context.locationId ?? payloadLocationId;

  if (!requestedLocationId) {
    throw new Error(
      "A locationId is required. Include it in the approved payload or approval context.",
    );
  }

  const location = await prisma.organizationLocation.findFirst({
    where: {
      id: requestedLocationId,
      orgId: context.orgId,
      active: true,
    },
    select: { id: true },
  });

  if (!location) {
    throw new Error(
      "The requested location is inactive or does not belong to this organization.",
    );
  }

  return location.id;
}

/**
 * Best-effort duplicate check within the same organization and location.
 * This prevents ordinary repeat submissions, but a database-level unique
 * constraint or idempotency key is required to eliminate concurrent races.
 */
async function findPotentialDuplicateLead(args: {
  orgId: string;
  locationId: string;
  email?: string;
  phone?: string;
}) {
  const conditions: Prisma.LeadWhereInput[] = [];

  if (args.email) {
    conditions.push({
      email: {
        equals: args.email,
        mode: "insensitive",
      },
    });
  }

  if (args.phone) {
    conditions.push({ phone: args.phone });
  }

  if (conditions.length === 0) return null;

  return prisma.lead.findFirst({
    where: {
      orgId: args.orgId,
      locationId: args.locationId,
      OR: conditions,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  });
}

const createLeadHandler: ApprovalActionHandler = async ({
  context,
  payload,
}) => {
  const locationId = await resolveLocationId(context, payload);

  const firstName = requiredString(payload, "firstName", 120);
  const lastName = optionalString(payload, "lastName", 120);
  const email = optionalString(payload, "email", 254)?.toLowerCase();
  const phone = optionalString(payload, "phone", 40);
  const companyName = optionalString(payload, "companyName", 180);
  const address = optionalString(payload, "address", 500);
  const notes = optionalString(payload, "notes", MAX_NOTES);
  const industry = optionalIndustry(payload.industry);
  const priority = optionalString(payload, "priority", 30) ?? "Medium";
  const source = optionalString(payload, "source", 80);

  if (!email && !phone) {
    throw new Error("Provide at least an email address or phone number.");
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("email must be a valid email address.");
  }

  if (
    payload.budget !== undefined &&
    payload.budget !== null &&
    (typeof payload.budget !== "number" ||
      !Number.isFinite(payload.budget) ||
      payload.budget < 0)
  ) {
    throw new Error("budget must be a non-negative finite number.");
  }

  const duplicate = await findPotentialDuplicateLead({
    orgId: context.orgId,
    locationId,
    email,
    phone,
  });

  if (duplicate) {
    throw new Error(
      `A possible duplicate lead already exists in this location (lead ID: ${duplicate.id}). Review that record instead of creating another lead.`,
    );
  }

  const lead = await prisma.lead.create({
    data: {
      orgId: context.orgId,
      locationId,
      firstName,
      lastName,
      email,
      phone,
      companyName,
      address,
      industry,
      priority,
      source,
      budget:
        typeof payload.budget === "number" ? payload.budget : undefined,
      status: LeadStatus.new,
      ...(notes
        ? {
            notes: {
              create: {
                content: notes,
                createdBy: context.actorUserId,
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      companyName: true,
      email: true,
      phone: true,
      status: true,
      createdAt: true,
    },
  });

  return {
    message: `Lead "${[lead.firstName, lead.lastName].filter(Boolean).join(" ")}" was created.`,
    data: {
      leadId: lead.id,
      firstName: lead.firstName,
      lastName: lead.lastName,
      companyName: lead.companyName,
      email: lead.email,
      phone: lead.phone,
      status: lead.status,
      createdAt: lead.createdAt.toISOString(),
    },
  };
};

const updateLeadStatusHandler: ApprovalActionHandler = async ({
  context,
  payload,
}) => {
  const leadId = requiredString(payload, "leadId", 128);
  const requestedStatus = requiredLeadStatus(payload.status);
  const locationId = await resolveLocationId(context, payload);

  const existing = await prisma.lead.findFirst({
    where: {
      id: leadId,
      orgId: context.orgId,
      locationId,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      status: true,
    },
  });

  if (!existing) {
    throw new Error("Lead not found in the approved organization location.");
  }

  if (existing.status === requestedStatus) {
    return {
      message: `Lead status is already "${requestedStatus}". No change was necessary.`,
      data: {
        leadId: existing.id,
        previousStatus: existing.status,
        status: requestedStatus,
        unchanged: true,
      },
    };
  }

  const allowedNextStatuses =
    ALLOWED_LEAD_STATUS_TRANSITIONS[existing.status] ?? [];

  if (!allowedNextStatuses.includes(requestedStatus)) {
    const allowed = allowedNextStatuses.length
      ? allowedNextStatuses.join(", ")
      : "none (this is a terminal status)";

    throw new Error(
      `The transition from "${existing.status}" to "${requestedStatus}" is not allowed. Permitted next status values: ${allowed}.`,
    );
  }

  const update = await prisma.lead.updateMany({
    where: {
      id: existing.id,
      orgId: context.orgId,
      locationId,
      status: existing.status,
    },
    data: { status: requestedStatus },
  });

  if (update.count !== 1) {
    throw new Error(
      "The lead changed while this action was being processed. Review the lead and create a new approval.",
    );
  }

  return {
    message: `Lead "${[existing.firstName, existing.lastName].filter(Boolean).join(" ")}" status changed from "${existing.status}" to "${requestedStatus}".`,
    data: {
      leadId: existing.id,
      previousStatus: existing.status,
      status: requestedStatus,
      unchanged: false,
    },
  };
};

/**
 * These identifiers are the only built-in action types currently enabled.
 * Add new action types only after reviewing their validation, tenant scoping,
 * side effects, and retry/idempotency behavior.
 */
registerApprovalAction({
  actionType: "CREATE_LEAD",
  label: "Create CRM lead",
  maxPayloadBytes: 12_000,
  handler: createLeadHandler,
});

registerApprovalAction({
  actionType: "UPDATE_LEAD_STATUS",
  label: "Update CRM lead status",
  maxPayloadBytes: 4_000,
  handler: updateLeadStatusHandler,
});

export const BUILT_IN_APPROVAL_ACTIONS = [
  {
    actionType: "CREATE_LEAD",
    label: "Create CRM lead",
  },
  {
    actionType: "UPDATE_LEAD_STATUS",
    label: "Update CRM lead status",
  },
] as const;
