import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

type PromotionStatus = "Active" | "Scheduled" | "Expired" | "Inactive"

function getStatus(
  promotion: { active: boolean; startsAt: Date; expiresAt: Date | null },
  now: Date
): PromotionStatus {
  if (!promotion.active) return "Inactive"
  if (promotion.expiresAt && promotion.expiresAt.getTime() <= now.getTime()) return "Expired"
  if (promotion.startsAt.getTime() > now.getTime()) return "Scheduled"
  return "Active"
}

function dateTime(value: Date | null) {
  if (!value) return "No expiry"
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(value)
}

function money(value: unknown, currency: string) {
  const amount = Number(value ?? 0)
  return `${currency} ${amount.toLocaleString("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function StatusBadge({ status }: { status: PromotionStatus }) {
  const styles: Record<PromotionStatus, string> = {
    Active: "bg-emerald-50 text-emerald-700",
    Scheduled: "bg-blue-50 text-blue-700",
    Expired: "bg-rose-50 text-rose-700",
    Inactive: "bg-slate-100 text-slate-600",
  }

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  )
}

function Detail({
  label,
  value,
}: {
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-2 break-words text-sm font-semibold text-slate-900">{value}</div>
    </div>
  )
}

export default async function BillingPromotionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = String((session.user as { role?: unknown }).role ?? "")
    .trim()
    .toLowerCase()

  if (role !== "super_admin") redirect("/admin/dashboard")

  const { id } = await params
  const promotion = await prisma.billingPromotion.findUnique({
    where: { id },
    include: {
      _count: { select: { redemptions: true } },
      redemptions: {
        orderBy: { redeemedAt: "desc" },
        take: 50,
      },
    },
  })

  if (!promotion) notFound()

  const now = new Date()
  const status = getStatus(promotion, now)
  const redemptionCount = promotion._count.redemptions
  const remainingUses =
    promotion.maxRedemptions === null
      ? null
      : Math.max(0, promotion.maxRedemptions - redemptionCount)

  const discount =
    promotion.discountType === "percentage"
      ? `${Number(promotion.discountValue)}%`
      : money(promotion.discountValue, promotion.currency ?? "—")

  return (
    <div className="space-y-7 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="mb-2 text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">
              Subscription &amp; Billing
            </Link>
            <span className="mx-2">/</span>
            <Link href="/admin/billing-pricing/promotions" className="hover:text-orange-600">
              Promotions
            </Link>
            <span className="mx-2">/</span>
            <span>Details</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {promotion.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">Promotion configuration and redemption history.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/billing-pricing/promotions"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to promotions
          </Link>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm text-slate-500">Coupon code</p>
            <code className="mt-2 inline-flex rounded-lg bg-slate-100 px-3 py-2 text-lg font-bold tracking-wide text-slate-900">
              {promotion.code}
            </code>
          </div>
          <StatusBadge status={status} />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Detail label="Discount" value={discount} />
          <Detail
            label="Discount type"
            value={promotion.discountType === "percentage" ? "Percentage" : "Fixed amount"}
          />
          <Detail label="Total redemptions" value={redemptionCount.toLocaleString()} />
          <Detail
            label="Remaining redemptions"
            value={remainingUses === null ? "Unlimited" : remainingUses.toLocaleString()}
          />
          <Detail label="Starts at" value={dateTime(promotion.startsAt)} />
          <Detail label="Expires at" value={dateTime(promotion.expiresAt)} />
          <Detail
            label="Uses per customer"
            value={promotion.perCustomerLimit.toLocaleString()}
          />
          <Detail
            label="Maximum total uses"
            value={promotion.maxRedemptions === null ? "Unlimited" : promotion.maxRedemptions.toLocaleString()}
          />
          <Detail
            label="Minimum purchase"
            value={
              promotion.minimumAmount === null
                ? "No minimum"
                : money(promotion.minimumAmount, promotion.currency ?? "—")
            }
          />
          <Detail
            label="Maximum discount"
            value={
              promotion.maximumDiscount === null
                ? "No maximum"
                : money(promotion.maximumDiscount, promotion.currency ?? "—")
            }
          />
          <Detail label="Currency" value={promotion.currency ?? "Not applicable"} />
          <Detail label="Created" value={dateTime(promotion.createdAt)} />
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-100 p-4">
            <h2 className="font-semibold text-slate-900">Eligible countries</h2>
            <p className="mt-1 text-sm text-slate-500">
              {promotion.countryCodes.length === 0
                ? "All configured countries"
                : promotion.countryCodes.join(", ")}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 p-4">
            <h2 className="font-semibold text-slate-900">Eligible plans</h2>
            <p className="mt-1 text-sm text-slate-500">
              {promotion.eligiblePlans.length === 0
                ? "All plans"
                : promotion.eligiblePlans.map(titleCase).join(", ")}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 p-4">
            <h2 className="font-semibold text-slate-900">Eligible billing cycles</h2>
            <p className="mt-1 text-sm text-slate-500">
              {promotion.eligibleBillingCycles.length === 0
                ? "All billing cycles"
                : promotion.eligibleBillingCycles.map(titleCase).join(", ")}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 p-4">
            <h2 className="font-semibold text-slate-900">Description / internal notes</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-500">
              {promotion.description || "No description provided."}
            </p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-bold text-slate-900">Redemption history</h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest 50 recorded uses of this promotion.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            {redemptionCount.toLocaleString()} total
          </span>
        </div>

        {promotion.redemptions.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-xl text-orange-600">
              %
            </div>
            <h3 className="mt-4 font-semibold text-slate-900">No redemptions yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              When customers use this promotion, their records will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Date</th>
                  <th className="px-5 py-4 font-semibold">Organization ID</th>
                  <th className="px-5 py-4 font-semibold">Discount applied</th>
                  <th className="px-5 py-4 font-semibold">Payment reference</th>
                  <th className="px-5 py-4 font-semibold">Subscription ID</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {promotion.redemptions.map((redemption) => (
                  <tr key={redemption.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                      {dateTime(redemption.redeemedAt)}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">
                      {redemption.organizationId}
                    </td>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {money(redemption.discountAmount, redemption.currency)}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {redemption.paymentReference || "—"}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">
                      {redemption.subscriptionId || "—"}
                    </td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                        {titleCase(redemption.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Expiry and checkout enforcement</p>
        <p className="mt-1">
          This page calculates the displayed status using the current server time. Checkout must
          independently validate the promotion's active flag, start time, expiry time, eligibility
          and redemption limits before applying any discount.
        </p>
      </div>
    </div>
  )
}
