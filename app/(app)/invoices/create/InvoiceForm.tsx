
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { InvoiceStatus } from "@prisma/client";

interface Customer {
  id: string;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

interface Job {
  id: string;
  title: string;
  customerId: string;
  quote: {
    id: string;
    quoteNumber: string;
    status: string;
    subtotal: number;
    tax: number;
    total: number;
  } | null;
}

interface InvoiceData {
  id: string;
  customerId: string;
  jobId: string;
  invoiceNumber: string;
  subtotal: number;
  tax: number;
  total: number;
  dueDate: string | null;
  status: InvoiceStatus;
}

interface Props {
  customers: Customer[];
  jobs: Job[];
  invoice?: InvoiceData;
}

const money = (value: number) =>
  `$${Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function InvoiceForm({
  customers,
  jobs,
  invoice,
}: Props) {
  const router = useRouter();

  const isEditing = Boolean(invoice);

  const [loading, setLoading] = useState(false);

  const [customerId, setCustomerId] = useState(
    invoice?.customerId ?? ""
  );

  const [jobId, setJobId] = useState(
    invoice?.jobId ?? ""
  );

  const [invoiceNumber, setInvoiceNumber] = useState(
    invoice?.invoiceNumber ?? `INV-${Date.now()}`
  );

  const [status, setStatus] = useState<InvoiceStatus>(
    invoice?.status ?? InvoiceStatus.draft
  );

  const [dueDate, setDueDate] = useState(
    invoice?.dueDate
      ? invoice.dueDate.substring(0, 10)
      : ""
  );

  const [error, setError] = useState("");

  const filteredJobs = useMemo(
    () => jobs.filter((job) => job.customerId === customerId),
    [jobs, customerId]
  );

  const selectedJob = jobs.find(
    (job) => job.id === jobId
  );

  const approvedQuote =
    selectedJob?.quote?.status === "approved"
      ? selectedJob.quote
      : null;

  const subtotal = approvedQuote?.subtotal ?? 0;
  const tax = approvedQuote?.tax ?? 0;
  const total = approvedQuote?.total ?? subtotal + tax;

  function handleCustomerChange(value: string) {
    setCustomerId(value);
    setJobId("");
    setError("");
  }

  function handleJobChange(value: string) {
    setJobId(value);
    setError("");

    const job = jobs.find((item) => item.id === value);

    if (!value) return;

    if (!job?.quote) {
      setError(
        "This job does not have a linked quote. Please create and approve a quote first."
      );
    } else if (job.quote.status !== "approved") {
      setError(
        `The linked quote (${job.quote.quoteNumber}) is ${job.quote.status}. Only approved quotes can be invoiced.`
      );
    }
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError("");

    if (!customerId || !jobId || !invoiceNumber.trim()) {
      setError(
        "Please select a customer, job and enter an invoice number."
      );
      return;
    }

    if (!approvedQuote) {
      setError(
        "An approved quote is required before saving this invoice."
      );
      return;
    }

    setLoading(true);

    try {
      const url = isEditing
        ? `/api/invoices/${invoice!.id}`
        : "/api/invoices";

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customerId,
          jobId,
          invoiceNumber: invoiceNumber.trim(),
          status,
          dueDate: dueDate || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            `Unable to ${isEditing ? "update" : "create"} invoice.`
        );
      }

      router.push(`/invoices/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100";

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <section className="rounded-3xl border bg-white p-5 sm:p-8">
        <h2 className="mb-7 text-xl font-bold sm:text-2xl">
          Invoice Details
        </h2>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label className="mb-2 block font-medium">
              Customer
            </label>

            <select
              value={customerId}
              onChange={(e) =>
                handleCustomerChange(e.target.value)
              }
              className={inputClass}
              required
            >
              <option value="">Select Customer</option>

              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.companyName ||
                    `${customer.firstName ?? ""} ${
                      customer.lastName ?? ""
                    }`.trim()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Job
            </label>

            <select
              value={jobId}
              onChange={(e) =>
                handleJobChange(e.target.value)
              }
              className={inputClass}
              required
              disabled={!customerId}
            >
              <option value="">
                {!customerId
                  ? "Select customer first"
                  : "Select Job"}
              </option>

              {filteredJobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Invoice Number
            </label>

            <input
              value={invoiceNumber}
              onChange={(e) =>
                setInvoiceNumber(e.target.value)
              }
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Status
            </label>

            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as InvoiceStatus)
              }
              className={inputClass}
            >
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Due Date
            </label>

            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-3xl border bg-white p-5 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold sm:text-2xl">
            Invoice Amounts
          </h2>

          {approvedQuote && (
            <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-700">
              Approved Quote
            </span>
          )}
        </div>

        {approvedQuote ? (
          <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4">
            <p className="font-semibold text-green-900">
              Quote: {approvedQuote.quoteNumber}
            </p>

            <p className="mt-1 text-sm text-green-800">
              Amounts loaded from the approved job quote.
            </p>
          </div>
        ) : (
          <div className="mb-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600">
            {jobId
              ? error || "An approved quote is required."
              : "Select a customer and job to load the approved quote amounts."}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div>
            <label className="mb-2 block font-medium">
              Subtotal
            </label>

            <input
              value={money(subtotal)}
              readOnly
              className={`${inputClass} bg-slate-100 font-semibold`}
            />
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Tax
            </label>

            <input
              value={money(tax)}
              readOnly
              className={`${inputClass} bg-slate-100 font-semibold`}
            />
          </div>

          <div>
            <label className="mb-2 block font-medium">
              Total
            </label>

            <input
              value={money(total)}
              readOnly
              className={`${inputClass} bg-slate-100 font-bold text-green-700`}
            />
          </div>
        </div>

        <div className="mt-8 rounded-2xl border bg-slate-50 p-5 sm:p-8">
          <h3 className="mb-6 text-lg font-bold">
            Invoice Summary
          </h3>

          <div className="space-y-4">
            <div className="flex justify-between gap-4">
              <span className="text-slate-600">Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>

            <div className="flex justify-between gap-4">
              <span className="text-slate-600">Tax</span>
              <strong>{money(tax)}</strong>
            </div>

            <div className="flex justify-between gap-4 border-t pt-4">
              <span className="text-lg font-bold">Total</span>

              <span className="text-2xl font-bold text-green-600">
                {money(total)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="submit"
          disabled={loading || !approvedQuote}
          className="rounded-2xl bg-orange-600 px-8 py-4 font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {loading
            ? isEditing
              ? "Updating Invoice..."
              : "Creating Invoice..."
            : isEditing
              ? "Update Invoice"
              : "Create Invoice"}
        </button>

        <button
          type="button"
          onClick={() => router.push("/invoices")}
          disabled={loading}
          className="rounded-2xl border border-slate-300 px-8 py-4 font-semibold hover:bg-slate-100"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
