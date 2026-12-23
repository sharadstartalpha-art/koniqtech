
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"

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

function formatStatus(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase())
}

function formatDate(date: Date | null | undefined) {
  if (!date) return "—"

  return new Date(date).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  })
}

function Detail({
  label,
  value,
}: {
  label: string
  value?: string | null
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-medium text-slate-800">
        {value || "—"}
      </p>
    </div>
  )
}

export default async function PartnerLeadDetailsPage({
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

  // Fetch only a lead belonging to this partner.
  const lead = await prisma.partnerLead.findFirst({
    where: {
      id,
      partnerId,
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

      meetings: {
        orderBy: {
          meetingDate: "desc",
        },
        include: {
          scheduler: {
            include: {
              partnerAccount: {
                select: {
                  name: true,
                },
              },
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },

      activities: {
        orderBy: {
          activityDate: "desc",
        },
        include: {
          createdBy: {
            include: {
              partnerAccount: {
                select: {
                  name: true,
                },
              },
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },

      commissions: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  })

  if (!lead) {
    notFound()
  }

  const assignedMember =
    lead.assignedMember?.partnerAccount?.name ||
    lead.assignedMember?.user?.name ||
    lead.assignedMember?.partnerAccount?.email ||
    lead.assignedMember?.user?.email ||
    "Unassigned"

  const now = new Date()

  const upcomingMeetings = lead.meetings.filter(
    meeting =>
      meeting.meetingDate >= now &&
      !["cancelled", "completed"].includes(meeting.status.toLowerCase())
  )

  const pastMeetings = lead.meetings.filter(
    meeting =>
      meeting.meetingDate < now ||
      ["cancelled", "completed"].includes(meeting.status.toLowerCase())
  )

  const commissionTotal = lead.commissions.reduce(
    (sum, commission) => sum + Number(commission.amount),
    0
  )

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">

      {/* Header */}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/partner/leads"
            className="text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            ← Back to Leads
          </Link>

          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            {lead.companyName}
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Complete lead information and relationship history.
          </p>

          <p className="mt-2 text-sm font-medium text-blue-700">
            {membership.partner.name}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(lead.status)}`}
          >
            {formatStatus(lead.status)}
          </span>

          <Link
            href={`/partner/leads/${lead.id}/edit`}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Edit Lead
          </Link>
        </div>
      </div>

      {/* Summary Cards */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Meetings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.meetings.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {upcomingMeetings.length} upcoming
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Activities</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.activities.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Recorded interactions
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Estimated Monthly Value</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.estimatedMonthlyValue !== null
              ? `${lead.currency} ${Number(lead.estimatedMonthlyValue).toLocaleString("en-IN")}`
              : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Total Commission</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.commissions.length > 0
              ? `${lead.commissions[0].currency} ${commissionTotal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
              : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {lead.commissions.length} commission record(s)
          </p>
        </div>

      </div>

      {/* Company Information */}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Company Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Company Name" value={lead.companyName} />
          <Detail label="Industry" value={lead.industry} />
          <Detail label="Website" value={lead.website} />
          <Detail label="Country" value={lead.country} />
          <Detail label="City" value={lead.city} />
          <Detail label="Lead Source" value={lead.source} />
          <Detail label="Assigned Member" value={assignedMember} />
          <Detail label="Lead Created" value={formatDate(lead.createdAt)} />
          <Detail label="Last Updated" value={formatDate(lead.updatedAt)} />
          <Detail
            label="Conversion Date"
            value={lead.convertedAt ? formatDate(lead.convertedAt) : "—"}
          />
        </div>

      </section>

      {/* Contact Information */}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Contact Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Contact Person" value={lead.contactName} />
          <Detail label="Email Address" value={lead.email} />
          <Detail label="Phone Number" value={lead.phone} />
        </div>

      </section>

      {/* General Notes */}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            General Notes
          </h2>
        </div>

        <div className="whitespace-pre-wrap p-6 text-sm leading-7 text-slate-600">
          {lead.notes || "No general notes added."}
        </div>

      </section>

      {/* Upcoming Meetings */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Upcoming Meetings
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Scheduled demos, discovery calls and follow-ups.
            </p>
          </div>
        </div>

        {upcomingMeetings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No upcoming meetings scheduled.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {upcomingMeetings.map(meeting => (
              <div
                key={meeting.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {formatStatus(meeting.meetingType)}
                  </p>

                  <p className="mt-1 text-sm text-slate-600">
                    {formatDate(meeting.meetingDate)}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Duration: {meeting.durationMinutes
                      ? `${meeting.durationMinutes} minutes`
                      : "Not specified"}
                  </p>

                  {meeting.hostName && (
                    <p className="mt-1 text-xs text-slate-500">
                      Host: {meeting.hostName}
                      {meeting.hostEmail ? ` (${meeting.hostEmail})` : ""}
                    </p>
                  )}

                  {meeting.scheduler && (
                    <p className="mt-1 text-xs text-slate-500">
                      Scheduled by:{" "}
                      {meeting.scheduler.partnerAccount?.name ||
                        meeting.scheduler.user?.name ||
                        "Partner member"}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                    {formatStatus(meeting.status)}
                  </span>

                  {meeting.meetingLink && (
                    <a
                      href={meeting.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Join Meeting
                    </a>
                  )}
                </div>

                {meeting.notes && (
                  <div className="text-sm text-slate-600 sm:max-w-xs">
                    {meeting.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      </section>

      {/* Previous Meetings */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Previous Meetings
          </h2>
        </div>

        {pastMeetings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No previous meetings.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {pastMeetings.map(meeting => (
              <div
                key={meeting.id}
                className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {formatStatus(meeting.meetingType)}
                  </p>

                  <p className="mt-1 text-sm text-slate-500">
                    {formatDate(meeting.meetingDate)}
                  </p>

                  {meeting.notes && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                      {meeting.notes}
                    </p>
                  )}
                </div>

                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {formatStatus(meeting.status)}
                </span>
              </div>
            ))}
          </div>
        )}

      </section>

      {/* Activity Timeline */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Conversation & Activity Timeline
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Calls, emails, WhatsApp conversations, notes and follow-ups.
          </p>
        </div>

        {lead.activities.length === 0 ? (
          <div className="p-8 text-center">
            <h3 className="font-semibold text-slate-800">
              No activities recorded
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Conversation history and follow-ups will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-0 p-6">
            {lead.activities.map((activity, index) => {
              const createdBy =
                activity.createdBy?.partnerAccount?.name ||
                activity.createdBy?.user?.name ||
                "Partner member"

              return (
                <div
                  key={activity.id}
                  className="relative border-l-2 border-slate-200 pb-8 pl-6 last:border-transparent last:pb-0"
                >
                  <div className="absolute -left-[7px] top-0 h-3 w-3 rounded-full border-2 border-blue-500 bg-white" />

                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                        {formatStatus(activity.activityType)}
                      </span>

                      <h3 className="mt-3 font-semibold text-slate-900">
                        {activity.subject || formatStatus(activity.activityType)}
                      </h3>

                      {activity.description && (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                          {activity.description}
                        </p>
                      )}

                      <p className="mt-2 text-xs text-slate-400">
                        Added by {createdBy}
                      </p>

                      {activity.nextFollowUpAt && (
                        <p className="mt-2 text-sm font-medium text-orange-600">
                          Next follow-up: {formatDate(activity.nextFollowUpAt)}
                        </p>
                      )}
                    </div>

                    <p className="shrink-0 text-xs text-slate-400">
                      {formatDate(activity.activityDate)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      </section>

      {/* Commission Details */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Commission Details
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Commission records associated with this prospect.
          </p>
        </div>

        {lead.commissions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No commission records available.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Base Amount</th>
                  <th className="px-5 py-3">Rate</th>
                  <th className="px-5 py-3">Commission</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {lead.commissions.map(commission => (
                  <tr key={commission.id}>
                    <td className="px-5 py-4">
                      {formatStatus(commission.commissionType)}
                    </td>

                    <td className="px-5 py-4">
                      {commission.currency}{" "}
                      {Number(commission.baseAmount).toLocaleString("en-IN")}
                    </td>

                    <td className="px-5 py-4">
                      {commission.rate !== null
                        ? `${Number(commission.rate)}%`
                        : formatStatus(commission.calculationType)}
                    </td>

                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {commission.currency}{" "}
                      {Number(commission.amount).toLocaleString("en-IN")}
                    </td>

                    <td className="px-5 py-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                        {formatStatus(commission.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </section>

      <div className="pb-4 text-center text-xs text-slate-400">
        KoniqTech Partner Portal
      </div>

    </div>
  )
}
