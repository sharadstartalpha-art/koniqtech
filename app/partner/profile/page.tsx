
import Link from "next/link"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import {
  User,
  Building2,
  ShieldCheck,
  CalendarDays,
  Mail,
  Phone,
  Globe,
  MapPin,
  ArrowLeft,
  Save,
} from "lucide-react"

export const dynamic = "force-dynamic"

async function updatePartnerProfile(formData: FormData) {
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

  const name = String(formData.get("name") || "").trim()
  const phone = String(formData.get("phone") || "").trim()

  const businessName = String(
    formData.get("businessName") || ""
  ).trim()

  const legalName = String(
    formData.get("legalName") || ""
  ).trim()

  const country = String(
    formData.get("country") || ""
  ).trim()

  const city = String(
    formData.get("city") || ""
  ).trim()

  const website = String(
    formData.get("website") || ""
  ).trim()

  const businessPhone = String(
    formData.get("businessPhone") || ""
  ).trim()

  if (!name) {
    throw new Error("Name is required.")
  }

  if (!businessName) {
    throw new Error("Business name is required.")
  }

  if (website) {
    try {
      const url = new URL(
        website.startsWith("http")
          ? website
          : `https://${website}`
      )

      if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error()
      }
    } catch {
      throw new Error("Please enter a valid website URL.")
    }
  }

  await prisma.$transaction([
    prisma.partnerAccount.update({
      where: {
        id: partnerAccountId,
      },
      data: {
        name,
        phone: phone || null,
      },
    }),

    prisma.salesPartner.update({
      where: {
        id: partnerId,
      },
      data: {
        name: businessName,
        legalName: legalName || null,
        country: country || null,
        city: city || null,
        website: website || null,
        phone: businessPhone || null,
      },
    }),
  ])

  revalidatePath("/partner/profile")
  revalidatePath("/partner/team")
  revalidatePath("/partner/dashboard")

  redirect("/partner/profile?updated=1")
}

function formatDate(date: Date | null | undefined) {
  if (!date) return "Not available"

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)
}

export default async function PartnerProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string }>
}) {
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
      partner: true,
      partnerAccount: true,
    },
  })

  if (!membership?.partnerAccount || !membership.partner) {
    redirect("/login")
  }

  const account = membership.partnerAccount
  const partner = membership.partner

  const params = await searchParams
  const updated = params.updated === "1"

  const memberRole = membership.memberRole
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())

  return (
    <div className="space-y-6 p-4 md:p-6">

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/partner/dashboard"
            className="mb-3 inline-flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800"
          >
            <ArrowLeft size={16} />
            Back to Dashboard
          </Link>

          <h1 className="text-2xl font-bold text-gray-900">
            My Profile
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Manage your personal and partner business information.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border bg-white px-4 py-3">
          <ShieldCheck className="text-green-600" size={20} />
          <div>
            <p className="text-xs text-gray-500">Account Status</p>
            <p className="text-sm font-semibold capitalize text-green-700">
              {account.status}
            </p>
          </div>
        </div>
      </div>

      {updated && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          Your profile has been updated successfully.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">

        <div className="space-y-6 lg:col-span-2">

          <form action={updatePartnerProfile} className="space-y-6">

            {/* Personal Information */}

            <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
              <div className="flex items-center gap-3 border-b px-5 py-4">
                <div className="rounded-lg bg-blue-50 p-2">
                  <User className="text-blue-600" size={20} />
                </div>

                <div>
                  <h2 className="font-semibold text-gray-900">
                    Personal Information
                  </h2>
                  <p className="text-sm text-gray-500">
                    Your account contact details.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Full Name *
                  </label>
                  <input
                    name="name"
                    required
                    defaultValue={account.name || ""}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Email Address
                  </label>
                  <input
                    value={account.email}
                    readOnly
                    className="w-full cursor-not-allowed rounded-lg border bg-gray-50 px-3 py-2.5 text-sm text-gray-500"
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    Contact Super Admin to change your email.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Personal Phone
                  </label>
                  <input
                    name="phone"
                    defaultValue={account.phone || ""}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

              </div>
            </section>

            {/* Business Information */}

            <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
              <div className="flex items-center gap-3 border-b px-5 py-4">
                <div className="rounded-lg bg-purple-50 p-2">
                  <Building2 className="text-purple-600" size={20} />
                </div>

                <div>
                  <h2 className="font-semibold text-gray-900">
                    Business Information
                  </h2>
                  <p className="text-sm text-gray-500">
                    Your registered partner business details.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Business Name *
                  </label>
                  <input
                    name="businessName"
                    required
                    defaultValue={partner.name}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Legal Business Name
                  </label>
                  <input
                    name="legalName"
                    defaultValue={partner.legalName || ""}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Country
                  </label>
                  <input
                    name="country"
                    defaultValue={partner.country || ""}
                    placeholder="Country"
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    City
                  </label>
                  <input
                    name="city"
                    defaultValue={partner.city || ""}
                    placeholder="City"
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Business Phone
                  </label>
                  <input
                    name="businessPhone"
                    defaultValue={partner.phone || ""}
                    placeholder="Business contact number"
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Website
                  </label>
                  <input
                    name="website"
                    defaultValue={partner.website || ""}
                    placeholder="https://example.com"
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-3">
              <Link
                href="/partner/dashboard"
                className="rounded-lg border px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </Link>

              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Save size={17} />
                Save Changes
              </button>
            </div>

          </form>
        </div>

        {/* Account Summary */}

        <div className="space-y-6">

          <section className="rounded-xl border bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <div className="rounded-lg bg-blue-50 p-2">
                <ShieldCheck className="text-blue-600" size={21} />
              </div>
              <h2 className="font-semibold text-gray-900">
                Account Information
              </h2>
            </div>

            <div className="space-y-4">

              <div>
                <p className="text-xs text-gray-500">Partner Type</p>
                <p className="mt-1 text-sm font-medium capitalize text-gray-900">
                  {partner.partnerType || "Not specified"}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Your Role</p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {memberRole}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Account Created</p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {formatDate(account.createdAt)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Last Login</p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {formatDate(account.lastLogin)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Partner Since</p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {formatDate(membership.createdAt)}
                </p>
              </div>

            </div>
          </section>

          <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
            <h2 className="font-semibold text-blue-900">
              Need Account Support?
            </h2>

            <p className="mt-2 text-sm leading-6 text-blue-800">
              For email changes, account verification, partner status,
              team access or agreement updates, please contact your
              KoniqTech Super Admin.
            </p>
          </section>

        </div>
      </div>

    </div>
  )
}
