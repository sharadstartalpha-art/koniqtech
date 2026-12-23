
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import {
  Wallet,
  Clock,
  CheckCircle,
  CircleDollarSign,
  Search,
  FileText,
} from "lucide-react"

export const dynamic = "force-dynamic"

type PageProps = {
  searchParams: Promise<{
    search?: string
    status?: string
    type?: string
  }>
}

function money(value: any, currency: string) {
  const amount = Number(value || 0)

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatDate(date: Date | null) {
  if (!date) return "—"

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date)
}

function label(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "pending":
      return "bg-amber-50 text-amber-700"
    case "approved":
      return "bg-blue-50 text-blue-700"
    case "payable":
      return "bg-purple-50 text-purple-700"
    case "paid":
      return "bg-green-50 text-green-700"
    case "rejected":
      return "bg-red-50 text-red-700"
    default:
      return "bg-gray-100 text-gray-700"
  }
}

export default async function PartnerCommissionsPage({
  searchParams,
}: PageProps) {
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
    select: {
      id: true,
    },
  })

  if (!membership) {
    redirect("/login")
  }

  const params = await searchParams

  const search = (params.search || "").trim()
  const selectedStatus = params.status || ""
  const selectedType = params.type || ""

  const validStatuses = [
    "pending",
    "approved",
    "payable",
    "paid",
    "rejected",
  ]

  const validTypes = [
    "lead_generation",
    "meeting_booking",
    "closing",
    "recurring",
  ]

  const where: any = {
    partnerId,
  }

  if (selectedStatus && validStatuses.includes(selectedStatus)) {
    where.status = selectedStatus
  }

  if (selectedType && validTypes.includes(selectedType)) {
    where.commissionType = selectedType
  }

  if (search) {
    where.lead = {
      is: {
        companyName: {
          contains: search,
          mode: "insensitive",
        },
      },
    }
  }

  const commissions = await prisma.partnerCommission.findMany({
    where,
    orderBy: {
      createdAt: "desc",
    },
    include: {
      lead: {
        select: {
          id: true,
          companyName: true,
          contactName: true,
        },
      },
    },
  })

  // Calculate totals separately by currency.
  // Never combine different currencies into one amount.
  const totalsByCurrency: Record<
    string,
    {
      total: number
      pending: number
      approved: number
      payable: number
      paid: number
    }
  > = {}

  for (const commission of commissions) {
    const currency = commission.currency || "USD"

    if (!totalsByCurrency[currency]) {
      totalsByCurrency[currency] = {
        total: 0,
        pending: 0,
        approved: 0,
        payable: 0,
        paid: 0,
      }
    }

    const amount = Number(commission.amount)
    const status = commission.status.toLowerCase()

    totalsByCurrency[currency].total += amount

    if (status === "pending") {
      totalsByCurrency[currency].pending += amount
    }

    if (status === "approved") {
      totalsByCurrency[currency].approved += amount
    }

    if (status === "payable") {
      totalsByCurrency[currency].payable += amount
    }

    if (status === "paid") {
      totalsByCurrency[currency].paid += amount
    }
  }

  const totalPending = commissions.filter(
    (item) => item.status.toLowerCase() === "pending"
  ).length

  const totalApproved = commissions.filter(
    (item) => item.status.toLowerCase() === "approved"
  ).length

  const totalPayable = commissions.filter(
    (item) => item.status.toLowerCase() === "payable"
  ).length

  const totalPaid = commissions.filter(
    (item) => item.status.toLowerCase() === "paid"
  ).length

  return (
    <div className="space-y-6 p-4 md:p-6">

      {/* Heading */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          My Commissions
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Track commissions generated from your customer subscription payments.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Total Records
            </p>
            <Wallet className="text-blue-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold">
            {commissions.length}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Pending
            </p>
            <Clock className="text-amber-500" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-amber-600">
            {totalPending}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Approved / Payable
            </p>
            <FileText className="text-purple-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-purple-600">
            {totalApproved + totalPayable}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Paid Records
            </p>
            <CheckCircle className="text-green-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-green-600">
            {totalPaid}
          </p>
        </div>

      </div>

      {/* Currency Summary */}
      <div className="rounded-xl border bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <CircleDollarSign className="text-blue-600" size={21} />
          <h2 className="font-semibold text-gray-900">
            Commission Summary by Currency
          </h2>
        </div>

        {Object.keys(totalsByCurrency).length === 0 ? (
          <p className="py-5 text-sm text-gray-500">
            No commission records available yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(totalsByCurrency).map(
              ([currency, totals]) => (
                <div
                  key={currency}
                  className="rounded-lg border bg-gray-50 p-4"
                >
                  <p className="text-sm font-semibold text-gray-500">
                    {currency}
                  </p>

                  <p className="mt-2 text-2xl font-bold text-gray-900">
                    {money(totals.total, currency)}
                  </p>

                  <div className="mt-3 space-y-1 text-xs text-gray-500">
                    <p>
                      Pending: {money(totals.pending, currency)}
                    </p>
                    <p>
                      Approved: {money(totals.approved, currency)}
                    </p>
                    <p>
                      Payable: {money(totals.payable, currency)}
                    </p>
                    <p>
                      Paid: {money(totals.paid, currency)}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <form method="GET" className="grid grid-cols-1 gap-3 md:grid-cols-4">

          <div className="relative md:col-span-2">
            <Search
              size={18}
              className="absolute left-3 top-3 text-gray-400"
            />

            <input
              name="search"
              defaultValue={search}
              placeholder="Search company name..."
              className="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <select
            name="type"
            defaultValue={selectedType}
            className="rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500"
          >
            <option value="">All Commission Types</option>
            <option value="lead_generation">Lead Generation</option>
            <option value="meeting_booking">Meeting Booking</option>
            <option value="closing">Closing</option>
            <option value="recurring">Recurring</option>
          </select>

          <select
            name="status"
            defaultValue={selectedStatus}
            className="rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="payable">Payable</option>
            <option value="paid">Paid</option>
            <option value="rejected">Rejected</option>
          </select>

          <div className="flex gap-2 md:col-span-4">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Search
            </button>

            <Link
              href="/partner/commissions"
              className="rounded-lg border px-5 py-2.5 text-sm text-gray-600 hover:bg-gray-50"
            >
              Clear Filters
            </Link>
          </div>

        </form>
      </div>

      {/* Commission Table */}
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">

        <div className="border-b px-5 py-4">
          <h2 className="font-semibold text-gray-900">
            Commission History
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            {commissions.length} commission record(s) found.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1250px] text-left text-sm">

            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4">S.No.</th>
                <th className="px-5 py-4">Company</th>
                <th className="px-5 py-4">Commission Type</th>
                <th className="px-5 py-4">Base Amount</th>
                <th className="px-5 py-4">Rate</th>
                <th className="px-5 py-4">Commission</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Eligible Date</th>
                <th className="px-5 py-4">Paid Date</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">

              {commissions.map((commission, index) => (
                <tr
                  key={commission.id}
                  className="hover:bg-gray-50"
                >
                  <td className="px-5 py-4 text-gray-500">
                    {index + 1}
                  </td>

                  <td className="px-5 py-4">
                    {commission.lead ? (
                      <Link
                        href={`/partner/leads/${commission.lead.id}`}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {commission.lead.companyName}
                      </Link>
                    ) : (
                      <span className="text-gray-500">
                        General commission
                      </span>
                    )}

                    {commission.lead?.contactName && (
                      <p className="mt-1 text-xs text-gray-400">
                        {commission.lead.contactName}
                      </p>
                    )}
                  </td>

                  <td className="px-5 py-4">
                    {label(commission.commissionType)}
                  </td>

                  <td className="px-5 py-4 whitespace-nowrap">
                    {money(commission.baseAmount, commission.currency)}
                  </td>

                  <td className="px-5 py-4">
                    {commission.calculationType === "fixed"
                      ? "Fixed"
                      : commission.rate !== null
                        ? `${Number(commission.rate)}%`
                        : "—"}
                  </td>

                  <td className="px-5 py-4 whitespace-nowrap font-semibold text-gray-900">
                    {money(commission.amount, commission.currency)}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                        commission.status
                      )}`}
                    >
                      {label(commission.status)}
                    </span>
                  </td>

                  <td className="px-5 py-4 whitespace-nowrap">
                    {formatDate(commission.eligibleAt)}
                  </td>

                  <td className="px-5 py-4 whitespace-nowrap">
                    {formatDate(commission.paidAt)}
                  </td>
                </tr>
              ))}

              {commissions.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-16 text-center">
                    <Wallet
                      size={35}
                      className="mx-auto mb-3 text-gray-300"
                    />

                    <p className="font-semibold text-gray-700">
                      No commission records found
                    </p>

                    <p className="mt-1 text-sm text-gray-500">
                      Commission records will appear here when they are generated from eligible customer payments.
                    </p>
                  </td>
                </tr>
              )}

            </tbody>
          </table>
        </div>
      </div>

      {/* Information */}
      <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-blue-900">
          Commission information
        </p>

        <p className="mt-1 text-sm text-blue-800">
          Commissions are calculated according to your active partner agreement and eligible customer payments. The KoniqTech Admin team manages commission corrections, approvals and payouts. Contact your administrator if you believe a record is missing or incorrect.
        </p>
      </div>

    </div>
  )
}
