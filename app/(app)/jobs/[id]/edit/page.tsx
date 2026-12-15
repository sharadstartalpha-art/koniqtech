import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";

import { notFound, redirect } from "next/navigation";

import JobForm from "../../create/JobForm";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    id: string;
  }>;
}

const JOB_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
] as const;

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  const raw = value?.toString().trim();
  if (!raw) return null;

  // JobForm date inputs submit YYYY-MM-DD. Use a stable UTC date
  // to avoid changing the selected calendar day across server timezones.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00.000Z`)
    : new Date(raw);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Please enter a valid job date.");
  }

  return date;
}

export default async function EditJobPage({ params }: PageProps) {
  const session = await auth();
  const orgId = (session?.user as any)?.orgId as string | undefined;

  if (!session?.user || !orgId) {
    redirect("/login");
  }

  const { id } = await params;

  const job = await prisma.job.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      customer: true,
      technician: true,
      quote: true,
    },
  });

  if (!job) {
    notFound();
  }

  const [customers, technicians, quotes] = await Promise.all([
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
    const currentOrgId = (currentSession?.user as any)?.orgId as
      | string
      | undefined;

    if (!currentSession?.user || !currentOrgId) {
      redirect("/login");
    }

    const title = formData.get("title")?.toString().trim() ?? "";
    const customerId = formData.get("customerId")?.toString().trim() ?? "";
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
    const scheduledDate = parseOptionalDate(formData.get("scheduledDate"));
    const enteredCompletedDate = parseOptionalDate(
      formData.get("completedDate")
    );
    const completedDate =
      status === "completed"
        ? enteredCompletedDate ?? new Date()
        : null;

    // Validate every selected relation against the current organization.
    const selectedCustomer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        orgId: currentOrgId,
      },
      select: { id: true },
    });

    if (!selectedCustomer) {
      throw new Error("The selected customer was not found in this organization.");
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
        throw new Error("The selected technician was not found in this organization.");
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
        throw new Error("The selected quote does not belong to this customer and organization.");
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
        <h1 className="text-3xl font-semibold sm:text-4xl">Edit Job</h1>
        <p className="mt-2 text-slate-500">
          Update job information, technician assignment, schedule and project details.
        </p>
      </div>

      <JobForm
        customers={customers}
        technicians={technicians}
        quotes={quotes}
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
