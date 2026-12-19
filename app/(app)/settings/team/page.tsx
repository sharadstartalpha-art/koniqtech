import prisma from "@/shared/lib/prisma"
import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import DeleteUserButton from "./DeleteUserButton"

type SearchParams = {
  created?: string
  updated?: string
}

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams

  const session = await auth()

  if (!session?.user?.id) {
    redirect("/login")
  }

  const orgId = session.user.orgId

  if (!orgId) {
    redirect("/login")
  }

  /*
   * ------------------------------------------------------------
   * CURRENT USER + PERMISSIONS
   * ------------------------------------------------------------
   */

  const currentUser = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  })

  if (!currentUser) {
    redirect("/login")
  }

  const isOwner =
    currentUser.organizationRole?.name?.toLowerCase() ===
    "owner"

  const permission =
    currentUser.organizationRole?.permissions.find(
      (permission) =>
        permission.module === "Team"
    )

  const canViewTeam =
    isOwner || !!permission?.canView

  if (!canViewTeam) {
    redirect("/dashboard")
  }

  const canCreateTeam =
    isOwner || !!permission?.canCreate

  const canEditTeam =
    isOwner || !!permission?.canEdit

  const canDeleteTeam =
    isOwner || !!permission?.canDelete

  /*
   * ------------------------------------------------------------
   * TEAM MEMBERS
   * ------------------------------------------------------------
   *
   * IMPORTANT:
   * orgId is always included.
   *
   * This prevents users from another organization
   * appearing in this directory.
   */

  const users = await prisma.user.findMany({
    where: {
      orgId,
    },
    include: {
      organizationRole: true,

      userLocations: {
        include: {
          location: true,
        },
        orderBy: {
          location: {
            name: "asc",
          },
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  })

  /*
   * ------------------------------------------------------------
   * TOGGLE USER STATUS
   * ------------------------------------------------------------
   */

  async function toggleUserStatus(
    formData: FormData
  ) {
    "use server"

    const id =
      String(formData.get("id") ?? "").trim()

    const status =
      String(formData.get("status") ?? "").trim()

    if (!id) {
      throw new Error("User ID is required.")
    }

    if (
      status !== "active" &&
      status !== "inactive"
    ) {
      throw new Error("Invalid user status.")
    }

    const session = await auth()

    if (!session?.user?.id) {
      redirect("/login")
    }

    const currentUser =
      await prisma.user.findUnique({
        where: {
          id: session.user.id,
        },
        include: {
          organizationRole: {
            include: {
              permissions: true,
            },
          },
        },
      })

    if (!currentUser) {
      redirect("/login")
    }

    const isOwner =
      currentUser.organizationRole?.name?.toLowerCase() ===
      "owner"

    const permission =
      currentUser.organizationRole?.permissions.find(
        (permission) =>
          permission.module === "Team"
      )

    if (
      !isOwner &&
      !permission?.canEdit
    ) {
      throw new Error("Unauthorized")
    }

    /*
     * Never allow a user to deactivate themselves.
     */

    if (id === currentUser.id) {
      throw new Error(
        "You cannot change your own account status."
      )
    }

    /*
     * Only find target user inside the
     * current organization.
     */

    const targetUser =
      await prisma.user.findFirst({
        where: {
          id,
          orgId: currentUser.orgId,
        },
        include: {
          organizationRole: true,
        },
      })

    if (!targetUser) {
      throw new Error(
        "Team member not found."
      )
    }

    /*
     * Owner cannot be deactivated.
     */

    const targetIsOwner =
      targetUser.organizationRole?.name?.toLowerCase() ===
      "owner"

    if (targetIsOwner) {
      throw new Error(
        "The organization owner cannot be deactivated."
      )
    }

    await prisma.user.update({
      where: {
        id: targetUser.id,
      },
      data: {
        status,
      },
    })

    revalidatePath("/settings/team")

    redirect("/settings/team?updated=1")
  }

  /*
   * ------------------------------------------------------------
   * DELETE USER
   * ------------------------------------------------------------
   */

  async function deleteUser(
    formData: FormData
  ) {
    "use server"

    const id =
      String(formData.get("id") ?? "").trim()

    if (!id) {
      throw new Error("User ID is required.")
    }

    const session = await auth()

    if (!session?.user?.id) {
      redirect("/login")
    }

    const currentUser =
      await prisma.user.findUnique({
        where: {
          id: session.user.id,
        },
        include: {
          organizationRole: {
            include: {
              permissions: true,
            },
          },
        },
      })

    if (!currentUser) {
      redirect("/login")
    }

    const isOwner =
      currentUser.organizationRole?.name?.toLowerCase() ===
      "owner"

    const permission =
      currentUser.organizationRole?.permissions.find(
        (permission) =>
          permission.module === "Team"
      )

    if (
      !isOwner &&
      !permission?.canDelete
    ) {
      throw new Error("Unauthorized")
    }

    /*
     * Never allow the current user to delete
     * themselves.
     */

    if (id === currentUser.id) {
      throw new Error(
        "You cannot delete your own account."
      )
    }

    /*
     * Organization isolation.
     */

    const user =
      await prisma.user.findFirst({
        where: {
          id,
          orgId: currentUser.orgId,
        },
        include: {
          organizationRole: true,
        },
      })

    if (!user) {
      throw new Error(
        "Team member not found."
      )
    }

    /*
     * Owner protection.
     */

    if (
      user.organizationRole?.name?.toLowerCase() ===
      "owner"
    ) {
      throw new Error(
        "The organization owner cannot be deleted."
      )
    }

    await prisma.user.delete({
      where: {
        id: user.id,
      },
    })

    revalidatePath("/settings/team")
  }

  /*
   * ------------------------------------------------------------
   * KPI DATA
   * ------------------------------------------------------------
   */

  const totalUsers = users.length

  const activeUsers =
    users.filter(
      (user) =>
        user.status === "active"
    ).length

  const admins =
    users.filter((user) => {
      const role =
        user.organizationRole?.name?.toLowerCase()

      return (
        role === "owner" ||
        role === "manager"
      )
    }).length

  const salesReps =
    users.filter(
      (user) =>
        user.organizationRole?.name?.toLowerCase() ===
        "sales"
    ).length

  /*
   * ------------------------------------------------------------
   * PAGE
   * ------------------------------------------------------------
   */

  
return (
  <div className="w-full min-w-0 space-y-6 sm:space-y-8">

    {/* Header */}
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Team Members
        </h1>
        <p className="mt-1 text-sm sm:text-base text-slate-500">
          Manage organization users, permissions, and location access.
        </p>
      </div>

      {canCreateTeam && (
        <Link
          href="/settings/team/new"
          className="inline-flex w-full sm:w-auto justify-center items-center
          gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-semibold
          text-white shadow-sm hover:bg-orange-700 transition"
        >
          + Add Team Member
        </Link>
      )}
    </div>

    {/* Success Messages */}
    {params.created && (
      <div className="rounded-xl border border-green-200 bg-green-50
        px-4 py-3 text-sm font-medium text-green-700">
        Team member created successfully.
      </div>
    )}

    {params.updated && (
      <div className="rounded-xl border border-green-200 bg-green-50
        px-4 py-3 text-sm font-medium text-green-700">
        Team member updated successfully.
      </div>
    )}

    {/* KPI Cards */}
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5">

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <p className="text-xs sm:text-sm text-slate-500">Total Users</p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
          {totalUsers}
        </h2>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <p className="text-xs sm:text-sm text-slate-500">Active Users</p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-green-600">
          {activeUsers}
        </h2>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <p className="text-xs sm:text-sm text-slate-500">Admins</p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-blue-600">
          {admins}
        </h2>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <p className="text-xs sm:text-sm text-slate-500">Sales Reps</p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-orange-600">
          {salesReps}
        </h2>
      </div>

    </div>

    {/* Team Directory */}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Team Directory
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage team members and their location access.
          </p>
        </div>

        <span className="text-sm text-slate-500">
          {totalUsers} members
        </span>
      </div>

      {users.length === 0 ? (

        <div className="px-5 py-14 text-center">
          <div className="text-4xl mb-3">👥</div>
          <h3 className="font-semibold text-slate-800">
            No team members yet
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Add your first team member to get started.
          </p>

          {canCreateTeam && (
            <Link
              href="/settings/team/new"
              className="mt-5 inline-flex rounded-xl bg-orange-600
              px-5 py-3 text-sm font-semibold text-white hover:bg-orange-700"
            >
              + Add Team Member
            </Link>
          )}
        </div>

      ) : (

        <>

          {/* MOBILE / TABLET MEMBER CARDS */}
          <div className="grid grid-cols-1 gap-3 p-3 sm:p-4 lg:hidden">

            {users.map((user) => {
              const userIsOwner =
                user.organizationRole?.name?.toLowerCase() === "owner"

              return (
                <div
                  key={user.id}
                  className="rounded-xl border border-slate-200 p-4
                  transition hover:border-orange-200 hover:bg-slate-50/50"
                >

                  {/* Name and Status */}
                  <div className="flex items-start justify-between gap-3">

                    <div className="min-w-0">
                      <h3 className="break-words font-semibold text-slate-900">
                        {user.name || "Unnamed User"}
                      </h3>

                      {user.id === currentUser.id && (
                        <span className="mt-1 inline-block text-xs font-medium text-orange-600">
                          You
                        </span>
                      )}

                      <p className="mt-1 break-all text-sm text-slate-500">
                        {user.email}
                      </p>
                    </div>

                    <span className={`shrink-0 rounded-full px-2.5 py-1
                      text-xs font-semibold capitalize ${
                        user.status === "active"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}>
                      {user.status}
                    </span>

                  </div>

                  <div className="my-4 border-t border-slate-100" />

                  {/* Role */}
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-500">Role</span>
                    <span className="rounded-full bg-blue-50 px-3 py-1
                      text-xs font-semibold capitalize text-blue-700">
                      {user.organizationRole?.name ?? "No Role"}
                    </span>
                  </div>

                  {/* Locations */}
                  <div className="mb-3">
                    <p className="mb-2 text-sm text-slate-500">Locations</p>

                    {user.userLocations.length === 0 ? (
                      <span className="text-xs text-slate-400">
                        No location assigned
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {user.userLocations.map((ul) => (
                          <span
                            key={ul.id}
                            className="max-w-full break-words rounded-lg
                            border border-orange-200 bg-orange-50 px-2.5 py-1
                            text-xs font-medium text-orange-700"
                          >
                            {ul.location.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Joined */}
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Joined</span>
                    <span className="text-slate-700">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {/* Actions */}
                  {(canEditTeam || canDeleteTeam) && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t
                      border-slate-100 pt-4">

                      {canEditTeam && (
                        <Link
                          href={`/settings/team/${user.id}/edit`}
                          className="rounded-lg bg-blue-50 px-3 py-2
                          text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Edit
                        </Link>
                      )}

                      {canEditTeam &&
                        !userIsOwner &&
                        user.id !== currentUser.id && (
                          <form action={toggleUserStatus}>
                            <input type="hidden" name="id" value={user.id} />
                            <input
                              type="hidden"
                              name="status"
                              value={
                                user.status === "active"
                                  ? "inactive"
                                  : "active"
                              }
                            />
                            <button
                              type="submit"
                              className={`rounded-lg px-3 py-2 text-xs
                              font-semibold ${
                                user.status === "active"
                                  ? "bg-amber-50 text-amber-700 hover:bg-amber-100"
                                  : "bg-green-50 text-green-700 hover:bg-green-100"
                              }`}
                            >
                              {user.status === "active"
                                ? "Deactivate"
                                : "Activate"}
                            </button>
                          </form>
                        )}

                      {canDeleteTeam &&
                        !userIsOwner &&
                        user.id !== currentUser.id && (
                          <DeleteUserButton
                            id={user.id}
                            action={deleteUser}
                          />
                        )}

                    </div>
                  )}

                </div>
              )
            })}

          </div>

          {/* DESKTOP TABLE */}
          <div className="hidden lg:block w-full overflow-x-auto">

            <table className="w-full min-w-[1000px] text-sm">

              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200 text-left
                  text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-4">Name</th>
                  <th className="px-5 py-4">Email</th>
                  <th className="px-5 py-4">Role</th>
                  <th className="px-5 py-4">Locations</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Joined</th>
                  <th className="px-5 py-4">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">

                {users.map((user) => {
                  const userIsOwner =
                    user.organizationRole?.name?.toLowerCase() === "owner"

                  return (
                    <tr
                      key={user.id}
                      className="transition hover:bg-slate-50/70"
                    >

                      <td className="px-5 py-4 font-medium text-slate-900">
                        {user.name || "Unnamed User"}
                        {user.id === currentUser.id && (
                          <span className="ml-2 text-xs text-orange-600">
                            You
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {user.email}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-full bg-blue-50 px-3 py-1
                          text-xs font-semibold capitalize text-blue-700">
                          {user.organizationRole?.name ?? "No Role"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex max-w-[250px] flex-wrap gap-2">
                          {user.userLocations.length === 0 ? (
                            <span className="text-xs text-slate-400">
                              No location assigned
                            </span>
                          ) : (
                            user.userLocations.map((ul) => (
                              <span
                                key={ul.id}
                                className="rounded-full border border-orange-200
                                bg-orange-50 px-2.5 py-1 text-xs text-orange-700"
                              >
                                {ul.location.name}
                              </span>
                            ))
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <span className={`rounded-full px-3 py-1 text-xs
                          font-semibold capitalize ${
                            user.status === "active"
                              ? "bg-green-100 text-green-700"
                              : "bg-red-100 text-red-700"
                          }`}>
                          {user.status}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-500">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">

                          {canEditTeam && (
                            <Link
                              href={`/settings/team/${user.id}/edit`}
                              className="rounded-lg bg-blue-50 px-3 py-2
                              text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              Edit
                            </Link>
                          )}

                          {canEditTeam &&
                            !userIsOwner &&
                            user.id !== currentUser.id && (
                              <form action={toggleUserStatus}>
                                <input type="hidden" name="id" value={user.id} />
                                <input
                                  type="hidden"
                                  name="status"
                                  value={
                                    user.status === "active"
                                      ? "inactive"
                                      : "active"
                                  }
                                />
                                <button
                                  type="submit"
                                  className={`rounded-lg px-3 py-2 text-xs
                                  font-semibold ${
                                    user.status === "active"
                                      ? "bg-amber-50 text-amber-700 hover:bg-amber-100"
                                      : "bg-green-50 text-green-700 hover:bg-green-100"
                                  }`}
                                >
                                  {user.status === "active"
                                    ? "Deactivate"
                                    : "Activate"}
                                </button>
                              </form>
                            )}

                          {canDeleteTeam &&
                            !userIsOwner &&
                            user.id !== currentUser.id && (
                              <DeleteUserButton
                                id={user.id}
                                action={deleteUser}
                              />
                            )}

                        </div>
                      </td>

                    </tr>
                  )
                })}

              </tbody>

            </table>

          </div>

        </>
      )}

    </div>

  </div>
)

}