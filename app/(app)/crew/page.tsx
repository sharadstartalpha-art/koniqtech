
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  canView,
  canCreate,
  canEdit,
  canDelete,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    search?: string;
    active?: string;
  }>;
}

export default async function CrewPage({
  searchParams,
}: PageProps) {
  const {
    search = "",
    active = "",
  } = await searchParams;

  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  const dbUser = await prisma.user.findUnique({
    where: {
      email: session.user.email,
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  });

  if (!dbUser) {
    redirect("/login");
  }

  const permissions =
    dbUser.organizationRole?.permissions ?? [];

  const isOwner =
    dbUser.organizationRole?.name === "Owner";

  if (!canView(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

  const orgId = dbUser.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const where: Prisma.CrewMemberWhereInput = {
    orgId,

    ...(search.trim() && {
      OR: [
        {
          name: {
            contains: search.trim(),
            mode: Prisma.QueryMode.insensitive,
          },
        },
        {
          email: {
            contains: search.trim(),
            mode: Prisma.QueryMode.insensitive,
          },
        },
        {
          phone: {
            contains: search.trim(),
            mode: Prisma.QueryMode.insensitive,
          },
        },
        {
          role: {
            contains: search.trim(),
            mode: Prisma.QueryMode.insensitive,
          },
        },
      ],
    }),

    ...(active !== "" && {
      active: active === "true",
    }),
  };

  const [
    crew,
    totalCrew,
    activeCrew,
    inactiveCrew,
  ] = await Promise.all([
    prisma.crewMember.findMany({
      where,
      include: {
        assignments: {
          select: {
            id: true,
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            status: true,
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    }),

    prisma.crewMember.count({
      where: {
        orgId,
      },
    }),

    prisma.crewMember.count({
      where: {
        orgId,
        active: true,
      },
    }),

    prisma.crewMember.count({
      where: {
        orgId,
        active: false,
      },
    }),
  ]);

  const assignedCrew = crew.filter(
    (member) => member.assignments.length > 0
  ).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold sm:text-5xl">
            Crew
          </h1>

          <p className="mt-2 text-slate-600">
            Manage field crew members and their login access.
          </p>
        </div>

        {canCreate(permissions, "Crew", isOwner) && (
          <Link
            href="/crew/create"
            className="rounded-xl bg-orange-500 px-6 py-3 text-center font-medium text-white hover:bg-orange-600"
          >
            New Crew Member
          </Link>
        )}
      </div>

      {/* Statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border bg-white p-6">
          <p className="text-slate-500">Total Crew</p>
          <h2 className="mt-3 text-4xl font-bold">
            {totalCrew}
          </h2>
        </div>

        <div className="rounded-3xl border bg-white p-6">
          <p className="text-slate-500">Active</p>
          <h2 className="mt-3 text-4xl font-bold text-green-600">
            {activeCrew}
          </h2>
        </div>

        <div className="rounded-3xl border bg-white p-6">
          <p className="text-slate-500">Inactive</p>
          <h2 className="mt-3 text-4xl font-bold text-red-600">
            {inactiveCrew}
          </h2>
        </div>

        <div className="rounded-3xl border bg-white p-6">
          <p className="text-slate-500">Assigned</p>
          <h2 className="mt-3 text-4xl font-bold text-blue-600">
            {assignedCrew}
          </h2>
        </div>
      </div>

      {/* Search */}
      <form className="flex flex-col gap-4 lg:flex-row">
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="Search crew..."
          className="min-w-0 flex-1 rounded-xl border px-5 py-3"
        />

        <select
          name="active"
          defaultValue={active}
          className="rounded-xl border px-5 py-3"
        >
          <option value="">All Members</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>

        <button
          type="submit"
          className="rounded-xl bg-slate-900 px-6 py-3 text-white hover:bg-slate-800"
        >
          Search
        </button>
      </form>

      {/* Crew Table */}
      <div className="w-full overflow-hidden rounded-3xl border bg-white">
        <table className="w-full table-fixed text-sm">
          <thead className="border-b bg-slate-50">
  <tr>
    <th className="w-[20%] px-3 py-4 text-left sm:px-6">Name</th>
    <th className="w-[12%] px-2 py-4 text-left">Role</th>
    <th className="hidden w-[13%] px-3 py-4 text-left md:table-cell">Contact</th>
    <th className="w-[17%] px-2 py-4 text-center">Login Access</th>
    <th className="hidden w-[7%] px-2 py-4 text-center sm:table-cell">Jobs</th>
    <th className="w-[10%] px-2 py-4 text-center">Status</th>
    <th className="hidden w-[11%] px-2 py-4 text-left lg:table-cell">Created</th>
    <th className="w-[13%] px-2 py-4 text-right">Actions</th>
  </tr>
</thead>
          <tbody>
            {crew.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-6 py-12 text-center text-slate-500"
                >
                  No crew members found.
                </td>
              </tr>
            )}

            {crew.map((member) => {
              const hasLogin = Boolean(member.user);

              const loginActive =
                hasLogin &&
                member.user?.status === "active";

              return (
                <tr
                  key={member.id}
                  className="border-b last:border-b-0 hover:bg-slate-50"
                >
                  {/* Name */}
                  <td className="px-6 py-4">
                    <Link
                      href={`/crew/${member.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {member.name}
                    </Link>

                    {member.email && (
                      <div className="mt-1 text-sm text-slate-500">
                        {member.email}
                      </div>
                    )}
                  </td>

                  {/* Role */}
                  <td className="px-6 py-4">
                    {member.role}
                  </td>

                  {/* Contact */}
                  <td className="px-6 py-4">
                    {member.phone ?? "-"}
                  </td>

                  {/* Login Access */}
                  <td className="break-words px-2 py-4 text-center">
  {member.user ? (
    <div className="space-y-1">
      <span
        className={`inline-block max-w-full rounded-full px-2 py-1 text-[10px] font-medium sm:text-xs ${
          loginActive
            ? "bg-green-100 text-green-700"
            : "bg-red-100 text-red-700"
        }`}
      >
        {loginActive ? "Login Enabled" : "Inactive"}
      </span>

      <p className="hidden break-all text-xs text-slate-500 lg:block">
        {member.user.email}
      </p>
    </div>
  ) : (
    <span className="inline-block rounded-full bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600 sm:text-xs">
      No Login
    </span>
  )}
</td>
                  {/* Jobs */}
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex min-w-[40px] justify-center rounded-full bg-slate-100 px-3 py-1 text-sm font-medium">
                      {member.assignments.length}
                    </span>
                  </td>

                  {/* Crew Status */}
                  <td className="px-6 py-4 text-center">
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-sm font-medium ${
                        member.active
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {member.active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  {/* Created */}
                  <td className="px-6 py-4">
                    {member.createdAt.toLocaleDateString()}
                  </td>

                  {/* Actions */}
                 
<td className="px-2 py-4">
  <div className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end sm:gap-3">
    <Link
      href={`/crew/${member.id}`}
      className="text-xs font-medium text-blue-600 hover:underline sm:text-sm"
    >
      View
    </Link>

    {canEdit(permissions, "Crew", isOwner) && (
      <Link
        href={`/crew/${member.id}/edit`}
        className="text-xs font-medium text-orange-600 hover:underline sm:text-sm"
      >
        Edit
      </Link>
    )}

    {canDelete(permissions, "Crew", isOwner) && (
      <Link
        href={`/crew/${member.id}/delete`}
        className="text-xs font-medium text-red-600 hover:underline sm:text-sm"
      >
        Delete
      </Link>
    )}
  </div>
</td>

                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
