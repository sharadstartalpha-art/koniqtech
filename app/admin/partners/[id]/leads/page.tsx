
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"
import { revalidatePath } from "next/cache"
import {
  ArrowLeft,
  Users,
  Target,
  UserCheck,
  CheckCircle2,
  Plus,
  Building2,
} from "lucide-react"

export const dynamic = "force-dynamic"

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass =
  "mb-1.5 block text-sm font-medium text-slate-700"

const industries = [
  "HVAC",
  "Roofing",
  "Plumbing",
  "Landscaping",
  "Construction",
  "Cleaning",
  "Other",
]

const leadSources = [
  "LinkedIn",
  "Email",
  "Calling",
  "Referral",
  "Website",
  "Other",
]

const currencies = ["USD", "AED", "INR", "EUR", "XOF"]

function statusLabel(status: string) {
  return status
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

function statusStyle(status: string) {
  const styles: Record<string, string> = {
    new: "bg-sky-50 text-sky-700",
    contacted: "bg-amber-50 text-amber-700",
    qualified: "bg-blue-50 text-blue-700",
    demo_scheduled: "bg-purple-50 text-purple-700",
    converted: "bg-green-50 text-green-700",
    lost: "bg-red-50 text-red-700",
  }

  return styles[status.toLowerCase()] || "bg-slate-100 text-slate-700"
}

function formatDate(date: Date) {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

/* -------------------------------------------------------
   ADD PARTNER LEAD
------------------------------------------------------- */

async function addPartnerLead(
  partnerId: string,
  formData: FormData
) {
  "use server"

  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const currentUser = session.user as any

  if (
    String(currentUser.role || "").toLowerCase() !== "super_admin"
  ) {
    redirect("/admin/dashboard")
  }

  const orgId = String(currentUser.orgId || "")

  if (!orgId) {
    throw new Error("Organization not found.")
  }

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id: partnerId,
      orgId,
    },
    select: {
      id: true,
    },
  })

  if (!partner) {
    notFound()
  }

  const companyName = String(
    formData.get("companyName") || ""
  ).trim()

  if (!companyName) {
    throw new Error("Company name is required.")
  }

  const assignedMemberId =
    String(formData.get("assignedMemberId") || "").trim() || null

  if (assignedMemberId) {
    const member = await prisma.partnerMember.findFirst({
      where: {
        id: assignedMemberId,
        partnerId,
        status: "active",
      },
      select: {
        id: true,
      },
    })

    if (!member) {
      throw new Error("Invalid partner team member selected.")
    }
  }

  const estimatedValueInput = String(
    formData.get("estimatedMonthlyValue") || ""
  ).trim()

  let estimatedMonthlyValue: number | null = null

  if (estimatedValueInput) {
    estimatedMonthlyValue = Number(estimatedValueInput)

    if (
      !Number.isFinite(estimatedMonthlyValue) ||
      estimatedMonthlyValue < 0
    ) {
      throw new Error("Enter a valid estimated monthly value.")
    }
  }

  const currency = String(
    formData.get("currency") || "USD"
  ).trim()

  if (!currencies.includes(currency)) {
    throw new Error("Invalid currency selected.")
  }

  await prisma.partnerLead.create({
    data: {
      partnerId,
      companyName,
      contactName:
        String(formData.get("contactName") || "").trim() || null,
      email:
        String(formData.get("email") || "").trim() || null,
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
      assignedMemberId,
      estimatedMonthlyValue,
      currency,
      notes:
        String(formData.get("notes") || "").trim() || null,
    },
  })

  revalidatePath(`/admin/partners/${partnerId}/leads`)
  revalidatePath(`/admin/partners/${partnerId}`)

  redirect(`/admin/partners/${partnerId}/leads`)
}

/* -------------------------------------------------------
   PAGE
------------------------------------------------------- */

