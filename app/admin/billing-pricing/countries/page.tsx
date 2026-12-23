import Link from "next/link"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { ArrowLeft, BadgeCheck, CircleDollarSign, Globe2, Pencil, Plus, Trash2 } from "lucide-react"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim()
}

async function requireSuperAdmin() {
  const session = await auth()
  const user = session?.user as { role?: unknown } | undefined
  if (!session?.user || String(user?.role ?? "").toLowerCase() !== "super_admin") redirect("/login")
}

async function deleteCountry(formData: FormData) {
  "use server"
  await requireSuperAdmin()
  const id = clean(formData.get("id"))
  if (!id) redirect("/admin/billing-pricing/countries?error=invalid")

  const country = await prisma.countryPricing.findUnique({
    where: { id },
    include: { _count: { select: { planPrices: true } } },
  })
  if (!country) redirect("/admin/billing-pricing/countries?error=notfound")
  if (country._count.planPrices > 0) {
    redirect("/admin/billing-pricing/countries?error=hasprices")
  }

  await prisma.countryPricing.delete({ where: { id } })
  revalidatePath("/admin/billing-pricing/countries")
  revalidatePath("/api/auth/registration-options")
  redirect("/admin/billing-pricing/countries?success=deleted")
}

async function toggleCountry(formData: FormData) {
  "use server"
  await requireSuperAdmin()
  const id = clean(formData.get("id"))
  const active = clean(formData.get("active")) === "true"
  if (!id) redirect("/admin/billing-pricing/countries?error=invalid")
  await prisma.countryPricing.update({ where: { id }, data: { active } })
  revalidatePath("/admin/billing-pricing/countries")
  revalidatePath("/api/auth/registration-options")
  redirect("/admin/billing-pricing/countries?success=updated")
}

function money(value: unknown, currency: string) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return "—"
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

