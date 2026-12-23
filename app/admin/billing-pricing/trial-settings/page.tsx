
import Link from "next/link"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

export const dynamic = "force-dynamic"

const SETTINGS_ID = "global"

export default async function TrialSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>
}) {
  const session = await auth()

  if (!session?.user) redirect("/login")

  const role = String(
    (session.user as { role?: unknown }).role ?? ""
  ).trim().toLowerCase()

  if (role !== "super_admin") redirect("/admin/dashboard")

  const query = await searchParams

  const settings = await prisma.trialSettings.findUnique({
    where: { id: SETTINGS_ID },
  })

  const enabled = settings?.enabled ?? true
  const durationDays = settings?.durationDays ?? 14

  async function saveTrialSettings(formData: FormData) {
    "use server"

    const currentSession = await auth()

    const currentRole = String(
      (currentSession?.user as { role?: unknown })?.role ?? ""
    ).trim().toLowerCase()

    if (!currentSession?.user || currentRole !== "super_admin") {
      redirect("/login")
    }

    const enabled = formData.get("enabled") === "on"
    const durationDays = Number(formData.get("durationDays"))

    if (
      !Number.isInteger(durationDays) ||
      durationDays < 1 ||
      durationDays > 365
    ) {
      redirect(
        "/admin/billing-pricing/trial-settings?error=invalid_duration"
      )
    }

    await prisma.trialSettings.upsert({
      where: { id: SETTINGS_ID },
      create: {
        id: SETTINGS_ID,
        enabled,
        durationDays,
      },
      update: {
        enabled,
        durationDays,
      },
    })

    revalidatePath("/admin/billing-pricing/trial-settings")
    revalidatePath("/admin/billing-pricing")

    redirect(
      "/admin/billing-pricing/trial-settings?success=saved"
    )
  }

  return (
    <div className="space-y-7 p-4 sm:p-6 lg:p-8">

      <div>
        <div className="mb-2 text-sm text-slate-500">
          <Link
            href="/admin/billing-pricing"
            className="hover:text-orange-600"
          >
            Subscription &amp; Billing
          </Link>
          <span className="mx-2">/</span>
          Trial Settings
        </div>

        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">
          Free Trial Settings
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Configure the default free trial for all subscription plans.
        </p>
      </div>

      {query.success === "saved" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-700">
          Trial settings saved successfully.
        </div>
      )}

      {query.error === "invalid_duration" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Enter a valid trial duration between 1 and 365 days.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Trial status</p>
          <p className={`mt-3 text-2xl font-bold ${
            enabled ? "text-emerald-600" : "text-slate-500"
          }`}>
            {enabled ? "Enabled" : "Disabled"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Global registration setting
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Default duration</p>
          <p className="mt-3 text-2xl font-bold text-slate-950">
            {durationDays} days
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Same duration for every plan
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Applicable plans</p>
          <p className="mt-3 text-2xl font-bold text-slate-950">
            All plans
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Starter, Professional and Enterprise
          </p>
        </div>

      </div>

      <form
        action={saveTrialSettings}
        className="rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="border-b border-slate-100 p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-950">
            General Configuration
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Changes apply to new registrations after saving.
          </p>
        </div>

        <div className="space-y-6 p-5 sm:p-6">

          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={enabled}
              className="mt-1 h-5 w-5 rounded border-slate-300 accent-orange-600"
            />

            <span>
              <span className="block text-sm font-semibold text-slate-900">
                Enable free trials
              </span>
              <span className="mt-1 block text-sm text-slate-500">
                Allow new customers to start a free trial during registration.
              </span>
            </span>
          </label>

          <div className="max-w-md">
            <label
              htmlFor="durationDays"
              className="block text-sm font-semibold text-slate-900"
            >
              Default trial duration
            </label>

            <div className="mt-2 flex items-center gap-3">
              <input
                id="durationDays"
                name="durationDays"
                type="number"
                min="1"
                max="365"
                required
                defaultValue={durationDays}
                className="h-12 w-36 rounded-xl border border-slate-300 px-4 text-sm font-semibold outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />

              <span className="text-sm text-slate-500">
                Days
              </span>
            </div>

            <p className="mt-2 text-xs text-slate-500">
              Choose a duration between 1 and 365 days.
            </p>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
            <strong>Important:</strong> This is the global default for all
            subscription plans. Existing customer trial dates will not
            automatically change when you update this setting.
          </div>

        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 p-5 sm:px-6">
          <Link
            href="/admin/billing-pricing"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-orange-600 px-6 text-sm font-semibold text-white hover:bg-orange-700"
          >
            Save Trial Settings
          </button>
        </div>
      </form>

    </div>
  )
}
