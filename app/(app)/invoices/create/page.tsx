
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import InvoiceForm from "./InvoiceForm";

export const dynamic = "force-dynamic";

export default async function CreateInvoicePage() {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = session.user.orgId;

  if (!orgId) redirect("/welcome");

  const [customers, jobs] = await Promise.all([
    prisma.customer.findMany({
      where: { orgId },
      orderBy: { firstName: "asc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        companyName: true,
      },
    }),

    prisma.job.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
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
            Create Invoice
          </h1>
          <p className="mt-2 text-slate-500">
            Generate a new customer invoice.
          </p>
        </div>

        <Link
          href="/invoices"
          className="w-fit rounded-xl border px-5 py-3 hover:bg-slate-100"
        >
          Back
        </Link>
      </div>

      <InvoiceForm customers={customers} jobs={formJobs} />
    </div>
  );
}
