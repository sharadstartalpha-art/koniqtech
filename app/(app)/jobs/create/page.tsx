
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any)?.orgId;

  if (!orgId) {
    redirect("/login");
  }

  const [customers, quotes] = await Promise.all([
    prisma.customer.findMany({
      where: {
        orgId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        companyName: true,
      },
      orderBy: {
        firstName: "asc",
      },
    }),

    prisma.quote.findMany({
      where: {
        orgId,
        status: "approved",
      },
      select: {
        id: true,
        quoteNumber: true,
        customerId: true,
        total: true,
        customer: {
          select: {
            firstName: true,
            lastName: true,
            companyName: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    }),
  ]);

  async function createJob(formData: FormData) {
    "use server";

    const currentSession = await auth();

    if (!currentSession?.user) {
      redirect("/login");
    }

    const currentOrgId = (currentSession.user as any)?.orgId;

    if (!currentOrgId) {
      throw new Error("Organization not found.");
    }

    const customerId = String(
      formData.get("customerId") ?? ""
    ).trim();

    const title = String(
      formData.get("title") ?? ""
    ).trim();

    const quoteId = String(
      formData.get("quoteId") ?? ""
    ).trim();

    const status = String(
      formData.get("status") ?? "scheduled"
    );

    if (!customerId || !title) {
      throw new Error("Customer and job title are required.");
    }

    const allowedStatuses = [
      "scheduled",
      "in_progress",
      "completed",
      "cancelled",
    ];

    if (!allowedStatuses.includes(status)) {
      throw new Error("Invalid job status.");
    }

    // Verify customer belongs to this organization.
    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        orgId: currentOrgId,
      },
      select: {
        id: true,
      },
    });

    if (!customer) {
      throw new Error("Invalid customer selected.");
    }

    let locationId: string | null = null;

    // If a quote is selected, verify it is approved
    // and belongs to the selected customer.
    if (quoteId) {
      const quote = await prisma.quote.findFirst({
        where: {
          id: quoteId,
          orgId: currentOrgId,
          customerId,
          status: "approved",
        },
        select: {
          id: true,
          locationId: true,
        },
      });

      if (!quote) {
        throw new Error(
          "The selected quote is not approved or does not belong to this customer."
        );
      }

      // Use the same location as the approved quote.
      locationId = quote.locationId;

      // Prevent one job from being linked to a quote
      // that is already assigned to another job.
      const existingJob = await prisma.job.findFirst({
        where: {
          orgId: currentOrgId,
          quoteId: quote.id,
        },
        select: {
          id: true,
        },
      });

      if (existingJob) {
        throw new Error(
          "This quote is already linked to another job."
        );
      }
    } else {
      // No quote selected: use the organization's
      // active default location.
      const location = await prisma.organizationLocation.findFirst({
        where: {
          orgId: currentOrgId,
          active: true,
        },
        orderBy: [
          {
            isDefault: "desc",
          },
          {
            createdAt: "asc",
          },
        ],
        select: {
          id: true,
        },
      });

      if (!location) {
        throw new Error(
          "No active location is configured for this organization."
        );
      }

      locationId = location.id;
    }

    if (!locationId) {
      throw new Error("A valid job location could not be determined.");
    }

    await prisma.job.create({
      data: {
        orgId: currentOrgId,
        locationId,
        customerId,
        title,
        status: status as any,
        quoteId: quoteId || null,
      },
    });

    redirect("/jobs");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="rounded-3xl border bg-white p-6 sm:p-10">
        <h1 className="mb-10 text-3xl font-bold sm:text-5xl">
          Create Job
        </h1>

        <form action={createJob} className="space-y-6">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Job Title
            </label>

            <input
              name="title"
              placeholder="Example: HVAC Installation"
              required
              className="h-14 w-full rounded-2xl border px-5"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Customer
            </label>

            <select
              name="customerId"
              required
              defaultValue=""
              className="h-14 w-full rounded-2xl border px-5"
            >
              <option value="" disabled>
                Select customer
              </option>

              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.companyName ??
                    `${customer.firstName} ${customer.lastName ?? ""}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Approved Quote
            </label>

            <select
              name="quoteId"
              defaultValue=""
              className="h-14 w-full rounded-2xl border px-5"
            >
              <option value="">
                No Quote
              </option>

              {quotes.map((quote) => {
                const customerName =
                  quote.customer.companyName ??
                  `${quote.customer.firstName} ${quote.customer.lastName ?? ""}`;

                return (
                  <option key={quote.id} value={quote.id}>
                    {quote.quoteNumber} — {customerName} — $
                    {Number(quote.total).toLocaleString("en-US")}
                  </option>
                );
              })}
            </select>

            <p className="mt-2 text-sm text-slate-500">
              Only approved quotes are available. The selected quote
              must belong to the customer chosen above.
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Job Status
            </label>

            <select
              name="status"
              defaultValue="scheduled"
              className="h-14 w-full rounded-2xl border px-5"
            >
              <option value="scheduled">Scheduled</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-4 border-t pt-6">
            <a
              href="/jobs"
              className="rounded-2xl border px-8 py-4 hover:bg-slate-50"
            >
              Cancel
            </a>

            <button
              type="submit"
              className="h-14 rounded-2xl bg-blue-600 px-8 font-medium text-white hover:bg-blue-700"
            >
              Create Job
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
