import { ReactNode } from "react"
import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { INTERNAL_PLATFORM_ROLES } from "@/shared/config/roles"
import AdminSidebar from "@/shared/components/admin/AdminSidebar"
import AdminHeader from "@/shared/components/admin/AdminHeader"

/* ==========================================================
   KONIQTECH INTERNAL PLATFORM ACCESS
   Only active internal platform users with an allowed role
   can access /admin/*
========================================================== */

export default async function AdminLayout({
  children,
}: {
  children: ReactNode
}) {
  const session = await auth()

  // User must be authenticated.
  if (!session?.user) {
    redirect("/login")
  }

  // Normalize session values before checking access.
  const role = String(session.user.role ?? "")
    .trim()
    .toLowerCase()

  const accountType = String(session.user.accountType ?? "")
    .trim()
    .toLowerCase()

  const status = String(session.user.status ?? "")
    .trim()
    .toLowerCase()

  // Partner accounts must never access the internal admin platform,
  // even though partner authentication currently assigns role "user".
  if (accountType !== "internal") {
    redirect("/dashboard")
  }

  // Inactive or unverified accounts must not access admin pages.
  if (status !== "active") {
    redirect("/login")
  }

  // Only explicitly permitted internal platform roles may continue.
  if (!INTERNAL_PLATFORM_ROLES.has(role)) {
    redirect("/dashboard")
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Left Sidebar */}
      <AdminSidebar />

      {/* Right Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <AdminHeader />

        {/* Page Content */}
        <main
          className="
            flex-1
            overflow-y-auto
            bg-slate-50
            p-8
          "
        >
          {children}
        </main>
      </div>
    </div>
  )
}
