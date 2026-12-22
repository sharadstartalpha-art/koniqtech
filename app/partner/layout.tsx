
import { ReactNode } from "react"
import { redirect } from "next/navigation"

import { auth } from "@/auth"
import PartnerHeader from "@/shared/components/partner/PartnerHeader"
import PartnerSidebar from "@/shared/components/partner/PartnerSidebar"

export default async function PartnerLayout({
  children,
}: {
  children: ReactNode
}) {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const user = session.user as any

  // Only independent partner accounts can access this portal.
  if (
    user.accountType !== "partner" ||
    !user.partnerAccountId ||
    !user.partnerId ||
    !user.partnerMemberId
  ) {
    redirect("/login")
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">

      <PartnerSidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">

        <PartnerHeader />

        <main className="flex-1 overflow-y-auto bg-slate-50 p-6">
          {children}
        </main>

      </div>

    </div>
  )
}
