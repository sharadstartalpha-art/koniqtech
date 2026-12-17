
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import JobForm from "../../create/JobForm";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

const JOB_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
] as const;

const TECHNICIAN_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
] as const;

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  const raw = value?.toString().trim();
  if (!raw) return null;

  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00.000Z`)
    : new Date(raw);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Please enter a valid job date.");
  }

  return date;
}

function hasJobEditPermission(permissions: any[]) {
  return permissions.some(
    (permission) =>
      permission.module === "Jobs" && permission.canEdit === true
  );
}

/**
 * A job may be assigned to a technician through the legacy Job.technicianId,
 * the newer DispatchJob -> CrewMember.userId relation, or CrewAssignment.
 * Keep all three paths supported while older jobs are migrated.
 */
function isAssignedToTechnician(
  job: {
    technicianId: string | null;
    dispatchJobs: Array<{
      technician: { userId: string | null } | null;
    }>;
    crewAssignments: Array<{
      crew: { userId: string | null };
    }>;
  },
  userId: string
) {
  return (
    job.technicianId === userId ||
    job.dispatchJobs.some(
      (dispatch) => dispatch.technician?.userId === userId
    ) ||
    job.crewAssignments.some(
      (assignment) => assignment.crew.userId === userId
    )
  );
}

export default async function EditJobPage({ params }: PageProps) {
  const session = await auth();

  const sessionUser = session?.user as any;
  const orgId = sessionUser?.orgId;
  const userId = sessionUser?.id;

  if (!userId || !orgId) {
    redirect("/login");
  }

  const { id } = await params;

  // Always verify the logged-in user and their permissions from the database.
  const currentUser = await prisma.user.findFirst({
    where: {
      id: userId,
      orgId,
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

  if (!currentUser) {
    redirect("/login");
  }

  const roleName = (
    currentUser.organizationRole?.name ||
    sessionUser.organizationRole ||
    sessionUser.employeeRole ||
    ""
  ).toLowerCase();

  const isOwner = roleName === "owner";
  const isTechnician = roleName === "technician";

  const permissions = currentUser.organizationRole?.permissions ?? [];

  if (!isOwner && !hasJobEditPermission(permissions)) {
    redirect("/dashboard");
  }

  const job = await prisma.job.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      customer: true,
      technician: true,
      quote: true,
      dispatchJobs: {
        where: {
          dispatchBoard: {
            is: { orgId },
          },
        },
        select: {
          technician: {
            select: {
              userId: true,
            },
          },
        },
      },
      crewAssignments: {
        select: {
          crew: {
            select: {
              userId: true,
            },
          },
        },
      },
    },
  });

  if (!job) {
    notFound();
  }

  // A technician can access a job assigned through any supported assignment path.
  if (isTechnician && !isAssignedToTechnician(job, userId)) {
    notFound();
  }

  // Technicians do not need customer, technician or quote selection lists.
  const [customers, technicians, quotes] = isTechnician
    ? [[], [], []]
    : await Promise.all([
        prisma.customer.findMany({
          where: { orgId },
          orderBy: { firstName: "asc" },
        }),
        prisma.user.findMany({
          where: {
            orgId,
            OR: [
              { status: "active" },
              ...(job.technicianId ? [{ id: job.technicianId }] : []),
            ],
          },
          orderBy: { name: "asc" },
        }),
        prisma.quote.findMany({
          where: { orgId },
          orderBy: { createdAt: "desc" },
        }),
      ]);

  async function updateJob(formData: FormData): Promise<void> {
    "use server";

    const currentSession = await auth();
    const currentSessionUser = currentSession?.user as any;

    const currentUserId = currentSessionUser?.id;
    const currentOrgId = currentSessionUser?.orgId;

    if (!currentUserId || !currentOrgId) {
      redirect("/login");
    }

    // Recheck the user and role inside the server action.
    // Never rely only on the page-level permission check.
    const actionUser = await prisma.user.findFirst({
      where: {
        id: currentUserId,
        orgId: currentOrgId,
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

    if (!actionUser) {
      redirect("/login");
    }

    const actionRole = (
      actionUser.organizationRole?.name ||
      currentSessionUser.organizationRole ||
      currentSessionUser.employeeRole ||
      ""
    ).toLowerCase();

    const actionIsOwner = actionRole === "owner";
    const actionIsTechnician = actionRole === "technician";
    const actionPermissions = actionUser.organizationRole?.permissions ?? [];

    if (
      !actionIsOwner &&
      !hasJobEditPermission(actionPermissions)
    ) {
      throw new Error("You do not have permission to edit jobs.");
    }

    // Fetch the latest job again to prevent stale or unauthorized updates.
    const existingJob = await prisma.job.findFirst({
      where: {
        id,
        orgId: currentOrgId,
      },
      select: {
        id: true,
        technicianId: true,
        dispatchJobs: {
          where: {
            dispatchBoard: {
              is: { orgId: currentOrgId },
            },
          },
          select: {
            technician: {
              select: {
                userId: true,
              },
            },
          },
        },
        crewAssignments: {
          select: {
            crew: {
              select: {
                userId: true,
              },
            },
          },
        },
      },
    });

    if (!existingJob) {
      notFound();
    }

    // TECHNICIAN: only update a job assigned through one of the supported
    // assignment paths. Dispatch assignment is linked through CrewMember.userId.
    if (actionIsTechnician) {
      if (!isAssignedToTechnician(existingJob, currentUserId)) {
        notFound();
      }

      const submittedStatus =
        formData.get("status")?.toString().trim() ?? "";

      if (
        !(TECHNICIAN_STATUSES as readonly string[]).includes(
          submittedStatus
        )
      ) {
        throw new Error("The selected job status is not allowed.");
      }

      const status =
        submittedStatus as (typeof TECHNICIAN_STATUSES)[number];

      const enteredCompletedDate = parseOptionalDate(
        formData.get("completedDate")
      );

      const completedDate =
        status === "completed"
          ? enteredCompletedDate ?? new Date()
          : null;

      const notes =
        formData.get("notes")?.toString().trim() ?? "";

      // IMPORTANT:
      // This update intentionally does not accept title, customerId,
      // technicianId, quoteId or scheduledDate from the browser.
      const result = await prisma.job.updateMany({
        // The assignment was revalidated immediately above. Do not constrain
        // this update to Job.technicianId because dispatch-based assignments
        // are stored on DispatchJob -> CrewMember instead.
        where: {
          id,
          orgId: currentOrgId,
        },
        data: {
          status,
          completedDate,
          notes: notes || null,
        },
      });

      if (result.count !== 1) {
        notFound();
      }

      redirect(`/jobs/${id}`);
    }

    // OWNER / OTHER AUTHORIZED EDITOR: retain the existing full edit workflow.
    const title = formData.get("title")?.toString().trim() ?? "";
    const customerId =
      formData.get("customerId")?.toString().trim() ?? "";
    const technicianId =
      formData.get("technicianId")?.toString().trim() ?? "";
    const quoteId = formData.get("quoteId")?.toString().trim() ?? "";

    const submittedStatus =
      formData.get("status")?.toString().trim() ?? "scheduled";

    const notes = formData.get("notes")?.toString().trim() ?? "";

    if (!title || !customerId) {
      throw new Error("Job title and customer are required.");
    }

    if (!(JOB_STATUSES as readonly string[]).includes(submittedStatus)) {
      throw new Error("The selected job status is invalid.");
    }

    const status = submittedStatus as (typeof JOB_STATUSES)[number];

    const scheduledDate = parseOptionalDate(
      formData.get("scheduledDate")
    );

    const enteredCompletedDate = parseOptionalDate(
      formData.get("completedDate")
    );

    const completedDate =
      status === "completed"
        ? enteredCompletedDate ?? new Date()
        : null;

    const selectedCustomer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        orgId: currentOrgId,
      },
      select: { id: true },
    });

    if (!selectedCustomer) {
      throw new Error(
        "The selected customer was not found in this organization."
      );
    }

    if (technicianId) {
      const selectedTechnician = await prisma.user.findFirst({
        where: {
          id: technicianId,
          orgId: currentOrgId,
        },
        select: { id: true },
      });

      if (!selectedTechnician) {
        throw new Error(
          "The selected technician was not found in this organization."
        );
      }
    }

    if (quoteId) {
      const selectedQuote = await prisma.quote.findFirst({
        where: {
          id: quoteId,
          orgId: currentOrgId,
          customerId,
        },
        select: { id: true },
      });

      if (!selectedQuote) {
        throw new Error(
          "The selected quote does not belong to this customer and organization."
        );
      }
    }

    const result = await prisma.job.updateMany({
      where: {
        id,
        orgId: currentOrgId,
      },
      data: {
        title,
        customerId,
        technicianId: technicianId || null,
        quoteId: quoteId || null,
        status,
        scheduledDate,
        completedDate,
        notes: notes || null,
      },
    });

    if (result.count !== 1) {
      notFound();
    }

    redirect(`/jobs/${id}`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 sm:px-6">
      <div>
        <h1 className="text-3xl font-semibold sm:text-4xl">
          Edit Job
        </h1>

        <p className="mt-2 text-slate-500">
          {isTechnician
            ? "Update the progress and work notes for your assigned job."
            : "Update job information, technician assignment, schedule and project details."}
        </p>
      </div>

      <JobForm
        customers={customers}
        technicians={technicians}
        quotes={quotes}
        restrictedMode={isTechnician}
        job={{
          id: job.id,
          title: job.title,
          customerId: job.customerId,
          technicianId: job.technicianId ?? "",
          quoteId: job.quoteId ?? "",
          status: job.status,
          scheduledDate: job.scheduledDate
            ? job.scheduledDate.toISOString().split("T")[0]
            : "",
          completedDate: job.completedDate
            ? job.completedDate.toISOString().split("T")[0]
            : "",
          notes: job.notes ?? "",
        }}
        action={updateJob}
        submitLabel="Save Changes"
      />
    </div>
  );
}
