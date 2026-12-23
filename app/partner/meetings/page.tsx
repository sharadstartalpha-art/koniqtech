
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import {
  CalendarDays,
  Clock,
  Video,
  Search,
  ExternalLink,
  Users,
} from "lucide-react"

export const dynamic = "force-dynamic"

type PageProps = {
  searchParams: Promise<{
    search?: string
    status?: string
    type?: string
  }>
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date)
}

function label(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "scheduled":
      return "bg-blue-50 text-blue-700"
    case "completed":
      return "bg-green-50 text-green-700"
    case "cancelled":
      return "bg-red-50 text-red-700"
    case "rescheduled":
      return "bg-amber-50 text-amber-700"
    default:
      return "bg-gray-100 text-gray-700"
  }
}

export default async function PartnerMeetingsPage({
  searchParams,
}: PageProps) {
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
    },
  })

  if (!membership) {
    redirect("/login")
  }

  const params = await searchParams

  const search = (params.search || "").trim()
  const selectedStatus = params.status || ""
  const selectedType = params.type || ""

  const validStatuses = [
    "scheduled",
    "completed",
    "cancelled",
    "rescheduled",
  ]

  const validTypes = [
    "demo",
    "discovery",
    "follow_up",
  ]

  const where: any = {
    lead: {
      partnerId,
    },
  }

  if (selectedStatus && validStatuses.includes(selectedStatus)) {
    where.status = selectedStatus
  }

  if (selectedType && validTypes.includes(selectedType)) {
    where.meetingType = selectedType
  }

  if (search) {
    where.OR = [
      {
        lead: {
          companyName: {
            contains: search,
            mode: "insensitive",
          },
        },
      },
      {
        lead: {
          contactName: {
            contains: search,
            mode: "insensitive",
          },
        },
      },
      {
        lead: {
          email: {
            contains: search,
            mode: "insensitive",
          },
        },
      },
      {
        hostName: {
          contains: search,
          mode: "insensitive",
        },
      },
    ]
  }

  const meetings = await prisma.partnerMeeting.findMany({
    where,
    orderBy: {
      meetingDate: "desc",
    },
    include: {
      lead: {
        select: {
          id: true,
          companyName: true,
          contactName: true,
          email: true,
          phone: true,
        },
      },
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
  })

  const now = new Date()

  const upcomingMeetings = meetings.filter(
    (meeting) =>
      meeting.meetingDate >= now &&
      !["completed", "cancelled"].includes(
        meeting.status.toLowerCase()
      )
  )

  const pastMeetings = meetings.filter(
    (meeting) => meeting.meetingDate < now
  )

  const scheduledCount = meetings.filter(
    (meeting) => meeting.status.toLowerCase() === "scheduled"
  ).length

  const completedCount = meetings.filter(
    (meeting) => meeting.status.toLowerCase() === "completed"
  ).length

  return (
    <div className="space-y-6 p-4 md:p-6">

      {/* Page Heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Meetings & Demos
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage all your prospect meetings, demos and follow-ups.
          </p>
        </div>

        <Link
          href="/partner/leads"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <CalendarDays size={17} />
          View Leads
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Total Meetings</p>
            <CalendarDays className="text-blue-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-gray-900">
            {meetings.length}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Upcoming</p>
            <Clock className="text-orange-500" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-orange-600">
            {upcomingMeetings.length}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Scheduled</p>
            <Video className="text-purple-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-purple-600">
            {scheduledCount}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Completed</p>
            <Users className="text-green-600" size={21} />
          </div>
          <p className="mt-3 text-3xl font-bold text-green-600">
            {completedCount}
          </p>
        </div>

      </div>

      {/* Search and Filters */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <form
          method="GET"
          className="grid grid-cols-1 gap-3 md:grid-cols-4"
        >
          <div className="relative md:col-span-2">
            <Search
              size={18}
              className="absolute left-3 top-3 text-gray-400"
            />
            <input
              type="text"
              name="search"
              defaultValue={search}
              placeholder="Search company, contact or host..."
              className="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <select
            name="type"
            defaultValue={selectedType}
            className="rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500"
          >
            <option value="">All Meeting Types</option>
            <option value="demo">Demo</option>
            <option value="discovery">Discovery</option>
            <option value="follow_up">Follow Up</option>
          </select>

          <select
            name="status"
            defaultValue={selectedStatus}
            className="rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="rescheduled">Rescheduled</option>
          </select>

          <div className="flex gap-2 md:col-span-4">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Search
            </button>

            <Link
              href="/partner/meetings"
              className="rounded-lg border px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              Clear Filters
            </Link>
          </div>
        </form>
      </div>

      {/* Meetings Table */}
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b px-5 py-4">
          <h2 className="font-semibold text-gray-900">
            All Meetings
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {meetings.length} meeting(s) found.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4">S.No.</th>
                <th className="px-5 py-4">Company / Contact</th>
                <th className="px-5 py-4">Meeting Type</th>
                <th className="px-5 py-4">Date & Time</th>
                <th className="px-5 py-4">Duration</th>
                <th className="px-5 py-4">Host</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Meeting Link</th>
                <th className="px-5 py-4">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {meetings.map((meeting, index) => {
                const host =
                  meeting.hostName ||
                  meeting.scheduler?.partnerAccount?.name ||
                  meeting.scheduler?.user?.name ||
                  "—"

                return (
                  <tr
                    key={meeting.id}
                    className="hover:bg-gray-50"
                  >
                    <td className="px-5 py-4 text-gray-500">
                      {index + 1}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-semibold text-gray-900">
                        {meeting.lead.companyName}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {meeting.lead.contactName || "No contact name"}
                      </p>
                      {meeting.lead.email && (
                        <p className="text-xs text-gray-400">
                          {meeting.lead.email}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      {label(meeting.meetingType)}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap">
                      <p className="font-medium text-gray-800">
                        {formatDate(meeting.meetingDate)}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      {meeting.durationMinutes
                        ? `${meeting.durationMinutes} min`
                        : "—"}
                    </td>

                    <td className="px-5 py-4">
                      <p>{host}</p>
                      {meeting.hostEmail && (
                        <p className="mt-1 text-xs text-gray-400">
                          {meeting.hostEmail}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                          meeting.status
                        )}`}
                      >
                        {label(meeting.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      {meeting.meetingLink ? (
                        <a
                          href={meeting.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          Join <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <Link
                        href={`/partner/leads/${meeting.lead.id}`}
                        className="inline-flex items-center rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        View Lead
                      </Link>
                    </td>
                  </tr>
                )
              })}

              {meetings.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-5 py-16 text-center"
                  >
                    <CalendarDays
                      size={34}
                      className="mx-auto mb-3 text-gray-300"
                    />
                    <p className="font-medium text-gray-700">
                      No meetings found
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      Schedule a meeting from a lead's details page.
                    </p>
                    <Link
                      href="/partner/leads"
                      className="mt-4 inline-block text-sm font-semibold text-blue-600 hover:underline"
                    >
                      Go to Leads
                    </Link>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upcoming Meetings */}
      <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-5">
        <h2 className="font-semibold text-gray-900">
          Upcoming Meetings
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Your next scheduled meetings.
        </p>

        {upcomingMeetings.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">
            No upcoming meetings.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {upcomingMeetings
              .slice()
              .sort(
                (a, b) =>
                  a.meetingDate.getTime() - b.meetingDate.getTime()
              )
              .slice(0, 5)
              .map((meeting) => (
                <div
                  key={meeting.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border bg-white p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-semibold text-gray-900">
                      {meeting.lead.companyName}
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      {label(meeting.meetingType)} ·{" "}
                      {formatDate(meeting.meetingDate)}
                    </p>
                  </div>

                  <Link
                    href={`/partner/leads/${meeting.lead.id}`}
                    className="text-sm font-semibold text-blue-600 hover:underline"
                  >
                    View Details →
                  </Link>
                </div>
              ))}
          </div>
        )}
      </div>

    </div>
  )
}