export default async function CountryPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; error?: string; success?: string }>
}) {
  await requireSuperAdmin()
  const params = await searchParams
  const q = (params.q ?? "").trim()
  const pageSize = 10
  const allCountries = await prisma.countryPricing.findMany({
    where: q ? {
      OR: [
        { countryName: { contains: q, mode: "insensitive" } },
        { countryCode: { contains: q.toUpperCase(), mode: "insensitive" } },
        { currency: { contains: q.toUpperCase(), mode: "insensitive" } },
        { region: { contains: q, mode: "insensitive" } },
      ],
    } : undefined,
    include: { planPrices: { orderBy: [{ plan: "asc" }, { billingCycle: "asc" }] } },
    orderBy: [{ active: "desc" }, { countryName: "asc" }],
  })
  const total = allCountries.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const requestedPage = Number.parseInt(params.page ?? "1", 10)
  const page = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), pageCount) : 1
  const countries = allCountries.slice((page - 1) * pageSize, page * pageSize)
  const activeCount = allCountries.filter((c) => c.active).length
  const priceCount = allCountries.reduce((sum, c) => sum + c.planPrices.length, 0)
  const query = q ? `&q=${encodeURIComponent(q)}` : ""

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="mb-2 text-sm text-slate-500"><Link href="/admin/billing-pricing" className="hover:text-orange-600">Subscription &amp; Billing</Link> / Country Pricing</div>
          <h1 className="text-2xl font-bold text-slate-950">Country Pricing</h1>
          <p className="mt-1 text-sm text-slate-500">Manage country currencies, regions and default payment gateways.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/billing-pricing" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm"><ArrowLeft className="h-4 w-4" /> Billing Dashboard</Link>
          <Link href="/admin/billing-pricing/countries/add" className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"><Plus className="h-4 w-4" /> Add Country</Link>
        </div>
      </div>

      {params.error === "hasprices" && <Notice tone="error">This country has plan prices configured. Deactivate it instead of deleting it, so pricing history is preserved.</Notice>}
      {params.error === "invalid" && <Notice tone="error">The request was invalid. Please try again.</Notice>}
      {params.error === "notfound" && <Notice tone="error">Country not found.</Notice>}
      {params.success === "deleted" && <Notice>Country deleted successfully.</Notice>}
      {params.success === "updated" && <Notice>Country status updated successfully.</Notice>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Configured countries" value={allCountries.length} icon={<Globe2 className="h-5 w-5" />} />
        <Stat label="Active countries" value={activeCount} icon={<BadgeCheck className="h-5 w-5" />} />
        <Stat label="Configured plan prices" value={priceCount} icon={<CircleDollarSign className="h-5 w-5" />} />
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b p-5 sm:flex-row sm:items-center">
          <div><h2 className="font-semibold text-slate-900">Configured countries</h2><p className="mt-1 text-xs text-slate-500">Search, edit, activate, deactivate or safely delete country configurations.</p></div>
          <form method="GET" className="flex gap-2">
            <input name="q" defaultValue={q} placeholder="Search country, code, currency..." className="h-10 w-full min-w-0 rounded-lg border px-3 text-sm sm:w-72" />
            <button className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white">Search</button>
            {q && <Link href="/admin/billing-pricing/countries" className="inline-flex h-10 items-center rounded-lg border px-3 text-sm">Clear</Link>}
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">S.No.</th><th className="px-5 py-3">Country</th><th className="px-5 py-3">Region</th><th className="px-5 py-3">Currency</th><th className="px-5 py-3">Gateway</th><th className="px-5 py-3">Plan prices</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {countries.map((country, index) => (
                <tr key={country.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 tabular-nums text-slate-500">{(page - 1) * pageSize + index + 1}</td>
                  <td className="px-5 py-4"><div className="font-medium text-slate-900">{country.countryName}</div><div className="text-xs text-slate-500">{country.countryCode}</div></td>
                  <td className="px-5 py-4 text-slate-600">{country.region || "—"}</td>
                  <td className="px-5 py-4 font-medium">{country.currency}</td>
                  <td className="px-5 py-4 capitalize">{country.paymentGateway || "Not set"}</td>
                  <td className="px-5 py-4"><div className="font-medium">{country.planPrices.length}</div><div className="mt-1 flex max-w-xs flex-wrap gap-1">{country.planPrices.slice(0, 3).map((p) => <span key={p.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">{p.plan} · {p.billingCycle} · {money(p.price, p.currency)}</span>)}{country.planPrices.length > 3 && <span className="text-[10px] text-slate-500">+{country.planPrices.length - 3} more</span>}</div></td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${country.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{country.active ? "Active" : "Inactive"}</span></td>
                  <td className="px-5 py-4"><div className="flex items-center gap-2">
                    <Link href={`/admin/billing-pricing/countries/${country.id}/edit`} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Edit</Link>
                    <form action={toggleCountry}><input type="hidden" name="id" value={country.id} /><input type="hidden" name="active" value={String(!country.active)} /><button className="h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-slate-50">{country.active ? "Deactivate" : "Activate"}</button></form>
                    <form action={deleteCountry}><input type="hidden" name="id" value={country.id} /><button disabled={country.planPrices.length > 0} title={country.planPrices.length > 0 ? "Remove plan prices before deleting; deactivation is safer." : "Delete country"} className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /> Delete</button></form>
                  </div></td>
                </tr>
              ))}
              {countries.length === 0 && <tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-500">No countries found. Add a country or change your search.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col justify-between gap-3 border-t px-5 py-4 text-sm sm:flex-row sm:items-center">
          <p className="text-slate-500">Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} countries</p>
          <div className="flex items-center gap-2">
            <Link aria-disabled={page <= 1} className={`rounded-lg border px-3 py-2 ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`} href={`/admin/billing-pricing/countries?page=${page - 1}${query}`}>Previous</Link>
            <span className="px-2 text-slate-600">Page {page} of {pageCount}</span>
            <Link aria-disabled={page >= pageCount} className={`rounded-lg border px-3 py-2 ${page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`} href={`/admin/billing-pricing/countries?page=${page + 1}${query}`}>Next</Link>
          </div>
        </div>
      </section>
    </div>
  )
}

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return <div className="rounded-xl border bg-white p-5 shadow-sm"><div className="flex items-center justify-between text-slate-500"><span className="text-sm">{label}</span><span className="rounded-lg bg-orange-50 p-2 text-orange-600">{icon}</span></div><p className="mt-3 text-3xl font-bold text-slate-950">{value}</p></div>
}

function Notice({ children, tone = "success" }: { children: React.ReactNode; tone?: "success" | "error" }) {
  return <div className={`rounded-lg border px-4 py-3 text-sm ${tone === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>{children}</div>
}
