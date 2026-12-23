
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"

export const dynamic = "force-dynamic"

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass =
  "mb-1.5 block text-sm font-medium text-slate-700"

function statusStyle(status: string) {
  switch (status) {
    case "converted":
      return "bg-green-100 text-green-700"
    case "qualified":
      return "bg-blue-100 text-blue-700"
    case "demo_scheduled":
      return "bg-purple-100 text-purple-700"
    case "lost":
      return "bg-red-100 text-red-700"
    case "contacted":
      return "bg-yellow-100 text-yellow-700"
    default:
      return "bg-slate-100 text-slate-700"
  }
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase())
}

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
      currency: String(formData.get("currency") || "USD"),
      notes:
        String(formData.get("notes") || "").trim() || null,
    },
  })

  revalidatePath("/partner/leads")
  revalidatePath("/partner/dashboard")

  redirect("/partner/leads")
}

export default async function PartnerLeadsPage() {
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

  const leads = await prisma.partnerLead.findMany({
    where: {
      partnerId,
    },
    orderBy: {
      createdAt: "desc",
    },
    include: {
      assignedMember: {
        include: {
          partnerAccount: {
            select: {
              name: true,
              email: true,
            },
          },
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
    },
  })

  const totalLeads = leads.length
  const newLeads = leads.filter(
    lead => lead.status === "new"
  ).length
  const qualifiedLeads = leads.filter(
    lead => lead.status === "qualified"
  ).length
  const convertedLeads = leads.filter(
    lead => lead.status === "converted"
  ).length

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">

      {/* Page heading */}

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Leads
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Manage prospects submitted by your partner team.
          </p>
        </div>

        <span className="w-fit rounded-full bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700">
          {membership.partner.name}
        </span>
      </div>

      {/* Statistics */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total Leads", value: totalLeads },
          { label: "New Leads", value: newLeads },
          { label: "Qualified Leads", value: qualifiedLeads },
          { label: "Converted Leads", value: convertedLeads },
        ].map(item => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-slate-500">
              {item.label}
            </p>

            <p className="mt-2 text-2xl font-bold text-slate-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Add lead */}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">

        <h2 className="text-lg font-semibold text-slate-900">
          Add New Lead
        </h2>

        <p className="mb-5 mt-1 text-sm text-slate-500">
          Submit a new company or prospect to KoniqTech.
        </p>

        <form action={addLead} className="space-y-5">

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">

            <div>
              <label htmlFor="companyName" className={labelClass}>
                Company Name *
              </label>
              <input
                id="companyName"
                name="companyName"
                required
                className={inputClass}
                placeholder="Company name"
              />
            </div>

            <div>
              <label htmlFor="contactName" className={labelClass}>
                Contact Person
              </label>
              <input
                id="contactName"
                name="contactName"
                className={inputClass}
                placeholder="Contact name"
              />
            </div>

            <div>
              <label htmlFor="email" className={labelClass}>
                Email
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
                Phone
              </label>
              <input
                id="phone"
                name="phone"
                className={inputClass}
                placeholder="+1..."
              />
            </div>

            <div>
              <label htmlFor="website" className={labelClass}>
                Website
              </label>
              <input
                id="website"
                name="website"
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

            <div>
              <label htmlFor="source" className={labelClass}>
                Lead Source
              </label>
              <select
                id="source"
                name="source"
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

            <div>
              <label htmlFor="estimatedMonthlyValue" className={labelClass}>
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

          <div>
            <label htmlFor="notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              className={inputClass}
              placeholder="Additional lead information..."
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 sm:w-auto"
            >
              Add Lead
            </button>
          </div>

        </form>
      </section>

      {/* Leads table */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            All Leads
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            {totalLeads} lead{totalLeads === 1 ? "" : "s"} registered.
          </p>
        </div>

        {leads.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h3 className="font-semibold text-slate-900">
              No leads available
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Add your first prospect using the form above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Company</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Location</th>
                  <th className="px-5 py-3">Assigned Member</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Created</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {leads.map(lead => (
                  <tr key={lead.id} className="hover:bg-slate-50">

                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">
                        {lead.companyName}
                      </p>
                      {lead.industry && (
                        <p className="mt-1 text-xs text-slate-500">
                          {lead.industry}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <p>{lead.contactName || "—"}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {lead.email || lead.phone || "No contact details"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {[lead.city, lead.country].filter(Boolean).join(", ") || "—"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {lead.assignedMember?.partnerAccount?.name ||
                        lead.assignedMember?.user?.name ||
                        lead.assignedMember?.partnerAccount?.email ||
                        lead.assignedMember?.user?.email ||
                        "Unassigned"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(lead.status)}`}
                      >
                        {statusLabel(lead.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-slate-500">
                      {new Date(lead.createdAt).toLocaleDateString("en-IN")}
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}

      </section>

      <div className="text-center text-xs text-slate-400">
        KoniqTech Partner Portal
      </div>

    </div>
  )
}
