
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import DeleteLeadButton from "./DeleteLeadButton"
export const dynamic = "force-dynamic"

type SearchParams = Promise<{
  q?: string
  page?: string
  pageSize?: string
}>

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

export default async function PartnerLeadsPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams

  const search = (params.q || "").trim()
  const requestedPage = Math.max(1, Number(params.page) || 1)

  const allowedPageSizes = [10, 25, 50]
  const requestedPageSize = Number(params.pageSize) || 10
  const pageSize = allowedPageSizes.includes(requestedPageSize)
    ? requestedPageSize
    : 10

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

  // Statistics always show all leads, not just search results.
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

  // Search across lead and assigned member information.
  const filteredLeads = leads.filter(lead => {
    if (!search) return true

    const assignedName =
      lead.assignedMember?.partnerAccount?.name ||
      lead.assignedMember?.user?.name ||
      ""

    const assignedEmail =
      lead.assignedMember?.partnerAccount?.email ||
      lead.assignedMember?.user?.email ||
      ""

    const searchableText = [
      lead.companyName,
      lead.contactName,
      lead.email,
      lead.phone,
      lead.website,
      lead.city,
      lead.country,
      lead.industry,
      lead.source,
      lead.status,
      assignedName,
      assignedEmail,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()

    return searchableText.includes(search.toLowerCase())
  })

  const filteredCount = filteredLeads.length
  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize))
  const currentPage = Math.min(requestedPage, totalPages)

  const startIndex = (currentPage - 1) * pageSize
  const endIndex = Math.min(startIndex + pageSize, filteredCount)

  const paginatedLeads = filteredLeads.slice(startIndex, endIndex)

  function pageUrl(page: number) {
    const query = new URLSearchParams()

    if (search) query.set("q", search)

    query.set("page", String(page))
    query.set("pageSize", String(pageSize))

    return `/partner/leads?${query.toString()}`
  }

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

        {/* Table Header */}

        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              All Leads
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {filteredCount} of {totalLeads} lead{totalLeads === 1 ? "" : "s"} displayed.
            </p>
          </div>

          <Link
            href="/partner/leads/new"
            className="text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            + Add Lead
          </Link>
        </div>

        {/* Search and Page Size */}

        <form
          action="/partner/leads"
          method="GET"
          className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex w-full flex-col gap-2 sm:max-w-xl sm:flex-row">
            <input
              type="text"
              name="q"
              defaultValue={search}
              placeholder="Search company, contact, email, phone, location..."
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <input
              type="hidden"
              name="pageSize"
              value={pageSize}
            />

            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              Search
            </button>

            {search && (
              <Link
                href={`/partner/leads?pageSize=${pageSize}`}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                Clear
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="pageSize"
              className="whitespace-nowrap text-sm text-slate-600"
            >
              Show:
            </label>

            <select
              id="pageSize"
              name="pageSize"
              defaultValue={String(pageSize)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
            </select>

            <input
              type="hidden"
              name="q"
              value={search}
            />

            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Apply
            </button>
          </div>
        </form>

        {/* Table */}

        {filteredCount === 0 ? (
          <div className="px-5 py-14 text-center">
            <h3 className="font-semibold text-slate-900">
              {search ? "No matching leads found" : "No leads available"}
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              {search
                ? "Try another search term or clear your search."
                : "Start by adding your first prospect."}
            </p>

            {search ? (
              <Link
                href="/partner/leads"
                className="mt-5 inline-flex rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear Search
              </Link>
            ) : (
              <Link
                href="/partner/leads/new"
                className="mt-5 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Add Your First Lead
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">

                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="w-16 px-5 py-3">S.No.</th>
                    <th className="px-5 py-3">Company</th>
                    <th className="px-5 py-3">Contact</th>
                    <th className="px-5 py-3">Location</th>
                    <th className="px-5 py-3">Assigned Member</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Created</th>
                    <th className="px-5 py-3">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {paginatedLeads.map((lead, index) => (
                    <tr
                      key={lead.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-5 py-4 font-medium text-slate-500">
                        {startIndex + index + 1}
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


                      <td className="px-5 py-4">
  <div className="flex items-center gap-2">

<Link
  href={`/partner/leads/${lead.id}`}
  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
>
  View
</Link>


    <Link
      href={`/partner/leads/${lead.id}/edit`}
      className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-600 transition hover:bg-blue-50"
    >
      Edit
    </Link>

    <DeleteLeadButton leadId={lead.id} />
  </div>
</td>

                    </tr>
                  ))}
                </tbody>

              </table>
            </div>

            {/* Pagination */}

            <div className="flex flex-col gap-4 border-t border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">

              <p className="text-sm text-slate-500">
                Showing{" "}
                <span className="font-semibold text-slate-800">
                  {startIndex + 1}–{endIndex}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-800">
                  {filteredCount}
                </span>{" "}
                leads
              </p>

              <div className="flex items-center gap-2">
                <Link
                  href={pageUrl(Math.max(1, currentPage - 1))}
                  aria-disabled={currentPage === 1}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    currentPage === 1
                      ? "pointer-events-none border-slate-200 text-slate-300"
                      : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Previous
                </Link>

                <span className="px-2 text-sm text-slate-600">
                  Page <strong>{currentPage}</strong> of{" "}
                  <strong>{totalPages}</strong>
                </span>

                <Link
                  href={pageUrl(Math.min(totalPages, currentPage + 1))}
                  aria-disabled={currentPage === totalPages}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    currentPage === totalPages
                      ? "pointer-events-none border-slate-200 text-slate-300"
                      : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Next
                </Link>
              </div>

            </div>
          </>
        )}

      </section>

      <div className="text-center text-xs text-slate-400">
        KoniqTech Partner Portal
      </div>

    </div>
  )
}
