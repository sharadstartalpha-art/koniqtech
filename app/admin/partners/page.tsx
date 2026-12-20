
import Link from "next/link"
import { redirect } from "next/navigation"

import {
  Users,
  UserCheck,
  Target,
  CircleDollarSign,
  Plus,
  ArrowRight,
  Briefcase,
} from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

export default async function ExternalPartnersDashboard() {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const user = session.user as {
    role?: unknown
    orgId?: unknown
  }

  const currentRole = String(user.role ?? "")
    .trim()
    .toLowerCase()

  // Only Super Admin can manage external partners.
  if (currentRole !== "super_admin") {
    redirect("/admin/dashboard")
  }

  const orgId = String(user.orgId ?? "").trim()

  if (!orgId) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-950">
          External Partners
        </h1>

        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <h2 className="font-semibold text-red-900">
            Organization is not configured
          </h2>
          <p className="mt-1 text-sm text-red-700">
            Your administrator account is not linked to an organization.
          </p>
        </div>
      </div>
    )
  }

  const [
    totalPartners,
    activePartners,
    totalLeads,
    pendingCommissions,
    recentPartners,
  ] = await Promise.all([
    prisma.salesPartner.count({
      where: { orgId },
    }),

    prisma.salesPartner.count({
      where: {
        orgId,
        status: "active",
      },
    }),

    prisma.partnerLead.count({
      where: {
        partner: { orgId },
      },
    }),

    prisma.partnerCommission.count({
      where: {
        partner: { orgId },
        status: "pending",
      },
    }),

    prisma.salesPartner.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        _count: {
          select: {
            members: true,
            leads: true,
          },
        },
      },
    }),
  ])

  return (
    <div className="space-y-6">

      {/* PAGE HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            External Partners
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Manage external sales partners, agencies, leads,
            agreements and commissions.
          </p>
        </div>

        <Link
          href="/admin/partners/list"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          <Plus size={17} />
          Manage Partners
        </Link>
      </div>

      {/* STATISTICS */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          title="Total Partners"
          value={totalPartners}
          icon={<Users size={19} />}
          color="blue"
        />

        <StatCard
          title="Active Partners"
          value={activePartners}
          icon={<UserCheck size={19} />}
          color="green"
        />

        <StatCard
          title="Partner Leads"
          value={totalLeads}
          icon={<Target size={19} />}
          color="purple"
        />

        <StatCard
          title="Pending Commissions"
          value={pendingCommissions}
          icon={<CircleDollarSign size={19} />}
          color="orange"
        />

      </div>

      {/* RECENT PARTNERS */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recent Partners
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Recently registered external partners.
            </p>
          </div>

          <Link
            href="/admin/partners/list"
            className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            View All
            <ArrowRight size={15} />
          </Link>
        </div>

        {recentPartners.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
              <Briefcase className="text-slate-500" size={22} />
            </div>

            <h3 className="font-semibold text-slate-900">
              No partners found
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              External partners will appear here after registration.
            </p>

            <Link
              href="/admin/partners/list"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus size={16} />
              View Partner Management
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Partner</th>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  <th className="px-5 py-3 font-semibold">Country</th>
                  <th className="px-5 py-3 font-semibold">Members</th>
                  <th className="px-5 py-3 font-semibold">Leads</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {recentPartners.map((partner) => (
                  <tr key={partner.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4">
                      <div className="font-medium text-slate-900">
                        {partner.name}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {partner.email || "No email"}
                      </div>
                    </td>

                    <td className="px-5 py-4 capitalize text-slate-600">
                      {partner.partnerType}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {partner.country || "—"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {partner._count.members}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {partner._count.leads}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          partner.status === "active"
                            ? "bg-green-50 text-green-700"
                            : partner.status === "suspended"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {partner.status}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <Link
                        href={`/admin/partners/list`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">
        {value}
      </p>
    </div>
  )
}
