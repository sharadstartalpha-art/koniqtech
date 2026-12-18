
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    purchaseOrderId: string;
  }>;
}

function badgeColor(status: string) {
  switch (status.toLowerCase()) {
    case "draft":
      return "bg-slate-100 text-slate-700";
    case "ordered":
      return "bg-blue-100 text-blue-700";
    case "received":
      return "bg-green-100 text-green-700";
    case "cancelled":
      return "bg-red-100 text-red-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function money(value: { toLocaleString: (locale?: string, options?: Intl.NumberFormatOptions) => string }) {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default async function PurchaseOrderPage({
  params,
}: PageProps) {
  const { purchaseOrderId } = await params;

  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const purchaseOrder = await prisma.purchaseOrder.findFirst({
    where: {
      id: purchaseOrderId,
      orgId,
    },
    include: {
      vendor: {
        select: {
          id: true,
          companyName: true,
          contactPerson: true,
          email: true,
          phone: true,
          paymentTerms: true,
        },
      },
      job: {
        select: {
          id: true,
          title: true,
        },
      },
      items: {
        include: {
          inventoryItem: {
            select: {
              id: true,
              name: true,
              sku: true,
            },
          },
        },
        orderBy: {
          description: "asc",
        },
      },
    },
  });

  if (!purchaseOrder) {
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 sm:space-y-8">

      {/* Header */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <Link
            href="/purchase-orders"
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            ← Back to Purchase Orders
          </Link>

          <h1 className="mt-3 break-all text-2xl font-bold sm:text-3xl lg:text-4xl">
            {purchaseOrder.orderNumber}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold capitalize ${badgeColor(
                purchaseOrder.status
              )}`}
            >
              {purchaseOrder.status}
            </span>

            {purchaseOrder.job && (
              <Link
                href={`/jobs/${purchaseOrder.job.id}`}
                className="break-words text-sm text-blue-600 hover:underline"
              >
                {purchaseOrder.job.title}
              </Link>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-3">
          <Link
            href={`/purchase-orders/${purchaseOrder.id}/edit`}
            className="rounded-xl border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-100"
          >
            Edit
          </Link>

          <Link
            href={`/purchase-orders/${purchaseOrder.id}/delete`}
            className="rounded-xl border border-red-300 px-5 py-3 text-center font-medium text-red-600 hover:bg-red-50"
          >
            Delete
          </Link>
        </div>
      </div>

      {/* Main details and financial summary */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">

        <div className="min-w-0 space-y-6 lg:col-span-2">

          {/* Purchase Order Details */}
          <section className="min-w-0 rounded-3xl border bg-white p-5 sm:p-8">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Purchase Order Details
            </h2>

            <dl className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-sm text-slate-500">Order Number</dt>
                <dd className="mt-1 break-all font-semibold">
                  {purchaseOrder.orderNumber}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Status</dt>
                <dd className="mt-1 capitalize">
                  {purchaseOrder.status}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Ordered Date</dt>
                <dd className="mt-1">
                  {purchaseOrder.orderedAt
                    ? purchaseOrder.orderedAt.toLocaleDateString()
                    : "Not Set"}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">
                  Expected Delivery
                </dt>
                <dd className="mt-1">
                  {purchaseOrder.expectedDate
                    ? purchaseOrder.expectedDate.toLocaleDateString()
                    : "Not Set"}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Received Date</dt>
                <dd className="mt-1">
                  {purchaseOrder.receivedAt
                    ? purchaseOrder.receivedAt.toLocaleDateString()
                    : "Not Received"}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Created</dt>
                <dd className="mt-1">
                  {purchaseOrder.createdAt.toLocaleDateString()}
                </dd>
              </div>
            </dl>
          </section>

          {/* Vendor Information */}
          <section className="min-w-0 rounded-3xl border bg-white p-5 sm:p-8">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Vendor Information
            </h2>

            <dl className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-500">Company</dt>
                <dd className="mt-1 break-words font-semibold">
                  {purchaseOrder.vendor.companyName}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Contact Person</dt>
                <dd className="mt-1">
                  {purchaseOrder.vendor.contactPerson ?? "—"}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-sm text-slate-500">Email</dt>
                <dd className="mt-1 break-all">
                  {purchaseOrder.vendor.email ?? "—"}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Phone</dt>
                <dd className="mt-1 break-words">
                  {purchaseOrder.vendor.phone ?? "—"}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-slate-500">Payment Terms</dt>
                <dd className="mt-1">
                  {purchaseOrder.vendor.paymentTerms ?? "—"}
                </dd>
              </div>

              {purchaseOrder.job && (
                <div className="min-w-0">
                  <dt className="text-sm text-slate-500">Related Job</dt>
                  <dd className="mt-1 break-words">
                    <Link
                      href={`/jobs/${purchaseOrder.job.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      {purchaseOrder.job.title}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Notes */}
          <section className="min-w-0 rounded-3xl border bg-white p-5 sm:p-8">
            <h2 className="text-xl font-semibold sm:text-2xl">Notes</h2>

            <div className="mt-5 whitespace-pre-wrap break-words leading-7 text-slate-700">
              {purchaseOrder.notes || "No notes available."}
            </div>
          </section>
        </div>

        {/* Right Column */}
        <aside className="min-w-0 space-y-6">

          {/* Financial Summary */}
          <section className="rounded-3xl border bg-white p-5 sm:p-7">
            <h2 className="text-xl font-semibold">
              Financial Summary
            </h2>

            <div className="mt-7 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Subtotal</span>
                <strong className="text-right">
                  {money(purchaseOrder.subtotal)}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Tax</span>
                <strong className="text-right">
                  {money(purchaseOrder.tax)}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Discount</span>
                <strong className="text-right">
                  {money(purchaseOrder.discount)}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Shipping</span>
                <strong className="text-right">
                  {money(purchaseOrder.shipping)}
                </strong>
              </div>

              <hr />

              <div className="flex items-center justify-between gap-3 text-lg font-bold">
                <span>Total</span>
                <span className="text-right">
                  {money(purchaseOrder.total)}
                </span>
              </div>
            </div>
          </section>

          {/* Summary */}
          <section className="rounded-3xl border border-blue-100 bg-blue-50 p-5 sm:p-7">
            <h2 className="text-xl font-semibold text-blue-900">
              Summary
            </h2>

            <div className="mt-5 space-y-4 break-words text-sm leading-7 text-blue-800">
              <p>
                Vendor:{" "}
                <strong>{purchaseOrder.vendor.companyName}</strong>
              </p>

              {purchaseOrder.job && (
                <p>
                  Related Job:{" "}
                  <strong>{purchaseOrder.job.title}</strong>
                </p>
              )}

              <p>
                Total Line Items:{" "}
                <strong>{purchaseOrder.items.length}</strong>
              </p>

              <p>
                Purchase Order Value:{" "}
                <strong>{money(purchaseOrder.total)}</strong>
              </p>
            </div>
          </section>
        </aside>
      </div>

      {/* Full-width Purchase Order Items */}
      <section className="min-w-0 overflow-hidden rounded-3xl border bg-white p-5 sm:p-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Purchase Order Items
          </h2>

          <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-sm">
            {purchaseOrder.items.length} Item
            {purchaseOrder.items.length === 1 ? "" : "s"}
          </span>
        </div>

        {purchaseOrder.items.length === 0 ? (
          <div className="py-12 text-center text-slate-500">
            No purchase order items found.
          </div>
        ) : (
          <div className="mt-6 w-full overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="border-b bg-slate-50">
                <tr>
                  <th className="px-4 py-4 text-left font-semibold">
                    Description
                  </th>
                  <th className="px-4 py-4 text-left font-semibold">
                    Inventory Item
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Qty
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Unit Price
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Tax
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Total
                  </th>
                </tr>
              </thead>

              <tbody>
                {purchaseOrder.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b last:border-b-0 hover:bg-slate-50"
                  >
                    <td className="max-w-xs break-words px-4 py-4">
                      {item.description}
                    </td>

                    <td className="max-w-xs break-words px-4 py-4">
                      {item.inventoryItem
                        ? `${item.inventoryItem.name}${
                            item.inventoryItem.sku
                              ? ` (${item.inventoryItem.sku})`
                              : ""
                          }`
                        : "—"}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      {item.quantity}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      {money(item.unitPrice)}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      {money(item.tax)}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right font-semibold">
                      {money(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {purchaseOrder.items.length > 0 && (
          <p className="mt-3 text-xs text-slate-500 sm:hidden">
            Swipe horizontally to view all item columns.
          </p>
        )}
      </section>
    </div>
  );
}
