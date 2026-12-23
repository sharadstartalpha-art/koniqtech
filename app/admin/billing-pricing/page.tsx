import Link from "next/link"
import { redirect } from "next/navigation"
import {
  Activity,
  ArrowUpRight,
  BadgeDollarSign,
  Building2,
  CalendarDays,
  CreditCard,
  Globe2,
  Layers3,
  Receipt,
  Settings2,
  Users,
  Wallet,
} from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

const INTERNAL_PLATFORM_ROLES = [
  "super_admin",
  "platform_manager",
  "platform_sales",
  "support",
  "finance",
  "developer",
  "qa",
  "customer_success",
  "marketing",
  "data_entry",
]

const currencyFormatter = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${currency || ""} ${Math.round(amount).toLocaleString("en")}`
  }
}

const dateFormatter = (date: Date) =>
  new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)

const cycleToMonths = (cycle: string) => {
  if (cycle === "yearly") return 12
  if (cycle === "quarterly") return 3
  return 1
}

const statusStyles: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  failed: "bg-rose-50 text-rose-700 ring-rose-600/20",
  refunded: "bg-slate-100 text-slate-600 ring-slate-500/20",
}

export default async function BillingPricingDashboardPage() {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const user = session.user as {
    role?: unknown
    orgId?: unknown
  }

  const role = String(user.role ?? "").trim().toLowerCase()

  // Billing & Pricing is a Super Admin control area.
  if (role !== "super_admin") {
    redirect("/admin/dashboard")
  }

  const platformOrgId = String(user.orgId ?? "").trim()

  if (!platformOrgId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-lg font-semibold text-amber-950">
          Platform organization is not configured
        </h1>
        <p className="mt-1 text-sm text-amber-800">
          The signed-in Super Admin account is not linked to the KoniqTech
          platform organization. Please check the account configuration.
        </p>
      </div>
    )
  }

  const [
    customerOrganizationCount,
    activeSubscriptions,
    allSubscriptions,
    activePlanCount,
    recentPayments,
    countryOrganizations,
  ] = await Promise.all([
    prisma.organization.count({
      where: { id: { not: platformOrgId } },
    }),
    prisma.subscription.findMany({
      where: {
        status: "active",
        orgId: { not: platformOrgId },
      },
      select: {
        amount: true,
        currency: true,
        billingCycle: true,
      },
    }),
    prisma.subscription.findMany({
      where: { orgId: { not: platformOrgId } },
      select: { status: true },
    }),
    prisma.plan.count({ where: { active: true } }),
    prisma.subscriptionPayment.findMany({
      where: { orgId: { not: platformOrgId } },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        paidAt: true,
        createdAt: true,
        organization: {
          select: { id: true, name: true, country: true },
        },
      },
    }),
    prisma.organization.findMany({
      where: {
        id: { not: platformOrgId },
        active: true,
      },
      select: { country: true },
    }),
  ])

  // Keep currencies separate. Adding USD, AED, INR, etc. together would
  // produce a misleading revenue figure without a live FX conversion.
  const mrrByCurrency = new Map<string, number>()
  for (const subscription of activeSubscriptions) {
    const currency = subscription.currency || "USD"
    const monthlyAmount =
      Number(subscription.amount) / cycleToMonths(subscription.billingCycle)
    mrrByCurrency.set(
      currency,
      (mrrByCurrency.get(currency) ?? 0) + monthlyAmount
    )
  }

  const arrByCurrency = new Map<string, number>()
  for (const [currency, mrr] of mrrByCurrency) {
    arrByCurrency.set(currency, mrr * 12)
  }

  const statusCounts = {
    active: allSubscriptions.filter((item) => item.status === "active").length,
    trial: allSubscriptions.filter((item) => item.status === "trial").length,
    cancelled: allSubscriptions.filter((item) => item.status === "cancelled").length,
    expired: allSubscriptions.filter((item) => item.status === "expired").length,
  }

  const countryCounts = new Map<string, number>()
  for (const item of countryOrganizations) {
    const country = item.country?.trim() || "Not specified"
    countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1)
  }
  const topCountries = [...countryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
  const maxCountryCount = Math.max(1, ...topCountries.map((item) => item[1]))

  const formatCurrencyBreakdown = (items: Map<string, number>) => {
    if (!items.size) return "—"
    return [...items.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, amount]) => currencyFormatter(amount, currency))
      .join(" · ")
  }

  const quickLinks = [
    {
      title: "Country Pricing",
      description: "Set prices and currencies by country.",
      href: "/admin/billing-pricing/countries",
      icon: Globe2,
    },
    {
      title: "Plan Pricing",
      description: "Manage Starter, Professional and Enterprise.",
      href: "/admin/plans",
      icon: Layers3,
    },
    {
      title: "Promotions & Coupons",
      description: "Configure discounts and promotional offers.",
      href: "/admin/coupons",
      icon: Receipt,
    },
    {
      title: "Custom Customer Pricing",
      description: "Manage negotiated customer prices.",
      href: "/admin/billing-pricing/customers",
      icon: Users,
    },
    {
      title: "Payment Gateways",
      description: "Configure payment providers and currencies.",
      href: "/admin/billing-pricing/gateways",
      icon: Settings2,
    },
    {
      title: "All Subscriptions",
      description: "Review customer subscription records.",
      href: "/admin/subscriptions",
      icon: CreditCard,
    },
  ]

  const cards = [
    {
      label: "Customer organizations",
      value: customerOrganizationCount.toLocaleString("en"),
      detail: "Organizations using KoniqTech",
      icon: Building2,
      accent: "bg-blue-50 text-blue-700",
    },
    {
      label: "Active subscriptions",
      value: statusCounts.active.toLocaleString("en"),
      detail: `${statusCounts.trial} trial subscriptions`,
      icon: CreditCard,
      accent: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Monthly recurring revenue",
      value: formatCurrencyBreakdown(mrrByCurrency),
      detail: "Monthly equivalent, grouped by currency",
      icon: Wallet,
      accent: "bg-violet-50 text-violet-700",
    },
    {
      label: "Annual recurring revenue",
      value: formatCurrencyBreakdown(arrByCurrency),
      detail: "MRR × 12, grouped by currency",
      icon: BadgeDollarSign,
      accent: "bg-orange-50 text-orange-700",
    },
  ]

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <span>Admin</span>
            <span>/</span>
            <span>Subscription &amp; Billing</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Billing Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor KoniqTech subscriptions, recurring revenue and customer billing.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 sm:self-auto">
          <Activity className="h-3.5 w-3.5 text-emerald-600" />
          Live database data
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.label}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-500">{card.label}</p>
                <span className={`rounded-xl p-2 ${card.accent}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-4 break-words text-2xl font-bold tracking-tight text-slate-950">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.detail}</p>
            </div>
          )
        })}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-950">Subscription health</h2>
              <p className="mt-1 text-xs text-slate-500">
                Current status across customer organizations
              </p>
            </div>
            <Link
              href="/admin/subscriptions"
              className="text-sm font-medium text-orange-600 hover:text-orange-700"
            >
              View all
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Active", statusCounts.active, "bg-emerald-500"],
              ["Trial", statusCounts.trial, "bg-blue-500"],
              ["Cancelled", statusCounts.cancelled, "bg-amber-500"],
              ["Expired", statusCounts.expired, "bg-rose-500"],
            ].map(([label, count, color]) => (
              <div key={String(label)} className="rounded-xl bg-slate-50 p-4">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${color}`} />
                  <span className="text-xs font-medium text-slate-500">{label}</span>
                </div>
                <p className="mt-3 text-2xl font-bold text-slate-950">{count}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-slate-100 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-800">Active plan catalogue</p>
                <p className="mt-1 text-xs text-slate-500">
                  Currently enabled plan definitions
                </p>
              </div>
              <span className="text-2xl font-bold text-slate-950">{activePlanCount}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full w-full rounded-full bg-orange-500" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-semibold text-slate-950">Customers by country</h2>
            <p className="mt-1 text-xs text-slate-500">
              Active customer organizations, based on country
            </p>
          </div>

          {topCountries.length ? (
            <div className="mt-5 space-y-4">
              {topCountries.map(([country, count]) => (
                <div key={country}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-slate-700">{country}</span>
                    <span className="font-semibold tabular-nums text-slate-950">{count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-orange-500"
                      style={{ width: `${(count / maxCountryCount) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-8 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
              No country information is available yet.
            </div>
          )}
          <Link
            href="/admin/billing-pricing/countries"
            className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-orange-600 hover:text-orange-700"
          >
            Configure country pricing
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-950">Recent subscription payments</h2>
            <p className="mt-1 text-xs text-slate-500">
              Latest payment records received from subscription billing
            </p>
          </div>
          <span className="text-xs text-slate-500">Latest 8 records</span>
        </div>

        {recentPayments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Country</th>
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Payment date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPayments.map((payment) => {
                  const status = payment.status.toLowerCase()
                  return (
                    <tr key={payment.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <Link
                          href="/admin/subscriptions"
                          className="font-medium text-slate-900 hover:text-orange-600"
                        >
                          {payment.organization.name}
                        </Link>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {payment.organization.country || "—"}
                      </td>
                      <td className="px-5 py-4 font-semibold tabular-nums text-slate-900">
                        {currencyFormatter(Number(payment.amount), payment.currency)}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                            statusStyles[status] ??
                            "bg-slate-100 text-slate-600 ring-slate-500/20"
                          }`}
                        >
                          {payment.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {dateFormatter(payment.paidAt ?? payment.createdAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Receipt className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No subscription payments yet
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Payment records will appear here when subscription payments are recorded.
            </p>
          </div>
        )}
      </section>

      <section>
        <div className="mb-4">
          <h2 className="font-semibold text-slate-950">Billing management</h2>
          <p className="mt-1 text-xs text-slate-500">
            Manage the settings and tools used across KoniqTech subscriptions.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quickLinks.map((item) => {
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-orange-200 hover:shadow-md"
              >
                <span className="rounded-xl bg-slate-100 p-2.5 text-slate-700 transition group-hover:bg-orange-50 group-hover:text-orange-600">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">
                    {item.title}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">
                    {item.description}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-orange-600" />
              </Link>
            )
          })}
        </div>
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-xs leading-5 text-blue-800">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Revenue is calculated from active subscription amounts and normalized to a
          monthly or annual equivalent. Amounts are displayed separately by currency;
          no exchange-rate conversion is assumed.
        </p>
      </div>
    </div>
  )
}
