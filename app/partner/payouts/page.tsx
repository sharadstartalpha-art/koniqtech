
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import {
  Wallet,
  Clock,
  CheckCircle2,
  FileText,
  ArrowLeft,
} from "lucide-react"

export const dynamic = "force-dynamic"

function formatDate(date: Date | null | undefined) {
  if (!date) return "—"

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(date))
}

function formatAmount(amount: any, currency: string) {
  const value = Number(amount ?? 0)

  return `${currency || "USD"} ${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function statusStyle(status: string) {
  switch (status?.toLowerCase()) {
    case "paid":
      return "bg-green-100 text-green-700"
    case "approved":
    case "payable":
      return "bg-blue-100 text-blue-700"
    case "processing":
      return "bg-purple-100 text-purple-700"
    case "rejected":
    case "cancelled":
      return "bg-red-100 text-red-700"
    default:
      return "bg-amber-100 text-amber-700"
  }
}

function statusLabel(status: string) {
  return (status || "pending")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export default async function PartnerPayoutsPage() {
  const session = await auth()

  if (
    !session?.user ||
    (session.user as any).accountType !== "partner"
  ) {
    redirect("/login")
  }

  const partnerAccountId = (session.user as any).partnerAccountId
  const partnerId = (session.user as any).partnerId
  const partnerMemberId = (session.user as any).partnerMemberId

  if (!partnerAccountId || !partnerId || !partnerMemberId) {
    redirect("/login")
  }

  const membership = await prisma.partnerMember.findFirst({
    where: {
      id: partnerMemberId,
      partnerId,
      partnerAccountId,
      status: "active",
      partner: {
        status: "active",
      },
    },
    include: {
      partner: {
        select: {
          name: true,
        },
      },
    },
  })

  if (!membership) {
    redirect("/login")
  }

  const payouts = await prisma.partnerPayout.findMany({
    where: {
      partnerId,
    },
    orderBy: {
      requestedAt: "desc",
    },
  })

  const totalPayouts = payouts.length

  const pendingPayouts = payouts.filter((p) =>
    ["pending"].includes(p.status.toLowerCase())
  )

  const approvedPayouts = payouts.filter((p) =>
    ["approved", "payable", "processing"].includes(
      p.status.toLowerCase()
    )
  )

  const paidPayouts = payouts.filter(
    (p) => p.status.toLowerCase() === "paid"
  )

  const totalPaid = paidPayouts.reduce(
    (sum, payout) => sum + Number(payout.amount),
    0
  )

  const currencyTotals = paidPayouts.reduce(
    (totals, payout) => {
      const currency = payout.currency || "USD"
      totals[currency] =
        (totals[currency] || 0) + Number(payout.amount)
      return totals
    },
    {} as Record<string, number>
  )

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Page Heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 text-sm text-gray-500">
            Partner <span className="mx-2">›</span> Payouts
          </div>

          <h1 className="text-2xl font-bold text-gray-900">
            My Payouts
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Track your payment requests and payout history.
          </p>

          <p className="mt-2 text-sm font-medium text-blue-700">
            {membership.partner.name}
          </p>
        </div>

        <Link
          href="/partner/commissions"
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={16} />
          View Commissions
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Total Payout Records"
          value={totalPayouts}
          icon={<Wallet size={21} />}
          color="blue"
        />

        <SummaryCard
          title="Pending"
          value={pendingPayouts.length}
          icon={<Clock size={21} />}
          color="amber"
        />

        <SummaryCard
          title="Approved / Processing"
          value={approvedPayouts.length}
          icon={<FileText size={21} />}
          color="purple"
        />

        <SummaryCard
          title="Paid Records"
          value={paidPayouts.length}
          icon={<CheckCircle2 size={21} />}
          color="green"
        />
      </div>

      {/* Paid Summary */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Wallet size={20} className="text-blue-600" />
          <h2 className="font-semibold text-gray-900">
            Total Paid Amount by Currency
          </h2>
        </div>

        {Object.keys(currencyTotals).length === 0 ? (
          <p className="mt-5 text-sm text-gray-500">
            No completed payouts available yet.
          </p>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(currencyTotals).map(([currency, amount]) => (
              <div
                key={currency}
                className="rounded-lg bg-green-50 p-4"
              >
                <p className="text-sm text-gray-500">{currency}</p>
                <p className="mt-1 text-xl font-bold text-green-700">
                  {formatAmount(amount, currency)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payout Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900">
            Payout History
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {totalPayouts} payout record(s) found.
          </p>
        </div>

        {payouts.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <Wallet
              size={38}
              className="mx-auto text-gray-300"
            />
            <h3 className="mt-3 font-semibold text-gray-800">
              No payouts available
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Your payout records will appear here when they are created
              by the platform administrator.
            </p>
            <Link
              href="/partner/commissions"
              className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              View My Commissions
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4">S.No.</th>
                  <th className="px-5 py-4">Payout Amount</th>
                  <th className="px-5 py-4">Payment Method</th>
                  <th className="px-5 py-4">Payment Reference</th>
                  <th className="px-5 py-4">Requested Date</th>
                  <th className="px-5 py-4">Paid Date</th>
                  <th className="px-5 py-4">Status</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {payouts.map((payout, index) => (
                  <tr
                    key={payout.id}
                    className="hover:bg-gray-50"
                  >
                    <td className="px-5 py-4 text-gray-500">
                      {index + 1}
                    </td>

                    <td className="px-5 py-4 font-semibold text-gray-900">
                      {formatAmount(
                        payout.amount,
                        payout.currency
                      )}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {payout.paymentMethod || "—"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {payout.paymentReference || "—"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(payout.requestedAt)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(payout.paidAt)}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${statusStyle(
                          payout.status
                        )}`}
                      >
                        {statusLabel(payout.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Information */}
      <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
        <h3 className="font-semibold text-blue-900">
          Payout Information
        </h3>
        <p className="mt-1 text-sm leading-6 text-blue-800">
          Payout requests and payment approvals are managed by the
          KoniqTech administrator. Once a payout is processed, its
          payment status, date and reference will appear in this section.
        </p>
      </div>
    </div>
  )
}

function SummaryCard({
  title,
  value,
  icon,
  color,
}: {
  title: string
  value: number
  icon: React.ReactNode
  color: "blue" | "amber" | "purple" | "green"
}) {
  const colors = {
    blue: "text-blue-600 bg-blue-50",
    amber: "text-amber-600 bg-amber-50",
    purple: "text-purple-600 bg-purple-50",
    green: "text-green-600 bg-green-50",
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{title}</p>
        <div className={`rounded-lg p-2 ${colors[color]}`}>
          {icon}
        </div>
      </div>

      <p className="mt-3 text-3xl font-bold text-gray-900">
        {value}
      </p>
    </div>
  )
}
