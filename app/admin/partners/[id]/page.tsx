
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { Pencil } from "lucide-react"
import {
  ArrowLeft,
  Building2,
  Users,
  Target,
  CalendarDays,
  FileText,
  CircleDollarSign,
  Wallet,
  Mail,
  Phone,
  Globe,
  MapPin,
  Briefcase,
  UserRound,
  Clock3,
  ExternalLink,
} from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { revalidatePath } from "next/cache"
export const dynamic = "force-dynamic"

type PageProps = {
  params: Promise<{
    id: string
  }>
}


async function updatePartnerMember(formData: FormData) {
  "use server"

  const session = await auth()

  if (
    !session?.user ||
    String((session.user as any).role ?? "").toLowerCase() !== "super_admin"
  ) {
    throw new Error("Unauthorized")
  }

  const orgId = String((session.user as any).orgId ?? "")
  const partnerId = String(formData.get("partnerId") ?? "")
  const memberId = String(formData.get("memberId") ?? "")
  const action = String(formData.get("action") ?? "")
  const memberRole = String(formData.get("memberRole") ?? "").trim()

  if (!orgId || !partnerId || !memberId) {
    throw new Error("Invalid request")
  }

  const partner = await prisma.salesPartner.findFirst({
    where: { id: partnerId, orgId },
    select: { id: true },
  })

  if (!partner) {
    throw new Error("Partner not found")
  }

  if (action === "role") {
    if (!memberRole || memberRole.length > 40) {
      throw new Error("Invalid member role")
    }

    await prisma.partnerMember.updateMany({
      where: { id: memberId, partnerId },
      data: { memberRole },
    })
  } else if (action === "deactivate" || action === "reactivate") {
    await prisma.partnerMember.updateMany({
      where: { id: memberId, partnerId },
      data: {
        status: action === "deactivate" ? "inactive" : "active",
      },
    })
  } else {
    throw new Error("Invalid action")
  }

  revalidatePath(`/admin/partners/${partnerId}`)
}

async function cancelPartnerInvitation(formData: FormData) {
  "use server"

  const session = await auth()

  if (
    !session?.user ||
    String((session.user as any).role ?? "").toLowerCase() !== "super_admin"
  ) {
    throw new Error("Unauthorized")
  }

  const orgId = String((session.user as any).orgId ?? "")
  const partnerId = String(formData.get("partnerId") ?? "")
  const invitationId = String(formData.get("invitationId") ?? "")

  const partner = await prisma.salesPartner.findFirst({
    where: { id: partnerId, orgId },
    select: { id: true },
  })

  if (!partner || !invitationId) {
    throw new Error("Invalid request")
  }

  await prisma.partnerInvitation.updateMany({
    where: {
      id: invitationId,
      partnerId,
      status: "pending",
    },
    data: {
      status: "revoked",
      revokedAt: new Date(),
    },
  })

  revalidatePath(`/admin/partners/${partnerId}`)
}



