


import Link from "next/link"
import { redirect, notFound } from "next/navigation"
import { revalidatePath } from "next/cache"

import { ArrowLeft, Save } from "lucide-react"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

async function updatePartner(
  id: string,
  formData: FormData
) {
  "use server"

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

  const existingPartner = await prisma.salesPartner.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      agreements: {
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
      },
    },
  })

  if (!existingPartner) {
    notFound()
  }

  const name = String(formData.get("name") ?? "").trim()
  const legalName = String(formData.get("legalName") ?? "").trim()
  const partnerType = String(formData.get("partnerType") ?? "")
  const country = String(formData.get("country") ?? "").trim()
  const city = String(formData.get("city") ?? "").trim()
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  const phone = String(formData.get("phone") ?? "").trim()
  const website = String(formData.get("website") ?? "").trim()
  const status = String(formData.get("status") ?? "")
  const responsibilities = String(
    formData.get("responsibilities") ?? ""
  ).trim()

  const agreementName = String(
    formData.get("agreementName") ?? ""
  ).trim()

  const compensationType = String(
    formData.get("compensationType") ?? ""
  )

  const currency = String(formData.get("currency") ?? "")
  const commissionBasis = String(
    formData.get("commissionBasis") ?? ""
  )

  const paymentCondition = String(
    formData.get("paymentCondition") ?? ""
  )

  const effectiveFromValue = String(
    formData.get("effectiveFrom") ?? ""
  )

  const effectiveToValue = String(
    formData.get("effectiveTo") ?? ""
  )

  const commissionDurationValue = String(
    formData.get("commissionDuration") ?? ""
  )

  const leadGenerationPercentValue = String(
    formData.get("leadGenerationPercent") ?? ""
  )

  const meetingBookingPercentValue = String(
    formData.get("meetingBookingPercent") ?? ""
  )

  const closingPercentValue = String(
    formData.get("closingPercent") ?? ""
  )

  const recurringPercentValue = String(
    formData.get("recurringPercent") ?? ""
  )

  const fixedAmountValue = String(
    formData.get("fixedAmount") ?? ""
  )

  if (!name) {
    throw new Error("Partner name is required.")
  }

  if (!["individual", "agency", "company"].includes(partnerType)) {
    throw new Error("Invalid partner type.")
  }

  if (!["active", "pending", "suspended", "terminated"].includes(status)) {
    throw new Error("Invalid partner status.")
  }

  if (!agreementName) {
    throw new Error("Agreement name is required.")
  }

  if (!["commission_only", "fixed", "hybrid"].includes(compensationType)) {
    throw new Error("Invalid compensation type.")
  }

  if (!["USD", "INR", "AED", "EUR", "GBP", "SAR", "XOF"].includes(currency)) {
    throw new Error("Invalid currency.")
  }

  if (!["first_payment", "every_payment", "first_n_payments"].includes(commissionBasis)) {
    throw new Error("Invalid commission basis.")
  }

  if (!["payment_received", "first_month_paid"].includes(paymentCondition)) {
    throw new Error("Invalid payment condition.")
  }

  const effectiveFrom = new Date(`${effectiveFromValue}T00:00:00.000Z`)

  if (
    !effectiveFromValue ||
    Number.isNaN(effectiveFrom.getTime())
  ) {
    throw new Error("Enter a valid agreement start date.")
  }

  const effectiveTo = effectiveToValue
    ? new Date(`${effectiveToValue}T00:00:00.000Z`)
    : null

  if (effectiveTo && Number.isNaN(effectiveTo.getTime())) {
    throw new Error("Enter a valid agreement end date.")
  }

  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw new Error("Agreement end date cannot be before the start date.")
  }

  function optionalNumber(value: string, field: string) {
    if (!value.trim()) return null

    const number = Number(value)

    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`${field} must be a valid non-negative number.`)
    }

    return number
  }

  function optionalPercent(value: string, field: string) {
    const number = optionalNumber(value, field)

    if (number !== null && number > 100) {
      throw new Error(`${field} cannot exceed 100%.`)
    }

    return number
  }

  const leadGenerationPercent = optionalPercent(
    leadGenerationPercentValue,
    "Lead generation commission"
  )

  const meetingBookingPercent = optionalPercent(
    meetingBookingPercentValue,
    "Meeting booking commission"
  )

  const closingPercent = optionalPercent(
    closingPercentValue,
    "Closing commission"
  )

  const recurringPercent = optionalPercent(
    recurringPercentValue,
    "Recurring commission"
  )

  const fixedAmount = optionalNumber(
    fixedAmountValue,
    "Fixed amount"
  )

  const commissionDuration = commissionDurationValue
    ? Number(commissionDurationValue)
    : null

  if (
    commissionDuration !== null &&
    (!Number.isInteger(commissionDuration) || commissionDuration < 1)
  ) {
    throw new Error("Commission duration must be a positive whole number.")
  }

  if (
    commissionBasis === "first_n_payments" &&
    commissionDuration === null
  ) {
    throw new Error("Enter the number of eligible payments.")
  }

  if (
    compensationType === "commission_only" &&
    leadGenerationPercent === null &&
    meetingBookingPercent === null &&
    closingPercent === null &&
    recurringPercent === null
  ) {
    throw new Error("Enter at least one commission percentage.")
  }

  if (
    compensationType === "fixed" &&
    fixedAmount === null
  ) {
    throw new Error("Enter the fixed compensation amount.")
  }

  if (
    compensationType === "hybrid" &&
    fixedAmount === null &&
    leadGenerationPercent === null &&
    meetingBookingPercent === null &&
    closingPercent === null &&
    recurringPercent === null
  ) {
    throw new Error("Enter a fixed amount or commission percentage.")
  }

  const latestAgreement = existingPartner.agreements[0]

  await prisma.$transaction(async (tx) => {
    await tx.salesPartner.update({
      where: {
        id: existingPartner.id,
      },
      data: {
        name,
        legalName: legalName || null,
        partnerType,
        country: country || null,
        city: city || null,
        email: email || null,
        phone: phone || null,
        website: website || null,
        status,
        notes: responsibilities || null,
      },
    })

    const agreementData = {
      agreementName,
      compensationType,

      leadGenerationPercent,
      meetingBookingPercent,
      closingPercent,
      recurringPercent,

      fixedAmount,
      currency,
      commissionBasis,
      commissionDuration,
      paymentCondition,

      effectiveFrom,
      effectiveTo,

      // Edited agreements require review before activation.
      status: "draft",
    }

    if (latestAgreement?.status === "draft") {
      await tx.partnerAgreement.update({
        where: {
          id: latestAgreement.id,
        },
        data: agreementData,
      })
    } else {
      await tx.partnerAgreement.create({
        data: {
          partnerId: existingPartner.id,
          ...agreementData,
        },
      })
    }
  })

  revalidatePath("/admin/partners")
  revalidatePath("/admin/partners/list")
  revalidatePath(`/admin/partners/${id}`)
  revalidatePath(`/admin/partners/${id}/edit`)

  redirect(`/admin/partners/${id}`)
}

