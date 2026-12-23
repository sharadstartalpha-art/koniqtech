
"use server"

import { auth } from "@/auth"
import prisma from "@/shared/lib/prisma"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"

async function getActivePartner() {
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
      partnerId: true,
    },
  })

  if (!membership) {
    redirect("/login")
  }

  return {
    partnerId,
    membershipId: membership.id,
  }
}

export async function updatePartnerLead(formData: FormData) {
  const { partnerId } = await getActivePartner()

  const leadId = String(formData.get("leadId") || "")

  if (!leadId) {
    throw new Error("Lead ID is missing.")
  }

  const existingLead = await prisma.partnerLead.findFirst({
    where: {
      id: leadId,
      partnerId,
    },
    select: {
      id: true,
    },
  })

  if (!existingLead) {
    throw new Error("Lead not found or access denied.")
  }

  const companyName = String(formData.get("companyName") || "").trim()

  if (!companyName) {
    throw new Error("Company name is required.")
  }

  const estimatedValueText = String(
    formData.get("estimatedMonthlyValue") || ""
  ).trim()

  let estimatedMonthlyValue: number | null = null

  if (estimatedValueText) {
    estimatedMonthlyValue = Number(estimatedValueText)

    if (
      !Number.isFinite(estimatedMonthlyValue) ||
      estimatedMonthlyValue < 0
    ) {
      throw new Error("Enter a valid estimated monthly value.")
    }
  }

  const allowedCurrencies = ["USD", "AED", "INR", "EUR", "XOF"]
  const submittedCurrency = String(formData.get("currency") || "USD")
  const currency = allowedCurrencies.includes(submittedCurrency)
    ? submittedCurrency
    : "USD"

  await prisma.partnerLead.update({
    where: {
      id: leadId,
    },
    data: {
      companyName,
      website: String(formData.get("website") || "").trim() || null,
      industry: String(formData.get("industry") || "").trim() || null,
      source: String(formData.get("source") || "").trim() || null,
      contactName: String(formData.get("contactName") || "").trim() || null,
      email: String(formData.get("email") || "").trim().toLowerCase() || null,
      phone: String(formData.get("phone") || "").trim() || null,
      country: String(formData.get("country") || "").trim() || null,
      city: String(formData.get("city") || "").trim() || null,
      estimatedMonthlyValue,
      currency,
      notes: String(formData.get("notes") || "").trim() || null,
    },
  })

  revalidatePath("/partner/leads")
  revalidatePath("/partner/dashboard")

  redirect("/partner/leads")
}

export async function deletePartnerLead(formData: FormData) {
  const { partnerId } = await getActivePartner()

  const leadId = String(formData.get("leadId") || "")

  if (!leadId) {
    throw new Error("Lead ID is missing.")
  }

  const existingLead = await prisma.partnerLead.findFirst({
    where: {
      id: leadId,
      partnerId,
    },
    select: {
      id: true,
    },
  })

  if (!existingLead) {
    throw new Error("Lead not found or access denied.")
  }

  await prisma.partnerLead.delete({
    where: {
      id: leadId,
    },
  })

  revalidatePath("/partner/leads")
  revalidatePath("/partner/dashboard")

  redirect("/partner/leads")
}
