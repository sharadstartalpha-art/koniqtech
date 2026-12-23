import Link from "next/link"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { ArrowLeft, Save } from "lucide-react"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"
const gateways = ["paypal", "razorpay", "stripe", "manual"] as const
const input = "h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"

async function createCountry(formData: FormData) {
  "use server"
  const session = await auth()
  const user = session?.user as { role?: unknown } | undefined
  if (!session?.user || String(user?.role ?? "").toLowerCase() !== "super_admin") redirect("/login")

  const countryName = String(formData.get("countryName") ?? "").trim()
  const countryCode = String(formData.get("countryCode") ?? "").trim().toUpperCase()
  const currency = String(formData.get("currency") ?? "").trim().toUpperCase()
  const region = String(formData.get("region") ?? "").trim() || null
  const rawGateway = String(formData.get("paymentGateway") ?? "").trim().toLowerCase()
  const paymentGateway = gateways.includes(rawGateway as typeof gateways[number]) ? rawGateway : null

  if (!countryName || !/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currency)) redirect("/admin/billing-pricing/countries/add?error=invalid")
  try {
    await prisma.countryPricing.create({ data: { countryName, countryCode, currency, region, paymentGateway, active: true } })
  } catch {
    redirect("/admin/billing-pricing/countries/add?error=duplicate")
  }
  revalidatePath("/admin/billing-pricing/countries")
  revalidatePath("/api/auth/registration-options")
  redirect("/admin/billing-pricing/countries?success=created")
}

export default async function AddCountryPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await auth()
  const user = session?.user as { role?: unknown } | undefined
  if (!session?.user || String(user?.role ?? "").toLowerCase() !== "super_admin") redirect("/login")
  const params = await searchParams
  return <div className="mx-auto max-w-3xl space-y-6 pb-10">
    <div><Link href="/admin/billing-pricing/countries" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-orange-600"><ArrowLeft className="h-4 w-4" /> Back to Country Pricing</Link><h1 className="mt-3 text-2xl font-bold text-slate-950">Add Country</h1><p className="mt-1 text-sm text-slate-500">Create a country configuration. Plan prices can be added separately.</p></div>
    {params.error === "invalid" && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">Enter a country name, valid two-letter country code and three-letter currency code.</div>}
    {params.error === "duplicate" && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">That country code already exists or could not be saved.</div>}
    <form action={createCountry} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div><label className="mb-1.5 block text-sm font-medium">Country name</label><input name="countryName" required maxLength={100} placeholder="United Arab Emirates" className={input} /></div>
      <div className="grid gap-4 sm:grid-cols-2"><div><label className="mb-1.5 block text-sm font-medium">Country code</label><input name="countryCode" required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" placeholder="AE" className={input} /></div><div><label className="mb-1.5 block text-sm font-medium">Currency code</label><input name="currency" required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" placeholder="AED" className={input} /></div></div>
      <div><label className="mb-1.5 block text-sm font-medium">Region</label><select name="region" defaultValue="" className={input}><option value="">Select region</option>{["North America","South America","GCC","Middle East","Africa","South Asia","Europe","Asia Pacific","Other"].map(x => <option key={x}>{x}</option>)}</select></div>
      <div><label className="mb-1.5 block text-sm font-medium">Default payment gateway</label><select name="paymentGateway" defaultValue="" className={input}><option value="">Choose later</option><option value="paypal">PayPal</option><option value="razorpay">Razorpay</option><option value="stripe">Stripe</option><option value="manual">Manual / Bank transfer</option></select></div>
      <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:justify-end"><Link href="/admin/billing-pricing/countries" className="inline-flex h-11 items-center justify-center rounded-lg border px-5 text-sm font-medium">Cancel</Link><button className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 text-sm font-semibold text-white hover:bg-orange-700"><Save className="h-4 w-4" /> Save Country</button></div>
    </form>
  </div>
}
