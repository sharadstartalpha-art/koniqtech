import Link from "next/link"
import prisma from "@/shared/lib/prisma"
import { createBillingPromotion } from "../actions"

export const dynamic = "force-dynamic"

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

const errorMessages: Record<string, string> = {
  invalid_name: "Enter a promotion name (maximum 120 characters).",
  invalid_code: "Use 3–40 characters: letters, numbers, hyphens or underscores.",
  invalid_discount_type: "Choose a valid discount type.",
  invalid_discount_value: "Enter a discount greater than zero.",
  percentage_over_100: "A percentage discount cannot exceed 100%.",
  invalid_amount: "Minimum amount and maximum discount must be valid non-negative amounts.",
  fixed_currency_required: "A fixed discount requires a three-letter currency code.",
  invalid_start: "Enter a valid start date and time.",
  invalid_expiry: "Expiry must be later than the start date and time.",
  invalid_total_limit: "Total redemption limit must be a positive whole number.",
  invalid_customer_limit: "Per-customer limit must be a positive whole number.",
  invalid_eligibility: "One or more selected plans or billing cycles are invalid.",
  invalid_country: "One or more selected countries are inactive or no longer available.",
  duplicate_code: "That promotion code already exists. Choose a different code.",
}

export default async function NewBillingPromotionPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const params = await searchParams
  const countries = await prisma.countryPricing.findMany({
    where: { active: true },
    orderBy: { countryName: "asc" },
    select: { countryCode: true, countryName: true, currency: true },
  })

  const error = params.error ? errorMessages[params.error] : null

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link>
            {" / "}
            <Link href="/admin/billing-pricing/promotions" className="hover:text-orange-600">Promotions</Link>
            {" / Create"}
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">Create billing promotion</h1>
          <p className="mt-1 text-sm text-slate-500">
            Create a discount code for new KoniqTech subscription purchases.
          </p>
        </div>
        <Link
          href="/admin/billing-pricing/promotions"
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Back to promotions
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form action={createBillingPromotion} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Promotion details</h2>
          <p className="mt-1 text-sm text-slate-500">The code is what customers enter at checkout.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Promotion name *
              <input name="name" required maxLength={120} placeholder="e.g. New Year Offer"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Coupon code *
              <input name="code" required minLength={3} maxLength={40} pattern="[A-Za-z0-9_-]+"
                placeholder="e.g. NEWYEAR20"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 uppercase outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
              <span className="mt-1 block text-xs font-normal text-slate-500">Saved in uppercase. Letters, numbers, _ and - only.</span>
            </label>
            <label className="block text-sm font-medium text-slate-700 md:col-span-2">
              Description
              <textarea name="description" rows={3} maxLength={2000} placeholder="Internal notes about this offer"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
            </label>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Discount configuration</h2>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Discount type *
              <select name="discountType" required defaultValue="percentage"
                className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3">
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_amount">Fixed amount</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Discount value *
              <input name="discountValue" type="number" required min="0.01" step="0.01" placeholder="20"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Currency (required for fixed amount)
              <input name="currency" maxLength={3} minLength={3} placeholder="USD"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 uppercase" />
              <span className="mt-1 block text-xs font-normal text-slate-500">Fixed discounts apply only when checkout currency matches.</span>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Minimum purchase amount (optional)
              <input name="minimumAmount" type="number" min="0" step="0.01" placeholder="0.00"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="block text-sm font-medium text-slate-700 md:col-span-2">
              Maximum discount (optional, percentage offers)
              <input name="maximumDiscount" type="number" min="0" step="0.01" placeholder="e.g. 50.00"
                className="mt-2 w-full md:max-w-md rounded-xl border border-slate-300 px-4 py-3" />
            </label>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Eligibility</h2>
          <p className="mt-1 text-sm text-slate-500">Leave a group unselected to allow all options in that group.</p>
          <div className="mt-5 grid gap-7 md:grid-cols-3">
            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Countries</legend>
              <div className="mt-3 max-h-64 space-y-3 overflow-y-auto">
                {countries.map(country => (
                  <label key={country.countryCode} className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="countryCodes" value={country.countryCode}
                      className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
                    <span>{country.countryName} <span className="text-xs text-slate-400">({country.countryCode} · {country.currency})</span></span>
                  </label>
                ))}
                {countries.length === 0 && <p className="text-sm text-amber-700">Add active countries in Country Pricing first.</p>}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Plans</legend>
              <div className="mt-3 space-y-3">
                {plans.map(plan => (
                  <label key={plan.value} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="eligiblePlans" value={plan.value}
                      className="rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
                    {plan.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Billing cycles</legend>
              <div className="mt-3 space-y-3">
                {cycles.map(cycle => (
                  <label key={cycle.value} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="eligibleBillingCycles" value={cycle.value}
                      className="rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
                    {cycle.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Validity and usage limits</h2>
          <p className="mt-1 text-xs text-slate-500">Date/time values are interpreted as UTC by the server.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Starts at (UTC) *
              <input name="startsAt" type="datetime-local" required
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Expires at (UTC)
              <input name="expiresAt" type="datetime-local"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
              <span className="mt-1 block text-xs font-normal text-slate-500">After this exact time, the code must be rejected at checkout.</span>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Maximum total redemptions
              <input name="maxRedemptions" type="number" min="1" step="1" placeholder="Unlimited"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Uses per customer *
              <input name="perCustomerLimit" type="number" required min="1" step="1" defaultValue="1"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
          </div>
          <label className="mt-6 flex items-center gap-3 text-sm font-medium text-slate-700">
            <input name="active" type="checkbox" defaultChecked
              className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
            Activate promotion immediately (subject to its start date)
          </label>
        </section>

        <div className="flex flex-wrap justify-end gap-3">
          <Link href="/admin/billing-pricing/promotions"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </Link>
          <button type="submit"
            className="rounded-xl bg-orange-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-orange-700">
            Create promotion
          </button>
        </div>
      </form>
    </div>
  )
}
