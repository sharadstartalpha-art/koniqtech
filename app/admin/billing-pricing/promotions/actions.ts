"use server"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { BillingPromotionDiscountType, BillingCycle, SubscriptionPlan } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

async function requireSuperAdmin() {
  const session = await auth()
  const role = (session?.user as any)?.role

  if (!session?.user || role !== "super_admin") {
    redirect("/login")
  }
}

function optionalNumber(value: FormDataEntryValue | null) {
  if (value === null || String(value).trim() === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN
}

function parseDate(value: FormDataEntryValue | null) {
  if (!value || !String(value).trim()) return null
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? undefined : date
}

export async function createBillingPromotion(formData: FormData) {
  await requireSuperAdmin()

  const name = String(formData.get("name") ?? "").trim()
  const code = String(formData.get("code") ?? "").trim().toUpperCase()
  const description = String(formData.get("description") ?? "").trim()
  const discountType = String(formData.get("discountType") ?? "")
  const discountValue = Number(formData.get("discountValue"))
  const minimumAmount = optionalNumber(formData.get("minimumAmount"))
  const maximumDiscount = optionalNumber(formData.get("maximumDiscount"))
  const currency = String(formData.get("currency") ?? "").trim().toUpperCase()
  const startsAt = parseDate(formData.get("startsAt"))
  const expiresAt = parseDate(formData.get("expiresAt"))
  const maxRedemptionsRaw = String(formData.get("maxRedemptions") ?? "").trim()
  const perCustomerLimit = Number(formData.get("perCustomerLimit") ?? 1)
  const countryCodes = formData.getAll("countryCodes").map(String).map(v => v.toUpperCase())
  const eligiblePlans = formData.getAll("eligiblePlans").map(String)
  const eligibleBillingCycles = formData.getAll("eligibleBillingCycles").map(String)
  const active = formData.get("active") === "on"

  if (!name || name.length > 120) redirect("/admin/billing-pricing/promotions/new?error=invalid_name")
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) redirect("/admin/billing-pricing/promotions/new?error=invalid_code")
  if (!Object.values(BillingPromotionDiscountType).includes(discountType as BillingPromotionDiscountType)) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_discount_type")
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_discount_value")
  }
  if (discountType === "percentage" && discountValue > 100) {
    redirect("/admin/billing-pricing/promotions/new?error=percentage_over_100")
  }
  if (Number.isNaN(minimumAmount) || Number.isNaN(maximumDiscount)) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_amount")
  }
  if (discountType === "fixed_amount" && (!currency || !/^[A-Z]{3}$/.test(currency))) {
    redirect("/admin/billing-pricing/promotions/new?error=fixed_currency_required")
  }
  if (!startsAt) redirect("/admin/billing-pricing/promotions/new?error=invalid_start")
  if (expiresAt === undefined || (expiresAt && expiresAt <= startsAt)) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_expiry")
  }
  if (maxRedemptionsRaw && (!Number.isInteger(Number(maxRedemptionsRaw)) || Number(maxRedemptionsRaw) < 1)) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_total_limit")
  }
  if (!Number.isInteger(perCustomerLimit) || perCustomerLimit < 1) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_customer_limit")
  }

  const validPlans = Object.values(SubscriptionPlan) as string[]
  const validCycles = Object.values(BillingCycle) as string[]
  if (eligiblePlans.some(v => !validPlans.includes(v)) || eligibleBillingCycles.some(v => !validCycles.includes(v))) {
    redirect("/admin/billing-pricing/promotions/new?error=invalid_eligibility")
  }

  if (countryCodes.length) {
    const countries = await prisma.countryPricing.findMany({
      where: { countryCode: { in: countryCodes }, active: true },
      select: { countryCode: true },
    })
    if (countries.length !== new Set(countryCodes).size) {
      redirect("/admin/billing-pricing/promotions/new?error=invalid_country")
    }
  }

  try {
    await prisma.billingPromotion.create({
      data: {
        name,
        code,
        description: description || null,
        discountType: discountType as BillingPromotionDiscountType,
        discountValue,
        minimumAmount,
        maximumDiscount,
        currency: currency || null,
        countryCodes: [...new Set(countryCodes)],
        eligiblePlans: eligiblePlans as SubscriptionPlan[],
        eligibleBillingCycles: eligibleBillingCycles as BillingCycle[],
        startsAt,
        expiresAt,
        maxRedemptions: maxRedemptionsRaw ? Number(maxRedemptionsRaw) : null,
        perCustomerLimit,
        active,
      },
    })
  } catch (error: any) {
    if (error?.code === "P2002") {
      redirect("/admin/billing-pricing/promotions/new?error=duplicate_code")
    }
    throw error
  }

  revalidatePath("/admin/billing-pricing/promotions")
  redirect("/admin/billing-pricing/promotions?success=created")
}
