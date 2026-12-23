import Link from "next/link"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { BillingCycle, SubscriptionPlan } from "@prisma/client"
import { saveCountryPlanPriceAction, updateCountryPlanPriceAction } from "./actions"

export const dynamic = "force-dynamic"

type PageProps = {
  searchParams: Promise<{ country?: string; success?: string; error?: string }>
}

const planLabels: Record<SubscriptionPlan, string> = {
  starter: "Starter",
  professional: "Professional",
  enterprise: "Enterprise",
}

const cycleLabels: Record<BillingCycle, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
}

function money(value: unknown, currency: string) {
  const amount = Number(value)
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

export default async function PlanPricingPage({ searchParams }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = String((session.user as { role?: unknown }).role ?? "")
    .trim()
    .toLowerCase()
  if (role !== "super_admin") redirect("/admin/dashboard")

  const params = await searchParams
  const [countries, totalPrices] = await Promise.all([
    prisma.countryPricing.findMany({
      orderBy: [{ active: "desc" }, { countryName: "asc" }],
      select: { id: true, countryName: true, countryCode: true, currency: true, active: true },
    }),
    prisma.countryPlanPrice.count(),
  ])

  const selectedCountry =
    countries.find((country) => country.id === params.country) ??
    countries.find((country) => country.active) ??
    countries[0]

  const prices = selectedCountry
    ? await prisma.countryPlanPrice.findMany({
        where: { countryPricingId: selectedCountry.id },
        orderBy: [{ plan: "asc" }, { billingCycle: "asc" }],
      })
    : []

  const errorMessages: Record<string, string> = {
    "invalid-input": "Please select a valid country and plan.",
    "invalid-cycle": "Please select a valid billing cycle.",
    "invalid-price": "Enter a valid non-negative price with up to two decimal places.",
    "country-not-found": "The selected country could not be found.",
    "invalid-update": "The price update is invalid. Check the amount and try again.",
  }

  return (
    <main className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="mb-2 text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link>
            <span className="mx-2">/</span> Plan Pricing
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Plan Pricing</h1>
          <p className="mt-1 text-sm text-slate-500">Configure Starter, Professional and Enterprise prices independently for each country.</p>
        </div>
        <Link href="/admin/billing-pricing/countries" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Manage countries</Link>
      </div>

      {params.success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {params.success === "saved" ? "Country plan price saved successfully." : "Country plan price updated successfully."}
        </div>
      )}
      {params.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessages[params.error] ?? "Something went wrong. Please try again."}</div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Configured countries</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">{countries.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Active countries</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">{countries.filter((country) => country.active).length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Configured country prices</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">{totalPrices}</p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-950">Select country</h2>
            <p className="mt-1 text-sm text-slate-500">Prices are stored in the selected country&apos;s configured currency.</p>
          </div>
          {countries.length > 0 ? (
            <form method="get" className="flex flex-wrap items-center gap-2">
              <select name="country" defaultValue={selectedCountry?.id} className="h-10 min-w-64 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800">
                {countries.map((country) => <option key={country.id} value={country.id}>{country.countryName} ({country.countryCode}) — {country.currency}{country.active ? "" : " — Inactive"}</option>)}
              </select>
              <button className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700">Load prices</button>
            </form>
          ) : null}
        </div>
      </section>

      {!selectedCountry ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">No countries have been configured. Add a country before creating country-specific plan prices.</div>
      ) : (
        <>
          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">{selectedCountry.countryName}</h2>
                  <p className="mt-1 text-sm text-slate-500">{selectedCountry.countryCode} · {selectedCountry.currency} · {selectedCountry.active ? "Active" : "Inactive"}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{prices.length} price records</span>
              </div>

              {prices.length === 0 ? (
                <div className="mt-6 rounded-lg border border-dashed border-slate-300 px-5 py-10 text-center">
                  <p className="font-semibold text-slate-800">No plan prices configured</p>
                  <p className="mt-1 text-sm text-slate-500">Use the form to add the first price for this country.</p>
                </div>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="py-3 pr-4">Plan</th><th className="py-3 pr-4">Billing cycle</th><th className="py-3 pr-4">Price</th><th className="py-3 pr-4">Status</th><th className="py-3">Update</th></tr></thead>
                    <tbody>
                      {prices.map((price) => (
                        <tr key={price.id} className="border-b border-slate-100 align-middle last:border-0">
                          <td className="py-3 pr-4 font-medium text-slate-900">{planLabels[price.plan]}</td>
                          <td className="py-3 pr-4 text-slate-600">{cycleLabels[price.billingCycle]}</td>
                          <td className="py-3 pr-4 font-semibold text-slate-900">{money(price.price, price.currency)}</td>
                          <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${price.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{price.active ? "Active" : "Inactive"}</span></td>
                          <td className="py-3">
                            <details className="group">
                              <summary className="cursor-pointer list-none font-medium text-orange-600 hover:text-orange-700">Edit</summary>
                              <form action={updateCountryPlanPriceAction} className="mt-3 flex min-w-56 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                <input type="hidden" name="id" value={price.id} />
                                <input type="hidden" name="countryPricingId" value={selectedCountry.id} />
                                <label className="text-xs font-medium text-slate-600">Price ({price.currency})</label>
                                <input name="price" type="number" min="0" step="0.01" required defaultValue={Number(price.price)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" />
                                <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" name="active" defaultChecked={price.active} /> Active</label>
                                <button className="h-9 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white">Save changes</button>
                              </form>
                            </details>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <aside className="h-fit rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-950">Add or replace a plan price</h2>
              <p className="mt-1 text-sm text-slate-500">Saving the same plan and billing cycle updates its current country price instead of creating a duplicate.</p>
              <form action={saveCountryPlanPriceAction} className="mt-5 space-y-4">
                <input type="hidden" name="countryPricingId" value={selectedCountry.id} />
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Plan</label>
                  <select name="plan" required className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                    <option value="starter">Starter</option><option value="professional">Professional</option><option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Billing cycle</label>
                  <select name="billingCycle" required className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                    <option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Price ({selectedCountry.currency})</label>
                  <input name="price" type="number" min="0" step="0.01" required placeholder="Enter price" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
                </div>
                <div className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">This changes the price offered to future purchases. Existing subscriptions keep their stored amount and currency.</div>
                <button disabled={!selectedCountry.active} className="h-10 w-full rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">Save country price</button>
                {!selectedCountry.active && <p className="text-xs text-red-600">Activate this country before adding prices.</p>}
              </form>
            </aside>
          </section>
        </>
      )}
    </main>
  )
}
