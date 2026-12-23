
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"
import { revalidatePath } from "next/cache"
import {
  ArrowLeft,
  Users,
  UserCheck,
  UserX,
  ShieldCheck,
  UserPlus,
  Target,
} from "lucide-react"

export const dynamic = "force-dynamic"

const roles = ["owner", "manager", "salesperson", "setter"]

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

function titleCase(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

async function verifyPartnerAccess(partnerId: string) {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const user = session.user as any

  if (
    String(user.role || "").toLowerCase() !== "super_admin"
  ) {
    redirect("/admin/dashboard")
  }

  const orgId = String(user.orgId || "")

  if (!orgId) redirect("/admin/dashboard")

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id: partnerId,
      orgId,
    },
    select: {
      id: true,
    },
  })

  if (!partner) notFound()

  return partner
}

/* -------------------------------------------------------
   ADD EXISTING INTERNAL USER
------------------------------------------------------- */

async function addPartnerMember(
  partnerId: string,
  formData: FormData
) {
  "use server"

  await verifyPartnerAccess(partnerId)

  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase()

  const memberRole = String(
    formData.get("memberRole") || "salesperson"
  )

  if (!email) {
    throw new Error("Member email is required.")
  }

  if (!roles.includes(memberRole)) {
    throw new Error("Invalid partner member role.")
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      partnerMembership: {
        select: {
          id: true,
          partnerId: true,
        },
      },
    },
  })

  if (!user) {
    throw new Error(
      "No existing KoniqTech user was found with this email. Create the user account first."
    )
  }

  if (user.partnerMembership) {
    throw new Error(
      "This user is already assigned to an external partner."
    )
  }

  await prisma.partnerMember.create({
    data: {
      partnerId,
      userId: user.id,
      memberRole,
      status: "active",
    },
  })

  revalidatePath(`/admin/partners/${partnerId}/members`)
  revalidatePath(`/admin/partners/${partnerId}`)

  redirect(`/admin/partners/${partnerId}/members`)
}

/* -------------------------------------------------------
   UPDATE MEMBER STATUS
------------------------------------------------------- */

async function updateMemberStatus(
  partnerId: string,
  memberId: string,
  formData: FormData
) {
  "use server"

  await verifyPartnerAccess(partnerId)

  const status = String(formData.get("status") || "")

  if (!["active", "inactive"].includes(status)) {
    throw new Error("Invalid member status.")
  }

  const member = await prisma.partnerMember.findFirst({
    where: {
      id: memberId,
      partnerId,
    },
    select: {
      id: true,
    },
  })

  if (!member) notFound()

  await prisma.partnerMember.update({
    where: {
      id: memberId,
    },
    data: {
      status,
    },
  })

  revalidatePath(`/admin/partners/${partnerId}/members`)
  revalidatePath(`/admin/partners/${partnerId}`)

  redirect(`/admin/partners/${partnerId}/members`)
}

/* -------------------------------------------------------
   UPDATE MEMBER ROLE
------------------------------------------------------- */

async function updateMemberRole(
  partnerId: string,
  memberId: string,
  formData: FormData
) {
  "use server"

  await verifyPartnerAccess(partnerId)

  const memberRole = String(
    formData.get("memberRole") || ""
  )

  if (!roles.includes(memberRole)) {
    throw new Error("Invalid partner member role.")
  }

  const member = await prisma.partnerMember.findFirst({
    where: {
      id: memberId,
      partnerId,
    },
    select: {
      id: true,
    },
  })

  if (!member) notFound()

  await prisma.partnerMember.update({
    where: {
      id: memberId,
    },
    data: {
      memberRole,
    },
  })

  revalidatePath(`/admin/partners/${partnerId}/members`)
  revalidatePath(`/admin/partners/${partnerId}`)

  redirect(`/admin/partners/${partnerId}/members`)
}

/* -------------------------------------------------------
   PAGE
------------------------------------------------------- */

