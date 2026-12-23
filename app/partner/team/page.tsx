
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import {
  Users,
  UserPlus,
  Mail,
  ShieldCheck,
  Clock,
  ArrowLeft,
} from "lucide-react"

export const dynamic = "force-dynamic"

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "active":
    case "accepted":
      return "bg-green-100 text-green-700"
    case "pending":
      return "bg-amber-100 text-amber-700"
    case "inactive":
    case "revoked":
    case "expired":
      return "bg-red-100 text-red-700"
    default:
      return "bg-gray-100 text-gray-700"
  }
}

function titleCase(value: string) {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export default async function PartnerTeamPage() {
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
      memberRole: true,
      partner: {
        select: {
          id: true,
          name: true,
          members: {
            orderBy: {
              createdAt: "asc",
            },
            select: {
              id: true,
              memberRole: true,
              status: true,
              createdAt: true,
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
          invitations: {
            orderBy: {
              createdAt: "desc",
            },
            select: {
              id: true,
              email: true,
              memberRole: true,
              status: true,
              expiresAt: true,
              createdAt: true,
            },
          },
        },
      },
    },
  })

  if (!membership) {
    redirect("/login")
  }

  const partner = membership.partner
  const members = partner.members
  const invitations = partner.invitations

  const activeMembers = members.filter(
    (member) => member.status === "active"
  ).length

  const pendingInvitations = invitations.filter(
    (invitation) =>
      invitation.status === "pending" &&
      invitation.expiresAt > new Date()
  ).length

  const currentUser = members.find(
    (member) => member.id === membership.id
  )

  return (
    <div className="space-y-6 p-4 md:p-6">

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-gray-500">
            <Link href="/partner/dashboard" className="hover:text-blue-600">
              Partner
            </Link>
            <span>/</span>
            <span>My Team</span>
          </div>

          <h1 className="text-2xl font-bold text-gray-900">
            My Team
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            View your partner organization members and invitation history.
          </p>

          <p className="mt-2 text-sm font-medium text-blue-700">
            {partner.name}
          </p>
        </div>

        <Link
          href="/partner/dashboard"
          className="inline-flex items-center gap-2 self-start rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={16} />
          Dashboard
        </Link>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Total Members</p>
            <Users className="text-blue-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-gray-900">
            {members.length}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Active Members</p>
            <ShieldCheck className="text-green-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-gray-900">
            {activeMembers}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Invitations Sent</p>
            <Mail className="text-purple-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-gray-900">
            {invitations.length}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Pending Invitations</p>
            <Clock className="text-amber-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-gray-900">
            {pendingInvitations}
          </p>
        </div>

      </div>

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">

        <div className="border-b px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Team Members
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {members.length} member(s) registered in this partner account.
          </p>
        </div>

        {members.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No team members found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4">S.No.</th>
                  <th className="px-5 py-4">Member</th>
                  <th className="px-5 py-4">Email</th>
                  <th className="px-5 py-4">Role</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Joined</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {members.map((member, index) => {
                  const name =
                    member.partnerAccount?.name ||
                    member.user?.name ||
                    "Unnamed Member"

                  const email =
                    member.partnerAccount?.email ||
                    member.user?.email ||
                    "—"

                  return (
                    <tr key={member.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4 text-gray-500">
                        {index + 1}
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-semibold text-gray-900">
                          {name}
                        </div>
                        {member.id === membership.id && (
                          <span className="text-xs text-blue-600">
                            You
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {email}
                      </td>

                      <td className="px-5 py-4 text-gray-700">
                        {titleCase(member.memberRole)}
                      </td>

                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(member.status)}`}>
                          {titleCase(member.status)}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(member.createdAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invitations Table */}
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">

        <div className="border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <UserPlus size={19} className="text-blue-600" />
            <h2 className="text-lg font-semibold text-gray-900">
              Team Invitations
            </h2>
          </div>

          <p className="mt-1 text-sm text-gray-500">
            Invitation records created by the Super Admin.
          </p>
        </div>

        {invitations.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No invitations have been created yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4">S.No.</th>
                  <th className="px-5 py-4">Email</th>
                  <th className="px-5 py-4">Role</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Sent Date</th>
                  <th className="px-5 py-4">Expiry Date</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {invitations.map((invitation, index) => {
                  const isExpired =
                    invitation.status === "pending" &&
                    invitation.expiresAt <= new Date()

                  const displayStatus = isExpired
                    ? "expired"
                    : invitation.status

                  return (
                    <tr key={invitation.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4 text-gray-500">
                        {index + 1}
                      </td>

                      <td className="px-5 py-4 font-medium text-gray-900">
                        {invitation.email}
                      </td>

                      <td className="px-5 py-4 text-gray-700">
                        {titleCase(invitation.memberRole)}
                      </td>

                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(displayStatus)}`}>
                          {titleCase(displayStatus)}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(invitation.createdAt)}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(invitation.expiresAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Access Information */}
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
        <h3 className="font-semibold text-blue-900">
          Team Management
        </h3>
        <p className="mt-1 text-sm text-blue-800">
          Team member creation, invitations, role changes and access
          management are controlled by the KoniqTech Super Admin.
          Contact your administrator if you need to add a member or
          update team information.
        </p>
      </div>

    </div>
  )
}