export default async function PartnerLeadsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const currentUser = session.user as any

  if (
    String(currentUser.role || "").toLowerCase() !== "super_admin"
  ) {
    redirect("/admin/dashboard")
  }

  const orgId = String(currentUser.orgId || "")

  if (!orgId) {
    redirect("/admin/dashboard")
  }

  const { id } = await params

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      members: {
        where: {
          status: "active",
        },
        orderBy: {
          createdAt: "desc",
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          partnerAccount: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  })

  if (!partner) {
    notFound()
  }

  const leads = await prisma.partnerLead.findMany({
    where: {
      partnerId: partner.id,
    },
    include: {
      assignedMember: {
        include: {
          user: {
            select: {
              name: true,
              email: true,
            },
          },
          partnerAccount: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  })

  /* -------------------------------------------------------
     SUMMARY
  ------------------------------------------------------- */

  const totalLeads = leads.length

  const newLeads = leads.filter(
    (lead) => lead.status === "new"
  ).length

  const qualifiedLeads = leads.filter(
    (lead) => lead.status === "qualified"
  ).length

  const convertedLeads = leads.filter(
    (lead) => lead.status === "converted"
  ).length

  return (
    <div className="space-y-6">

      {/* HEADER */}

      <div>
        <Link
          href={`/admin/partners/${partner.id}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-blue-600"
        >
          <ArrowLeft size={15} />
          Back to Partner Profile
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              Partner Leads
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Manage prospects and customers submitted by this partner.
            </p>
          </div>

          <div className="flex w-fit items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
            <Building2 size={17} className="text-blue-600" />

            <span className="text-sm font-semibold text-blue-700">
              {partner.name}
            </span>
          </div>
        </div>
      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          title="Total Leads"
          value={totalLeads}
          icon={<Target size={19} />}
          color="blue"
        />

        <StatCard
          title="New Leads"
          value={newLeads}
          icon={<Users size={19} />}
          color="purple"
        />

        <StatCard
          title="Qualified Leads"
          value={qualifiedLeads}
          icon={<UserCheck size={19} />}
          color="orange"
        />

        <StatCard
          title="Converted Leads"
          value={convertedLeads}
          icon={<CheckCircle2 size={19} />}
          color="green"
        />

      </div>

      {/* ADD NEW LEAD */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Plus size={20} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Add New Lead
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Register a company or prospect referred by this partner.
              </p>
            </div>
          </div>
        </div>

        <form
          action={addPartnerLead.bind(null, partner.id)}
          className="space-y-6 p-5 sm:p-6"
        >

          {/* COMPANY INFORMATION */}

          <div>
            <h3 className="mb-4 text-sm font-semibold text-slate-900">
              Company Information
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">

              <div>
                <label htmlFor="companyName" className={labelClass}>
                  Company Name *
                </label>

                <input
                  id="companyName"
                  name="companyName"
                  required
                  maxLength={150}
                  className={inputClass}
                  placeholder="Enter company name"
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

                  {industries.map((industry) => (
                    <option key={industry} value={industry}>
                      {industry}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="website" className={labelClass}>
                  Website
                </label>

                <input
                  id="website"
                  name="website"
                  type="text"
                  maxLength={255}
                  className={inputClass}
                  placeholder="https://company.com"
                />
              </div>

              <div>
                <label htmlFor="country" className={labelClass}>
                  Country
                </label>

                <input
                  id="country"
                  name="country"
                  maxLength={100}
                  className={inputClass}
                  placeholder="Enter country"
                />
              </div>

              <div>
                <label htmlFor="city" className={labelClass}>
                  City
                </label>

                <input
                  id="city"
                  name="city"
                  maxLength={100}
                  className={inputClass}
                  placeholder="Enter city"
                />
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

                  {leadSources.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </select>
              </div>

            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* CONTACT INFORMATION */}

          <div>
            <h3 className="mb-4 text-sm font-semibold text-slate-900">
              Contact Information
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">

              <div>
                <label htmlFor="contactName" className={labelClass}>
                  Contact Person
                </label>

                <input
                  id="contactName"
                  name="contactName"
                  maxLength={150}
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
                  maxLength={255}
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
                  maxLength={40}
                  className={inputClass}
                  placeholder="+1..."
                />
              </div>

            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* ASSIGNMENT AND VALUE */}

          <div>
            <h3 className="mb-4 text-sm font-semibold text-slate-900">
              Assignment & Estimated Value
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">

              <div>
                <label
                  htmlFor="assignedMemberId"
                  className={labelClass}
                >
                  Assign to Partner Member
                </label>

                <select
                  id="assignedMemberId"
                  name="assignedMemberId"
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="">Not assigned</option>

                  {partner.members.map((member) => {
                    const memberName =
                      member.partnerAccount?.name ||
                      member.user?.name ||
                      member.partnerAccount?.email ||
                      member.user?.email ||
                      "Unnamed member"

                    const memberEmail =
                      member.partnerAccount?.email ||
                      member.user?.email

                    return (
                      <option key={member.id} value={member.id}>
                        {memberName}
                        {memberEmail && memberName !== memberEmail
                          ? ` (${memberEmail})`
                          : ""}
                      </option>
                    )
                  })}
                </select>
              </div>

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
                  {currencies.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </div>

            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* NOTES */}

          <div>
            <label htmlFor="notes" className={labelClass}>
              Additional Notes
            </label>

            <textarea
              id="notes"
              name="notes"
              rows={3}
              maxLength={5000}
              className={inputClass}
              placeholder="Enter additional information about this lead..."
            />
          </div>

          {/* SUBMIT */}

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition hover:bg-blue-700 sm:w-auto"
            >
              <Plus size={17} />
              Add Partner Lead
            </button>
          </div>

        </form>
      </section>

      {/* ALL LEADS TABLE */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-semibold text-slate-900">
              All Partner Leads
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {totalLeads} lead{totalLeads === 1 ? "" : "s"} registered.
            </p>
          </div>

          <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
            Latest first
          </span>
        </div>

        {leads.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-14 text-center">

            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Target size={22} />
            </div>

            <h3 className="font-semibold text-slate-900">
              No leads available
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Add the first lead using the form above.
            </p>

          </div>
        ) : (
          <div className="overflow-x-auto">

            <table className="w-full min-w-[1050px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-16 px-5 py-3 font-semibold">
                    #
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Company
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Contact
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Location
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Assigned Member
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Status
                  </th>

                  <th className="px-5 py-3 font-semibold">
                    Created
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">

                {leads.map((lead, index) => {
                  const assignedName =
                    lead.assignedMember?.partnerAccount?.name ||
                    lead.assignedMember?.user?.name ||
                    lead.assignedMember?.partnerAccount?.email ||
                    lead.assignedMember?.user?.email ||
                    "Unassigned"

                  const assignedEmail =
                    lead.assignedMember?.partnerAccount?.email ||
                    lead.assignedMember?.user?.email

                  return (
                    <tr
                      key={lead.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4 text-slate-500">
                        {index + 1}
                      </td>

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
                        <p className="font-medium text-slate-800">
                          {lead.contactName || "—"}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {lead.email || lead.phone || "No contact details"}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {[lead.city, lead.country]
                          .filter(Boolean)
                          .join(", ") || "—"}
                      </td>

                      <td className="px-5 py-4">
                        <p className="text-slate-700">
                          {assignedName}
                        </p>

                        {assignedEmail && assignedName !== assignedEmail && (
                          <p className="mt-1 text-xs text-slate-500">
                            {assignedEmail}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                            lead.status
                          )}`}
                        >
                          {statusLabel(lead.status)}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {formatDate(lead.createdAt)}
                      </td>
                    </tr>
                  )
                })}

              </tbody>
            </table>

          </div>
        )}

        {leads.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Showing all {totalLeads} partner lead{totalLeads === 1 ? "" : "s"}.
          </div>
        )}

      </section>

    </div>
  )
}

/* -------------------------------------------------------
   SUMMARY CARD
------------------------------------------------------- */

function StatCard({
  title,
  value,
  icon,
  color,
}: {
  title: string
  value: number
  icon: React.ReactNode
  color: "blue" | "purple" | "orange" | "green"
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    purple: "bg-purple-50 text-purple-600",
    orange: "bg-orange-50 text-orange-600",
    green: "bg-green-50 text-green-600",
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">

        <p className="text-sm text-slate-500">
          {title}
        </p>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${colors[color]}`}
        >
          {icon}
        </div>

      </div>

      <p className="mt-3 text-2xl font-bold text-slate-950">
        {value}
      </p>
    </div>
  )
}