export default async function PartnerMembersPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const currentUser = session.user as any

  if (
    String(currentUser.role || "").toLowerCase() !== "super_admin"
  ) {
    redirect("/admin/dashboard")
  }

  const orgId = String(currentUser.orgId || "")

  if (!orgId) redirect("/admin/dashboard")

  const { id } = await params

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      members: {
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
          _count: {
            select: {
              assignedLeads: true,
            },
          },
        },
      },
    },
  })

  if (!partner) notFound()

  const members = partner.members

  const activeMembers = members.filter(
    (member) => member.status === "active"
  ).length

  const inactiveMembers = members.filter(
    (member) => member.status === "inactive"
  ).length

  const owners = members.filter(
    (member) => member.memberRole === "owner"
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
              Partner Team Members
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Manage team members, roles and access for {partner.name}.
            </p>
          </div>

          <Link
            href={`/admin/partners/${partner.id}/leads`}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Manage Partner Leads
          </Link>
        </div>
      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          title="Total Members"
          value={members.length}
          icon={<Users size={19} />}
          color="blue"
        />

        <StatCard
          title="Active Members"
          value={activeMembers}
          icon={<UserCheck size={19} />}
          color="green"
        />

        <StatCard
          title="Inactive Members"
          value={inactiveMembers}
          icon={<UserX size={19} />}
          color="orange"
        />

        <StatCard
          title="Owners"
          value={owners}
          icon={<ShieldCheck size={19} />}
          color="purple"
        />

      </div>

      {/* ADD MEMBER */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <UserPlus size={19} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Add Existing Team Member
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Add an existing KoniqTech internal user to this partner.
              </p>
            </div>
          </div>
        </div>

        <form
          action={addPartnerMember.bind(null, partner.id)}
          className="grid grid-cols-1 items-end gap-4 p-5 sm:p-6 md:grid-cols-3"
        >
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              User Email *
            </label>

            <input
              id="email"
              name="email"
              type="email"
              required
              className={inputClass}
              placeholder="member@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="memberRole"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Partner Role
            </label>

            <select
              id="memberRole"
              name="memberRole"
              defaultValue="salesperson"
              className={inputClass}
            >
              {roles.map((role) => (
                <option key={role} value={role}>
                  {titleCase(role)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            <UserPlus size={17} />
            Add Team Member
          </button>
        </form>

        <div className="border-t border-slate-100 px-5 py-3 sm:px-6">
          <p className="text-xs text-slate-500">
            Independent partner accounts should be added through the Partner Invitations page.
          </p>
        </div>

      </section>

      {/* TEAM DIRECTORY */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-semibold text-slate-900">
              Team Directory
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Manage member roles and account access.
            </p>
          </div>

          <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
            {members.length} member{members.length === 1 ? "" : "s"}
          </span>
        </div>

        {members.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-14 text-center">

            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Users size={22} />
            </div>

            <h3 className="font-semibold text-slate-900">
              No team members added
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Add an internal user or invite an independent partner member.
            </p>

            <Link
              href={`/admin/partners/${partner.id}/invitations`}
              className="mt-4 text-sm font-semibold text-blue-600 hover:text-blue-700"
            >
              Manage Invitations →
            </Link>

          </div>
        ) : (
          <div className="overflow-x-auto">

            <table className="w-full min-w-[950px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-16 px-5 py-4 font-semibold">#</th>
                  <th className="px-5 py-4 font-semibold">Member</th>
                  <th className="px-5 py-4 font-semibold">Account Type</th>
                  <th className="px-5 py-4 font-semibold">Role</th>
                  <th className="px-5 py-4 font-semibold">Assigned Leads</th>
                  <th className="px-5 py-4 font-semibold">Joined</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">

                {members.map((member, index) => {
                  const name =
                    member.partnerAccount?.name ||
                    member.user?.name ||
                    "Unnamed Member"

                  const email =
                    member.partnerAccount?.email ||
                    member.user?.email ||
                    "No email linked"

                  const accountType = member.partnerAccount
                    ? "Partner Account"
                    : "Internal User"

                  return (
                    <tr
                      key={member.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4 text-slate-500">
                        {index + 1}
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">
                          {name}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {email}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                          {accountType}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <form
                          action={updateMemberRole.bind(
                            null,
                            partner.id,
                            member.id
                          )}
                          className="flex items-center gap-2"
                        >
                          <select
                            name="memberRole"
                            defaultValue={member.memberRole}
                            aria-label={`Role for ${name}`}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs"
                          >
                            {roles.map((role) => (
                              <option key={role} value={role}>
                                {titleCase(role)}
                              </option>
                            ))}
                          </select>

                          <button
                            type="submit"
                            className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                          >
                            Save
                          </button>
                        </form>
                      </td>

                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <Target size={14} className="text-slate-400" />
                          {member._count.assignedLeads}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {new Date(member.createdAt).toLocaleDateString(
                          "en-IN",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          }
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                            member.status === "active"
                              ? "bg-green-50 text-green-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {titleCase(member.status)}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <form
                          action={updateMemberStatus.bind(
                            null,
                            partner.id,
                            member.id
                          )}
                        >
                          <input
                            type="hidden"
                            name="status"
                            value={
                              member.status === "active"
                                ? "inactive"
                                : "active"
                            }
                          />

                          <button
                            type="submit"
                            className={`whitespace-nowrap text-xs font-semibold hover:underline ${
                              member.status === "active"
                                ? "text-red-600"
                                : "text-green-600"
                            }`}
                          >
                            {member.status === "active"
                              ? "Deactivate"
                              : "Activate"}
                          </button>
                        </form>
                      </td>
                    </tr>
                  )
                })}

              </tbody>
            </table>

          </div>
        )}

        {members.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Showing all {members.length} team members.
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
  color: "blue" | "green" | "orange" | "purple"
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    orange: "bg-orange-50 text-orange-600",
    purple: "bg-purple-50 text-purple-600",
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
