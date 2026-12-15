import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function customerName(customer: {
  companyName: string | null;
  firstName: string;
  lastName: string | null;
}) {
  const fullName = customer.lastName
    ? `${customer.firstName} ${customer.lastName}`
    : customer.firstName;

  return customer.companyName?.trim() || fullName || "Customer";
}

function priorityClass(priority: string) {
  switch (priority.toLowerCase()) {
    case "urgent":
    case "high":
      return "bg-red-100 text-red-700";

    case "low":
      return "bg-slate-100 text-slate-600";

    default:
      return "bg-amber-100 text-amber-700";
  }
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) =>
    letter.toUpperCase()
  );
}

export default async function DispatchBoardPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    redirect("/login");
  }

  // Load the latest dispatch board for this organization.
  const board = await prisma.dispatchBoard.findFirst({
    where: {
      orgId,
    },
    orderBy: [
      {
        dispatchDate: "desc",
      },
      {
        createdAt: "desc",
      },
    ],
    include: {
      jobs: {
        orderBy: {
          createdAt: "asc",
        },
        include: {
          job: {
            select: {
              id: true,
              title: true,
              status: true,
              scheduledDate: true,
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
            select: {
              id: true,
              name: true,
              phone: true,
            },
          },
          vehicle: {
            select: {
              id: true,
              name: true,
              vehicleNumber: true,
            },
          },
        },
      },
    },
  });

  const dispatchJobs = board?.jobs ?? [];

  const completedJobs = dispatchJobs.filter(
    (item) => item.status.toLowerCase() === "completed"
  );

  const unassignedJobs = dispatchJobs.filter(
    (item) =>
      !item.technicianId &&
      item.status.toLowerCase() !== "completed"
  );

  const assignedJobs = dispatchJobs.filter(
    (item) =>
      Boolean(item.technicianId) &&
      item.status.toLowerCase() !== "completed"
  );

  const columns = [
    {
      title: "Unassigned",
      description: "Jobs waiting for a technician",
      jobs: unassignedJobs,
      color: "border-orange-400",
      countColor: "bg-orange-100 text-orange-700",
    },
    {
      title: "Assigned",
      description: "Jobs assigned to technicians",
      jobs: assignedJobs,
      color: "border-blue-400",
      countColor: "bg-blue-100 text-blue-700",
    },
    {
      title: "Completed",
      description: "Finished dispatch jobs",
      jobs: completedJobs,
      color: "border-green-400",
      countColor: "bg-green-100 text-green-700",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="text-4xl font-bold text-slate-900">
            Dispatch Board
          </h1>

          <p className="mt-2 text-slate-500">
            Manage job assignments, technicians and field operations.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/dispatch"
            className="rounded-xl border border-slate-200 px-5 py-3 font-medium hover:bg-slate-50"
          >
            All Boards
          </Link>

          <Link
            href="/dispatch/create"
            className="rounded-xl bg-orange-500 px-5 py-3 font-medium text-white hover:bg-orange-600"
          >
            + Create Dispatch
          </Link>
        </div>
      </div>

      {!board ? (
        <div className="rounded-3xl border bg-white p-12 text-center">
          <div className="text-5xl">🚚</div>

          <h2 className="mt-5 text-2xl font-semibold text-slate-900">
            No Dispatch Board Found
          </h2>

          <p className="mt-2 text-slate-500">
            Create your first dispatch board to start assigning jobs
            to technicians and vehicles.
          </p>

          <Link
            href="/dispatch/create"
            className="mt-6 inline-block rounded-xl bg-orange-500 px-6 py-3 font-medium text-white hover:bg-orange-600"
          >
            Create Your First Dispatch
          </Link>
        </div>
      ) : (
        <>
          {/* Board information */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border bg-white p-6 md:flex-row md:items-center">
            <div>
              <p className="text-sm text-slate-500">
                Current Displayed Board
              </p>

              <h2 className="mt-1 text-2xl font-bold text-slate-900">
                {board.title}
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Dispatch date:{" "}
                {board.dispatchDate.toLocaleDateString()}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href={`/dispatch/${board.id}`}
                className="rounded-xl border px-5 py-3 font-medium hover:bg-slate-50"
              >
                View Details
              </Link>

              <Link
                href={`/dispatch/${board.id}/edit`}
                className="rounded-xl bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
              >
                Manage Assignments
              </Link>
            </div>
          </div>

          {/* Summary */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              title="Total Jobs"
              value={dispatchJobs.length}
              color="text-slate-900"
            />

            <SummaryCard
              title="Unassigned"
              value={unassignedJobs.length}
              color="text-orange-600"
            />

            <SummaryCard
              title="Assigned"
              value={assignedJobs.length}
              color="text-blue-600"
            />

            <SummaryCard
              title="Completed"
              value={completedJobs.length}
              color="text-green-600"
            />
          </div>

          {/* Kanban columns */}
          <div className="grid items-start gap-6 lg:grid-cols-3">
            {columns.map((column) => (
              <div
                key={column.title}
                className={`min-w-0 rounded-2xl border-t-4 ${column.color} bg-slate-100 p-4`}
              >
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {column.title}
                    </h2>

                    <p className="mt-1 text-xs text-slate-500">
                      {column.description}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-sm font-semibold ${column.countColor}`}
                  >
                    {column.jobs.length}
                  </span>
                </div>

                <div className="space-y-4">
                  {column.jobs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-400">
                      No jobs in this column.
                    </div>
                  ) : (
                    column.jobs.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border bg-white p-5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-semibold text-slate-900">
                            {item.job.title}
                          </h3>

                          <span
                            className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${priorityClass(
                              item.priority
                            )}`}
                          >
                            {item.priority.toUpperCase()}
                          </span>
                        </div>

                        <div className="mt-4 space-y-3 text-sm">
                          <div>
                            <p className="text-xs text-slate-400">
                              Customer
                            </p>
                            <p className="font-medium text-slate-700">
                              {customerName(item.job.customer)}
                            </p>
                          </div>

                          {item.job.customer.city && (
                            <div>
                              <p className="text-xs text-slate-400">
                                Location
                              </p>
                              <p className="text-slate-600">
                                {item.job.customer.city}
                              </p>
                            </div>
                          )}

                          <div>
                            <p className="text-xs text-slate-400">
                              Technician
                            </p>
                            <p className="font-medium text-slate-700">
                              {item.technician?.name ?? "Not assigned"}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs text-slate-400">
                              Vehicle
                            </p>
                            <p className="text-slate-600">
                              {item.vehicle
                                ? `${item.vehicle.name} (${item.vehicle.vehicleNumber})`
                                : "Not assigned"}
                            </p>
                          </div>

                          {item.estimatedArrival && (
                            <div>
                              <p className="text-xs text-slate-400">
                                Estimated Arrival
                              </p>
                              <p className="text-slate-600">
                                {item.estimatedArrival.toLocaleTimeString(
                                  [],
                                  {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  }
                                )}
                              </p>
                            </div>
                          )}

                          <div className="border-t pt-3">
                            <span className="text-xs text-slate-500">
                              Status: {statusLabel(item.status)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({
  title,
  value,
  color,
}: {
  title: string;
  value: number;
  color: string;
}) {
  return (
    <div className="rounded-2xl border bg-white p-6">
      <p className="text-sm text-slate-500">{title}</p>

      <p className={`mt-3 text-4xl font-bold ${color}`}>
        {value}
      </p>
    </div>
  );
}