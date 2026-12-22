
"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { getSession } from "next-auth/react"
import clsx from "clsx"

import {
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  CreditCard,
  UserRound,
  Search,
  ChevronLeft,
  ChevronRight,
  LogOut,
} from "lucide-react"

type PartnerUser = {
  name?: string
  email?: string
  partnerRole?: string
}

const menuItems = [
  {
    label: "Dashboard",
    href: "/partner/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Leads",
    href: "/partner/leads",
    icon: Users,
  },
  {
    label: "Meetings",
    href: "/partner/meetings",
    icon: CalendarDays,
  },
  {
    label: "Commissions",
    href: "/partner/commissions",
    icon: Wallet,
  },
  {
    label: "Payouts",
    href: "/partner/payouts",
    icon: CreditCard,
  },
  {
    label: "My Team",
    href: "/partner/team",
    icon: Users,
  },
  {
    label: "My Profile",
    href: "/partner/profile",
    icon: UserRound,
  },
]

export default function PartnerSidebar() {
  const pathname = usePathname()

  const [user, setUser] = useState<PartnerUser>({})
  const [search, setSearch] = useState("")
  const [collapsed, setCollapsed] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem("partner-sidebar-collapsed")
    if (saved !== null) setCollapsed(saved === "true")

    async function loadUser() {
      try {
        const session = await getSession()

        if (session?.user) {
          const currentUser = session.user as any

          setUser({
            name: currentUser.name ?? "",
            email: currentUser.email ?? "",
            partnerRole: currentUser.partnerRole ?? "partner",
          })
        }
      } catch (error) {
        console.error("Unable to load partner session:", error)
      } finally {
        setLoading(false)
      }
    }

    loadUser()
  }, [])

  useEffect(() => {
    localStorage.setItem(
      "partner-sidebar-collapsed",
      String(collapsed)
    )
  }, [collapsed])

  const filteredItems = menuItems.filter((item) =>
    item.label.toLowerCase().includes(search.trim().toLowerCase())
  )

  function isActive(href: string) {
    if (href === "/partner/dashboard") {
      return pathname === href
    }

    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <aside
      className={clsx(
        "relative flex h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200",
        collapsed ? "w-[76px]" : "w-[280px]"
      )}
    >
      {/* Brand */}
      <div className="flex h-[88px] shrink-0 items-center border-b border-slate-200 px-5">
        <Link
          href="/partner/dashboard"
          className="flex min-w-0 items-center gap-3"
        >
          <div className="relative h-11 w-11 shrink-0">
            <Image
              src="/logo.png"
              alt="KoniqTech"
              fill
              sizes="44px"
              className="object-contain"
            />
          </div>

          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-lg font-bold text-slate-950">
                KoniqTech
              </div>
              <div className="truncate text-xs text-slate-500">
                Partner Portal
              </div>
            </div>
          )}
        </Link>
      </div>

      {/* Search */}
      {!collapsed && (
        <div className="shrink-0 border-b border-slate-100 p-4">
          <div className="relative">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search menu..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm outline-none focus:border-blue-300 focus:bg-white"
            />
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mb-3 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {!collapsed && "Partner Workspace"}
        </div>

        <div className="space-y-1">
          {filteredItems.map((item) => {
            const active = isActive(item.href)
            const Icon = item.icon

            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={clsx(
                  "group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition",
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-50 hover:text-blue-700"
                )}
              >
                <Icon
                  size={19}
                  className={clsx(
                    "shrink-0",
                    active
                      ? "text-blue-600"
                      : "text-slate-500 group-hover:text-blue-600"
                  )}
                />

                {!collapsed && (
                  <span className="truncate">{item.label}</span>
                )}
              </Link>
            )
          })}
        </div>

        {!loading && filteredItems.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-slate-400">
            No menu items found.
          </p>
        )}
      </nav>

      {/* User information */}
      <div className="shrink-0 border-t border-slate-200 p-3">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
            {user.name?.charAt(0).toUpperCase() || "P"}
          </div>

          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-800">
                {user.name || "Partner"}
              </p>
              <p className="truncate text-xs text-slate-500">
                {user.email || ""}
              </p>
              <p className="text-[10px] capitalize text-blue-600">
                {user.partnerRole || "Partner"}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Collapse */}
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        className="absolute right-[-13px] top-24 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-blue-600"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>
    </aside>
  )
}
