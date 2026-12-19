
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { notFound, redirect } from "next/navigation";
import InvoiceForm from "../../create/InvoiceForm";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function EditInvoicePage({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = session.user.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const { id } = await params;

  const [invoice, customers, jobs] = await Promise.all([
    prisma.invoice.findFirst({
      where: {
        id,
        orgId,
      },
    }),

    prisma.customer.findMany({
      where: {
        orgId,
      },
      orderBy: {
        firstName: "asc",
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        companyName: true,
      },
    }),

    prisma.job.findMany({
      where: {
        orgId,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        title: true,
        customerId: true,
        quote: {
          select: {
            id: true,
            quoteNumber: true,
            status: true,
            subtotal: true,
            tax: true,
            total: true,
          },
        },
      },
    }),
  ]);

  if (!invoice) {
    notFound();
  }

  // Convert Prisma Decimal values into numbers for the client component.
  const formJobs = jobs.map((job) => ({
    ...job,
    quote: job.quote
      ? {
          ...job.quote,
          subtotal: Number(job.quote.subtotal),
          tax: Number(job.quote.tax),
          total: Number(job.quote.total),
        }
      : null,
  }));

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold sm:text-5xl">
            Edit Invoice
          </h1>

          <p className="mt-2 text-slate-500">
            Update invoice information.
          </p>
        </div>

        <Link
          href={`/invoices/${invoice.id}`}
          className="w-fit rounded-xl border px-5 py-3 hover:bg-slate-100"
        >
          ← Back
        </Link>
      </div>

      <InvoiceForm
        customers={customers}
        jobs={formJobs}
        invoice={{
          id: invoice.id,
          customerId: invoice.customerId,
          jobId: invoice.jobId,
          invoiceNumber: invoice.invoiceNumber,
          subtotal: Number(invoice.subtotal),
          tax: Number(invoice.tax),
          total: Number(invoice.total),
          dueDate: invoice.dueDate
            ? invoice.dueDate.toISOString().split("T")[0]
            : "",
          status: invoice.status,
        }}
      />
    </div>
  );
}
