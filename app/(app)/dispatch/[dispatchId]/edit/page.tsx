import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const DISPATCH_STATUSES = [
  "Pending",
  "Assigned",
  "En Route",
  "Arrived",
  "In Progress",
  "Completed",
] as const;

const PRIORITIES = ["Low", "Normal", "High", "Emergency"] as const;

type DispatchStatus = (typeof DISPATCH_STATUSES)[number];
type Priority = (typeof PRIORITIES)[number];

function normalizeStatus(value: string): DispatchStatus {
  const normalized = value.trim().replace(/[_-]+/g, " ").toLowerCase();
  const match = DISPATCH_STATUSES.find(
    (status) => status.toLowerCase() === normalized
  );

  if (match) return match;
  if (normalized === "scheduled") return "Pending";
  if (normalized === "in progress") return "In Progress";
  return "Pending";
}

function normalizePriority(value: string): Priority {
  const normalized = value.trim().toLowerCase();
  if (normalized === "low") return "Low";
  if (normalized === "high") return "High";
  if (normalized === "emergency" || normalized === "urgent") return "Emergency";
  return "Normal";
}

function customerName(customer: {
  companyName: string | null;
  firstName: string;
  lastName: string | null;
}) {
  const personName = [customer.firstName, customer.lastName]
    .filter(Boolean)
    .join(" ");

  return customer.companyName?.trim() || personName || "Customer";
}

