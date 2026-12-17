
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canDelete } from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    crewId: string;
  }>;
}

async function getAuthorizedUser() {
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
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

  if (!user || user.status !== "active") {
    redirect("/login");
  }

  if (!user.orgId) {
    redirect("/welcome");
  }

  const permissions =
    user.organizationRole?.permissions ?? [];

  const isOwner =
    user.organizationRole?.name === "Owner";

  if (!canDelete(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

  return user;
}

export default async function DeleteCrewPage({
  params,
}: PageProps) {
  const { crewId } = await params;

  const dbUser = await getAuthorizedUser();

  const crew = await prisma.crewMember.findFirst({
    where: {
      id: crewId,
      orgId: dbUser.orgId,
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
            },
          },
        },
        orderBy: {
          assignedAt: "desc",
        },
      },
      dispatchJobs: {
        select: {
          id: true,
          status: true,
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!crew) {
    notFound();
  }

  const assignmentCount = crew.assignments.length;
  const dispatchCount = crew.dispatchJobs.length;

  const hasHistory =
    assignmentCount > 0 || dispatchCount > 0;

  async function deleteCrew() {
    "use server";

    const actor = await getAuthorizedUser();

    const existing = await prisma.crewMember.findFirst({
      where: {
        id: crewId,
        orgId: actor.orgId,
      },
      select: {
        id: true,
      },
    });

    if (!existing) {
      notFound();
    }

    // Recheck both relationships immediately before deletion.
    const [assignmentCount, dispatchCount] =
      await Promise.all([
       prisma.crewAssignment.count({
          where: {
          crewId: crewId,
                },
               }),
        prisma.dispatchJob.count({
          where: {
            technicianId: crewId,
          },
        }),
      ]);

    if (assignmentCount > 0 || dispatchCount > 0) {
      redirect(`/crew/${crewId}/delete?error=history`);
    }

    // Delete only the CrewMember record.
    // The linked User account is not deleted.
    await prisma.crewMember.deleteMany({
      where: {
        id: crewId,
        orgId: actor.orgId,
      },
    });

    redirect("/crew");
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold text-red-600 sm:text-4xl">
            Delete Crew Member
          </h1>

          <p className="mt-2 text-slate-600">
            Review the crew member and their records before deletion.
          </p>
        </div>

        <Link
          href={`/crew/${crew.id}`}
          className="rounded-xl border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50"
        >
          Cancel
        </Link>
      </div>

      {/* Warning */}
      <div className="rounded-3xl border border-red-200 bg-red-50 p-6 sm:p-8">
        <h2 className="text-xl font-semibold text-red-700">
          Permanent Deletion
        </h2>

        <p className="mt-3 text-sm leading-6 text-red-700">
          This action permanently removes the Crew Member record.
          Any linked Team Member login account will remain in your
          organization and will not be deleted.
        </p>
      </div>

      {/* Crew Details */}
      <div className="rounded-3xl border bg-white p-6 sm:p-8">
        <h2 className="mb-6 text-xl font-semibold">
          Crew Member Details
        </h2>

        <div className="grid gap-6 sm:grid-cols-2">

          <div>
            <p className="text-sm text-slate-500">Name</p>
            <p className="mt-1 font-semibold">{crew.name}</p>
          </div>

          <div>
            <p className="text-sm text-slate-500">Crew Role</p>
            <p className="mt-1 font-semibold">{crew.role}</p>
          </div>

          <div>
            <p className="text-sm text-slate-500">Email</p>
            <p className="mt-1 break-all">
              {crew.email ?? "-"}
            </p>
          </div>

          <div>
            <p className="text-sm text-slate-500">Phone</p>
            <p className="mt-1">{crew.phone ?? "-"}</p>
          </div>

          <div>
            <p className="text-sm text-slate-500">Crew Status</p>

            <span
              className={`mt-1 inline-flex rounded-full px-3 py-1 text-sm font-medium ${
                crew.active
                  ? "bg-green-100 text-green-700"
                  : "bg-red-100 text-red-700"
              }`}
            >
              {crew.active ? "Active" : "Inactive"}
            </span>
          </div>

          <div>
            <p className="text-sm text-slate-500">Job Assignments</p>
            <p className="mt-1 font-semibold">
              {assignmentCount}
            </p>
          </div>

        </div>
      </div>

      {/* Linked Login */}
      <div className="rounded-3xl border bg-white p-6 sm:p-8">
        <h2 className="mb-4 text-xl font-semibold">
          Linked Team Member Account
        </h2>

        {crew.user ? (
          <div className="rounded-2xl border border-green-200 bg-green-50 p-5">
            <p className="font-semibold text-green-800">
              Login account linked
            </p>

            <p className="mt-2 text-sm text-green-700">
              {crew.user.name}
            </p>

            <p className="break-all text-sm text-green-700">
              {crew.user.email}
            </p>

            <p className="mt-2 text-xs text-green-700">
              Login status: {crew.user.status}
            </p>

            <p className="mt-3 text-sm text-green-800">
              Deleting this Crew Member will not delete the
              Team Member account.
            </p>
          </div>
        ) : (
          <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">
            No Team Member login account is linked to this crew record.
          </p>
        )}
      </div>

      {/* Assignment History */}
      <div className="rounded-3xl border bg-white p-6 sm:p-8">
        <h2 className="mb-5 text-xl font-semibold">
          Assignment and Dispatch History
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">

          <div className="rounded-2xl bg-slate-50 p-5">
            <p className="text-sm text-slate-500">
              Crew Assignments
            </p>
            <p className="mt-2 text-3xl font-bold">
              {assignmentCount}
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 p-5">
            <p className="text-sm text-slate-500">
              Dispatch Records
            </p>
            <p className="mt-2 text-3xl font-bold">
              {dispatchCount}
            </p>
          </div>

        </div>

        {hasHistory ? (
          <div className="mt-6 space-y-5">

            {assignmentCount > 0 && (
              <div>
                <h3 className="mb-3 font-semibold">
                  Crew Assignments
                </h3>

                <div className="overflow-x-auto rounded-xl border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-3 text-left">
                          Job
                        </th>
                        <th className="px-4 py-3 text-left">
                          Status
                        </th>
                        <th className="px-4 py-3 text-left">
                          Assigned
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {crew.assignments.map((assignment) => (
                        <tr key={assignment.id} className="border-t">
                          <td className="px-4 py-3">
                            {assignment.job.title}
                          </td>

                          <td className="px-4 py-3 capitalize">
                            {assignment.job.status}
                          </td>

                          <td className="px-4 py-3">
                            {assignment.assignedAt.toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {dispatchCount > 0 && (
              <div>
                <h3 className="mb-3 font-semibold">
                  Dispatch Records
                </h3>

                <div className="overflow-x-auto rounded-xl border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-3 text-left">
                          Job
                        </th>
                        <th className="px-4 py-3 text-left">
                          Dispatch Status
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {crew.dispatchJobs.map((dispatch) => (
                        <tr key={dispatch.id} className="border-t">
                          <td className="px-4 py-3">
                            {dispatch.job.title}
                          </td>

                          <td className="px-4 py-3 capitalize">
                            {dispatch.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5">
              <p className="font-semibold text-amber-800">
                Deletion Blocked
              </p>

              <p className="mt-2 text-sm text-amber-700">
                This crew member has existing assignment or dispatch
                records. Permanent deletion is disabled to preserve
                historical records.
              </p>

              <p className="mt-2 text-sm text-amber-700">
                If this person is no longer working with your
                organization, deactivate the crew member instead.
              </p>
            </div>

          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-green-200 bg-green-50 p-5 text-sm text-green-700">
            No job assignments or dispatch records found.
            This crew record can be safely deleted.
          </div>
        )}
      </div>

      {/* Actions */}
      <form
        action={deleteCrew}
        className="flex flex-col-reverse justify-end gap-4 sm:flex-row"
      >
        <Link
          href={`/crew/${crew.id}`}
          className="rounded-xl border border-slate-300 px-6 py-3 text-center font-medium hover:bg-slate-50"
        >
          Cancel
        </Link>

        {hasHistory ? (
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded-xl bg-slate-300 px-6 py-3 font-medium text-white"
          >
            Cannot Delete
          </button>
        ) : (
          <button
            type="submit"
            className="rounded-xl bg-red-600 px-6 py-3 font-medium text-white hover:bg-red-700"
          >
            Delete Crew Member
          </button>
        )}
      </form>

    </div>
  );
}
