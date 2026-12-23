
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"
import { revalidatePath } from "next/cache"

export const dynamic = "force-dynamic"

async function scheduleMeeting(formData: FormData) {
  "use server"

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

  const leadId = String(formData.get("leadId") || "").trim()

  // Read date and time separately from the form.
  const meetingDateInput = String(
    formData.get("meetingDate") || ""
  ).trim()

  const meetingTimeInput = String(
    formData.get("meetingTimeDisplay") || ""
  ).trim()

  if (!leadId || !meetingDateInput || !meetingTimeInput) {
    throw new Error("Please select the meeting date and time.")
  }

  // Validate date and time formats.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDateInput)) {
    throw new Error("Invalid meeting date.")
  }

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(meetingTimeInput)) {
    throw new Error("Invalid meeting time.")
  }

  // Convert India Standard Time (UTC+05:30) to UTC.
  const meetingDate = new Date(
    `${meetingDateInput}T${meetingTimeInput}:00+05:30`
  )

  if (Number.isNaN(meetingDate.getTime())) {
    throw new Error("Invalid meeting date and time.")
  }

  if (meetingDate <= new Date()) {
    throw new Error("Please select a future meeting date and time.")
  }

  const durationInput = String(
    formData.get("durationMinutes") || ""
  ).trim()

  const meetingType = String(
    formData.get("meetingType") || "demo"
  ).trim()

  const meetingLink = String(
    formData.get("meetingLink") || ""
  ).trim()

  const hostName = String(
    formData.get("hostName") || ""
  ).trim()

  const hostEmail = String(
    formData.get("hostEmail") || ""
  ).trim()

  const notes = String(
    formData.get("notes") || ""
  ).trim()

  // Verify partner membership.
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
  })

  if (!membership) {
    redirect("/login")
  }

  // Verify that the lead belongs to this partner.
  const lead = await prisma.partnerLead.findFirst({
    where: {
      id: leadId,
      partnerId,
    },
    select: {
      id: true,
    },
  })

  if (!lead) {
    notFound()
  }

  // Validate meeting type.
  const allowedTypes = [
    "demo",
    "discovery",
    "follow_up",
  ]

  if (!allowedTypes.includes(meetingType)) {
    throw new Error("Invalid meeting type.")
  }

  // Validate duration.
  const durationMinutes = durationInput
    ? Number(durationInput)
    : null

  if (
    durationMinutes !== null &&
    (!Number.isInteger(durationMinutes) ||
      durationMinutes < 5 ||
      durationMinutes > 480)
  ) {
    throw new Error(
      "Meeting duration must be between 5 and 480 minutes."
    )
  }

  // Validate host email.
  if (
    hostEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hostEmail)
  ) {
    throw new Error("Please enter a valid host email address.")
  }

  // Validate meeting URL.
  if (meetingLink) {
    try {
      const url = new URL(meetingLink)

      if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error()
      }
    } catch {
      throw new Error("Please enter a valid meeting URL.")
    }
  }

  // Save meeting.
  await prisma.partnerMeeting.create({
    data: {
      partnerLeadId: lead.id,
      scheduledByMemberId: membership.id,
      meetingDate,
      durationMinutes,
      meetingLink: meetingLink || null,
      meetingType,
      status: "scheduled",
      hostName: hostName || null,
      hostEmail: hostEmail || null,
      notes: notes || null,
    },
  })

  // Refresh related pages.
  revalidatePath(`/partner/leads/${lead.id}`)
  revalidatePath("/partner/leads")
  revalidatePath("/partner/meetings")
  revalidatePath("/partner/dashboard")

  redirect(`/partner/leads/${lead.id}`)
}

export default async function NewPartnerMeetingPage({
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

  // Verify partner membership.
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

  // Fetch the selected lead.
  const lead = await prisma.partnerLead.findFirst({
    where: {
      id,
      partnerId,
    },
    select: {
      id: true,
      companyName: true,
      contactName: true,
      email: true,
      phone: true,
      country: true,
      city: true,
    },
  })

  if (!lead) {
    notFound()
  }

  const todayIST = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  })

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">

      {/* Header */}
      <div>
        <Link
          href={`/partner/leads/${lead.id}`}
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          ← Back to Lead Details
        </Link>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          Schedule Meeting / Demo
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Schedule the next meeting with your prospect.
        </p>
      </div>

      {/* Lead Information */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
          Selected Prospect
        </p>

        <h2 className="mt-2 text-lg font-bold text-slate-900">
          {lead.companyName}
        </h2>

        <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <span className="text-slate-500">Contact Person</span>
            <p className="mt-1 font-medium text-slate-800">
              {lead.contactName || "—"}
            </p>
          </div>

          <div>
            <span className="text-slate-500">Email</span>
            <p className="mt-1 font-medium text-slate-800">
              {lead.email || "—"}
            </p>
          </div>

          <div>
            <span className="text-slate-500">Phone</span>
            <p className="mt-1 font-medium text-slate-800">
              {lead.phone || "—"}
            </p>
          </div>
        </div>
      </div>

      {/* Meeting Form */}
      <form action={scheduleMeeting}>
        <input
          type="hidden"
          name="leadId"
          value={lead.id}
        />

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

          <div className="border-b border-slate-200 px-6 py-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Meeting Information
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Enter the date, time and meeting details.
            </p>
          </div>

          <div className="space-y-6 p-6">

            {/* Meeting Type and Duration */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Meeting Type *
                </label>

                <select
                  name="meetingType"
                  required
                  defaultValue="demo"
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="demo">Product Demo</option>
                  <option value="discovery">Discovery Meeting</option>
                  <option value="follow_up">Follow-up Meeting</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Meeting Duration
                </label>

                <select
                  name="durationMinutes"
                  defaultValue="30"
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="15">15 Minutes</option>
                  <option value="30">30 Minutes</option>
                  <option value="45">45 Minutes</option>
                  <option value="60">60 Minutes</option>
                  <option value="90">90 Minutes</option>
                  <option value="120">120 Minutes</option>
                </select>
              </div>
            </div>

            {/* Date and Time */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Meeting Date *
                </label>

                <input
                  type="date"
                  name="meetingDate"
                  required
                  min={todayIST}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Meeting Time (India Time) *
                </label>

                <input
                  type="time"
                  name="meetingTimeDisplay"
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Meeting date and time are entered in Indian Standard Time (IST).
            </p>

            {/* Meeting Link */}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Meeting Link
              </label>

              <input
                type="url"
                name="meetingLink"
                placeholder="https://meet.google.com/..."
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />

              <p className="mt-1 text-xs text-slate-400">
                Google Meet, Zoom or Microsoft Teams link.
              </p>
            </div>

            {/* Host */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Meeting Host
                </label>

                <input
                  type="text"
                  name="hostName"
                  defaultValue="Sharad Kumar"
                  placeholder="Host name"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Host Email
                </label>

                <input
                  type="email"
                  name="hostEmail"
                  placeholder="host@example.com"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Meeting Notes / Agenda
              </label>

              <textarea
                name="notes"
                rows={5}
                placeholder="Enter discussion points, demo requirements, prospect expectations or other meeting notes..."
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

          </div>

          {/* Footer */}
          <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row">
            <Link
              href={`/partner/leads/${lead.id}`}
              className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </Link>

            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Schedule Meeting
            </button>
          </div>

        </div>
      </form>

      <div className="text-center text-xs text-slate-400">
        KoniqTech Partner Portal
      </div>

    </div>
  )
}