function dateTimeLocalValue(value: Date | null) {
  if (!value) return "";
  const localDate = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function statusBadgeClass(status: string) {
  switch (normalizeStatus(status)) {
    case "Completed":
      return "bg-emerald-100 text-emerald-700";
    case "In Progress":
    case "En Route":
    case "Arrived":
      return "bg-blue-100 text-blue-700";
    case "Assigned":
      return "bg-indigo-100 text-indigo-700";
    default:
      return "bg-amber-100 text-amber-700";
  }
}

export default async function EditDispatchPage({
  params,
}: {
  params: Promise<{ dispatchId: string }>;
}) {
  const { dispatchId } = await params;
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) redirect("/login");

  const dispatchBoard = await prisma.dispatchBoard.findFirst({
    where: { id: dispatchId, orgId },
    include: {
      jobs: {
        orderBy: { createdAt: "asc" },
        include: {
          job: {
            select: {
              id: true,
              title: true,
              customer: {
                select: {
                  companyName: true,
                  firstName: true,
                  lastName: true,
                  phone: true,
                  city: true,
                },
              },
            },
          },
          technician: {
            select: { id: true, name: true, phone: true, email: true },
          },
          vehicle: {
            select: { id: true, name: true, vehicleNumber: true },
          },
        },
      },
    },
  });

  if (!dispatchBoard) notFound();

  const [technicians, vehicles] = await Promise.all([
    prisma.crewMember.findMany({
      where: {
        orgId,
        OR: [
          { active: true },
          { dispatchJobs: { some: { dispatchBoardId: dispatchId } } },
        ],
      },
      select: { id: true, name: true, active: true },
      orderBy: { name: "asc" },
    }),
    prisma.fleetVehicle.findMany({
      where: { orgId },
      select: { id: true, name: true, vehicleNumber: true, active: true },
      orderBy: { name: "asc" },
    }),
  ]);

  async function updateDispatch(formData: FormData) {
    "use server";

    const currentSession = await auth();
    if (!currentSession?.user) redirect("/login");

    const currentOrgId = (currentSession.user as { orgId?: string }).orgId;
    if (!currentOrgId || currentOrgId !== orgId) redirect("/login");

    const title = String(formData.get("title") ?? "").trim();
    const dispatchDateString = String(formData.get("dispatchDate") ?? "");
    const dispatchDate = new Date(`${dispatchDateString}T12:00:00`);

    if (!title || !dispatchDateString || Number.isNaN(dispatchDate.getTime())) {
      throw new Error("Enter a valid dispatch title and date.");
    }

    await prisma.$transaction(async (tx) => {
      const board = await tx.dispatchBoard.findFirst({
        where: { id: dispatchId, orgId: currentOrgId },
        select: { id: true },
      });
      if (!board) throw new Error("Dispatch board not found.");

      const existingJobs = await tx.dispatchJob.findMany({
        where: { dispatchBoardId: board.id },
        select: { id: true, jobId: true },
      });

      const updates = existingJobs.map((dispatchJob) => {
        const technicianId = String(
          formData.get(`technician-${dispatchJob.id}`) ?? ""
        ).trim();
        const vehicleId = String(
          formData.get(`vehicle-${dispatchJob.id}`) ?? ""
        ).trim();
        const rawStatus = String(
          formData.get(`status-${dispatchJob.id}`) ?? "Pending"
        );
        const rawPriority = String(
          formData.get(`priority-${dispatchJob.id}`) ?? "Normal"
        );
        const eta = String(formData.get(`eta-${dispatchJob.id}`) ?? "").trim();

        if (!DISPATCH_STATUSES.includes(rawStatus as DispatchStatus)) {
          throw new Error("A dispatch status is invalid.");
        }
        if (!PRIORITIES.includes(rawPriority as Priority)) {
          throw new Error("A dispatch priority is invalid.");
        }
        if (eta && Number.isNaN(new Date(eta).getTime())) {
          throw new Error("An estimated arrival date is invalid.");
        }

        return {
          ...dispatchJob,
          technicianId: technicianId || null,
          vehicleId: vehicleId || null,
          status: rawStatus as DispatchStatus,
          priority: rawPriority as Priority,
          estimatedArrival: eta ? new Date(eta) : null,
        };
      });

      const technicianIds = [...new Set(
        updates.map((item) => item.technicianId).filter((id): id is string => Boolean(id))
      )];
      const vehicleIds = [...new Set(
        updates.map((item) => item.vehicleId).filter((id): id is string => Boolean(id))
      )];

      const [validTechnicians, validVehicles] = await Promise.all([
        technicianIds.length
          ? tx.crewMember.findMany({
              where: { id: { in: technicianIds }, orgId: currentOrgId },
              select: { id: true },
            })
          : Promise.resolve([]),
        vehicleIds.length
          ? tx.fleetVehicle.findMany({
              where: { id: { in: vehicleIds }, orgId: currentOrgId },
              select: { id: true },
            })
          : Promise.resolve([]),
      ]);

      if (validTechnicians.length !== technicianIds.length) {
        throw new Error("One or more selected technicians do not belong to this organization.");
      }
      if (validVehicles.length !== vehicleIds.length) {
        throw new Error("One or more selected vehicles do not belong to this organization.");
      }

      await tx.dispatchBoard.update({
        where: { id: board.id },
        data: { title, dispatchDate },
      });

      for (const item of updates) {
        const job = await tx.job.findFirst({
          where: { id: item.jobId, orgId: currentOrgId },
          select: { id: true, status: true, completedDate: true },
        });
        if (!job) throw new Error("A linked job was not found in this organization.");

        await tx.dispatchJob.update({
          where: { id: item.id },
          data: {
            technicianId: item.technicianId,
            vehicleId: item.vehicleId,
            priority: item.priority,
            status: item.status,
            estimatedArrival: item.estimatedArrival,
          },
        });

        // Keep the job workflow aligned with meaningful field progress.
        // Pending/Assigned do not downgrade an existing job status.
        if (item.status === "Completed") {
          await tx.job.update({
            where: { id: job.id },
            data: {
              status: "completed",
              completedDate: job.completedDate ?? new Date(),
            },
          });
        } else if (
          item.status === "En Route" ||
          item.status === "Arrived" ||
          item.status === "In Progress"
        ) {
          await tx.job.update({
            where: { id: job.id },
            data: {
              status: "in_progress",
              completedDate: null,
            },
          });
        }
      }
    });

    redirect(`/dispatch/${dispatchId}`);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 sm:text-4xl">Edit Dispatch</h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Update your dispatch board, assignments and field progress.
          </p>
        </div>
        <Link
          href={`/dispatch/${dispatchId}`}
          className="inline-flex w-full items-center justify-center rounded-xl border px-5 py-3 text-sm font-medium hover:bg-slate-50 sm:w-auto"
        >
          Cancel
        </Link>
      </div>

      <form action={updateDispatch} className="space-y-6">
        <section className="space-y-6 rounded-2xl border bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:p-8">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="title" className="mb-2 block text-sm font-medium text-slate-700">
                Dispatch Title
              </label>
              <input
                id="title"
                type="text"
                name="title"
                required
                defaultValue={dispatchBoard.title}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />
            </div>
            <div>
              <label htmlFor="dispatchDate" className="mb-2 block text-sm font-medium text-slate-700">
                Dispatch Date
              </label>
              <input
                id="dispatchDate"
                type="date"
                name="dispatchDate"
                required
                defaultValue={dispatchBoard.dispatchDate.toISOString().slice(0, 10)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1 border-t pt-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Dispatch Jobs</h2>
              <p className="mt-1 text-sm text-slate-500">
                Assign technicians and vehicles, then update each job's field status.
              </p>
            </div>
            <span className="text-sm text-slate-500">
              {dispatchBoard.jobs.length} {dispatchBoard.jobs.length === 1 ? "job" : "jobs"}
            </span>
          </div>

          {dispatchBoard.jobs.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
              This dispatch board does not contain any jobs yet.
            </div>
          ) : (
            <div className="space-y-4">
              {dispatchBoard.jobs.map((dispatchJob) => (
                <article key={dispatchJob.id} className="rounded-2xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-semibold text-slate-900 sm:text-lg">
                        {dispatchJob.job.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {customerName(dispatchJob.job.customer)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        {dispatchJob.job.customer.city && <span>Location: {dispatchJob.job.customer.city}</span>}
                        {dispatchJob.job.customer.phone && <span>Phone: {dispatchJob.job.customer.phone}</span>}
                        {dispatchJob.technician?.name && <span>Currently assigned: {dispatchJob.technician.name}</span>}
                      </div>
                    </div>
                    <span className={`inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(dispatchJob.status)}`}>
                      {normalizeStatus(dispatchJob.status)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="min-w-0">
                      <label htmlFor={`technician-${dispatchJob.id}`} className="mb-2 block text-xs font-semibold text-slate-600">
                        Technician
                      </label>
                      <select
                        id={`technician-${dispatchJob.id}`}
                        name={`technician-${dispatchJob.id}`}
                        defaultValue={dispatchJob.technicianId ?? ""}
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">Unassigned</option>
                        {technicians.map((tech) => (
                          <option key={tech.id} value={tech.id}>
                            {tech.name}{tech.active ? "" : " (Inactive)"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`vehicle-${dispatchJob.id}`} className="mb-2 block text-xs font-semibold text-slate-600">
                        Vehicle
                      </label>
                      <select
                        id={`vehicle-${dispatchJob.id}`}
                        name={`vehicle-${dispatchJob.id}`}
                        defaultValue={dispatchJob.vehicleId ?? ""}
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">No vehicle</option>
                        {vehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {vehicle.name} ({vehicle.vehicleNumber}){vehicle.active ? "" : " — Inactive"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`priority-${dispatchJob.id}`} className="mb-2 block text-xs font-semibold text-slate-600">
                        Priority
                      </label>
                      <select
                        id={`priority-${dispatchJob.id}`}
                        name={`priority-${dispatchJob.id}`}
                        defaultValue={normalizePriority(dispatchJob.priority)}
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        {PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor={`status-${dispatchJob.id}`} className="mb-2 block text-xs font-semibold text-slate-600">
                        Dispatch Status
                      </label>
                      <select
                        id={`status-${dispatchJob.id}`}
                        name={`status-${dispatchJob.id}`}
                        defaultValue={normalizeStatus(dispatchJob.status)}
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        {DISPATCH_STATUSES.map((status) => <option key={status}>{status}</option>)}
                      </select>
                    </div>

                    <div className="sm:col-span-2 xl:col-span-2">
                      <label htmlFor={`eta-${dispatchJob.id}`} className="mb-2 block text-xs font-semibold text-slate-600">
                        Estimated Arrival
                      </label>
                      <input
                        id={`eta-${dispatchJob.id}`}
                        type="datetime-local"
                        name={`eta-${dispatchJob.id}`}
                        defaultValue={dateTimeLocalValue(dispatchJob.estimatedArrival)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:justify-end">
            <Link
              href={`/dispatch/${dispatchId}`}
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 px-6 py-3 text-sm font-medium hover:bg-slate-50"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={dispatchBoard.jobs.length === 0}
              className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-7 py-3 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save Dispatch Changes
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
