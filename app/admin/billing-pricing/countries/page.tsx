import Link from "next/link"
import type { ReactNode } from "react"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CircleDollarSign,
  Globe2,
  Plus,
  RefreshCw,
} from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

const GATEWAYS = ["paypal", "razorpay", "stripe", "manual"] as const

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim()
}

function formatPrice(value: unknown, currency: string) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return "—"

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

async function createCountryPricing(formData: FormData) {
  "use server"

  const session = await auth()
  const user = session?.user as { role?: unknown } | undefined
  if (!session?.user || String(user?.role ?? "").toLowerCase() !== "super_admin") {
    redirect("/login")
  }

  const countryName = clean(formData.get("countryName"))
  const countryCode = clean(formData.get("countryCode")).toUpperCase()
  const region = clean(formData.get("region")) || null
  const currency = clean(formData.get("currency")).toUpperCase()
  const gatewayInput = clean(formData.get("paymentGateway")).toLowerCase()
  const paymentGateway = GATEWAYS.includes(gatewayInput as (typeof GATEWAYS)[number])
    ? gatewayInput
    : null

  if (!countryName || !/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currency)) {
    redirect("/admin/billing-pricing/countries?error=invalid")
  }

  try {
    await prisma.countryPricing.create({
      data: {
        countryName,
        countryCode,
        region,
        currency,
        paymentGateway,
        active: true,
      },
    })
  } catch {
    redirect("/admin/billing-pricing/countries?error=duplicate")
  }

  revalidatePath("/admin/billing-pricing/countries")
  revalidatePath("/admin/billing-pricing")
  redirect("/admin/billing-pricing/countries?success=created")
}

export default async function CountryPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const user = session.user as { role?: unknown }
  if (String(user.role ?? "").trim().toLowerCase() !== "super_admin") {
    redirect("/admin/dashboard")
  }

  const params = await searchParams

  const countries = await prisma.countryPricing.findMany({
    include: {
      planPrices: {
        orderBy: [{ plan: "asc" }, { billingCycle: "asc" }],
      },
      _count: { select: { planPrices: true } },
    },
    orderBy: [{ active: "desc" }, { countryName: "asc" }],
  })

  const activeCount = countries.filter((country) => country.active).length
  const configuredPriceCount = countries.reduce(
    (total, country) => total + country.planPrices.length,
    0
  )

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-slate-500">
            <Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link>
            <span>/</span>
            <span className="text-slate-700">Country Pricing</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Country Pricing</h1>
          <p className="mt-1 text-sm text-slate-500">Configure country currencies, regions and default payment gateways.</p>
        </div>
        <Link href="/admin/billing-pricing" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <ArrowLeft className="h-4 w-4" /> Billing Dashboard
        </Link>
      </div>

      {params.error === "invalid" && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Enter a country name, a valid two-letter country code and a three-letter currency code.</div>
      )}
      {params.error === "duplicate" && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">That country code already exists, or the country could not be saved. Check the code and try again.</div>
      )}
      {params.success === "created" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Country pricing configuration created successfully.</div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Configured countries" value={countries.length} icon={<Globe2 className="h-5 w-5" />} />
        <StatCard label="Active countries" value={activeCount} icon={<BadgeCheck className="h-5 w-5" />} />
        <StatCard label="Configured plan prices" value={configuredPriceCount} icon={<CircleDollarSign className="h-5 w-5" />} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Configured countries</h2>
              <p className="mt-1 text-xs text-slate-500">Country-level currency and gateway settings</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{countries.length} total</span>
          </div>

          {countries.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Globe2 className="mx-auto h-9 w-9 text-slate-300" />
              <h3 className="mt-3 font-semibold text-slate-800">No countries configured yet</h3>
              <p className="mt-1 text-sm text-slate-500">Add your first country using the form.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Country</th>
                    <th className="px-5 py-3 font-semibold">Region</th>
                    <th className="px-5 py-3 font-semibold">Currency</th>
                    <th className="px-5 py-3 font-semibold">Gateway</th>
                    <th className="px-5 py-3 font-semibold">Plan prices</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {countries.map((country) => (
                    <tr key={country.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-900">{country.countryName}</div>
                        <div className="mt-0.5 text-xs text-slate-500">{country.countryCode}</div>
                      </td>
                      <td className="px-5 py-4 text-slate-600">{country.region || "—"}</td>
                      <td className="px-5 py-4 font-medium text-slate-700">{country.currency}</td>
                      <td className="px-5 py-4 capitalize text-slate-600">{country.paymentGateway || "Not set"}</td>
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-800">{country._count.planPrices}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {country.planPrices.slice(0, 3).map((price) => (
                            <span key={price.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                              {price.plan} · {price.billingCycle} · {formatPrice(price.price, price.currency)}
                            </span>
                          ))}
                          {country.planPrices.length > 3 && <span className="text-[10px] text-slate-500">+{country.planPrices.length - 3} more</span>}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${country.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {country.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <div className="rounded-lg bg-orange-50 p-2 text-orange-600"><Plus className="h-5 w-5" /></div>
            <div>
              <h2 className="font-semibold text-slate-900">Add country</h2>
              <p className="text-xs text-slate-500">Create a country billing configuration</p>
            </div>
          </div>
          <form action={createCountryPricing} className="space-y-3">
            <Field label="Country name">
              <input name="countryName" required maxLength={100} placeholder="United Arab Emirates" className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Country code">
                <input name="countryCode" required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" placeholder="AE" className={inputClass} />
              </Field>
              <Field label="Currency code">
                <input name="currency" required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" placeholder="AED" className={inputClass} />
              </Field>
            </div>
            <Field label="Region">
              <select name="region" defaultValue="" className={inputClass}>
                <option value="">Select region</option>
                <option value="North America">North America</option>
                <option value="South America">South America</option>
                <option value="GCC">GCC</option>
                <option value="Middle East">Middle East</option>
                <option value="Africa">Africa</option>
                <option value="South Asia">South Asia</option>
                <option value="Europe">Europe</option>
                <option value="Asia Pacific">Asia Pacific</option>
                <option value="Other">Other</option>
              </select>
            </Field>
            <Field label="Default payment gateway">
              <select name="paymentGateway" defaultValue="" className={inputClass}>
                <option value="">Choose later</option>
                <option value="paypal">PayPal</option>
                <option value="razorpay">Razorpay</option>
                <option value="stripe">Stripe</option>
                <option value="manual">Manual / Bank transfer</option>
              </select>
            </Field>
            <button type="submit" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700">
              <Plus className="h-4 w-4" /> Add country
            </button>
          </form>
          <p className="mt-3 text-xs leading-5 text-slate-500">Adding a country does not create plan prices or change existing customer subscriptions. Prices will be configured separately.</p>
        </section>
      </div>

      <div className="flex flex-col justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Next: configure plan prices</p>
            <p className="mt-1 text-xs text-slate-600">Set Starter, Professional and Enterprise prices for each country and billing cycle.</p>
          </div>
        </div>
        <Link href="/admin/plans" className="inline-flex items-center gap-2 text-sm font-semibold text-orange-700 hover:text-orange-800">
          Open Plans <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  )
}

const inputClass = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      {children}
    </label>
  )
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{label}</p>
        <div className="rounded-lg bg-orange-50 p-2 text-orange-600">{icon}</div>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
    </div>
  )
}
