
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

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
  return status
    .replaceAll("_", " ")
    .replace(/\b\w/g, c => c.toUpperCase())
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

      {/* Page Heading */}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Leads
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Track, manage and evaluate your submitted prospects.
          </p>

          <p className="mt-2 text-sm font-medium text-blue-700">
            {membership.partner.name}
          </p>
        </div>

        <Link
          href="/partner/leads/new"
          className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          + Add New Lead
        </Link>
      </div>

      {/* Statistics */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Leads",
            value: totalLeads,
          },
          {
            label: "New Leads",
            value: newLeads,
          },
          {
            label: "Qualified Leads",
            value: qualifiedLeads,
          },
          {
            label: "Converted Leads",
            value: convertedLeads,
          },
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

      {/* Leads Table */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="flex flex-col justify-between gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              All Leads
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {totalLeads} lead{totalLeads === 1 ? "" : "s"} registered.
            </p>
          </div>

          <Link
            href="/partner/leads/new"
            className="text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            + Add Lead
          </Link>
        </div>

        {leads.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <h3 className="font-semibold text-slate-900">
              No leads available
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Start by adding your first prospect.
            </p>

            <Link
              href="/partner/leads/new"
              className="mt-5 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Add Your First Lead
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">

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
                  <tr
                    key={lead.id}
                    className="transition hover:bg-slate-50"
                  >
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
                      <p className="text-slate-800">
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
