"use server"

import { BillingCycle, Prisma, SubscriptionPlan } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"

const PAGE = "/admin/billing-pricing/plans"

async function requireSuperAdmin() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = String((session.user as { role?: unknown }).role ?? "")
    .trim()
    .toLowerCase()
  if (role !== "super_admin") redirect("/admin/dashboard")
}

function readText(data: FormData, key: string) {
  return String(data.get(key) ?? "").trim()
}

export async function saveCountryPlanPriceAction(formData: FormData) {
  await requireSuperAdmin()

  const countryPricingId = readText(formData, "countryPricingId")
  const planValue = readText(formData, "plan")
  const cycleValue = readText(formData, "billingCycle")
  const priceValue = readText(formData, "price")

  if (!countryPricingId || !Object.values(SubscriptionPlan).includes(planValue as SubscriptionPlan)) {
    redirect(`${PAGE}?error=invalid-input`)
  }
  if (!Object.values(BillingCycle).includes(cycleValue as BillingCycle)) {
    redirect(`${PAGE}?error=invalid-cycle`)
  }

  const amount = Number(priceValue)
  if (!Number.isFinite(amount) || amount < 0 || !/^\d+(\.\d{1,2})?$/.test(priceValue)) {
    redirect(`${PAGE}?error=invalid-price&country=${encodeURIComponent(countryPricingId)}`)
  }

  const country = await prisma.countryPricing.findUnique({
    where: { id: countryPricingId },
    select: { id: true, currency: true, active: true },
  })
  if (!country) redirect(`${PAGE}?error=country-not-found`)

  await prisma.countryPlanPrice.upsert({
    where: {
      countryPricingId_plan_billingCycle: {
        countryPricingId,
        plan: planValue as SubscriptionPlan,
        billingCycle: cycleValue as BillingCycle,
      },
    },
    create: {
      countryPricingId,
      plan: planValue as SubscriptionPlan,
      billingCycle: cycleValue as BillingCycle,
      price: new Prisma.Decimal(amount),
      currency: country.currency,
      active: true,
    },
    update: {
      price: new Prisma.Decimal(amount),
      currency: country.currency,
      active: true,
    },
  })

  revalidatePath(PAGE)
  revalidatePath("/admin/billing-pricing/countries")
  redirect(`${PAGE}?country=${encodeURIComponent(countryPricingId)}&success=saved`)
}

export async function updateCountryPlanPriceAction(formData: FormData) {
  await requireSuperAdmin()

  const id = readText(formData, "id")
  const countryPricingId = readText(formData, "countryPricingId")
  const priceValue = readText(formData, "price")
  const active = readText(formData, "active") === "on"
  const amount = Number(priceValue)

  if (!id || !countryPricingId || !Number.isFinite(amount) || amount < 0 || !/^\d+(\.\d{1,2})?$/.test(priceValue)) {
    redirect(`${PAGE}?error=invalid-update&country=${encodeURIComponent(countryPricingId)}`)
  }

  const country = await prisma.countryPricing.findUnique({
    where: { id: countryPricingId },
    select: { currency: true },
  })
  if (!country) redirect(`${PAGE}?error=country-not-found`)

  await prisma.countryPlanPrice.update({
    where: { id },
    data: {
      price: new Prisma.Decimal(amount),
      currency: country.currency,
      active,
    },
  })

  revalidatePath(PAGE)
  revalidatePath("/admin/billing-pricing/countries")
  redirect(`${PAGE}?country=${encodeURIComponent(countryPricingId)}&success=updated`)
}
