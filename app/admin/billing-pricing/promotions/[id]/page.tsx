
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import {
  BillingPromotionDiscountType,
  BillingCycle,
  SubscriptionPlan,
} from "@prisma/client"
import { revalidatePath } from "next/cache"

export const dynamic = "force-dynamic"

type PromotionStatus = "Active" | "Scheduled" | "Expired" | "Inactive"

const plans = [
  { value: "starter", label: "Starter" },
  { value: "professional", label: "Professional" },
  { value: "enterprise", label: "Enterprise" },
]

const cycles = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
]

function getStatus(p: { active: boolean; startsAt: Date; expiresAt: Date | null }, now: Date): PromotionStatus {
  if (!p.active) return "Inactive"
  if (p.expiresAt && p.expiresAt <= now) return "Expired"
  if (p.startsAt > now) return "Scheduled"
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

function inputDate(value: Date | null) {
  if (!value) return ""
  const d = new Date(value)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}

function money(value: unknown, currency: string) {
  return `${currency} ${Number(value ?? 0).toLocaleString("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, x => x.toUpperCase())
}

function StatusBadge({ status }: { status: PromotionStatus }) {
  const styles: Record<PromotionStatus, string> = {
    Active: "bg-emerald-50 text-emerald-700",
    Scheduled: "bg-blue-50 text-blue-700",
    Expired: "bg-rose-50 text-rose-700",
    Inactive: "bg-slate-100 text-slate-600",
  }

  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  )
}

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  required = false,
  ...props
}: {
  label: string
  name: string
  defaultValue?: string | number
  type?: string
  required?: boolean
  [key: string]: any
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
      />
    </label>
  )
}

export default async function BillingPromotionDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string; success?: string }>
}) {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const role = String((session.user as { role?: unknown }).role ?? "")
    .trim()
    .toLowerCase()

  if (role !== "super_admin") redirect("/admin/dashboard")

  const { id } = await params
  const query = await searchParams

  async function updatePromotion(formData: FormData) {
    "use server"

    const currentSession = await auth()
    const currentRole = String((currentSession?.user as any)?.role ?? "").toLowerCase()

    if (!currentSession?.user || currentRole !== "super_admin") redirect("/login")

    const name = String(formData.get("name") ?? "").trim()
    const code = String(formData.get("code") ?? "").trim().toUpperCase()
    const description = String(formData.get("description") ?? "").trim()
    const discountType = String(formData.get("discountType") ?? "")
    const discountValue = Number(formData.get("discountValue"))
    const currency = String(formData.get("currency") ?? "").trim().toUpperCase()
    const minimumRaw = String(formData.get("minimumAmount") ?? "").trim()
    const maximumRaw = String(formData.get("maximumDiscount") ?? "").trim()
    const minimumAmount = minimumRaw === "" ? null : Number(minimumRaw)
    const maximumDiscount = maximumRaw === "" ? null : Number(maximumRaw)
    const startsAt = new Date(String(formData.get("startsAt") ?? ""))
    const expiryRaw = String(formData.get("expiresAt") ?? "").trim()
    const expiresAt = expiryRaw ? new Date(expiryRaw) : null
    const maxRaw = String(formData.get("maxRedemptions") ?? "").trim()
    const maxRedemptions = maxRaw === "" ? null : Number(maxRaw)
    const perCustomerLimit = Number(formData.get("perCustomerLimit"))
    const countryCodes = [...new Set(formData.getAll("countryCodes").map(v => String(v).toUpperCase()))]
    const eligiblePlans = formData.getAll("eligiblePlans").map(String)
    const eligibleBillingCycles = formData.getAll("eligibleBillingCycles").map(String)
    const active = formData.get("active") === "on"

    const fail = (reason: string): never =>
      redirect(`/admin/billing-pricing/promotions/${id}?error=${reason}`)

    if (!name || name.length > 120) fail("invalid_name")
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) fail("invalid_code")

    if (!Object.values(BillingPromotionDiscountType).includes(discountType as BillingPromotionDiscountType)) {
      fail("invalid_discount_type")
    }

    if (!Number.isFinite(discountValue) || discountValue <= 0) fail("invalid_discount_value")
    if (discountType === "percentage" && discountValue > 100) fail("percentage_over_100")

    if (
      (minimumAmount !== null && (!Number.isFinite(minimumAmount) || minimumAmount < 0)) ||
      (maximumDiscount !== null && (!Number.isFinite(maximumDiscount) || maximumDiscount < 0))
    ) fail("invalid_amount")

    if (discountType === "fixed_amount" && !/^[A-Z]{3}$/.test(currency)) {
      fail("fixed_currency_required")
    }

    if (Number.isNaN(startsAt.getTime())) fail("invalid_start")
    if (expiryRaw && (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt <= startsAt)) {
      fail("invalid_expiry")
    }

    if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions < 1)) {
      fail("invalid_total_limit")
    }

    if (!Number.isInteger(perCustomerLimit) || perCustomerLimit < 1) {
      fail("invalid_customer_limit")
    }

    const validPlans = Object.values(SubscriptionPlan) as string[]
    const validCycles = Object.values(BillingCycle) as string[]

    if (
      eligiblePlans.some(v => !validPlans.includes(v)) ||
      eligibleBillingCycles.some(v => !validCycles.includes(v))
    ) fail("invalid_eligibility")

    if (countryCodes.length) {
      const countries = await prisma.countryPricing.findMany({
        where: { countryCode: { in: countryCodes }, active: true },
        select: { countryCode: true },
      })

      if (countries.length !== countryCodes.length) fail("invalid_country")
    }

    const existing = await prisma.billingPromotion.findUnique({
      where: { id },
      include: { _count: { select: { redemptions: true } } },
    })

    if (!existing) notFound()

    if (maxRedemptions !== null && maxRedemptions < existing._count.redemptions) {
      fail("limit_below_usage")
    }

    try {
      await prisma.billingPromotion.update({
        where: { id },
        data: {
          name,
          code,
          description: description || null,
          discountType: discountType as BillingPromotionDiscountType,
          discountValue,
          currency: currency || null,
          minimumAmount,
          maximumDiscount,
          startsAt,
          expiresAt,
          maxRedemptions,
          perCustomerLimit,
          countryCodes,
          eligiblePlans: eligiblePlans as SubscriptionPlan[],
          eligibleBillingCycles: eligibleBillingCycles as BillingCycle[],
          active,
        },
      })
    } catch (error: any) {
      if (error?.code === "P2002") fail("duplicate_code")
      throw error
    }

    revalidatePath("/admin/billing-pricing/promotions")
    revalidatePath(`/admin/billing-pricing/promotions/${id}`)
    redirect(`/admin/billing-pricing/promotions/${id}?success=updated`)
  }

  async function togglePromotion() {
    "use server"

    const currentSession = await auth()
    const currentRole = String((currentSession?.user as any)?.role ?? "").toLowerCase()

    if (!currentSession?.user || currentRole !== "super_admin") redirect("/login")

    const existing = await prisma.billingPromotion.findUnique({ where: { id } })
    if (!existing) notFound()

    const turningOn = !existing.active

    if (turningOn && existing.expiresAt && existing.expiresAt <= new Date()) {
      redirect(`/admin/billing-pricing/promotions/${id}?error=expired_reactivation`)
    }

    await prisma.billingPromotion.update({
      where: { id },
      data: { active: turningOn },
    })

    revalidatePath("/admin/billing-pricing/promotions")
    revalidatePath(`/admin/billing-pricing/promotions/${id}`)
    redirect(`/admin/billing-pricing/promotions/${id}?success=${turningOn ? "activated" : "deactivated"}`)
  }

  async function deletePromotion() {
    "use server"

    const currentSession = await auth()
    const currentRole = String((currentSession?.user as any)?.role ?? "").toLowerCase()

    if (!currentSession?.user || currentRole !== "super_admin") redirect("/login")

    const existing = await prisma.billingPromotion.findUnique({
      where: { id },
      include: { _count: { select: { redemptions: true } } },
    })

    if (!existing) notFound()

    if (existing._count.redemptions > 0) {
      redirect(`/admin/billing-pricing/promotions/${id}?error=has_redemptions`)
    }

    await prisma.billingPromotion.delete({ where: { id } })

    revalidatePath("/admin/billing-pricing/promotions")
    redirect("/admin/billing-pricing/promotions?success=deleted")
  }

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

  const countries = await prisma.countryPricing.findMany({
    where: { active: true },
    orderBy: { countryName: "asc" },
    select: { countryCode: true, countryName: true, currency: true },
  })

  const now = new Date()
  const status = getStatus(promotion, now)
  const redemptionCount = promotion._count.redemptions
  const remainingUses = promotion.maxRedemptions === null
    ? null
    : Math.max(0, promotion.maxRedemptions - redemptionCount)

  const discount = promotion.discountType === "percentage"
    ? `${Number(promotion.discountValue)}%`
    : money(promotion.discountValue, promotion.currency ?? "—")

  const errors: Record<string, string> = {
    invalid_name: "Enter a valid promotion name.",
    invalid_code: "Use 3–40 characters: letters, numbers, hyphens or underscores.",
    invalid_discount_type: "Choose a valid discount type.",
    invalid_discount_value: "Enter a valid discount greater than zero.",
    percentage_over_100: "Percentage discount cannot exceed 100%.",
    invalid_amount: "Check the minimum purchase and maximum discount amounts.",
    fixed_currency_required: "A fixed discount requires a valid three-letter currency code.",
    invalid_start: "Enter a valid start date.",
    invalid_expiry: "Expiry must be later than the start date.",
    invalid_total_limit: "Maximum redemptions must be a positive whole number.",
    invalid_customer_limit: "Per-customer limit must be a positive whole number.",
    invalid_eligibility: "One or more selected plans or billing cycles are invalid.",
    invalid_country: "One or more selected countries are inactive.",
    duplicate_code: "That coupon code is already in use.",
    limit_below_usage: "Maximum redemptions cannot be lower than the number already used.",
    expired_reactivation: "This promotion has expired. Extend its expiry date before activating it.",
    has_redemptions: "This promotion has redemption history and cannot be deleted.",
  }

  const messages: Record<string, string> = {
    updated: "Promotion updated successfully.",
    activated: "Promotion activated.",
    deactivated: "Promotion deactivated.",
  }

  return (
    <div className="space-y-7 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="mb-2 text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link>
            <span className="mx-2">/</span>
            <Link href="/admin/billing-pricing/promotions" className="hover:text-orange-600">Promotions</Link>
            <span className="mx-2">/ Details</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">{promotion.name}</h1>
          <p className="mt-1 text-sm text-slate-500">Manage this promotion and review its redemption history.</p>
        </div>
        <Link href="/admin/billing-pricing/promotions"
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Back to promotions
        </Link>
      </div>

      {query.error && errors[query.error] && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errors[query.error]}
        </div>
      )}

      {query.success && messages[query.success] && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {messages[query.success]}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-5">
          <div>
            <p className="text-sm text-slate-500">Coupon code</p>
            <code className="mt-2 inline-flex rounded-lg bg-slate-100 px-3 py-2 text-lg font-bold tracking-wide text-slate-900">
              {promotion.code}
            </code>
          </div>
          <StatusBadge status={status} />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Discount", discount],
            ["Redemptions", redemptionCount.toLocaleString()],
            ["Remaining uses", remainingUses === null ? "Unlimited" : remainingUses.toLocaleString()],
            ["Starts at", dateTime(promotion.startsAt)],
            ["Expires at", dateTime(promotion.expiresAt)],
            ["Uses per customer", promotion.perCustomerLimit.toLocaleString()],
            ["Currency", promotion.currency ?? "Not applicable"],
            ["Created", dateTime(promotion.createdAt)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-2 break-words text-sm font-semibold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Edit promotion</h2>
          <p className="mt-1 text-sm text-slate-500">Changes apply to future checkout attempts. Existing completed payments are not changed.</p>
        </div>

        <form action={updatePromotion} className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Promotion name *" name="name" defaultValue={promotion.name} required maxLength={120} />
            <Field label="Coupon code *" name="code" defaultValue={promotion.code} required minLength={3} maxLength={40} pattern="[A-Za-z0-9_-]+" />
            <label className="block text-sm font-medium text-slate-700 md:col-span-2">
              Description
              <textarea name="description" rows={3} defaultValue={promotion.description ?? ""}
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Discount type *
              <select name="discountType" defaultValue={promotion.discountType}
                className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3">
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_amount">Fixed amount</option>
              </select>
            </label>

            <Field label="Discount value *" name="discountValue" type="number"
              defaultValue={Number(promotion.discountValue)} required min="0.01" step="0.01" />

            <Field label="Currency (fixed discount)" name="currency"
              defaultValue={promotion.currency ?? ""} maxLength={3} minLength={3} />

            <Field label="Minimum purchase amount" name="minimumAmount" type="number"
              defaultValue={promotion.minimumAmount === null ? "" : Number(promotion.minimumAmount)} min="0" step="0.01" />

            <Field label="Maximum discount" name="maximumDiscount" type="number"
              defaultValue={promotion.maximumDiscount === null ? "" : Number(promotion.maximumDiscount)} min="0" step="0.01" />

            <Field label="Starts at" name="startsAt" type="datetime-local"
              defaultValue={inputDate(promotion.startsAt)} required />

            <Field label="Expires at" name="expiresAt" type="datetime-local"
              defaultValue={inputDate(promotion.expiresAt)} />

            <Field label="Maximum total redemptions (blank = unlimited)" name="maxRedemptions"
              type="number" defaultValue={promotion.maxRedemptions ?? ""} min="1" step="1" />

            <Field label="Uses per customer *" name="perCustomerLimit"
              type="number" defaultValue={promotion.perCustomerLimit} min="1" step="1" required />
          </div>

          <div className="grid gap-7 border-t border-slate-100 pt-5 md:grid-cols-3">
            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Eligible countries</legend>
              <p className="mt-1 text-xs text-slate-500">No selection means all countries.</p>
              <div className="mt-3 max-h-56 space-y-3 overflow-y-auto">
                {countries.map(country => (
                  <label key={country.countryCode} className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="countryCodes" value={country.countryCode}
                      defaultChecked={promotion.countryCodes.includes(country.countryCode)}
                      className="mt-0.5 rounded border-slate-300 text-orange-600" />
                    <span>{country.countryName} <span className="text-xs text-slate-400">({country.countryCode} · {country.currency})</span></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Eligible plans</legend>
              <p className="mt-1 text-xs text-slate-500">No selection means all plans.</p>
              <div className="mt-3 space-y-3">
                {plans.map(plan => (
                  <label key={plan.value} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="eligiblePlans" value={plan.value}
                      defaultChecked={promotion.eligiblePlans.includes(plan.value as SubscriptionPlan)}
                      className="rounded border-slate-300 text-orange-600" />
                    {plan.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Eligible billing cycles</legend>
              <p className="mt-1 text-xs text-slate-500">No selection means all cycles.</p>
              <div className="mt-3 space-y-3">
                {cycles.map(cycle => (
                  <label key={cycle.value} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="eligibleBillingCycles" value={cycle.value}
                      defaultChecked={promotion.eligibleBillingCycles.includes(cycle.value as BillingCycle)}
                      className="rounded border-slate-300 text-orange-600" />
                    {cycle.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <label className="flex items-center gap-3 border-t border-slate-100 pt-5 text-sm font-medium text-slate-700">
            <input name="active" type="checkbox" defaultChecked={promotion.active}
              className="h-4 w-4 rounded border-slate-300 text-orange-600" />
            Promotion active
          </label>

          <div className="flex justify-end">
            <button type="submit"
              className="rounded-xl bg-orange-600 px-6 py-3 text-sm font-semibold text-white hover:bg-orange-700">
              Save promotion changes
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-bold text-slate-900">Promotion controls</h2>
        <p className="mt-1 text-sm text-slate-500">Quickly disable or enable this promotion.</p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <form action={togglePromotion}>
            <button type="submit"
              className={`rounded-xl px-5 py-3 text-sm font-semibold text-white ${promotion.active ? "bg-slate-700 hover:bg-slate-800" : "bg-emerald-600 hover:bg-emerald-700"}`}>
              {promotion.active ? "Deactivate promotion" : "Activate promotion"}
            </button>
          </form>

          <form action={deletePromotion}>
            <button type="submit"
              disabled={redemptionCount > 0}
              className="rounded-xl border border-rose-200 px-5 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40">
              Delete promotion
            </button>
          </form>
        </div>

        {redemptionCount > 0 && (
          <p className="mt-3 text-xs text-amber-700">
            Deletion is disabled because this promotion has redemption history.
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <h2 className="font-bold text-slate-900">Redemption history</h2>
          <p className="mt-1 text-sm text-slate-500">Latest 50 recorded uses of this promotion.</p>
        </div>

        {promotion.redemptions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No redemptions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4">Date</th>
                  <th className="px-5 py-4">Organization ID</th>
                  <th className="px-5 py-4">Discount applied</th>
                  <th className="px-5 py-4">Payment reference</th>
                  <th className="px-5 py-4">Subscription ID</th>
                  <th className="px-5 py-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {promotion.redemptions.map(redemption => (
                  <tr key={redemption.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">{dateTime(redemption.redeemedAt)}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">{redemption.organizationId}</td>
                    <td className="px-5 py-4 font-semibold">{money(redemption.discountAmount, redemption.currency)}</td>
                    <td className="px-5 py-4 text-slate-600">{redemption.paymentReference || "—"}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">{redemption.subscriptionId || "—"}</td>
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
        <p className="font-semibold">Important expiry rule</p>
        <p className="mt-1">
          The promotion is expired once its expiry date and time is reached.
          Checkout must independently validate the active status, start date,
          expiry date, eligibility and redemption limits before applying a discount.
        </p>
      </div>
    </div>
  )
}
