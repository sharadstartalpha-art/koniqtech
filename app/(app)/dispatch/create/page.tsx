import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type CreateDispatchPageProps = {
  searchParams: Promise<{
    [key: string]: string | string[] | undefined;
  }>;
};

function customerName(customer: {
  companyName: string | null;
  firstName: string;
  lastName: string | null;
}) {
  const personName = `${customer.firstName} ${customer.lastName ?? ""}`.trim();
  return customer.companyName?.trim() || personName || "Customer";
}

function formatJobStatus(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default async function CreateDispatchBoardPage({
  searchParams,
}: CreateDispatchPageProps) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId as string | undefined;
  const userId = (session.user as any).id as string | undefined;

  if (!orgId || !userId) {
    redirect("/login");
  }

  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;

  const errorMessage =
    error === "no-jobs"
      ? "Select at least one job before creating the dispatch board."
      : error === "invalid-jobs"
        ? "One or more selected jobs are no longer available. Refresh the page and try again."
        : error === "invalid-technician"
          ? "A selected technician is unavailable. Refresh the page and try again."
          : error === "invalid-vehicle"
            ? "A selected vehicle is unavailable. Refresh the page and try again."
            : error === "invalid-date"
              ? "Enter a valid dispatch date."
              : null;

  // Only show open jobs that are not already attached to another dispatch board.
  const [jobs, technicians, vehicles] = await Promise.all([
    prisma.job.findMany({
      where: {
        orgId,
        status: {
          in: ["scheduled", "in_progress"],
        },
        dispatchJobs: {
          none: {},
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        scheduledDate: true,
        customer: {
          select: {
            firstName: true,
            lastName: true,
            companyName: true,
            phone: true,
            city: true,
          },
        },
      },
      orderBy: [
        { scheduledDate: "asc" },
        { createdAt: "desc" },
      ],
    }),
    prisma.crewMember.findMany({
      where: {
        orgId,
        active: true,
      },
      select: {
        id: true,
        name: true,
        role: true,
      },
      orderBy: {
        name: "asc",
      },
    }),
    prisma.fleetVehicle.findMany({
      where: {
        orgId,
        active: true,
      },
      select: {
        id: true,
        name: true,
        vehicleNumber: true,
      },
      orderBy: {
        name: "asc",
      },
    }),
  ]);

  async function createDispatchBoard(formData: FormData) {
    "use server";

    const currentSession = await auth();

    if (!currentSession?.user) {
      redirect("/login");
    }

    const currentOrgId = (currentSession.user as any).orgId as string | undefined;
    const currentUserId = (currentSession.user as any).id as string | undefined;

    if (!currentOrgId || !currentUserId) {
      redirect("/login");
    }

    const title = formData.get("title")?.toString().trim() ?? "";
    const dispatchDateString = formData.get("dispatchDate")?.toString() ?? "";

    if (!title || !dispatchDateString) {
      redirect("/dispatch/create?error=invalid-date");
    }

    const dispatchDate = new Date(`${dispatchDateString}T00:00:00`);

    if (Number.isNaN(dispatchDate.getTime())) {
      redirect("/dispatch/create?error=invalid-date");
    }

    const selectedJobIds = Array.from(
      new Set(
        formData
          .getAll("jobId")
          .map((value) => value.toString())
          .filter(Boolean)
      )
    );

    if (selectedJobIds.length === 0) {
      redirect("/dispatch/create?error=no-jobs");
    }

    const assignments = selectedJobIds.map((jobId) => {
      const technicianId = formData.get(`technician-${jobId}`)?.toString() || null;
      const vehicleId = formData.get(`vehicle-${jobId}`)?.toString() || null;
      const priority = formData.get(`priority-${jobId}`)?.toString() || "Normal";
      const status = formData.get(`status-${jobId}`)?.toString() || "Pending";
      const etaValue = formData.get(`eta-${jobId}`)?.toString() || "";
      const estimatedArrival = etaValue ? new Date(etaValue) : null;

      return {
        jobId,
        technicianId,
        vehicleId,
        priority: ["Low", "Normal", "High", "Emergency"].includes(priority)
          ? priority
          : "Normal",
        status: ["Pending", "Assigned", "En Route", "Arrived", "Completed"].includes(status)
          ? status
          : "Pending",
        estimatedArrival:
          estimatedArrival && !Number.isNaN(estimatedArrival.getTime())
            ? estimatedArrival
            : null,
      };
    });

    // Re-check selected records on the server. Never trust IDs submitted by the browser.
    const [validJobs, validTechnicians, validVehicles] = await Promise.all([
      prisma.job.findMany({
        where: {
          id: { in: selectedJobIds },
          orgId: currentOrgId,
          status: { in: ["scheduled", "in_progress"] },
          dispatchJobs: { none: {} },
        },
        select: { id: true },
      }),
      prisma.crewMember.findMany({
        where: {
          id: { in: assignments
            .map((assignment) => assignment.technicianId)
            .filter((id): id is string => Boolean(id)) },
          orgId: currentOrgId,
          active: true,
        },
        select: { id: true },
      }),
      prisma.fleetVehicle.findMany({
        where: {
          id: { in: assignments
            .map((assignment) => assignment.vehicleId)
            .filter((id): id is string => Boolean(id)) },
          orgId: currentOrgId,
          active: true,
        },
        select: { id: true },
      }),
    ]);

    if (validJobs.length !== selectedJobIds.length) {
      redirect("/dispatch/create?error=invalid-jobs");
    }

    const selectedTechnicianIds = new Set(
      assignments
        .map((assignment) => assignment.technicianId)
        .filter((id): id is string => Boolean(id))
    );
    const selectedVehicleIds = new Set(
      assignments
        .map((assignment) => assignment.vehicleId)
        .filter((id): id is string => Boolean(id))
    );

    if (validTechnicians.length !== selectedTechnicianIds.size) {
      redirect("/dispatch/create?error=invalid-technician");
    }

    if (validVehicles.length !== selectedVehicleIds.size) {
      redirect("/dispatch/create?error=invalid-vehicle");
    }

    await prisma.$transaction(async (tx) => {
      const board = await tx.dispatchBoard.create({
        data: {
          orgId: currentOrgId,
          title,
          dispatchDate,
          createdById: currentUserId,
        },
      });

      for (const assignment of assignments) {
        await tx.dispatchJob.create({
          data: {
            dispatchBoardId: board.id,
            jobId: assignment.jobId,
            technicianId: assignment.technicianId,
            vehicleId: assignment.vehicleId,
            priority: assignment.priority,
            status: assignment.status,
            estimatedArrival: assignment.estimatedArrival,
          },
        });
      }
    });

    redirect("/dispatch");
  }

  return (
    <div className="min-w-0 w-full max-w-full space-y-6 sm:space-y-8">
      {/* Page heading */}
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold leading-tight text-slate-900 sm:text-4xl lg:text-5xl">
            Create Dispatch Board
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Schedule jobs and assign technicians and vehicles.
          </p>
        </div>

        <Link
          href="/dispatch"
          className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:w-auto"
        >
          Back to Dispatch
        </Link>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      <form action={createDispatchBoard} className="min-w-0 space-y-6">
        <section className="min-w-0 space-y-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:p-8">
          {/* Board details */}
          <div className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2 md:gap-6">
            <div className="min-w-0">
              <label htmlFor="dispatch-title" className="mb-2 block text-sm font-semibold text-slate-700">
                Board Title
              </label>
              <input
                id="dispatch-title"
                type="text"
                name="title"
                required
                maxLength={120}
                placeholder="Today's Dispatch"
                className="w-full min-w-0 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:text-base"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="dispatch-date" className="mb-2 block text-sm font-semibold text-slate-700">
                Dispatch Date
              </label>
              <input
                id="dispatch-date"
                type="date"
                name="dispatchDate"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                className="w-full min-w-0 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:text-base"
              />
            </div>
          </div>

          {/* Jobs heading */}
          <div className="flex flex-col gap-1 border-t border-slate-100 pt-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Available Jobs
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Select the jobs to include in this dispatch board.
              </p>
            </div>
            <span className="text-sm font-medium text-slate-500">
              {jobs.length} {jobs.length === 1 ? "job" : "jobs"} available
            </span>
          </div>

          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
              <div className="text-3xl" aria-hidden="true">🗂️</div>
              <h3 className="mt-3 font-semibold text-slate-900">
                No available jobs
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Create a scheduled or in-progress job first, or check whether your existing jobs have already been added to another dispatch board.
              </p>
              <Link
                href="/jobs/create"
                className="mt-5 inline-flex items-center justify-center rounded-xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                + Create Job
              </Link>
            </div>
          ) : (
            <div className="min-w-0 space-y-4">
              {jobs.map((job) => (
                <article
                  key={job.id}
                  className="min-w-0 rounded-2xl border border-slate-200 p-4 transition hover:border-slate-300 sm:p-5"
                >
                  {/* Job identity and selection */}
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      id={`job-${job.id}`}
                      type="checkbox"
                      name="jobId"
                      value={job.id}
                      className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 text-orange-500 focus:ring-orange-500"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <label
                            htmlFor={`job-${job.id}`}
                            className="block cursor-pointer break-words font-semibold text-slate-900"
                          >
                            {job.title}
                          </label>
                          <p className="mt-1 break-words text-sm text-slate-600">
                            {customerName(job.customer)}
                          </p>
                        </div>
                        <span className="inline-flex w-fit shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                          {formatJobStatus(job.status)}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        {job.customer.city && <span>Location: {job.customer.city}</span>}
                        {job.customer.phone && <span>Phone: {job.customer.phone}</span>}
                        {job.scheduledDate && (
                          <span>
                            Scheduled: {job.scheduledDate.toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Assignment fields */}
                  <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="min-w-0">
                      <label htmlFor={`technician-${job.id}`} className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Technician
                      </label>
                      <select
                        id={`technician-${job.id}`}
                        name={`technician-${job.id}`}
                        defaultValue=""
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                      >
                        <option value="">Unassigned</option>
                        {technicians.map((technician) => (
                          <option key={technician.id} value={technician.id}>
                            {technician.name}{technician.role ? ` — ${technician.role}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`vehicle-${job.id}`} className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Vehicle
                      </label>
                      <select
                        id={`vehicle-${job.id}`}
                        name={`vehicle-${job.id}`}
                        defaultValue=""
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                      >
                        <option value="">No vehicle</option>
                        {vehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {vehicle.name} ({vehicle.vehicleNumber})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`priority-${job.id}`} className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Priority
                      </label>
                      <select
                        id={`priority-${job.id}`}
                        name={`priority-${job.id}`}
                        defaultValue="Normal"
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                      >
                        <option value="Low">Low</option>
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Emergency">Emergency</option>
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`status-${job.id}`} className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Dispatch Status
                      </label>
                      <select
                        id={`status-${job.id}`}
                        name={`status-${job.id}`}
                        defaultValue="Pending"
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Assigned">Assigned</option>
                        <option value="En Route">En Route</option>
                        <option value="Arrived">Arrived</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>

                    <div className="min-w-0 sm:col-span-2 xl:col-span-4">
                      <label htmlFor={`eta-${job.id}`} className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Estimated Arrival (optional)
                      </label>
                      <input
                        id={`eta-${job.id}`}
                        type="datetime-local"
                        name={`eta-${job.id}`}
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:max-w-sm"
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <Link
              href="/dispatch"
              className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={jobs.length === 0}
              className="inline-flex w-full items-center justify-center rounded-xl bg-orange-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto"
            >
              Create Dispatch Board
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
