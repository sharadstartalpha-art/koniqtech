
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { ArrowLeft, Building2 } from "lucide-react"

export const dynamic = "force-dynamic"

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass =
  "mb-1.5 block text-sm font-medium text-slate-700"

async function addLead(formData: FormData) {
  "use server"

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

  // Verify the logged-in partner membership.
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
    throw new Error("Your partner account is inactive or unavailable.")
  }

  const companyName = String(
    formData.get("companyName") || ""
  ).trim()

  if (!companyName) {
    throw new Error("Company name is required.")
  }

  const estimatedValue = String(
    formData.get("estimatedMonthlyValue") || ""
  ).trim()

  const parsedValue = estimatedValue
    ? Number(estimatedValue)
    : null

  if (
    parsedValue !== null &&
    (!Number.isFinite(parsedValue) || parsedValue < 0)
  ) {
    throw new Error("Enter a valid estimated monthly value.")
  }

  const currency = String(
    formData.get("currency") || "USD"
  ).trim().toUpperCase()

  const allowedCurrencies = ["USD", "AED", "INR", "EUR", "XOF"]

  if (!allowedCurrencies.includes(currency)) {
    throw new Error("Invalid currency.")
  }

  await prisma.partnerLead.create({
    data: {
      partnerId,
      assignedMemberId: membership.id,

      companyName,

      contactName:
        String(formData.get("contactName") || "").trim() || null,

      email:
        String(formData.get("email") || "").trim().toLowerCase() || null,

      phone:
        String(formData.get("phone") || "").trim() || null,

      website:
        String(formData.get("website") || "").trim() || null,

      country:
        String(formData.get("country") || "").trim() || null,

      city:
        String(formData.get("city") || "").trim() || null,

      industry:
        String(formData.get("industry") || "").trim() || null,

      source:
        String(formData.get("source") || "").trim() || null,

      status: "new",

      estimatedMonthlyValue: parsedValue,

      currency,

      notes:
        String(formData.get("notes") || "").trim() || null,
    },
  })

  revalidatePath("/partner/leads")
  revalidatePath("/partner/dashboard")

  redirect("/partner/leads")
}

export default async function NewPartnerLeadPage() {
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
    include: {
      partner: {
        select: {
          name: true,
        },
      },
    },
  })

  if (!membership) {
    redirect("/login")
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">

      {/* Header */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

        <div>
          <Link
            href="/partner/leads"
            className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-600"
          >
            <ArrowLeft size={16} />
            Back to Leads
          </Link>

          <h1 className="text-2xl font-bold text-slate-900">
            Add New Lead
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Register a new business prospect for KoniqTech.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700">
          <Building2 size={18} />
          {membership.partner.name}
        </div>

      </div>

      {/* Form */}

      <form
        action={addLead}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >

        <div className="border-b border-slate-200 p-6">
          <h2 className="text-lg font-semibold text-slate-900">
            Company Information
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Enter the prospect's business and contact information.
          </p>
        </div>

        <div className="space-y-8 p-6">

          {/* Company details */}

          <section>
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Business Details
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

              <div>
                <label htmlFor="companyName" className={labelClass}>
                  Company Name *
                </label>

                <input
                  id="companyName"
                  name="companyName"
                  required
                  className={inputClass}
                  placeholder="Enter company name"
                />
              </div>

              <div>
                <label htmlFor="website" className={labelClass}>
                  Website
                </label>

                <input
                  id="website"
                  name="website"
                  type="text"
                  className={inputClass}
                  placeholder="https://company.com"
                />
              </div>

              <div>
                <label htmlFor="industry" className={labelClass}>
                  Industry
                </label>

                <select
                  id="industry"
                  name="industry"
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="">Select industry</option>
                  <option value="HVAC">HVAC</option>
                  <option value="Roofing">Roofing</option>
                  <option value="Plumbing">Plumbing</option>
                  <option value="Landscaping">Landscaping</option>
                  <option value="Construction">Construction</option>
                  <option value="Cleaning">Cleaning</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="source" className={labelClass}>
                  Lead Source
                </label>

                <select
                  id="source"
                  name="source"
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="">Select source</option>
                  <option value="LinkedIn">LinkedIn</option>
                  <option value="Email">Email</option>
                  <option value="Calling">Calling</option>
                  <option value="Referral">Referral</option>
                  <option value="Website">Website</option>
                  <option value="Other">Other</option>
                </select>
              </div>

            </div>
          </section>

          <div className="border-t border-slate-100" />

          {/* Contact details */}

          <section>
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Contact Information
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

              <div>
                <label htmlFor="contactName" className={labelClass}>
                  Contact Person
                </label>

                <input
                  id="contactName"
                  name="contactName"
                  className={inputClass}
                  placeholder="Contact person's name"
                />
              </div>

              <div>
                <label htmlFor="email" className={labelClass}>
                  Email Address
                </label>

                <input
                  id="email"
                  name="email"
                  type="email"
                  className={inputClass}
                  placeholder="contact@company.com"
                />
              </div>

              <div>
                <label htmlFor="phone" className={labelClass}>
                  Phone Number
                </label>

                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  className={inputClass}
                  placeholder="+1..."
                />
              </div>

            </div>
          </section>

          <div className="border-t border-slate-100" />

          {/* Location */}

          <section>
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Location
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

              <div>
                <label htmlFor="country" className={labelClass}>
                  Country
                </label>

                <input
                  id="country"
                  name="country"
                  className={inputClass}
                  placeholder="Country"
                />
              </div>

              <div>
                <label htmlFor="city" className={labelClass}>
                  City
                </label>

                <input
                  id="city"
                  name="city"
                  className={inputClass}
                  placeholder="City"
                />
              </div>

            </div>
          </section>

          <div className="border-t border-slate-100" />

          {/* Business value */}

          <section>
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Business Opportunity
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

              <div>
                <label
                  htmlFor="estimatedMonthlyValue"
                  className={labelClass}
                >
                  Estimated Monthly Value
                </label>

                <input
                  id="estimatedMonthlyValue"
                  name="estimatedMonthlyValue"
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputClass}
                  placeholder="0.00"
                />
              </div>

              <div>
                <label htmlFor="currency" className={labelClass}>
                  Currency
                </label>

                <select
                  id="currency"
                  name="currency"
                  defaultValue="USD"
                  className={inputClass}
                >
                  <option value="USD">USD</option>
                  <option value="AED">AED</option>
                  <option value="INR">INR</option>
                  <option value="EUR">EUR</option>
                  <option value="XOF">XOF</option>
                </select>
              </div>

            </div>
          </section>

          <div className="border-t border-slate-100" />

          {/* Notes */}

          <section>
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Additional Information
            </h3>

            <label htmlFor="notes" className={labelClass}>
              Notes
            </label>

            <textarea
              id="notes"
              name="notes"
              rows={5}
              className={inputClass}
              placeholder="Add details about the prospect, requirements, conversations or follow-up..."
            />
          </section>

        </div>

        {/* Actions */}

        <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-200 bg-slate-50 p-5 sm:flex-row">

          <Link
            href="/partner/leads"
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            Save Lead
          </button>

        </div>

      </form>

      <p className="text-center text-xs text-slate-400">
        KoniqTech Partner Portal
      </p>

    </div>
  )
}
