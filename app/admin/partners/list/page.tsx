
import Link from "next/link"
import { redirect } from "next/navigation"

import {
  Plus,
  Search,
  Users,
  Building2,
  UserCheck,
  Eye,
  Briefcase,
  MapPin,
  Mail,
  Phone,
} from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
    type?: string
  }>
}

export default async function PartnersListPage({
  searchParams,
}: PageProps) {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const user = session.user as {
    role?: unknown
    orgId?: unknown
  }

  if (
    String(user.role ?? "").trim().toLowerCase() !==
    "super_admin"
  ) {
    redirect("/admin/dashboard")
  }

  const orgId = String(user.orgId ?? "").trim()

  if (!orgId) {
    redirect("/admin/dashboard")
  }

  const params = await searchParams

  const q = params.q?.trim() ?? ""
  const status = params.status ?? ""
  const type = params.type ?? ""

  const where: any = {
    orgId,
  }

  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { country: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
    ]
  }

  if (status) {
    where.status = status
  }

  if (type) {
    where.partnerType = type
  }

  const [
    partners,
    totalPartners,
    activePartners,
    agencyPartners,
    individualPartners,
  ] = await Promise.all([
    prisma.salesPartner.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        _count: {
          select: {
            members: true,
            leads: true,
          },
        },
      },
    }),

    prisma.salesPartner.count({
      where: { orgId },
    }),

    prisma.salesPartner.count({
      where: {
        orgId,
        status: "active",
      },
    }),

    prisma.salesPartner.count({
      where: {
        orgId,
        partnerType: "agency",
      },
    }),

    prisma.salesPartner.count({
      where: {
        orgId,
        partnerType: "individual",
      },
    }),
  ])

  return (
    <div className="space-y-6">

      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-2 text-sm text-slate-500">
            External Partners / All Partners
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            All Partners
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Manage individual salespeople, agencies and external
            business partners.
          </p>
        </div>

        <Link
          href="/admin/partners/new"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus size={17} />
          Add Partner
        </Link>
      </div>

      {/* SUMMARY CARDS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          title="Total Partners"
          value={totalPartners}
          icon={<Users size={20} />}
          color="blue"
        />

        <StatCard
          title="Active Partners"
          value={activePartners}
          icon={<UserCheck size={20} />}
          color="green"
        />

        <StatCard
          title="Agencies"
          value={agencyPartners}
          icon={<Building2 size={20} />}
          color="purple"
        />

        <StatCard
          title="Individual Partners"
          value={individualPartners}
          icon={<Briefcase size={20} />}
          color="orange"
        />

      </div>

      {/* PARTNER TABLE */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Partner Directory
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Search and filter your registered partners.
          </p>

          <form
            method="GET"
            className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4"
          >
            <div className="relative md:col-span-2">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                name="q"
                defaultValue={q}
                placeholder="Search name, email, country..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <select
              name="type"
              defaultValue={type}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
            >
              <option value="">All partner types</option>
              <option value="individual">Individual</option>
              <option value="agency">Agency</option>
              <option value="company">Company</option>
            </select>

            <select
              name="status"
              defaultValue={status}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
              <option value="terminated">Terminated</option>
            </select>

            <div className="flex gap-2 md:col-span-4">
              <button
                type="submit"
                className="h-9 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700"
              >
                Apply Filters
              </button>

              <Link
                href="/admin/partners/list"
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Reset
              </Link>
            </div>
          </form>
        </div>

        {partners.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">

            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100">
              <Users size={25} className="text-slate-500" />
            </div>

            <h3 className="font-semibold text-slate-900">
              {q || status || type
                ? "No matching partners found"
                : "No partners registered yet"}
            </h3>

            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {q || status || type
                ? "Try changing your search or filters."
                : "Start by registering your first external sales partner."}
            </p>

            {!q && !status && !type && (
              <Link
                href="/admin/partners/new"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus size={16} />
                Add First Partner
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
              Showing <strong className="text-slate-900">{partners.length}</strong> partners
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">

                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-4 font-semibold">Partner</th>
                    <th className="px-5 py-4 font-semibold">Type</th>
                    <th className="px-5 py-4 font-semibold">Location</th>
                    <th className="px-5 py-4 font-semibold">Members</th>
                    <th className="px-5 py-4 font-semibold">Leads</th>
                    <th className="px-5 py-4 font-semibold">Status</th>
                    <th className="px-5 py-4 font-semibold">Registered</th>
                    <th className="px-5 py-4 font-semibold">Action</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {partners.map((partner) => (
                    <tr
                      key={partner.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900">
                          {partner.name}
                        </div>

                        <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                          <Mail size={12} />
                          {partner.email || "No email"}
                        </div>

                        {partner.phone && (
                          <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                            <Phone size={12} />
                            {partner.phone}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-700">
                          {partner.partnerType}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <MapPin size={14} className="text-slate-400" />
                          {[
                            partner.city,
                            partner.country,
                          ].filter(Boolean).join(", ") || "—"}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-slate-700">
                        {partner._count.members}
                      </td>

                      <td className="px-5 py-4 text-slate-700">
                        {partner._count.leads}
                      </td>

                      <td className="px-5 py-4">
                        <StatusBadge status={partner.status} />
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap text-slate-600">
                        {new Date(partner.createdAt).toLocaleDateString(
                          "en-GB",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          }
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <Link
                          href={`/admin/partners/${partner.id}`}
                          className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-800"
                        >
                          <Eye size={15} />
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>

              </table>
            </div>
          </>
        )}

      </div>
    </div>
  )
}

function StatCard({
  title,
  value,
  icon,
  color,
}: {
  title: string
  value: number
  icon: React.ReactNode
  color: "blue" | "green" | "purple" | "orange"
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    purple: "bg-purple-50 text-purple-600",
    orange: "bg-orange-50 text-orange-600",
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{title}</p>

        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${colors[color]}`}>
          {icon}
        </div>
      </div>

      <p className="mt-3 text-3xl font-bold text-slate-950">
        {value}
      </p>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "bg-green-50 text-green-700",
    pending: "bg-amber-50 text-amber-700",
    suspended: "bg-red-50 text-red-700",
    terminated: "bg-slate-100 text-slate-600",
  }

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
        styles[status] ?? "bg-slate-100 text-slate-600"
      }`}
    >
      {status}
    </span>
  )
}
