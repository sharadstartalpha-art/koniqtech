import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  canView,
  canEdit,
  canDelete,
  canCreate,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

const statusColors: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-700",
  in_progress: "bg-amber-100 text-amber-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700",
};

function money(value: unknown) {
  return Number(value ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function date(value: Date | null | undefined) {
  return value ? new Date(value).toLocaleDateString() : "-";
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border bg-white p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}

export default async function JobDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = session.user.orgId;
  const userId = session.user.id;

  if (!orgId || !userId) redirect("/welcome");

  const currentUser = await prisma.user.findFirst({
    where: { id: userId, orgId, status: "active" },
    include: {
      organizationRole: {
        include: { permissions: true },
      },
    },
  });

  if (!currentUser) redirect("/login");

  const roleName =
    currentUser.organizationRole?.name?.trim().toLowerCase() ?? "";
  const isOwner = roleName === "owner";
  const isTechnician = roleName === "technician";
  const permissions = currentUser.organizationRole?.permissions ?? [];

  const canViewJobs = canView(permissions, "Jobs", isOwner);
  const canEditJobs = canEdit(permissions, "Jobs", isOwner);
  const canDeleteJobs = canDelete(permissions, "Jobs", isOwner);
  const canViewCustomers = canView(permissions, "Customers", isOwner);
  const canViewInvoices = canView(permissions, "Invoices", isOwner);
  const canCreateInvoices = canCreate(permissions, "Invoices", isOwner);

  if (!canViewJobs) redirect("/dashboard");

  const { id } = await params;

  const job = await prisma.job.findFirst({
    where: { id, orgId },
    include: {
      customer: true,
      technician: true,
      dispatchJobs: {
        where: {
          dispatchBoard: { is: { orgId } },
        },
        orderBy: { createdAt: "desc" },
        include: {
          dispatchBoard: {
            select: { id: true, title: true, dispatchDate: true },
          },
          technician: true,
          vehicle: true,
        },
      },
      quote: true,
      invoices: { orderBy: { createdAt: "desc" } },
      tasks: { orderBy: { createdAt: "asc" } },
      milestones: { orderBy: { createdAt: "asc" } },
      materials: true,
      purchaseOrders: true,
      crewAssignments: { include: { crew: true } },
      changeOrders: true,
      punchItems: true,
      closeout: true,
    },
  });

  if (!job) notFound();

  // Job.technicianId is the legacy User relation.
  // DispatchJob and CrewAssignment use CrewMember, linked by CrewMember.userId.
  if (isTechnician) {
    const assignedToUser = job.technicianId === userId;
    const assignedThroughDispatch = job.dispatchJobs.some(
      (item) => item.technician?.userId === userId
    );
    const assignedThroughCrew = job.crewAssignments.some(
      (item) => item.crew.userId === userId
    );

    if (
      !assignedToUser &&
      !assignedThroughDispatch &&
      !assignedThroughCrew
    ) {
      notFound();
    }
  }

  const latestDispatch = job.dispatchJobs[0] ?? null;
  const displayedTechnician = latestDispatch
    ? latestDispatch.technician
    : job.technician;

  const completedTasks = job.tasks.filter(
    (task) => task.status === "completed"
  ).length;
  const completedMilestones = job.milestones.filter(
    (milestone) => milestone.completed
  ).length;
  const completedPunchItems = job.punchItems.filter(
    (item) => item.completed
  ).length;

  const totalItems =
    job.tasks.length + job.milestones.length + job.punchItems.length;
  const completedItems =
    completedTasks + completedMilestones + completedPunchItems;
  const progress =
    totalItems === 0 ? 0 : Math.round((completedItems / totalItems) * 100);

  const latestInvoice = job.invoices[0] ?? null;
  const totalCrew = job.crewAssignments.length;

  const linkClass =
    "text-sm font-medium text-blue-600 hover:underline";
  const actionClass =
    "rounded-xl border px-5 py-3 transition hover:bg-slate-50";

  return (
    <div className="space-y-8">
      {/* Header and permitted actions */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/jobs" className={linkClass}>
              ← Back to Jobs
            </Link>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                statusColors[job.status] ?? "bg-slate-100 text-slate-700"
              }`}
            >
              {job.status.replaceAll("_", " ")}
            </span>
          </div>
          <h1 className="mt-4 text-3xl font-bold sm:text-4xl">{job.title}</h1>
          <p className="mt-2 text-slate-500">
            Job ID{" "}
            <span className="rounded bg-slate-100 px-2 py-1 font-mono text-slate-700">
              {job.id.slice(0, 8).toUpperCase()}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {canEditJobs && (
            <Link href={`/jobs/${job.id}/edit`} className={actionClass}>
              Edit Job
            </Link>
          )}
          {canDeleteJobs && !isTechnician && (
            <Link
              href={`/jobs/${job.id}/delete`}
              className="rounded-xl border border-red-200 px-5 py-3 text-red-600 hover:bg-red-50"
            >
              Delete
            </Link>
          )}
          {canCreateInvoices && !isTechnician && (
            <Link
              href={`/jobs/${job.id}/invoices/create`}
              className="rounded-xl bg-emerald-600 px-5 py-3 font-medium text-white hover:bg-emerald-700"
            >
              Generate Invoice
            </Link>
          )}
        </div>
      </div>

      {/* Progress */}
      <Section title="Job Progress">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-medium">Overall completion</p>
            <p className="mt-1 text-sm text-slate-500">
              Based on completed tasks, milestones and punch items.
            </p>
          </div>
          <p className="text-3xl font-bold tabular-nums">{progress}%</p>
        </div>
        <div className="mt-5 h-4 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </Section>

      {/* Summary cards */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Tasks", `${completedTasks} / ${job.tasks.length}`],
          ["Milestones", `${completedMilestones} / ${job.milestones.length}`],
          ["Crew Members", String(totalCrew)],
          ["Material Requests", String(job.materials.length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border bg-white p-6">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Section title="Job Overview">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-sm text-slate-500">Job Title</p>
                <p className="mt-1 font-semibold">{job.title}</p>
              </div>
              <div>
                <p className="text-sm text-slate-500">Status</p>
                <span
                  className={`mt-1 inline-flex rounded-full px-3 py-1 text-sm font-medium capitalize ${
                    statusColors[job.status] ?? "bg-slate-100 text-slate-700"
                  }`}
                >
                  {job.status.replaceAll("_", " ")}
                </span>
              </div>
              <div>
                <p className="text-sm text-slate-500">Scheduled Date</p>
                <p className="mt-1 font-semibold">{date(job.scheduledDate)}</p>
              </div>
              <div>
                <p className="text-sm text-slate-500">Completed Date</p>
                <p className="mt-1 font-semibold">{date(job.completedDate)}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-sm text-slate-500">Notes</p>
                <p className="mt-1 whitespace-pre-wrap">
                  {job.notes || "No notes available."}
                </p>
              </div>
            </div>
          </Section>

          {canViewCustomers && !isTechnician && (
            <Section
              title="Customer"
              action={
                <Link href={`/customers/${job.customer.id}`} className={linkClass}>
                  View Customer
                </Link>
              }
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-sm text-slate-500">Name</p>
                  <p className="mt-1 font-semibold">
                    {job.customer.companyName ||
                      `${job.customer.firstName} ${job.customer.lastName ?? ""}`}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Phone</p>
                  <p className="mt-1">{job.customer.phone || "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Email</p>
                  <p className="mt-1">{job.customer.email || "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Address</p>
                  <p className="mt-1">{job.customer.address || "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">City</p>
                  <p className="mt-1">{job.customer.city || "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">State / ZIP</p>
                  <p className="mt-1">
                    {job.customer.state || "-"}
                    {job.customer.zip ? ` ${job.customer.zip}` : ""}
                  </p>
                </div>
              </div>
            </Section>
          )}
        </div>

        <div className="space-y-6">
          <Section title="Technician">
            <div className="space-y-4">
              <div>
                <p className="text-sm text-slate-500">Assigned Technician</p>
                <p className="mt-1 font-semibold">
                  {displayedTechnician?.name || "Unassigned"}
                </p>
              </div>
              {!isTechnician && (
                <>
                  <div>
                    <p className="text-sm text-slate-500">Email</p>
                    <p className="mt-1">{displayedTechnician?.email || "-"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Phone</p>
                    <p className="mt-1">{displayedTechnician?.phone || "-"}</p>
                  </div>
                </>
              )}
              {latestDispatch && (
                <div className="space-y-4 border-t pt-4">
                  <div>
                    <p className="text-sm text-slate-500">Dispatch Status</p>
                    <span className="mt-1 inline-flex rounded-full bg-blue-100 px-3 py-1 text-sm font-medium capitalize text-blue-700">
                      {latestDispatch.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Vehicle</p>
                    <p className="mt-1 font-medium">
                      {latestDispatch.vehicle
                        ? `${latestDispatch.vehicle.name} (${latestDispatch.vehicle.vehicleNumber})`
                        : "No vehicle assigned"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Priority</p>
                    <p className="mt-1 font-medium capitalize">
                      {latestDispatch.priority}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Estimated Arrival</p>
                    <p className="mt-1 font-medium">
                      {latestDispatch.estimatedArrival
                        ? latestDispatch.estimatedArrival.toLocaleString()
                        : "Not set"}
                    </p>
                  </div>
                  {!isTechnician && (
                    <div>
                      <p className="text-sm text-slate-500">Dispatch Board</p>
                      <Link
                        href={`/dispatch/${latestDispatch.dispatchBoard.id}`}
                        className="mt-1 inline-block font-medium text-blue-600 hover:underline"
                      >
                        {latestDispatch.dispatchBoard.title}
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Section>

          {!isTechnician && job.quote && (
            <Section
              title="Quote"
              action={
                <Link href={`/quotes/${job.quote.id}`} className={linkClass}>
                  View Quote
                </Link>
              }
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-sm text-slate-500">Quote Number</p>
                  <p className="mt-1 font-semibold">{job.quote.quoteNumber}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Status</p>
                  <p className="mt-1 capitalize">{job.quote.status}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Total</p>
                  <p className="mt-1 text-lg font-bold text-emerald-600">
                    ${money(job.quote.total)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Valid Until</p>
                  <p className="mt-1">{date(job.quote.validUntil)}</p>
                </div>
              </div>
            </Section>
          )}

          {!isTechnician && canViewInvoices && (
            <Section
              title="Latest Invoice"
              action={
                latestInvoice ? (
                  <Link
                    href={`/jobs/${job.id}/invoices/${latestInvoice.id}`}
                    className={linkClass}
                  >
                    View Invoice
                  </Link>
                ) : canCreateInvoices ? (
                  <Link
                    href={`/jobs/${job.id}/invoices/create`}
                    className={linkClass}
                  >
                    Create Invoice
                  </Link>
                ) : undefined
              }
            >
              {latestInvoice ? (
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <p className="text-sm text-slate-500">Invoice Number</p>
                    <p className="mt-1 font-semibold">
                      {latestInvoice.invoiceNumber}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Status</p>
                    <span className="mt-1 inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm capitalize">
                      {latestInvoice.status}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Total</p>
                    <p className="mt-1 text-lg font-bold text-emerald-600">
                      ${money(latestInvoice.total)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500">Due Date</p>
                    <p className="mt-1">{date(latestInvoice.dueDate)}</p>
                  </div>
                </div>
              ) : (
                <Empty>No invoice has been created yet.</Empty>
              )}
            </Section>
          )}
        </div>
      </div>

      {/* Operational detail sections are kept for managers. Technicians see
          their job progress and dispatch information, not management records. */}
      {!isTechnician && (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <Section
              title="Tasks"
              action={
                <Link href={`/jobs/${job.id}/tasks`} className={linkClass}>
                  Manage Tasks
                </Link>
              }
            >
              {job.tasks.length === 0 ? (
                <Empty>No tasks have been created.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-4 rounded-xl border p-4"
                    >
                      <div>
                        <p className="font-medium">{task.title}</p>
                        {task.dependsOnId && (
                          <p className="mt-1 text-xs text-slate-500">
                            Depends on another task
                          </p>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                          task.status === "completed"
                            ? "bg-emerald-100 text-emerald-700"
                            : task.status === "in_progress"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {task.status.replaceAll("_", " ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Milestones"
              action={
                <Link href={`/jobs/${job.id}/milestones`} className={linkClass}>
                  Manage Milestones
                </Link>
              }
            >
              {job.milestones.length === 0 ? (
                <Empty>No milestones available.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.milestones.map((milestone) => (
                    <div
                      key={milestone.id}
                      className="flex items-center justify-between gap-4 rounded-xl border p-4"
                    >
                      <div>
                        <p className="font-medium">{milestone.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {milestone.dueDate
                            ? `Due ${date(milestone.dueDate)}`
                            : "No due date"}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          milestone.completed
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {milestone.completed ? "Completed" : milestone.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Section
              title="Material Requests"
              action={
                <Link href={`/jobs/${job.id}/materials`} className={linkClass}>
                  Manage Materials
                </Link>
              }
            >
              {job.materials.length === 0 ? (
                <Empty>No material requests found.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.materials.map((material) => (
                    <div
                      key={material.id}
                      className="flex items-center justify-between gap-4 rounded-xl border p-4"
                    >
                      <div>
                        <p className="font-semibold">{material.name}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          Quantity: {Number(material.quantity)}
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">
                        {material.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Purchase Orders"
              action={
                <Link
                  href={`/jobs/${job.id}/purchase-orders`}
                  className={linkClass}
                >
                  View All
                </Link>
              }
            >
              {job.purchaseOrders.length === 0 ? (
                <Empty>No purchase orders linked to this job.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.purchaseOrders.map((po) => (
                    <div key={po.id} className="rounded-xl border p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="font-semibold">{po.orderNumber}</p>
                          <p className="mt-1 text-sm text-slate-500">
                            {po.expectedDate
                              ? `Expected ${date(po.expectedDate)}`
                              : "No expected date"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold text-emerald-600">
                            ${money(po.total)}
                          </p>
                          <span className="text-xs capitalize text-slate-500">
                            {po.status}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Section
              title="Crew Assignments"
              action={
                <Link href={`/jobs/${job.id}/crew`} className={linkClass}>
                  Manage Crew
                </Link>
              }
            >
              {job.crewAssignments.length === 0 ? (
                <Empty>No crew members assigned.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.crewAssignments.map((assignment) => (
                    <div
                      key={assignment.id}
                      className="flex items-center justify-between rounded-xl border p-4"
                    >
                      <div>
                        <p className="font-semibold">{assignment.crew.name}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          Assigned {date(assignment.assignedAt)}
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
                        Active
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Change Orders"
              action={
                <Link
                  href={`/jobs/${job.id}/change-orders`}
                  className={linkClass}
                >
                  Manage Change Orders
                </Link>
              }
            >
              {job.changeOrders.length === 0 ? (
                <Empty>No change orders found.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.changeOrders.map((changeOrder) => (
                    <div
                      key={changeOrder.id}
                      className="flex items-center justify-between rounded-xl border p-4"
                    >
                      <div>
                        <p className="font-semibold">{changeOrder.title}</p>
                        <p className="mt-1 text-sm capitalize text-slate-500">
                          {changeOrder.status}
                        </p>
                      </div>
                      <p className="text-lg font-bold text-emerald-600">
                        ${money(changeOrder.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Section
              title="Punch List"
              action={
                <Link href={`/jobs/${job.id}/punch`} className={linkClass}>
                  Manage Punch List
                </Link>
              }
            >
              {job.punchItems.length === 0 ? (
                <Empty>No punch list items.</Empty>
              ) : (
                <div className="space-y-3">
                  {job.punchItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border p-4"
                    >
                      <p className="font-medium">{item.title}</p>
                      <span
                        className={`rounded-full px-3 py-1 text-xs ${
                          item.completed
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {item.completed ? "Completed" : "Pending"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Closeout Package"
              action={
                <Link href={`/jobs/${job.id}/closeout`} className={linkClass}>
                  View Details
                </Link>
              }
            >
              {!job.closeout ? (
                <Empty>Closeout package has not been created.</Empty>
              ) : (
                <div className="space-y-3">
                  {[
                    ["Final Inspection", job.closeout.finalInspectionPassed ? "Passed" : "Pending"],
                    ["Customer Sign Off", job.closeout.customerSignOff ? "Completed" : "Pending"],
                    ["Warranty Uploaded", job.closeout.warrantyUploaded ? "Yes" : "No"],
                    ["Photos Uploaded", job.closeout.photosUploaded ? "Yes" : "No"],
                    ["Invoice Paid", job.closeout.invoicePaid ? "Paid" : "Outstanding"],
                    ["Completion Certificate", job.closeout.completionCertificate ? "Available" : "Missing"],
                    ["Completion Date", date(job.closeout.completionDate)],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-4 rounded-xl border p-4"
                    >
                      <span>{label}</span>
                      <span className="font-medium">{value}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>
        </>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Section
          title="Job Notes"
          action={
            canEditJobs ? (
              <Link href={`/jobs/${job.id}/edit`} className={linkClass}>
                Edit Notes
              </Link>
            ) : undefined
          }
        >
          {job.notes ? (
            <div className="whitespace-pre-wrap rounded-xl bg-slate-50 p-5">
              {job.notes}
            </div>
          ) : (
            <Empty>No notes have been added for this job.</Empty>
          )}
        </Section>

        <Section title="Project Summary">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["Tasks", job.tasks.length],
              ["Milestones", job.milestones.length],
              ["Materials", job.materials.length],
              ["Purchase Orders", job.purchaseOrders.length],
              ["Crew Members", job.crewAssignments.length],
              ["Punch Items", job.punchItems.length],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-bold">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-8">
            <h3 className="text-lg font-semibold">Quick Actions</h3>
            <div className="mt-4 grid gap-3">
              {canEditJobs && (
                <Link href={`/jobs/${job.id}/edit`} className={actionClass}>
                  Edit Job
                </Link>
              )}
              {!isTechnician && (
                <>
                  <Link href={`/jobs/${job.id}/tasks`} className={actionClass}>
                    Manage Tasks
                  </Link>
                  <Link
                    href={`/jobs/${job.id}/milestones`}
                    className={actionClass}
                  >
                    Manage Milestones
                  </Link>
                  {canCreateInvoices && (
                    <Link
                      href={`/jobs/${job.id}/invoices/create`}
                      className="rounded-xl bg-emerald-600 p-4 text-center font-medium text-white hover:bg-emerald-700"
                    >
                      Generate Invoice
                    </Link>
                  )}
                  <Link
                    href={`/jobs/${job.id}/purchase-orders/create`}
                    className={actionClass}
                  >
                    Create Purchase Order
                  </Link>
                </>
              )}
            </div>
          </div>
        </Section>
      </div>

      <Section title="Activity Timeline">
        <div className="space-y-5">
          <div className="flex gap-4">
            <div className="mt-1 h-3 w-3 rounded-full bg-blue-600" />
            <div>
              <p className="font-medium">Job Created</p>
              <p className="text-sm text-slate-500">
                {job.createdAt.toLocaleString()}
              </p>
            </div>
          </div>
          {job.scheduledDate && (
            <div className="flex gap-4">
              <div className="mt-1 h-3 w-3 rounded-full bg-amber-500" />
              <div>
                <p className="font-medium">Job Scheduled</p>
                <p className="text-sm text-slate-500">
                  {job.scheduledDate.toLocaleString()}
                </p>
              </div>
            </div>
          )}
          {job.completedDate && (
            <div className="flex gap-4">
              <div className="mt-1 h-3 w-3 rounded-full bg-emerald-600" />
              <div>
                <p className="font-medium">Job Completed</p>
                <p className="text-sm text-slate-500">
                  {job.completedDate.toLocaleString()}
                </p>
              </div>
            </div>
          )}
          {!isTechnician && latestInvoice && (
            <div className="flex gap-4">
              <div className="mt-1 h-3 w-3 rounded-full bg-purple-600" />
              <div>
                <p className="font-medium">Invoice Generated</p>
                <p className="text-sm text-slate-500">
                  {latestInvoice.invoiceNumber}
                </p>
              </div>
            </div>
          )}
        </div>
      </Section>

      <div className="flex flex-wrap justify-end gap-3 pt-4">
        <Link href="/jobs" className={actionClass}>
          Back to Jobs
        </Link>
        {canEditJobs && (
          <Link href={`/jobs/${job.id}/edit`} className={actionClass}>
            Edit Job
          </Link>
        )}
        {canCreateInvoices && !isTechnician && (
          <Link
            href={`/jobs/${job.id}/invoices/create`}
            className="rounded-xl bg-emerald-600 px-5 py-3 font-medium text-white hover:bg-emerald-700"
          >
            Generate Invoice
          </Link>
        )}
      </div>
    </div>
  );
}
