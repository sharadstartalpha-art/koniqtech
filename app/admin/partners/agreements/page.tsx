
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function formatAmount(value: any, currency: string) {
  if (value === null || value === undefined) return "—";

  const amount = Number(value);

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDate(value: Date | null) {
  if (!value) return "—";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusStyle(status: string) {
  switch (status) {
    case "active":
      return "bg-green-100 text-green-700";
    case "draft":
      return "bg-yellow-100 text-yellow-700";
    case "expired":
      return "bg-gray-100 text-gray-700";
    case "cancelled":
      return "bg-red-100 text-red-700";
    default:
      return "bg-blue-100 text-blue-700";
  }
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function compensationLabel(value: string) {
  switch (value) {
    case "commission_only":
      return "Commission Only";
    case "fixed":
      return "Fixed Payment";
    case "hybrid":
      return "Fixed + Commission";
    default:
      return statusLabel(value);
  }
}

export default async function PartnerAgreementsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    redirect("/login");
  }

  const agreements = await prisma.partnerAgreement.findMany({
    where: {
      partner: {
        orgId,
      },
    },
    include: {
      partner: {
        select: {
          id: true,
          name: true,
          partnerType: true,
          country: true,
          city: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  const total = agreements.length;
  const active = agreements.filter((item) => item.status === "active").length;
  const drafts = agreements.filter((item) => item.status === "draft").length;
  const expired = agreements.filter(
    (item) => item.status === "expired"
  ).length;
  const cancelled = agreements.filter(
    (item) => item.status === "cancelled"
  ).length;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/admin/partners"
            className="text-sm text-blue-600 hover:underline"
          >
            ← External Partners
          </Link>

          <h1 className="mt-3 text-2xl font-bold text-gray-900">
            Partner Agreements
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Manage agreements and compensation terms for external partners.
          </p>
        </div>

        <Link
          href="/admin/partners/list"
          className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          View All Partners
        </Link>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Agreements",
            value: total,
            color: "text-gray-900",
          },
          {
            label: "Active Agreements",
            value: active,
            color: "text-green-600",
          },
          {
            label: "Draft Agreements",
            value: drafts,
            color: "text-yellow-600",
          },
          {
            label: "Expired / Cancelled",
            value: expired + cancelled,
            color: "text-red-600",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className={`mt-2 text-2xl font-bold ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Agreement directory */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Agreement Directory
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            All agreements registered under your external partners.
          </p>
        </div>

        {agreements.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500">
              <span className="text-xl">📄</span>
            </div>

            <h3 className="mt-4 font-semibold text-gray-900">
              No agreements found
            </h3>

            <p className="mt-1 text-sm text-gray-500">
              Agreements will appear here when you register an external partner.
            </p>

            <Link
              href="/admin/partners/list"
              className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              View Partners
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Partner</th>
                  <th className="px-5 py-4 font-semibold">Agreement</th>
                  <th className="px-5 py-4 font-semibold">Compensation</th>
                  <th className="px-5 py-4 font-semibold">Commission</th>
                  <th className="px-5 py-4 font-semibold">Fixed Amount</th>
                  <th className="px-5 py-4 font-semibold">Period</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {agreements.map((agreement) => {
                  const commissionRates = [
                    agreement.leadGenerationPercent !== null
                      ? `Lead ${agreement.leadGenerationPercent}%`
                      : null,
                    agreement.meetingBookingPercent !== null
                      ? `Meeting ${agreement.meetingBookingPercent}%`
                      : null,
                    agreement.closingPercent !== null
                      ? `Closing ${agreement.closingPercent}%`
                      : null,
                    agreement.recurringPercent !== null
                      ? `Recurring ${agreement.recurringPercent}%`
                      : null,
                  ].filter(Boolean);

                  return (
                    <tr key={agreement.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <Link
                          href={`/admin/partners/${agreement.partner.id}`}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          {agreement.partner.name}
                        </Link>

                        <p className="mt-1 text-xs text-gray-500">
                          {[
                            agreement.partner.city,
                            agreement.partner.country,
                          ]
                            .filter(Boolean)
                            .join(", ") || "Location not specified"}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-medium text-gray-900">
                          {agreement.agreementName}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {agreement.currency}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-gray-700">
                        {compensationLabel(agreement.compensationType)}
                      </td>

                      <td className="px-5 py-4">
                        {commissionRates.length > 0 ? (
                          <div className="space-y-1">
                            {commissionRates.map((rate) => (
                              <p
                                key={rate}
                                className="whitespace-nowrap text-xs text-gray-700"
                              >
                                {rate}
                              </p>
                            ))}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td className="px-5 py-4 font-medium text-gray-800">
                        {formatAmount(
                          agreement.fixedAmount,
                          agreement.currency
                        )}
                      </td>

                      <td className="px-5 py-4 text-xs text-gray-600">
                        <p>{formatDate(agreement.effectiveFrom)}</p>
                        <p className="mt-1">
                          To: {formatDate(agreement.effectiveTo)}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                            agreement.status
                          )}`}
                        >
                          {statusLabel(agreement.status)}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <Link
                          href={`/admin/partners/${agreement.partner.id}`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          View Partner
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {agreements.length > 0 && (
          <div className="border-t border-gray-200 px-5 py-3 text-sm text-gray-500">
            Showing {agreements.length} agreement
            {agreements.length === 1 ? "" : "s"}.
          </div>
        )}
      </section>
    </div>
  );
}
