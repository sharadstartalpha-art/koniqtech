import { InvoiceStatus, Prisma } from "@prisma/client";
import prisma from "@/shared/lib/prisma";

export type CrmContext = {
  generatedAt: string;
  organization: {
    customerCount: number;
    leadCount: number;
    jobCount: number;
    invoiceCount: number;
    overdueInvoiceCount: number;
  };
  leads: Array<{
    name: string;
    companyName: string | null;
    status: string;
    priority: string | null;
    budget: number | null;
    source: string | null;
    createdAt: string;
  }>;
  recentInvoices: Array<{
    invoiceNumber: string;
    customer: string;
    subtotal: number;
    tax: number;
    total: number;
    status: string;
    dueDate: string | null;
    createdAt: string;
  }>;
  overdueInvoices: Array<{
    invoiceNumber: string;
    customer: string;
    total: number;
    dueDate: string;
    status: string;
  }>;
};

type CustomerNameRecord = {
  id: string;
  companyName: string | null;
  firstName: string;
  lastName: string | null;
};

function customerName(customer?: CustomerNameRecord): string {
  if (!customer) return "Customer";

  return (
    customer.companyName ||
    [customer.firstName, customer.lastName].filter(Boolean).join(" ") ||
    "Customer"
  );
}

function toNumber(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (
    typeof value === "object" &&
    value !== null &&
    "toNumber" in value &&
    typeof (value as { toNumber?: unknown }).toNumber === "function"
  ) {
    const converted = (
      value as { toNumber: () => number }
    ).toNumber();

    return Number.isFinite(converted) ? converted : 0;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoDate(value: Date | null | undefined): string | null {
  return value instanceof Date && !Number.isNaN(value.getTime())
    ? value.toISOString()
    : null;
}

function formatAmount(value: number): string {
  return value.toFixed(2);
}

/**
 * Builds a strictly organization-scoped snapshot of CRM information
 * that can safely be supplied to the AI layer.
 *
 * Invoice customer names are loaded with a separate organization-scoped
 * customer query. This avoids relying on an Invoice.customer relation in
 * generated Prisma types and prevents cross-organization name lookups.
 */
export async function buildCrmContext(
  orgId: string,
): Promise<CrmContext> {
  const normalizedOrgId =
    typeof orgId === "string" ? orgId.trim() : "";

  if (!normalizedOrgId) {
    throw new Error("Organization ID is required.");
  }

  const now = new Date();

  const overdueInvoiceWhere: Prisma.InvoiceWhereInput = {
    orgId: normalizedOrgId,
    archivedAt: null,
    dueDate: {
      lt: now,
    },
    status: {
      notIn: [InvoiceStatus.paid, InvoiceStatus.cancelled],
    },
  };

  const [
    customerCount,
    leadCount,
    jobCount,
    invoiceCount,
    overdueInvoiceCount,
    leads,
    recentInvoices,
    overdueInvoices,
  ] = await Promise.all([
    prisma.customer.count({
      where: { orgId: normalizedOrgId },
    }),

    prisma.lead.count({
      where: { orgId: normalizedOrgId },
    }),

    prisma.job.count({
      where: { orgId: normalizedOrgId },
    }),

    prisma.invoice.count({
      where: {
        orgId: normalizedOrgId,
        archivedAt: null,
      },
    }),

    prisma.invoice.count({
      where: overdueInvoiceWhere,
    }),

    prisma.lead.findMany({
      where: { orgId: normalizedOrgId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        firstName: true,
        lastName: true,
        companyName: true,
        status: true,
        priority: true,
        budget: true,
        source: true,
        createdAt: true,
      },
    }),

    prisma.invoice.findMany({
      where: {
        orgId: normalizedOrgId,
        archivedAt: null,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        invoiceNumber: true,
        customerId: true,
        subtotal: true,
        tax: true,
        total: true,
        status: true,
        dueDate: true,
        createdAt: true,
      },
    }),

    prisma.invoice.findMany({
      where: overdueInvoiceWhere,
      orderBy: { dueDate: "asc" },
      take: 20,
      select: {
        invoiceNumber: true,
        customerId: true,
        total: true,
        status: true,
        dueDate: true,
      },
    }),
  ]);

  const customerIds = Array.from(
    new Set([
      ...recentInvoices.map((invoice) => invoice.customerId),
      ...overdueInvoices.map((invoice) => invoice.customerId),
    ]),
  );

  const customers =
    customerIds.length > 0
      ? await prisma.customer.findMany({
          where: {
            orgId: normalizedOrgId,
            id: { in: customerIds },
          },
          select: {
            id: true,
            companyName: true,
            firstName: true,
            lastName: true,
          },
        })
      : [];

  const customersById = new Map(
    customers.map((customer) => [customer.id, customer]),
  );

  return {
    generatedAt: now.toISOString(),

    organization: {
      customerCount,
      leadCount,
      jobCount,
      invoiceCount,
      overdueInvoiceCount,
    },

    leads: leads.map((lead) => ({
      name:
        [lead.firstName, lead.lastName].filter(Boolean).join(" ") ||
        lead.companyName ||
        "Lead",
      companyName: lead.companyName,
      status: String(lead.status),
      priority: lead.priority,
      budget: lead.budget === null ? null : toNumber(lead.budget),
      source: lead.source,
      createdAt: lead.createdAt.toISOString(),
    })),

    recentInvoices: recentInvoices.map((invoice) => ({
      invoiceNumber: invoice.invoiceNumber,
      customer: customerName(customersById.get(invoice.customerId)),
      subtotal: toNumber(invoice.subtotal),
      tax: toNumber(invoice.tax),
      total: toNumber(invoice.total),
      status: String(invoice.status),
      dueDate: toIsoDate(invoice.dueDate),
      createdAt: invoice.createdAt.toISOString(),
    })),

    overdueInvoices: overdueInvoices.flatMap((invoice) => {
      const dueDate = toIsoDate(invoice.dueDate);
      if (!dueDate) return [];

      return [
        {
          invoiceNumber: invoice.invoiceNumber,
          customer: customerName(customersById.get(invoice.customerId)),
          total: toNumber(invoice.total),
          dueDate,
          status: String(invoice.status),
        },
      ];
    }),
  };
}

/**
 * Converts the structured CRM context into a compact, model-readable section.
 * Amounts are shown without a currency symbol because this context does not
 * currently carry a verified organization currency.
 */
export function formatCrmContext(context: CrmContext): string {
  return `
CRM DATA
========

Snapshot generated:
${context.generatedAt}

ORGANIZATION SUMMARY
--------------------
Customers: ${context.organization.customerCount}
Leads: ${context.organization.leadCount}
Jobs: ${context.organization.jobCount}
Non-archived invoices: ${context.organization.invoiceCount}
Overdue invoices: ${context.organization.overdueInvoiceCount}

NOTE ON AMOUNTS
---------------
Financial amounts below are numeric amounts from the CRM.
The currency code was not supplied in this context, so do not assume USD
or convert the amounts into another currency.

RECENT LEADS
------------
${
  context.leads.length === 0
    ? "No leads found."
    : context.leads
        .map(
          (lead, index) =>
            `${index + 1}. ${lead.name}` +
            ` | Company: ${lead.companyName || "—"}` +
            ` | Status: ${lead.status}` +
            ` | Priority: ${lead.priority || "—"}` +
            ` | Budget: ${
              lead.budget === null ? "—" : formatAmount(lead.budget)
            }` +
            ` | Source: ${lead.source || "—"}` +
            ` | Created: ${lead.createdAt}`,
        )
        .join("\n")
}

RECENT INVOICES
---------------
${
  context.recentInvoices.length === 0
    ? "No invoices found."
    : context.recentInvoices
        .map(
          (invoice, index) =>
            `${index + 1}. ${invoice.invoiceNumber}` +
            ` | Customer: ${invoice.customer}` +
            ` | Subtotal: ${formatAmount(invoice.subtotal)}` +
            ` | Tax: ${formatAmount(invoice.tax)}` +
            ` | Total: ${formatAmount(invoice.total)}` +
            ` | Status: ${invoice.status}` +
            ` | Due: ${invoice.dueDate || "—"}`,
        )
        .join("\n")
}

OVERDUE INVOICES
----------------
${
  context.overdueInvoices.length === 0
    ? "No overdue invoices found."
    : context.overdueInvoices
        .map(
          (invoice, index) =>
            `${index + 1}. ${invoice.invoiceNumber}` +
            ` | Customer: ${invoice.customer}` +
            ` | Amount: ${formatAmount(invoice.total)}` +
            ` | Due: ${invoice.dueDate}` +
            ` | Status: ${invoice.status}`,
        )
        .join("\n")
}
`.trim();
}
