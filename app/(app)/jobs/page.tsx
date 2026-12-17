
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  canView,
  canCreate,
  canEdit,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

const statusColors: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-700",
  in_progress: "bg-yellow-100 text-yellow-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

export default async function JobsPage() {
  const session = await auth();
  const sessionUser = session?.user as any;

  const userId = sessionUser?.id;
  const sessionOrgId = sessionUser?.orgId;

  if (!userId || !sessionOrgId) {
    redirect("/login");
  }

  // Verify the logged-in user and permissions from the database.
  const dbUser = await prisma.user.findFirst({
    where: {
      id: userId,
      orgId: sessionOrgId,
      status: "active",
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  });

  if (!dbUser || !dbUser.orgId) {
    redirect("/login");
  }

  const orgId = dbUser.orgId;
  const permissions = dbUser.organizationRole?.permissions ?? [];

  const roleName = (
    dbUser.organizationRole?.name ||
    sessionUser.organizationRole ||
    sessionUser.employeeRole ||
    ""
  )
    .trim()
    .toLowerCase();

  const isOwner = roleName === "owner";
  const isTechnician = roleName === "technician";

  const canViewJobs = canView(
    permissions,
    "Jobs",
    isOwner
  );

  const canCreateJobs = canCreate(
    permissions,
    "Jobs",
    isOwner
  );

  const canEditJobs = canEdit(
    permissions,
    "Jobs",
    isOwner
  );

  if (!canViewJobs) {
    redirect("/unauthorized");
  }

  /*
   * TECHNICIAN JOB ACCESS
   *
   * Priority:
   * 1. If a DispatchJob has a technician assigned,
   *    only that technician can access the job.
   * 2. If there is no assigned Dispatch technician,
   *    fall back to Job.technicianId or CrewAssignment.
   *
   * This prevents an old Job.technicianId assignment
   * from overriding a newer Dispatch assignment.
   */

  const jobWhere: Prisma.JobWhereInput = {
    orgId,
  };

  if (isTechnician) {
    jobWhere.OR = [
      // Assigned through Dispatch.
      {
        dispatchJobs: {
          some: {
            technician: {
              userId,
            },
          },
        },
      },

      // No Dispatch technician assigned:
      // use the legacy Job or CrewAssignment relationship.
      {
        AND: [
          {
            dispatchJobs: {
              none: {
                technician: {
                  isNot: null,
                },
              },
            },
          },
          {
            OR: [
              {
                technicianId: userId,
              },
              {
                crewAssignments: {
                  some: {
                    crew: {
                      userId,
                    },
                  },
                },
              },
            ],
          },
        ],
      },
    ];
  }

  const jobs = await prisma.job.findMany({
    where: jobWhere,

    include: {
      customer: true,

      technician: {
        select: {
          id: true,
          name: true,
        },
      },

      quote: {
        select: {
          quoteNumber: true,
        },
      },

      invoices: {
        select: {
          id: true,
          status: true,
        },
      },

      dispatchJobs: {
        include: {
          technician: {
            select: {
              id: true,
              name: true,
              userId: true,
            },
          },
        },
      },

      crewAssignments: {
        include: {
          crew: {
            select: {
              id: true,
              name: true,
              userId: true,
            },
          },
        },
      },
    },

    orderBy: {
      createdAt: "desc",
    },
  });

  const stats = {
    total: jobs.length,
    scheduled: jobs.filter(
      (job) => job.status === "scheduled"
    ).length,
    inProgress: jobs.filter(
      (job) => job.status === "in_progress"
    ).length,
    completed: jobs.filter(
      (job) => job.status === "completed"
    ).length,
  };

  return (
    <div className="space-y-8">

      {/* PAGE HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-4xl font-bold">
            Jobs
          </h1>

          <p className="mt-1 text-slate-500">
            {isTechnician
              ? "View and update your assigned service jobs"
              : "Manage all service jobs"}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">

          {!isTechnician && (
            <Link
              href="/jobs/board"
              className="rounded-xl border px-5 py-3 hover:bg-slate-50"
            >
              Job Board
            </Link>
          )}

          {canCreateJobs && !isTechnician && (
            <Link
              href="/jobs/create"
              className="rounded-xl bg-green-600 px-5 py-3 text-white hover:bg-green-700"
            >
              New Job
            </Link>
          )}

        </div>
      </div>

      {/* JOB STATISTICS */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

        <div className="rounded-2xl border bg-white p-6">
          <p className="text-sm text-slate-500">
            {isTechnician ? "My Jobs" : "Total Jobs"}
          </p>
          <p className="mt-2 text-3xl font-bold">
            {stats.total}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-6">
          <p className="text-sm text-slate-500">
            Scheduled
          </p>
          <p className="mt-2 text-3xl font-bold text-blue-600">
            {stats.scheduled}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-6">
          <p className="text-sm text-slate-500">
            In Progress
          </p>
          <p className="mt-2 text-3xl font-bold text-yellow-600">
            {stats.inProgress}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-6">
          <p className="text-sm text-slate-500">
            Completed
          </p>
          <p className="mt-2 text-3xl font-bold text-green-600">
            {stats.completed}
          </p>
        </div>

      </div>

      {/* JOBS TABLE */}
      <div className="overflow-x-auto rounded-3xl border bg-white">

        <table className="w-full min-w-[850px]">

          <thead className="bg-slate-50">
            <tr>
              <th className="p-4 text-left">
                Job
              </th>

              <th className="p-4 text-left">
                Customer
              </th>

              {!isTechnician && (
                <>
                  <th className="p-4 text-left">
                    Quote
                  </th>

                  <th className="p-4 text-left">
                    Technician
                  </th>
                </>
              )}

              <th className="p-4 text-left">
                Scheduled
              </th>

              {!isTechnician && (
                <th className="p-4 text-left">
                  Invoice
                </th>
              )}

              <th className="p-4 text-left">
                Status
              </th>

              <th className="p-4 text-left">
                Created
              </th>

              <th className="p-4 text-right pr-6">
                Actions
              </th>
            </tr>
          </thead>

          <tbody>

            {jobs.map((job) => {
              const invoice = job.invoices[0];

              // Prefer Dispatch technician assignments.
              const dispatchTechnicians = Array.from(
                new Set(
                  job.dispatchJobs
                    .map((dispatch) => dispatch.technician?.name)
                    .filter(
                      (name): name is string => Boolean(name)
                    )
                )
              );

              // If Dispatch has an assigned technician,
              // do not use old Job/Crew assignments.
              const hasDispatchTechnician =
                dispatchTechnicians.length > 0;

              const fallbackTechnicians = Array.from(
                new Set(
                  [
                    job.technician?.name,
                    ...job.crewAssignments.map(
                      (assignment) => assignment.crew?.name
                    ),
                  ].filter(
                    (name): name is string => Boolean(name)
                  )
                )
              );

              const assignedTechnicians =
                hasDispatchTechnician
                  ? dispatchTechnicians
                  : fallbackTechnicians;

              const technicianNames =
                assignedTechnicians.length > 0
                  ? assignedTechnicians.join(", ")
                  : "Unassigned";

              return (
                <tr
                  key={job.id}
                  className="border-t hover:bg-slate-50"
                >

                  <td className="p-4">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {job.title}
                    </Link>
                  </td>

                  <td className="p-4">
                    {job.customer.firstName}{" "}
                    {job.customer.lastName}
                  </td>

                  {!isTechnician && (
                    <>
                      <td className="p-4">
                        {job.quote?.quoteNumber ?? "-"}
                      </td>

                      <td className="max-w-[200px] p-4">
                        <span className="block truncate">
                          {technicianNames}
                        </span>
                      </td>
                    </>
                  )}

                  <td className="p-4">
                    {job.scheduledDate
                      ? new Date(
                          job.scheduledDate
                        ).toLocaleDateString()
                      : "-"}
                  </td>

                  {!isTechnician && (
                    <td className="p-4">
                      {invoice ? (
                        <span className="rounded-full bg-green-100 px-3 py-1 text-xs text-green-700">
                          {invoice.status}
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
                          None
                        </span>
                      )}
                    </td>
                  )}

                  <td className="p-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        statusColors[job.status] ??
                        "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {job.status.replace("_", " ")}
                    </span>
                  </td>

                  <td className="p-4">
                    {new Date(
                      job.createdAt
                    ).toLocaleDateString()}
                  </td>

                  <td className="p-4">
                    <div className="flex justify-end gap-2 pr-2">

                      <Link
                        href={`/jobs/${job.id}`}
                        className="rounded-lg border px-3 py-1 text-sm hover:bg-slate-100"
                      >
                        View
                      </Link>

                      {canEditJobs && (
                        <Link
                          href={`/jobs/${job.id}/edit`}
                          className="rounded-lg border px-3 py-1 text-sm hover:bg-slate-100"
                        >
                          Edit
                        </Link>
                      )}

                    </div>
                  </td>

                </tr>
              );
            })}

            {jobs.length === 0 && (
              <tr>
                <td
                  colSpan={isTechnician ? 6 : 9}
                  className="p-16 text-center"
                >
                  <h3 className="text-xl font-semibold">
                    {isTechnician
                      ? "No assigned jobs"
                      : "No jobs yet"}
                  </h3>

                  <p className="mt-2 text-slate-500">
                    {isTechnician
                      ? "Jobs assigned to you will appear here."
                      : "Create your first service job."}
                  </p>

                  {canCreateJobs && !isTechnician && (
                    <Link
                      href="/jobs/create"
                      className="mt-6 inline-block rounded-xl bg-green-600 px-6 py-3 text-white hover:bg-green-700"
                    >
                      Create Job
                    </Link>
                  )}
                </td>
              </tr>
            )}

          </tbody>
        </table>
      </div>

    </div>
  );
}
