
"use client"

import { useEffect, useMemo, useState } from "react"
import { getSession } from "next-auth/react"
import { usePathname } from "next/navigation"
import { ChevronRight } from "lucide-react"

import UserDropdown from "@/shared/common/UserDropdown"

type HeaderUser = {
  name?: string
  email?: string
  image?: string
  role?: string
}

export default function PartnerHeader() {
  const pathname = usePathname()

  const [user, setUser] = useState<HeaderUser>({})
  const [userOpen, setUserOpen] = useState(false)

  useEffect(() => {
    async function loadUser() {
      const session = await getSession()

      if (!session?.user) return

      setUser({
        name: session.user.name ?? "",
        email: session.user.email ?? "",
        image: (session.user as any).image,
        role: (session.user as any).partnerRole ?? "Partner",
      })
    }

    loadUser()
  }, [])

  useEffect(() => {
    setUserOpen(false)
  }, [pathname])

  const breadcrumbs = useMemo(() => {
    return pathname.split("/").filter(Boolean)
  }, [pathname])

  return (
    <header className="flex h-20 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          {breadcrumbs.map((item, index) => (
            <div
              key={`${item}-${index}`}
              className="flex items-center gap-2"
            >
              {index > 0 && <ChevronRight size={15} />}

              <span className="capitalize">
                {item.replaceAll("-", " ")}
              </span>
            </div>
          ))}
        </div>

        <h1 className="text-xl font-bold text-slate-900">
          Partner Portal
        </h1>
      </div>

      <div className="relative">
        <button
          onClick={() => setUserOpen(!userOpen)}
          className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:bg-slate-50"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
            {user.name?.charAt(0).toUpperCase() || "P"}
          </div>

          <div className="text-left">
            <div className="font-semibold text-slate-900">
              {user.name || "Partner"}
            </div>

            <div className="text-xs text-slate-500">
              {user.email}
            </div>
          </div>
        </button>

        <UserDropdown
          open={userOpen}
          setOpen={setUserOpen}
          user={user}
          basePath="/partner"
          adminMode={false}
        />
      </div>

    </header>
  )
}
