
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  canView,
  canEdit,
  canDelete,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    crewId: string;
  }>;
}

export default async function CrewDetailsPage({
  params,
}: PageProps) {
  const { crewId } = await params;

  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  // Get authenticated user and organization permissions.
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

  if (!dbUser.orgId) {
    redirect("/welcome");
  }

  const orgId = dbUser.orgId;
  const permissions =
    dbUser.organizationRole?.permissions ?? [];

  const isOwner =
    dbUser.organizationRole?.name === "Owner";

  if (!canView(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

  const canEditCrew =
    canEdit(permissions, "Crew", isOwner);

  const canDeleteCrew =
    canDelete(permissions, "Crew", isOwner);

  // Load crew member only from the user's organization.
  const crew = await prisma.crewMember.findFirst({
    where: {
      id: crewId,
      orgId,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
        },
      },
      assignments: {
        include: {
          job: {
            select: {
              id: true,
              title: true,
              status: true,
              scheduledDate: true,
            },
          },
        },
        orderBy: {
          assignedAt: "desc",
        },
      },
    },
  });

  if (!crew) {
    notFound();
  }

  const totalAssignments = crew.assignments.length;

  const scheduledJobs = crew.assignments.filter(
    (assignment) =>
      assignment.job.status.toLowerCase() === "scheduled"
  ).length;

  const completedJobs = crew.assignments.filter(
    (assignment) =>
      assignment.job.status.toLowerCase() === "completed"
  ).length;

  const loginEnabled = Boolean(crew.userId && crew.user);

  const linkedEmail =
    crew.user?.email ?? crew.email;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 sm:space-y-8">

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

        <div className="min-w-0">
          <h1 className="break-words text-3xl font-bold sm:text-4xl lg:text-5xl">
            {crew.name}
          </h1>

          <p className="mt-2 text-slate-600">
            Crew Member Details
          </p>
        </div>

        <div className="flex flex-wrap gap-3">

          <Link
            href="/crew"
            className="rounded-xl border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50"
          >
            Back
          </Link>

          {canEditCrew && (
            <Link
              href={`/crew/${crew.id}/edit`}
              className="rounded-xl bg-orange-500 px-5 py-3 text-center font-medium text-white hover:bg-orange-600"
            >
              Edit
            </Link>
          )}

          {canDeleteCrew && (
            <Link
              href={`/crew/${crew.id}/delete`}
              className="rounded-xl bg-red-600 px-5 py-3 text-center font-medium text-white hover:bg-red-700"
            >
              Delete
            </Link>
          )}

        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-2xl border bg-white p-5 sm:p-7">
          <p className="text-sm text-slate-500">
            Total Jobs
          </p>
          <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
            {totalAssignments}
          </h2>
        </div>

        <div className="rounded-2xl border bg-white p-5 sm:p-7">
          <p className="text-sm text-slate-500">
            Scheduled
          </p>
          <h2 className="mt-3 text-3xl font-bold text-blue-600 sm:text-4xl">
            {scheduledJobs}
          </h2>
        </div>

        <div className="rounded-2xl border bg-white p-5 sm:p-7">
          <p className="text-sm text-slate-500">
            Completed
          </p>
          <h2 className="mt-3 text-3xl font-bold text-green-600 sm:text-4xl">
            {completedJobs}
          </h2>
        </div>

        <div className="rounded-2xl border bg-white p-5 sm:p-7">
          <p className="text-sm text-slate-500">
            Crew Status
          </p>

          <span
            className={`mt-3 inline-flex rounded-full px-4 py-2 text-sm font-medium ${
              crew.active
                ? "bg-green-100 text-green-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {crew.active ? "Active" : "Inactive"}
          </span>
        </div>

      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">

        {/* Crew Information */}
        <div className="rounded-2xl border bg-white p-5 sm:p-8">

          <h2 className="mb-6 text-xl font-semibold sm:text-2xl">
            Crew Information
          </h2>

          <div className="space-y-5">

            <div>
              <p className="text-sm text-slate-500">
                Full Name
              </p>
              <p className="mt-1 break-words font-medium">
                {crew.name}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Crew Role
              </p>
              <p className="mt-1 font-medium">
                {crew.role}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Email
              </p>
              <p className="mt-1 break-all font-medium">
                {crew.email ?? "-"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Phone
              </p>
              <p className="mt-1 font-medium">
                {crew.phone ?? "-"}
              </p>
            </div>

            {/* Login Access */}
            <div className="border-t pt-5">
              <p className="text-sm text-slate-500">
                Login Access
              </p>

              <div className="mt-2">
                <span
                  className={`inline-flex rounded-full px-3 py-2 text-sm font-medium ${
                    loginEnabled
                      ? "bg-green-100 text-green-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {loginEnabled
                    ? "Login Enabled"
                    : "No Login"}
                </span>
              </div>

              {loginEnabled && (
                <div className="mt-2">
                  <p className="break-all text-sm text-slate-600">
                    {linkedEmail}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Linked Team Member account
                  </p>
                </div>
              )}

              {!loginEnabled && (
                <p className="mt-2 text-xs text-slate-500">
                  This crew member does not have a linked login account.
                </p>
              )}
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Created
              </p>
              <p className="mt-1 font-medium">
                {crew.createdAt.toLocaleDateString()}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Last Updated
              </p>
              <p className="mt-1 font-medium">
                {crew.updatedAt.toLocaleDateString()}
              </p>
            </div>

          </div>
        </div>

        {/* Assigned Jobs */}
        <div className="overflow-hidden rounded-2xl border bg-white lg:col-span-2">

          <div className="border-b p-5 sm:p-6">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Assigned Jobs
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Job assignment history for this crew member.
            </p>
          </div>

          {crew.assignments.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-500">
              No jobs assigned to this crew member yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[650px] w-full text-sm">

                <thead className="border-b bg-slate-50">
                  <tr>
                    <th className="px-5 py-4 text-left">
                      Job
                    </th>
                    <th className="px-5 py-4 text-left">
                      Status
                    </th>
                    <th className="px-5 py-4 text-left">
                      Scheduled
                    </th>
                    <th className="px-5 py-4 text-left">
                      Assigned
                    </th>
                    <th className="px-5 py-4 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {crew.assignments.map((assignment) => (
                    <tr
                      key={assignment.id}
                      className="border-b last:border-0 hover:bg-slate-50"
                    >
                      <td className="max-w-[220px] px-5 py-4 font-medium">
                        <span className="break-words">
                          {assignment.job.title}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize">
                          {assignment.job.status}
                        </span>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        {assignment.job.scheduledDate
                          ? assignment.job.scheduledDate.toLocaleDateString()
                          : "-"}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        {assignment.assignedAt.toLocaleDateString()}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`/jobs/${assignment.job.id}`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          View Job
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>

              </table>
            </div>
          )}

        </div>

      </div>

      {/* Footer Actions */}
      <div className="flex flex-col gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-8">

        <div>
          <h2 className="text-xl font-semibold">
            Crew Actions
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Manage this crew member's information and status.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">

          <Link
            href="/crew"
            className="rounded-xl border px-5 py-3 text-center font-medium hover:bg-slate-50"
          >
            Back to Crew
          </Link>

          {canEditCrew && (
            <Link
              href={`/crew/${crew.id}/edit`}
              className="rounded-xl bg-orange-500 px-5 py-3 text-center font-medium text-white hover:bg-orange-600"
            >
              Edit Crew
            </Link>
          )}

          {canDeleteCrew && (
            <Link
              href={`/crew/${crew.id}/delete`}
              className="rounded-xl bg-red-600 px-5 py-3 text-center font-medium text-white hover:bg-red-700"
            >
              Delete Crew
            </Link>
          )}

        </div>

      </div>

    </div>
  );
}