export default async function PartnerDetailPage({
  params,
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
        },
      },

      agreements: {
        orderBy: {
          createdAt: "desc",
        },
      },
      invitations: {
  orderBy: {
    createdAt: "desc",
  },
},

      leads: {
        orderBy: {
          createdAt: "desc",
        },
        take: 6,
      },

      commissions: {
        orderBy: {
          createdAt: "desc",
        },
        take: 100,
      },

      payouts: {
        orderBy: {
          requestedAt: "desc",
        },
        take: 5,
      },

      _count: {
        select: {
          members: true,
          leads: true,
          agreements: true,
          commissions: true,
          payouts: true,
        },
      },
    },
  })

  if (!partner) {
    notFound()
  }

  const totalCommission = partner.commissions.reduce(
    (sum, item) => sum + Number(item.amount),
    0
  )

  const pendingCommission = partner.commissions
    .filter((item) =>
      ["pending", "approved", "payable"].includes(item.status)
    )
    .reduce((sum, item) => sum + Number(item.amount), 0)

  const paidCommission = partner.commissions
    .filter((item) => item.status === "paid")
    .reduce((sum, item) => sum + Number(item.amount), 0)

  const latestAgreement = partner.agreements[0]

  return (
    <div className="space-y-6">

      {/* HEADER */}
      
{/* HEADER */}
<div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">

  {/* LEFT: PAGE TITLE */}
  <div className="min-w-0">
    <Link
      href="/admin/partners/list"
      className="mb-3 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-blue-600"
    >
      <ArrowLeft size={15} />
      Back to All Partners
    </Link>

    <h1 className="text-2xl font-bold tracking-tight text-slate-950">
      Partner Profile
    </h1>

    <p className="mt-1 text-sm text-slate-500">
      View partner information, agreements, sales activity and
      commission details.
    </p>
  </div>

  {/* RIGHT: ALL ACTIONS IN ONE LINE */}
  <div className="flex shrink-0 flex-wrap items-center gap-2">

    <Link
      href={`/admin/partners/${partner.id}/leads`}
      className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700"
    >
      Manage Partner Leads
    </Link>

    <Link
      href={`/admin/partners/${partner.id}/members`}
      className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      Manage Team
    </Link>

    <Link
      href={`/admin/partners/${partner.id}/invitations`}
      className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      Manage Invitations
    </Link>

    <StatusBadge status={partner.status} />

    <Link
      href="/admin/partners/list"
      className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      <ArrowLeft size={15} />
      Partners
    </Link>

  </div>

</div>


      {/* PROFILE CARD */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">

        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">

          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            {partner.partnerType === "agency" ||
            partner.partnerType === "company" ? (
              <Building2 size={30} />
            ) : (
              <UserRound size={30} />
            )}
          </div>

          <div className="min-w-0 flex-1">

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold text-slate-950">
                {partner.name}
              </h2>

              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-700">
                {partner.partnerType}
              </span>
            </div>

            {partner.legalName && (
              <p className="mt-1 text-sm text-slate-500">
                Legal name: {partner.legalName}
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">

              <ContactItem
                icon={<Mail size={15} />}
                value={partner.email || "Email not provided"}
              />

              <ContactItem
                icon={<Phone size={15} />}
                value={partner.phone || "Phone not provided"}
              />

              <ContactItem
                icon={<MapPin size={15} />}
                value={
                  [partner.city, partner.country]
                    .filter(Boolean)
                    .join(", ") || "Location not provided"
                }
              />

              {partner.website && (
                <ContactItem
                  icon={<Globe size={15} />}
                  value={partner.website}
                  href={partner.website}
                />
              )}

              <ContactItem
                icon={<CalendarDays size={15} />}
                value={`Registered ${formatDate(partner.createdAt)}`}
              />

              <ContactItem
                icon={<Briefcase size={15} />}
                value={`Partner ID: ${partner.id.slice(0, 8)}`}
              />

            </div>
          </div>
        </div>

        {partner.notes && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Responsibilities & Notes
            </h3>

            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
              {partner.notes}
            </p>
          </div>
        )}

      </section>

      {/* STATISTICS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          title="Team Members"
          value={partner._count.members}
          icon={<Users size={19} />}
          color="blue"
        />

        <StatCard
          title="Total Leads"
          value={partner._count.leads}
          icon={<Target size={19} />}
          color="purple"
        />

        <StatCard
          title="Total Commissions"
          value={formatMoney(totalCommission, partner.agreements[0]?.currency || "USD")}
          icon={<CircleDollarSign size={19} />}
          color="green"
        />

        <StatCard
          title="Pending Commission"
          value={formatMoney(pendingCommission, partner.agreements[0]?.currency || "USD")}
          icon={<Wallet size={19} />}
          color="orange"
        />

      </div>

      {/* AGREEMENT */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">

          <div>
            <h2 className="font-semibold text-slate-900">
              Commission Agreement
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Partner compensation terms and agreement status.
            </p>
          </div>

          <div className="text-sm text-slate-500">
            {partner._count.agreements} agreement(s)
          </div>

        </div>

        {!latestAgreement ? (
          <EmptyState
            icon={<FileText size={22} />}
            title="No agreement found"
            description="No commission agreement has been created for this partner."
          />
        ) : (
          <div className="p-5">

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <h3 className="font-semibold text-slate-900">
                  {latestAgreement.agreementName}
                </h3>

                <p className="mt-1 text-sm capitalize text-slate-500">
                  {latestAgreement.compensationType.replaceAll("_", " ")}
                </p>
              </div>

              <StatusBadge status={latestAgreement.status} />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

              <AgreementValue
                label="Lead Generation"
                value={percentage(latestAgreement.leadGenerationPercent)}
              />

              <AgreementValue
                label="Meeting Booking"
                value={percentage(latestAgreement.meetingBookingPercent)}
              />

              <AgreementValue
                label="Closing Commission"
                value={percentage(latestAgreement.closingPercent)}
              />

              <AgreementValue
                label="Recurring Commission"
                value={percentage(latestAgreement.recurringPercent)}
              />

              <AgreementValue
                label="Fixed Amount"
                value={
                  latestAgreement.fixedAmount !== null
                    ? formatMoney(
                        Number(latestAgreement.fixedAmount),
                        latestAgreement.currency
                      )
                    : "Not set"
                }
              />

              <AgreementValue
                label="Commission Basis"
                value={latestAgreement.commissionBasis.replaceAll("_", " ")}
              />

              <AgreementValue
                label="Payment Condition"
                value={latestAgreement.paymentCondition.replaceAll("_", " ")}
              />

              <AgreementValue
                label="Currency"
                value={latestAgreement.currency}
              />

              <AgreementValue
                label="Effective From"
                value={formatDate(latestAgreement.effectiveFrom)}
              />

              <AgreementValue
                label="Effective Until"
                value={
                  latestAgreement.effectiveTo
                    ? formatDate(latestAgreement.effectiveTo)
                    : "No end date"
                }
              />

              <AgreementValue
                label="Commission Duration"
                value={
                  latestAgreement.commissionDuration
                    ? `${latestAgreement.commissionDuration} payments`
                    : "Not specified"
                }
              />

            </div>

            {latestAgreement.notes && (
              <div className="mt-5 rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Agreement Notes
                </p>

                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                  {latestAgreement.notes}
                </p>
              </div>
            )}

          </div>
        )}

      </section>

      {/* TEAM MEMBERS */}
     {/* TEAM MEMBERS */}
<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

  <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
    <div>
      <h2 className="font-semibold text-slate-900">
        Partner Team Members
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Manage access, roles and membership status.
      </p>
    </div>

    <Link
      href={`/admin/partners/${partner.id}/members`}
      className="inline-flex h-10 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
    >
      Manage Team
    </Link>
  </div>

  {partner.members.length === 0 ? (
    <EmptyState
      icon={<Users size={22} />}
      title="No team members"
      description="Partner team members will appear here when accounts are linked."
    />
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[850px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="px-5 py-3">Member</th>
            <th className="px-5 py-3">Role</th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3">Joined</th>
            <th className="px-5 py-3">Actions</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {partner.members.map((member) => (
            <tr key={member.id}>
              <td className="px-5 py-4">
                <div className="font-medium text-slate-900">
                  {member.user?.name || "Unnamed member"}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {member.user?.email || "No user account linked"}
                </div>
              </td>

              <td className="px-5 py-4">
                <form action={updatePartnerMember} className="flex items-center gap-2">
                  <input type="hidden" name="partnerId" value={partner.id} />
                  <input type="hidden" name="memberId" value={member.id} />
                  <input type="hidden" name="action" value="role" />

                  <input
                    name="memberRole"
                    defaultValue={member.memberRole}
                    maxLength={40}
                    required
                    className="w-32 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                  />

                  <button
                    type="submit"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Save
                  </button>
                </form>
              </td>

              <td className="px-5 py-4">
                <StatusBadge status={member.status} />
              </td>

              <td className="px-5 py-4 text-slate-600">
                {formatDate(member.createdAt)}
              </td>

              <td className="px-5 py-4">
                {member.status.toLowerCase() === "active" ? (
                  <form action={updatePartnerMember}>
                    <input type="hidden" name="partnerId" value={partner.id} />
                    <input type="hidden" name="memberId" value={member.id} />
                    <input type="hidden" name="action" value="deactivate" />

                    <button
                      type="submit"
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      Deactivate
                    </button>
                  </form>
                ) : (
                  <form action={updatePartnerMember}>
                    <input type="hidden" name="partnerId" value={partner.id} />
                    <input type="hidden" name="memberId" value={member.id} />
                    <input type="hidden" name="action" value="reactivate" />

                    <button
                      type="submit"
                      className="rounded-lg border border-green-200 px-3 py-2 text-xs font-medium text-green-700 hover:bg-green-50"
                    >
                      Reactivate
                    </button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}
</section>



{/* PARTNER INVITATIONS */}
<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

  <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
    <div>
      <h2 className="font-semibold text-slate-900">
        Partner Invitations
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Review invitations and cancel pending invitations.
      </p>
    </div>

    <Link
      href={`/admin/partners/${partner.id}/invitations`}
      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      Manage Invitations
    </Link>
  </div>

  {partner.invitations.length === 0 ? (
    <EmptyState
      icon={<Mail size={22} />}
      title="No invitations"
      description="Partner invitations will appear here."
    />
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[650px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="px-5 py-3">Email</th>
            <th className="px-5 py-3">Role</th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3">Expires</th>
            <th className="px-5 py-3">Action</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {partner.invitations.map((invitation) => (
            <tr key={invitation.id}>
              <td className="px-5 py-4 font-medium text-slate-900">
                {invitation.email}
              </td>

              <td className="px-5 py-4 capitalize text-slate-600">
                {invitation.memberRole}
              </td>

              <td className="px-5 py-4">
                <StatusBadge status={invitation.status} />
              </td>

              <td className="px-5 py-4 text-slate-600">
                {formatDate(invitation.expiresAt)}
              </td>

              <td className="px-5 py-4">
                {invitation.status === "pending" ? (
                  <form
                    action={cancelPartnerInvitation}
                   
                  >
                    <input type="hidden" name="partnerId" value={partner.id} />
                    <input
                      type="hidden"
                      name="invitationId"
                      value={invitation.id}
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      Cancel invitation
                    </button>
                  </form>
                ) : (
                  <span className="text-xs text-slate-400">No action</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}
</section>

      {/* RECENT LEADS */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900">
            Recent Partner Leads
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Latest prospects submitted by this partner.
          </p>
        </div>

        {partner.leads.length === 0 ? (
          <EmptyState
            icon={<Target size={22} />}
            title="No leads submitted"
            description="Partner leads will appear here when they are registered."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Company</th>
                  <th className="px-5 py-3 font-semibold">Contact</th>
                  <th className="px-5 py-3 font-semibold">Country</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Created</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {partner.leads.map((lead) => (
                  <tr key={lead.id}>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      {lead.companyName}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      <div>{lead.contactName || "—"}</div>
                      <div className="mt-1 text-xs text-slate-500">
                        {lead.email || ""}
                      </div>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {lead.country || "—"}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={lead.status} />
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {formatDate(lead.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}

      </section>

      {/* COMMISSIONS */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900">
            Commission Summary
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Recorded commission amounts and payment status.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">

          <AmountCard
            title="Total Recorded"
            amount={totalCommission}
            currency={partner.agreements[0]?.currency || "USD"}
          />

          <AmountCard
            title="Pending / Approved / Payable"
            amount={pendingCommission}
            currency={partner.agreements[0]?.currency || "USD"}
          />

          <AmountCard
            title="Paid"
            amount={paidCommission}
            currency={partner.agreements[0]?.currency || "USD"}
          />

        </div>

        <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Summary is calculated from the latest 100 commission records.
        </div>

      </section>

      {/* RECENT PAYOUTS */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

        <div className="border-b border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900">
            Recent Payouts
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Recent partner payment requests and payout records.
          </p>
        </div>

        {partner.payouts.length === 0 ? (
          <EmptyState
            icon={<Wallet size={22} />}
            title="No payouts found"
            description="Partner payout records will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[550px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Method</th>
                  <th className="px-5 py-3 font-semibold">Reference</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Requested</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {partner.payouts.map((payout) => (
                  <tr key={payout.id}>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {formatMoney(Number(payout.amount), payout.currency)}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {payout.paymentMethod || "—"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {payout.paymentReference || "—"}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={payout.status} />
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {formatDate(payout.requestedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}

      </section>

      {/* FOOTER */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">

        <div className="text-xs text-slate-500">
          Last updated: {formatDate(partner.updatedAt)}
        </div>



<Link
  href={`/admin/partners/${partner.id}/leads`}
  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
>
  Manage Partner Leads
</Link>



           <Link
            href={`/admin/partners/${partner.id}/edit`}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
              >
             <Pencil size={15} />
            Edit Partner
            </Link>
        <Link
          href="/admin/partners/list"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          <ArrowLeft size={15} />
          Back to Partner Directory
        </Link>

      </div>

    </div>
  )
}

/* -------------------------------------------------------
   COMPONENTS
------------------------------------------------------- */

function StatCard({
  title,
  value,
  icon,
  color,
}: {
  title: string
  value: number | string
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
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{title}</p>

        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${colors[color]}`}>
          {icon}
        </div>
      </div>

      <p className="mt-3 break-words text-2xl font-bold text-slate-950">
        {value}
      </p>
    </div>
  )
}

function ContactItem({
  icon,
  value,
  href,
}: {
  icon: React.ReactNode
  value: string
  href?: string
}) {
  const content = (
    <div className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
      <span className="shrink-0 text-slate-400">{icon}</span>
      <span className="break-all">{value}</span>
      {href && <ExternalLink size={12} className="shrink-0" />}
    </div>
  )

  if (!href) return content

  const safeHref = href.startsWith("https://") || href.startsWith("http://")
    ? href
    : `https://${href}`

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="hover:text-blue-600"
    >
      {content}
    </a>
  )
}

function AgreementValue({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
      <p className="text-xs font-medium capitalize text-slate-500">
        {label}
      </p>

      <p className="mt-1 break-words text-sm font-semibold capitalize text-slate-900">
        {value}
      </p>
    </div>
  )
}

function AmountCard({
  title,
  amount,
  currency,
}: {
  title: string
  amount: number
  currency: string
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-sm text-slate-500">{title}</p>

      <p className="mt-2 break-words text-xl font-bold text-slate-950">
        {formatMoney(amount, currency)}
      </p>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "bg-green-50 text-green-700",
    pending: "bg-amber-50 text-amber-700",
    draft: "bg-slate-100 text-slate-700",
    approved: "bg-blue-50 text-blue-700",
    payable: "bg-indigo-50 text-indigo-700",
    paid: "bg-green-50 text-green-700",
    rejected: "bg-red-50 text-red-700",
    suspended: "bg-red-50 text-red-700",
    terminated: "bg-slate-100 text-slate-600",
    expired: "bg-slate-100 text-slate-600",
    cancelled: "bg-slate-100 text-slate-600",
    inactive: "bg-slate-100 text-slate-600",
    processing: "bg-blue-50 text-blue-700",
    failed: "bg-red-50 text-red-700",
    scheduled: "bg-blue-50 text-blue-700",
  }

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
        styles[status] ?? "bg-slate-100 text-slate-600"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  )
}

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        {icon}
      </div>

      <h3 className="font-semibold text-slate-900">{title}</h3>

      <p className="mt-1 text-sm text-slate-500">
        {description}
      </p>
    </div>
  )
}

/* -------------------------------------------------------
   HELPERS
------------------------------------------------------- */

function formatDate(value: Date) {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount)
}

function percentage(value: unknown) {
  if (value === null || value === undefined) {
    return "Not set"
  }

  return `${Number(value)}%`
}
