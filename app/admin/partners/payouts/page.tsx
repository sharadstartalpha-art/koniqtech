
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function money(value: any, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatDate(value: Date | null) {
  if (!value) return "—";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusStyle(status: string) {
  switch (status) {
    case "paid":
      return "bg-green-100 text-green-700";
    case "approved":
      return "bg-blue-100 text-blue-700";
    case "processing":
      return "bg-purple-100 text-purple-700";
    case "pending":
      return "bg-yellow-100 text-yellow-700";
    case "failed":
      return "bg-red-100 text-red-700";
    case "cancelled":
      return "bg-gray-100 text-gray-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function currencyTotals(
  payouts: { amount: any; currency: string }[]
) {
  const totals = new Map<string, number>();

  for (const payout of payouts) {
    totals.set(
      payout.currency,
      (totals.get(payout.currency) || 0) + Number(payout.amount)
    );
  }

  return Array.from(totals.entries()).map(([currency, amount]) => ({
    currency,
    amount,
  }));
}

export default async function PartnerPayoutsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    redirect("/login");
  }

  const payouts = await prisma.partnerPayout.findMany({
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
          country: true,
          city: true,
          email: true,
        },
      },
      commissions: {
        select: {
          id: true,
          amount: true,
          currency: true,
          status: true,
          commissionType: true,
        },
      },
    },
    orderBy: {
      requestedAt: "desc",
    },
  });

  const pending = payouts.filter((item) => item.status === "pending");
  const approved = payouts.filter((item) => item.status === "approved");
  const processing = payouts.filter((item) => item.status === "processing");
  const paid = payouts.filter((item) => item.status === "paid");
  const failed = payouts.filter((item) => item.status === "failed");
  const cancelled = payouts.filter((item) => item.status === "cancelled");

  const pendingTotals = currencyTotals(pending);
  const paidTotals = currencyTotals(paid);

    function label(value: string, index: number, array: string[]): unknown {
        throw new Error("Function not implemented.");
    }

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
            Partner Payouts
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Track external partner payment requests and payout records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/partners/commissions"
            className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            View Commissions
          </Link>

          <Link
            href="/admin/partners/list"
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            View Partners
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          {
            label: "Total Payouts",
            value: payouts.length,
            color: "text-gray-900",
          },
          {
            label: "Pending",
            value: pending.length,
            color: "text-yellow-600",
          },
          {
            label: "Approved",
            value: approved.length,
            color: "text-blue-600",
          },
          {
            label: "Processing",
            value: processing.length,
            color: "text-purple-600",
          },
          {
            label: "Paid",
            value: paid.length,
            color: "text-green-600",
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

      {/* Amount summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-yellow-200 bg-yellow-50 p-5">
          <h2 className="text-sm font-semibold text-yellow-900">
            Pending payout amounts
          </h2>

          {pendingTotals.length === 0 ? (
            <p className="mt-3 text-sm text-yellow-800">
              No pending payout amounts.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-3">
              {pendingTotals.map((item) => (
                <div key={item.currency}>
                  <p className="text-xl font-bold text-yellow-900">
                    {money(item.amount, item.currency)}
                  </p>
                  <p className="text-xs text-yellow-800">{item.currency}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-green-200 bg-green-50 p-5">
          <h2 className="text-sm font-semibold text-green-900">
            Completed payout amounts
          </h2>

          {paidTotals.length === 0 ? (
            <p className="mt-3 text-sm text-green-800">
              No completed payouts yet.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-3">
              {paidTotals.map((item) => (
                <div key={item.currency}>
                  <p className="text-xl font-bold text-green-900">
                    {money(item.amount, item.currency)}
                  </p>
                  <p className="text-xs text-green-800">{item.currency}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Payout directory */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Payout Directory
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Payment requests and payout records from external partners.
          </p>
        </div>

        {payouts.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500">
              <span className="text-xl">💳</span>
            </div>

            <h3 className="mt-4 font-semibold text-gray-900">
              No payouts found
            </h3>

            <p className="mt-1 text-sm text-gray-500">
              Partner payout requests and payment records will appear here.
            </p>

            <Link
              href="/admin/partners/commissions"
              className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              View Commissions
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Partner</th>
                  <th className="px-5 py-4 font-semibold">Payout Amount</th>
                  <th className="px-5 py-4 font-semibold">Commissions</th>
                  <th className="px-5 py-4 font-semibold">Payment Method</th>
                  <th className="px-5 py-4 font-semibold">Reference</th>
                  <th className="px-5 py-4 font-semibold">Requested</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Paid Date</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {payouts.map((payout) => (
                  <tr key={payout.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <Link
                        href={`/admin/partners/${payout.partner.id}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {payout.partner.name}
                      </Link>

                      <p className="mt-1 text-xs text-gray-500">
                        {[
                          payout.partner.city,
                          payout.partner.country,
                        ]
                          .filter(Boolean)
                          .join(", ") || "Location not specified"}
                      </p>

                      {payout.partner.email && (
                        <p className="mt-1 text-xs text-gray-500">
                          {payout.partner.email}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap font-semibold text-gray-900">
                      {money(payout.amount, payout.currency)}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-800">
                        {payout.commissions.length} linked
                      </p>

                      {payout.commissions.length > 0 && (
                        <p className="mt-1 text-xs text-gray-500">
                          {payout.commissions
                            .map((item) => item.commissionType)
                            .filter((value, index, array) =>
                              array.indexOf(value) === index
                            )
                            .map(label)
                            .join(", ")}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4 text-gray-700">
                      {payout.paymentMethod || "—"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {payout.paymentReference || "—"}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-gray-600">
                      {formatDate(payout.requestedAt)}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                          payout.status
                        )}`}
                      >
                        {statusLabel(payout.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-gray-600">
                      {formatDate(payout.paidAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {payouts.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-gray-200 px-5 py-3 text-sm text-gray-500 sm:flex-row sm:justify-between">
            <span>
              Showing {payouts.length} payout
              {payouts.length === 1 ? "" : "s"}.
            </span>
            <span>
              Failed: {failed.length} · Cancelled: {cancelled.length}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
