
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"
import { updatePartnerLead } from "../../actions"

export const dynamic = "force-dynamic"

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass = "mb-2 block text-sm font-medium text-slate-700"

export default async function EditPartnerLeadPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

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

  const lead = await prisma.partnerLead.findFirst({
    where: {
      id,
      partnerId,
    },
  })

  if (!lead) {
    notFound()
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">

      <div>
        <Link
          href="/partner/leads"
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          ← Back to Leads
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Edit Lead
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Update the prospect's business and contact information.
            </p>
          </div>

          <div className="rounded-lg bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700">
            {membership.partner.name}
          </div>
        </div>
      </div>

      <form
        action={updatePartnerLead}
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <input type="hidden" name="leadId" value={lead.id} />

        <div className="border-b border-slate-200 px-6 py-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Company Information
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Edit the prospect's details below.
          </p>
        </div>

        <div className="space-y-8 p-6">

          {/* Business Details */}

          <section>
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">
              Business Details
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Company Name *
                </label>

                <input
                  name="companyName"
                  required
                  defaultValue={lead.companyName}
                  placeholder="Enter company name"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Website
                </label>

                <input
                  name="website"
                  defaultValue={lead.website || ""}
                  placeholder="https://company.com"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Industry
                </label>

                <select
                  name="industry"
                  defaultValue={lead.industry || ""}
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
                <label className={labelClass}>
                  Lead Source
                </label>

                <select
                  name="source"
                  defaultValue={lead.source || ""}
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

          <hr className="border-slate-100" />

          {/* Contact Details */}

          <section>
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">
              Contact Information
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Contact Person
                </label>

                <input
                  name="contactName"
                  defaultValue={lead.contactName || ""}
                  placeholder="Contact person's name"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Email Address
                </label>

                <input
                  type="email"
                  name="email"
                  defaultValue={lead.email || ""}
                  placeholder="contact@company.com"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Phone Number
                </label>

                <input
                  type="tel"
                  name="phone"
                  defaultValue={lead.phone || ""}
                  placeholder="Enter phone number"
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          <hr className="border-slate-100" />

          {/* Location */}

          <section>
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">
              Location
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Country
                </label>

                <input
                  name="country"
                  defaultValue={lead.country || ""}
                  placeholder="Country"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  City
                </label>

                <input
                  name="city"
                  defaultValue={lead.city || ""}
                  placeholder="City"
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          <hr className="border-slate-100" />

          {/* Opportunity */}

          <section>
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">
              Business Opportunity
            </h3>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Estimated Monthly Value
                </label>

                <input
                  type="number"
                  name="estimatedMonthlyValue"
                  min="0"
                  step="0.01"
                  defaultValue={
                    lead.estimatedMonthlyValue?.toString() || ""
                  }
                  placeholder="0.00"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Currency
                </label>

                <select
                  name="currency"
                  defaultValue={lead.currency || "USD"}
                  className={inputClass}
                >
                  <option value="USD">USD ($)</option>
                  <option value="AED">AED</option>
                  <option value="INR">INR (₹)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="XOF">XOF</option>
                </select>
              </div>
            </div>
          </section>

          <hr className="border-slate-100" />

          {/* Notes */}

          <section>
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">
              Additional Notes
            </h3>

            <textarea
              name="notes"
              rows={5}
              defaultValue={lead.notes || ""}
              placeholder="Enter any additional information about this prospect..."
              className={inputClass}
            />
          </section>

        </div>

        {/* Actions */}

        <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row">
          <Link
            href="/partner/leads"
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  )
}
