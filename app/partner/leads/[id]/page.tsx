
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"

export const dynamic = "force-dynamic"

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "converted":
    case "completed":
      return "bg-green-100 text-green-700"
    case "qualified":
      return "bg-blue-100 text-blue-700"
    case "demo_scheduled":
    case "scheduled":
      return "bg-purple-100 text-purple-700"
    case "lost":
    case "cancelled":
      return "bg-red-100 text-red-700"
    case "contacted":
      return "bg-yellow-100 text-yellow-700"
    default:
      return "bg-slate-100 text-slate-700"
  }
}

function formatStatus(status: string) {
  return status
    .replaceAll("_", " ")
    .replace(/\b\w/g, c => c.toUpperCase())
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
          meetingDate: "asc",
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

  const nextMeeting = upcomingMeetings[0]

  const pastMeetings = lead.meetings.filter(
    meeting =>
      meeting.meetingDate < now ||
      ["cancelled", "completed"].includes(meeting.status.toLowerCase())
  )

  // Upcoming follow-ups, sorted by nearest date first.
  const upcomingFollowUps = lead.activities
    .filter(
      activity =>
        activity.nextFollowUpAt &&
        activity.nextFollowUpAt >= now
    )
    .sort(
      (a, b) =>
        new Date(a.nextFollowUpAt!).getTime() -
        new Date(b.nextFollowUpAt!).getTime()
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
            Lead details, meetings and conversation history.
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

      {/* Summary */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Total Meetings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.meetings.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Upcoming Meetings</p>
          <p className="mt-2 text-2xl font-bold text-blue-600">
            {upcomingMeetings.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Conversation Activities</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {lead.activities.length}
          </p>
        </div>

      </div>

      {/* Next Meeting */}

      <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">

          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Next Meeting / Demo
            </h2>

            {nextMeeting ? (
              <>
                <p className="mt-2 text-sm font-semibold text-blue-700">
                  {formatStatus(nextMeeting.meetingType)}
                </p>

                <p className="mt-1 text-sm text-slate-700">
                  {formatDate(nextMeeting.meetingDate)}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Duration: {nextMeeting.durationMinutes
                    ? `${nextMeeting.durationMinutes} minutes`
                    : "Not specified"}
                </p>

                {nextMeeting.hostName && (
                  <p className="mt-1 text-sm text-slate-600">
                    Host: {nextMeeting.hostName}
                  </p>
                )}

                {nextMeeting.notes && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                    Notes: {nextMeeting.notes}
                  </p>
                )}

                {nextMeeting.meetingLink && (
                  <a
                    href={nextMeeting.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-block text-sm font-semibold text-blue-700 underline"
                  >
                    Open Meeting Link
                  </a>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No upcoming meeting scheduled.
              </p>
            )}
          </div>

          <Link
            href={`/partner/leads/${lead.id}/meetings/new`}
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Schedule Next Meeting
          </Link>

        </div>

      </section>

      {/* Company Information */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Company Information
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">

              <tr>
                <td className="w-1/4 px-5 py-4 text-slate-500">Company Name</td>
                <td className="px-5 py-4 font-medium">{lead.companyName}</td>
                <td className="w-1/4 px-5 py-4 text-slate-500">Industry</td>
                <td className="px-5 py-4 font-medium">{lead.industry || "—"}</td>
              </tr>

              <tr>
                <td className="px-5 py-4 text-slate-500">Website</td>
                <td className="px-5 py-4 font-medium">{lead.website || "—"}</td>
                <td className="px-5 py-4 text-slate-500">Lead Source</td>
                <td className="px-5 py-4 font-medium">{lead.source || "—"}</td>
              </tr>

              <tr>
                <td className="px-5 py-4 text-slate-500">Country</td>
                <td className="px-5 py-4 font-medium">{lead.country || "—"}</td>
                <td className="px-5 py-4 text-slate-500">City</td>
                <td className="px-5 py-4 font-medium">{lead.city || "—"}</td>
              </tr>

              <tr>
                <td className="px-5 py-4 text-slate-500">Assigned Member</td>
                <td className="px-5 py-4 font-medium">{assignedMember}</td>
                <td className="px-5 py-4 text-slate-500">Created Date</td>
                <td className="px-5 py-4 font-medium">{formatDate(lead.createdAt)}</td>
              </tr>

              <tr>
                <td className="px-5 py-4 text-slate-500">Estimated Monthly Value</td>
                <td className="px-5 py-4 font-medium">
                  {lead.currency} {lead.estimatedMonthlyValue !== null
                    ? Number(lead.estimatedMonthlyValue).toLocaleString("en-IN")
                    : "—"}
                </td>
                <td className="px-5 py-4 text-slate-500">Last Updated</td>
                <td className="px-5 py-4 font-medium">{formatDate(lead.updatedAt)}</td>
              </tr>

            </tbody>
          </table>
        </div>

      </section>

      {/* Contact Information */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Contact Information
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left">Contact Person</th>
                <th className="px-5 py-3 text-left">Email</th>
                <th className="px-5 py-3 text-left">Phone</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td className="px-5 py-4">{lead.contactName || "—"}</td>
                <td className="px-5 py-4">{lead.email || "—"}</td>
                <td className="px-5 py-4">{lead.phone || "—"}</td>
              </tr>
            </tbody>
          </table>
        </div>

      </section>

      {/* General Notes */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            General Lead Notes
          </h2>
        </div>

        <div className="whitespace-pre-wrap p-5 text-sm leading-7 text-slate-600">
          {lead.notes || "No general notes added."}
        </div>

      </section>

      {/* Upcoming Follow-ups */}

      <section className="overflow-hidden rounded-xl border border-orange-200 bg-white shadow-sm">

        <div className="flex flex-col justify-between gap-3 border-b border-orange-100 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Upcoming Follow-ups
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Your next planned conversations and follow-up reminders.
            </p>
          </div>

          <Link
            href={`/partner/leads/${lead.id}/activities/new`}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            + Add Follow-up
          </Link>
        </div>

        {upcomingFollowUps.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-medium text-slate-700">
              No upcoming follow-ups
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Record a conversation and set its next follow-up date and time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-sm">

              <thead className="bg-orange-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">S.No.</th>
                  <th className="px-5 py-3">Follow-up Date & Time</th>
                  <th className="px-5 py-3">Activity Type</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">Notes</th>
                  <th className="px-5 py-3">Assigned To</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {upcomingFollowUps.map((activity, index) => {
                  const createdBy =
                    activity.createdBy?.partnerAccount?.name ||
                    activity.createdBy?.user?.name ||
                    "Partner member"

                  return (
                    <tr key={activity.id} className="hover:bg-orange-50/40">

                      <td className="px-5 py-4 text-slate-500">
                        {index + 1}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 font-semibold text-orange-700">
                        {formatDate(activity.nextFollowUpAt)}
                      </td>

                      <td className="px-5 py-4">
                        {formatStatus(activity.activityType)}
                      </td>

                      <td className="px-5 py-4 font-medium text-slate-800">
                        {activity.subject || "—"}
                      </td>

                      <td className="max-w-sm whitespace-pre-wrap px-5 py-4 text-slate-600">
                        {activity.description || "—"}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {createdBy}
                      </td>

                    </tr>
                  )
                })}
              </tbody>

            </table>
          </div>
        )}

      </section>

      {/* Meeting Schedule */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Meeting Schedule & Demo History
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              All scheduled demos, discovery calls and follow-ups.
            </p>
          </div>

          <Link
            href={`/partner/leads/${lead.id}/meetings/new`}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            + Add Meeting
          </Link>
        </div>

        {lead.meetings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No meeting records available.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">S.No.</th>
                  <th className="px-5 py-3">Date & Time</th>
                  <th className="px-5 py-3">Meeting Type</th>
                  <th className="px-5 py-3">Duration</th>
                  <th className="px-5 py-3">Host</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Meeting Link</th>
                  <th className="px-5 py-3">Notes</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {lead.meetings.map((meeting, index) => (
                  <tr key={meeting.id} className="hover:bg-slate-50">

                    <td className="px-5 py-4 text-slate-500">
                      {index + 1}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 font-medium text-slate-800">
                      {formatDate(meeting.meetingDate)}
                    </td>

                    <td className="px-5 py-4">
                      {formatStatus(meeting.meetingType)}
                    </td>

                    <td className="px-5 py-4">
                      {meeting.durationMinutes
                        ? `${meeting.durationMinutes} min`
                        : "—"}
                    </td>

                    <td className="px-5 py-4">
                      {meeting.hostName || "—"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(meeting.status)}`}
                      >
                        {formatStatus(meeting.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      {meeting.meetingLink ? (
                        <a
                          href={meeting.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-blue-600 hover:underline"
                        >
                          Open Link
                        </a>
                      ) : "—"}
                    </td>

                    <td className="max-w-xs whitespace-pre-wrap px-5 py-4 text-slate-600">
                      {meeting.notes || "—"}
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}

      </section>

      {/* Conversation History */}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Conversation & Follow-up History
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Complete history of calls, emails, WhatsApp messages and notes.
            </p>
          </div>

          <Link
            href={`/partner/leads/${lead.id}/activities/new`}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            + Add Conversation
          </Link>
        </div>

        {lead.activities.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No conversation activities recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">

              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">S.No.</th>
                  <th className="px-5 py-3">Date & Time</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">Description / Notes</th>
                  <th className="px-5 py-3">Next Follow-up</th>
                  <th className="px-5 py-3">Recorded By</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {lead.activities.map((activity, index) => {

                  const createdBy =
                    activity.createdBy?.partnerAccount?.name ||
                    activity.createdBy?.user?.name ||
                    "Partner member"

                  return (
                    <tr key={activity.id} className="hover:bg-slate-50">

                      <td className="px-5 py-4 text-slate-500">
                        {index + 1}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {formatDate(activity.activityDate)}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                          {formatStatus(activity.activityType)}
                        </span>
                      </td>

                      <td className="px-5 py-4 font-medium text-slate-800">
                        {activity.subject || "—"}
                      </td>

                      <td className="max-w-sm whitespace-pre-wrap px-5 py-4 text-slate-600">
                        {activity.description || "—"}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 font-medium text-orange-600">
                        {formatDate(activity.nextFollowUpAt)}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {createdBy}
                      </td>

                    </tr>
                  )
                })}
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