export default async function EditPartnerPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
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
      agreements: {
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
      },
    },
  })

  if (!partner) {
    notFound()
  }

  const agreement = partner.agreements[0]

  const formatDateInput = (date?: Date | null) => {
    if (!date) return ""

    return new Date(date).toISOString().slice(0, 10)
  }

  const action = updatePartner.bind(null, partner.id)

  return (
    <div className="mx-auto max-w-5xl space-y-6">

      {/* HEADER */}
      <div>
        <Link
          href={`/admin/partners/${partner.id}`}
          className="mb-3 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-blue-600"
        >
          <ArrowLeft size={15} />
          Back to Partner Profile
        </Link>

        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Edit Partner
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Update partner information, status and compensation agreement.
        </p>
      </div>

      <form action={action} className="space-y-6">

        {/* PARTNER INFORMATION */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

          <div className="border-b border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">
              Partner Information
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Update the partner's business and contact details.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">

            <Field label="Partner / Company Name" required>
              <input
                name="name"
                required
                defaultValue={partner.name}
                className={inputClass}
              />
            </Field>

            <Field label="Legal Business Name">
              <input
                name="legalName"
                defaultValue={partner.legalName || ""}
                className={inputClass}
              />
            </Field>

            <Field label="Partner Type" required>
              <select
                name="partnerType"
                defaultValue={partner.partnerType}
                className={inputClass}
              >
                <option value="individual">Individual Salesperson</option>
                <option value="agency">Sales / Marketing Agency</option>
                <option value="company">Business / Company Partner</option>
              </select>
            </Field>

            <Field label="Partner Status" required>
              <select
                name="status"
                defaultValue={partner.status}
                className={inputClass}
              >
                <option value="pending">Pending Approval</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="terminated">Terminated</option>
              </select>
            </Field>

            <Field label="Email Address">
              <input
                name="email"
                type="email"
                defaultValue={partner.email || ""}
                className={inputClass}
              />
            </Field>

            <Field label="Phone Number">
              <input
                name="phone"
                type="tel"
                defaultValue={partner.phone || ""}
                className={inputClass}
              />
            </Field>

            <Field label="Country">
              <input
                name="country"
                defaultValue={partner.country || ""}
                className={inputClass}
              />
            </Field>

            <Field label="City">
              <input
                name="city"
                defaultValue={partner.city || ""}
                className={inputClass}
              />
            </Field>

            <div className="md:col-span-2">
              <Field label="Website">
                <input
                  name="website"
                  type="url"
                  defaultValue={partner.website || ""}
                  placeholder="https://example.com"
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="md:col-span-2">
              <Field label="Responsibilities & Notes">
                <textarea
                  name="responsibilities"
                  rows={4}
                  defaultValue={partner.notes || ""}
                  className={inputClass}
                />
              </Field>
            </div>

          </div>
        </section>

        {/* AGREEMENT */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">

          <div className="border-b border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">
              Commission & Compensation Agreement
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {agreement?.status === "draft"
                ? "Update the current draft agreement."
                : agreement
                ? "The latest agreement is preserved. Saving changes will create a new draft agreement."
                : "Create the first draft agreement for this partner."}
            </p>

            {agreement && (
              <div className="mt-3 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize text-slate-600">
                Current agreement: {agreement.status}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">

            <Field label="Agreement Name" required>
              <input
                name="agreementName"
                required
                defaultValue={
                  agreement?.agreementName ||
                  "Standard Partner Agreement"
                }
                className={inputClass}
              />
            </Field>

            <Field label="Compensation Type" required>
              <select
                name="compensationType"
                defaultValue={
                  agreement?.compensationType || "commission_only"
                }
                className={inputClass}
              >
                <option value="commission_only">Commission Only</option>
                <option value="fixed">Fixed Compensation</option>
                <option value="hybrid">Fixed + Commission</option>
              </select>
            </Field>

            <Field label="Currency" required>
              <select
                name="currency"
                defaultValue={agreement?.currency || "USD"}
                className={inputClass}
              >
                <option value="USD">USD - US Dollar</option>
                <option value="INR">INR - Indian Rupee</option>
                <option value="AED">AED - UAE Dirham</option>
                <option value="EUR">EUR - Euro</option>
                <option value="GBP">GBP - British Pound</option>
                <option value="SAR">SAR - Saudi Riyal</option>
                <option value="XOF">XOF - West African CFA Franc</option>
              </select>
            </Field>

            <Field label="Fixed Amount">
              <input
                name="fixedAmount"
                type="number"
                min="0"
                step="0.01"
                defaultValue={
                  agreement?.fixedAmount !== null &&
                  agreement?.fixedAmount !== undefined
                    ? Number(agreement.fixedAmount)
                    : ""
                }
                className={inputClass}
              />
            </Field>

            <div className="md:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Commission Rates
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                Enter percentages only where applicable.
              </p>
            </div>

            <Field label="Lead Generation (%)">
              <input
                name="leadGenerationPercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={
                  agreement?.leadGenerationPercent !== null &&
                  agreement?.leadGenerationPercent !== undefined
                    ? Number(agreement.leadGenerationPercent)
                    : ""
                }
                className={inputClass}
              />
            </Field>

            <Field label="Meeting Booking (%)">
              <input
                name="meetingBookingPercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={
                  agreement?.meetingBookingPercent !== null &&
                  agreement?.meetingBookingPercent !== undefined
                    ? Number(agreement.meetingBookingPercent)
                    : ""
                }
                className={inputClass}
              />
            </Field>

            <Field label="Closing Commission (%)">
              <input
                name="closingPercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={
                  agreement?.closingPercent !== null &&
                  agreement?.closingPercent !== undefined
                    ? Number(agreement.closingPercent)
                    : ""
                }
                className={inputClass}
              />
            </Field>

            <Field label="Recurring Commission (%)">
              <input
                name="recurringPercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={
                  agreement?.recurringPercent !== null &&
                  agreement?.recurringPercent !== undefined
                    ? Number(agreement.recurringPercent)
                    : ""
                }
                className={inputClass}
              />
            </Field>

            <Field label="Commission Basis">
              <select
                name="commissionBasis"
                defaultValue={
                  agreement?.commissionBasis || "first_payment"
                }
                className={inputClass}
              >
                <option value="first_payment">First Payment Only</option>
                <option value="every_payment">Every Eligible Payment</option>
                <option value="first_n_payments">First N Payments</option>
              </select>
            </Field>

            <Field label="Commission Duration (Payments)">
              <input
                name="commissionDuration"
                type="number"
                min="1"
                step="1"
                defaultValue={agreement?.commissionDuration ?? ""}
                className={inputClass}
              />
            </Field>

            <Field label="Payment Condition">
              <select
                name="paymentCondition"
                defaultValue={
                  agreement?.paymentCondition || "payment_received"
                }
                className={inputClass}
              >
                <option value="payment_received">
                  After Customer Payment Received
                </option>
                <option value="first_month_paid">
                  After First Month Payment
                </option>
              </select>
            </Field>

            <div className="hidden md:block" />

            <Field label="Agreement Start Date" required>
              <input
                name="effectiveFrom"
                type="date"
                required
                defaultValue={formatDateInput(agreement?.effectiveFrom)}
                className={inputClass}
              />
            </Field>

            <Field label="Agreement End Date">
              <input
                name="effectiveTo"
                type="date"
                defaultValue={formatDateInput(agreement?.effectiveTo)}
                className={inputClass}
              />

              <p className="mt-1 text-xs text-slate-500">
                Leave blank if there is no fixed end date.
              </p>
            </Field>

          </div>
        </section>

        {/* FOOTER */}
        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">

          <Link
            href={`/admin/partners/${partner.id}`}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Save size={16} />
            Save Changes
          </button>

        </div>

      </form>
    </div>
  )
}

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

function Field({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      {children}
    </div>
  )
}

