import Link from "next/link"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

type PromotionStatus = "Active" | "Scheduled" | "Expired" | "Inactive"

function getPromotionStatus(
  promotion: { active: boolean; startsAt: Date; expiresAt: Date | null },
  now: Date
): PromotionStatus {
  if (!promotion.active) return "Inactive"
  if (promotion.expiresAt && promotion.expiresAt.getTime() <= now.getTime()) return "Expired"
  if (promotion.startsAt.getTime() > now.getTime()) return "Scheduled"
  return "Active"
}

function formatDate(date: Date | null) {
  if (!date) return "No expiry"
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)
}

function formatDiscount(type: string, value: unknown, currency: string | null) {
  const amount = Number(value)
  if (type === "percentage") return `${amount}%`
  return `${currency ? `${currency} ` : ""}${amount.toLocaleString("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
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

export default async function BillingPromotionsPage() {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const role = String((session.user as { role?: unknown }).role ?? "")
    .trim()
    .toLowerCase()

  if (role !== "super_admin") redirect("/admin/dashboard")

  const now = new Date()

  const promotions = await prisma.billingPromotion.findMany({
    orderBy: [{ createdAt: "desc" }],
    include: {
      _count: {
        select: { redemptions: true },
      },
    },
  })

  const rows = promotions.map((promotion) => ({
    ...promotion,
    status: getPromotionStatus(promotion, now),
  }))

  const activeCount = rows.filter((item) => item.status === "Active").length
  const scheduledCount = rows.filter((item) => item.status === "Scheduled").length
  const expiredCount = rows.filter((item) => item.status === "Expired").length
  const redemptionCount = rows.reduce((sum, item) => sum + item._count.redemptions, 0)

  return (
    <div className="space-y-7 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-2 text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link>
            <span className="mx-2">/</span>
            <span>Promotions</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Billing Promotions</h1>
          <p className="mt-1 text-sm text-slate-500">Create and manage discounts for KoniqTech subscriptions.</p>
        </div>
        <Link
          href="/admin/billing-pricing/promotions/new"
          className="inline-flex h-11 items-center justify-center rounded-xl bg-orange-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700"
        >
          + Create promotion
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total promotions", value: rows.length, note: "All billing promotions" },
          { label: "Currently active", value: activeCount, note: "Valid at this moment" },
          { label: "Scheduled", value: scheduledCount, note: "Starts in the future" },
          { label: "Total redemptions", value: redemptionCount, note: `${expiredCount} expired promotions` },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{card.label}</p>
            <p className="mt-3 text-3xl font-bold text-slate-950">{card.value.toLocaleString()}</p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-bold text-slate-900">All promotions</h2>
            <p className="mt-1 text-sm text-slate-500">Expiry is evaluated automatically whenever a promotion is checked.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{rows.length} total</span>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-2xl text-orange-600">%</div>
            <h3 className="mt-4 font-semibold text-slate-900">No billing promotions yet</h3>
            <p className="mt-1 text-sm text-slate-500">Create your first promotion to offer discounts on subscriptions.</p>
            <Link href="/admin/billing-pricing/promotions/new" className="mt-5 inline-flex rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700">
              Create first promotion
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Promotion</th>
                  <th className="px-5 py-4 font-semibold">Code</th>
                  <th className="px-5 py-4 font-semibold">Discount</th>
                  <th className="px-5 py-4 font-semibold">Validity</th>
                  <th className="px-5 py-4 font-semibold">Redemptions</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((promotion) => (
                  <tr key={promotion.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">{promotion.name}</p>
                      <p className="mt-1 max-w-xs truncate text-xs text-slate-500">{promotion.description || "No description"}</p>
                    </td>
                    <td className="px-5 py-4">
                      <code className="rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-700">{promotion.code}</code>
                    </td>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {formatDiscount(promotion.discountType, promotion.discountValue, promotion.currency)}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      <p>{formatDate(promotion.startsAt)}</p>
                      <p className="mt-1 text-xs text-slate-400">Until {formatDate(promotion.expiresAt)}</p>
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {promotion._count.redemptions.toLocaleString()}
                      <span className="text-slate-400"> / {promotion.maxRedemptions ?? "∞"}</span>
                    </td>
                    <td className="px-5 py-4"><StatusBadge status={promotion.status} /></td>
                    <td className="px-5 py-4 text-right">
                      <Link href={`/admin/billing-pricing/promotions/${promotion.id}`} className="font-semibold text-orange-600 hover:text-orange-700">View details</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Automatic expiry rule</p>
        <p className="mt-1">A promotion is invalid when its expiry date/time is reached. It cannot be applied after that moment, even if its Active switch remains enabled. The checkout validation must enforce this rule on the server.</p>
      </div>
    </div>
  )
}
