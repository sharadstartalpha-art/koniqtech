
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect, notFound } from "next/navigation"
import { revalidatePath } from "next/cache"

export const dynamic = "force-dynamic"

async function addLeadActivity(formData: FormData) {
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

  const leadId = String(formData.get("leadId") || "")
  const activityType = String(formData.get("activityType") || "note")
  const subject = String(formData.get("subject") || "").trim()
  const description = String(formData.get("description") || "").trim()
  const activityDateInput = String(formData.get("activityDate") || "")
  const nextFollowUpDate = String(formData.get("nextFollowUpDate") || "")
  const nextFollowUpTime = String(formData.get("nextFollowUpTime") || "")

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

  const allowedTypes = [
    "call",
    "email",
    "whatsapp",
    "meeting",
    "follow_up",
    "note",
  ]

  if (!allowedTypes.includes(activityType)) {
    throw new Error("Invalid activity type.")
  }

  if (!description) {
    throw new Error("Please enter conversation details.")
  }

  // Interpret entered dates and times as India Standard Time.
  const activityDate = activityDateInput
    ? new Date(`${activityDateInput}:00+05:30`)
    : new Date()

  if (Number.isNaN(activityDate.getTime())) {
    throw new Error("Invalid activity date.")
  }

  let nextFollowUpAt: Date | null = null

  if (nextFollowUpDate || nextFollowUpTime) {
    if (!nextFollowUpDate || !nextFollowUpTime) {
      throw new Error("Please enter both the next follow-up date and time.")
    }

    nextFollowUpAt = new Date(
      `${nextFollowUpDate}T${nextFollowUpTime}:00+05:30`
    )

    if (Number.isNaN(nextFollowUpAt.getTime())) {
      throw new Error("Invalid next follow-up date and time.")
    }
  }

  await prisma.partnerLeadActivity.create({
    data: {
      partnerLeadId: lead.id,
      createdByMemberId: membership.id,
      activityType,
      subject: subject || null,
      description,
      activityDate,
      nextFollowUpAt,
    },
  })

  revalidatePath(`/partner/leads/${lead.id}`)
  revalidatePath("/partner/leads")
  revalidatePath("/partner/dashboard")

  redirect(`/partner/leads/${lead.id}`)
}

export default async function NewLeadActivityPage({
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
  })

  if (!membership) {
    redirect("/login")
  }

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
    },
  })

  if (!lead) {
    notFound()
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">

      <div>
        <Link
          href={`/partner/leads/${lead.id}`}
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          ← Back to Lead Details
        </Link>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          Add Conversation / Activity
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Record your interaction and plan the next follow-up.
        </p>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
          Selected Prospect
        </p>

        <h2 className="mt-2 text-lg font-bold text-slate-900">
          {lead.companyName}
        </h2>

        <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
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

      <form action={addLeadActivity}>
        <input type="hidden" name="leadId" value={lead.id} />

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

          <div className="border-b border-slate-200 px-6 py-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Activity Information
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Record what happened during your interaction.
            </p>
          </div>

          <div className="space-y-6 p-6">

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Activity Type *
                </label>

                <select
                  name="activityType"
                  required
                  defaultValue="call"
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="call">Phone Call</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="meeting">Meeting</option>
                  <option value="follow_up">Follow-up</option>
                  <option value="note">General Note</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Conversation Date & Time (India Time)
                </label>

                <input
                  type="datetime-local"
                  name="activityDate"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Leave blank to use the current date and time.
                </p>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Subject
              </label>

              <input
                type="text"
                name="subject"
                placeholder="Example: Discussed KoniqTech product demo"
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Conversation Details *
              </label>

              <textarea
                name="description"
                required
                rows={6}
                placeholder="What did the prospect say? What requirements did they discuss? Any objections, pricing discussions or decisions?"
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">
              <h3 className="font-semibold text-slate-900">
                Next Follow-up Schedule
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Plan your next call, email, follow-up or demo reminder.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Next Follow-up Date
                  </label>

                  <input
                    type="date"
                    name="nextFollowUpDate"
                    min={new Date().toLocaleDateString("en-CA", {
                      timeZone: "Asia/Kolkata",
                    })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Next Follow-up Time (India Time)
                  </label>

                  <input
                    type="time"
                    name="nextFollowUpTime"
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            </div>

          </div>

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
              Save Activity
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
