
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  canView,
  canCreate,
  canEdit,
  canDelete,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    search?: string;
    status?: string;
    vendor?: string;
    page?: string;
  }>;
}

const PAGE_SIZE = 20;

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

function money(value: number) {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function PurchaseOrdersPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const dbUser = await prisma.user.findUnique({
    where: {
      email: session.user.email!,
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  });

  if (!dbUser) {
    redirect("/login");
  }

  const permissions =
    dbUser.organizationRole?.permissions ?? [];

  const isOwner =
    dbUser.organizationRole?.name === "Owner";

  if (!canView(permissions, "Purchase Orders", isOwner)) {
    redirect("/unauthorized");
  }

  const orgId = dbUser.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const search = params.search?.trim() ?? "";
  const status = params.status ?? "";
  const vendor = params.vendor ?? "";

  const requestedPage = Number(params.page ?? "1");
  const currentPage =
    Number.isFinite(requestedPage) && requestedPage > 0
      ? Math.floor(requestedPage)
      : 1;

  const where = {
    orgId,

    ...(search && {
      OR: [
        {
          orderNumber: {
            contains: search,
            mode: "insensitive" as const,
          },
        },
        {
          vendor: {
            companyName: {
              contains: search,
              mode: "insensitive" as const,
            },
          },
        },
        {
          job: {
            title: {
              contains: search,
              mode: "insensitive" as const,
            },
          },
        },
      ],
    }),

    ...(status && { status }),
    ...(vendor && { vendorId: vendor }),
  };

  const [
    purchaseOrders,
    totalPurchaseOrders,
    vendors,
    totalValue,
    draftCount,
    orderedCount,
    receivedCount,
    cancelledCount,
  ] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      include: {
        vendor: {
          select: {
            id: true,
            companyName: true,
          },
        },
        job: {
          select: {
            id: true,
            title: true,
          },
        },
        _count: {
          select: {
            items: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      skip: (currentPage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),

    prisma.purchaseOrder.count({ where }),

    prisma.vendor.findMany({
      where: { orgId },
      orderBy: { companyName: "asc" },
      select: {
        id: true,
        companyName: true,
      },
    }),

    prisma.purchaseOrder.aggregate({
      where: { orgId },
      _sum: { total: true },
    }),

    prisma.purchaseOrder.count({
      where: { orgId, status: "draft" },
    }),

    prisma.purchaseOrder.count({
      where: { orgId, status: "ordered" },
    }),

    prisma.purchaseOrder.count({
      where: { orgId, status: "received" },
    }),

    prisma.purchaseOrder.count({
      where: { orgId, status: "cancelled" },
    }),
  ]);

  const totalPages = Math.max(
    Math.ceil(totalPurchaseOrders / PAGE_SIZE),
    1
  );

  const pageUrl = (page: number) => {
    const query = new URLSearchParams();

    if (search) query.set("search", search);
    if (status) query.set("status", status);
    if (vendor) query.set("vendor", vendor);

    query.set("page", String(page));

    return `/purchase-orders?${query.toString()}`;
  };

  const canCreateOrder = canCreate(
    permissions,
    "Purchase Orders",
    isOwner
  );

  const canEditOrder = canEdit(
    permissions,
    "Purchase Orders",
    isOwner
  );

  const canDeleteOrder = canDelete(
    permissions,
    "Purchase Orders",
    isOwner
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6 px-3 py-4 sm:px-5 sm:py-6 lg:px-6 lg:py-8">

      {/* Header */}
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl lg:text-4xl">
            Purchase Orders
          </h1>

          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Manage vendor purchase orders across your organization.
          </p>
        </div>

        {canCreateOrder && (
          <Link
            href="/purchase-orders/create"
            className="inline-flex w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 sm:w-auto"
          >
            + New Purchase Order
          </Link>
        )}
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        <div className="min-w-0 rounded-2xl border bg-white p-4 sm:p-6">
          <p className="text-xs text-slate-500 sm:text-sm">
            Total Purchase Orders
          </p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">
            {totalPurchaseOrders}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border bg-white p-4 sm:p-6">
          <p className="text-xs text-slate-500 sm:text-sm">Draft</p>
          <p className="mt-2 text-2xl font-bold text-slate-700 sm:text-3xl">
            {draftCount}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border bg-white p-4 sm:p-6">
          <p className="text-xs text-slate-500 sm:text-sm">Ordered</p>
          <p className="mt-2 text-2xl font-bold text-blue-600 sm:text-3xl">
            {orderedCount}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border bg-white p-4 sm:p-6">
          <p className="text-xs text-slate-500 sm:text-sm">Received</p>
          <p className="mt-2 text-2xl font-bold text-green-600 sm:text-3xl">
            {receivedCount}
          </p>
        </div>

        <div className="col-span-2 min-w-0 rounded-2xl border bg-white p-4 sm:p-6 md:col-span-1">
          <p className="text-xs text-slate-500 sm:text-sm">Total Value</p>
          <p className="mt-2 break-words text-2xl font-bold sm:text-3xl">
            ${money(Number(totalValue._sum.total ?? 0))}
          </p>
        </div>
      </div>

      {/* Filters */}
      <form
        className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border bg-white p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-4"
        method="GET"
      >
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="Search purchase orders..."
          className="w-full min-w-0 rounded-xl border px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />

        <select
          name="status"
          defaultValue={status}
          className="w-full min-w-0 rounded-xl border px-4 py-3 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="ordered">Ordered</option>
          <option value="received">Received</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          name="vendor"
          defaultValue={vendor}
          className="w-full min-w-0 rounded-xl border px-4 py-3 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All Vendors</option>
          {vendors.map((item) => (
            <option key={item.id} value={item.id}>
              {item.companyName}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="w-full rounded-xl bg-slate-900 px-5 py-3 text-sm font-medium text-white hover:bg-slate-800"
        >
          Apply Filters
        </button>
      </form>

      {/* Mobile and tablet cards */}
      <div className="grid min-w-0 gap-4 lg:hidden">
        {purchaseOrders.length === 0 ? (
          <div className="rounded-2xl border bg-white p-8 text-center text-sm text-slate-500">
            No purchase orders found.
          </div>
        ) : (
          purchaseOrders.map((purchaseOrder) => (
            <div
              key={purchaseOrder.id}
              className="min-w-0 overflow-hidden rounded-2xl border bg-white p-4 shadow-sm"
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/purchase-orders/${purchaseOrder.id}`}
                    className="block break-all text-sm font-semibold text-blue-600 hover:underline"
                  >
                    {purchaseOrder.orderNumber}
                  </Link>

                  <p className="mt-2 break-words text-sm font-medium text-slate-900">
                    {purchaseOrder.vendor.companyName}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${badgeColor(
                    purchaseOrder.status
                  )}`}
                >
                  {purchaseOrder.status}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 border-t pt-4">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Related Job</p>
                  {purchaseOrder.job ? (
                    <Link
                      href={`/jobs/${purchaseOrder.job.id}`}
                      className="mt-1 block break-words text-sm text-blue-600 hover:underline"
                    >
                      {purchaseOrder.job.title}
                    </Link>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">—</p>
                  )}
                </div>

                <div>
                  <p className="text-xs text-slate-500">Items</p>
                  <p className="mt-1 text-sm font-medium">
                    {purchaseOrder._count.items}
                  </p>
                </div>

                <div className="col-span-2">
                  <p className="text-xs text-slate-500">Total Amount</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    ${money(Number(purchaseOrder.total))}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <Link
                  href={`/purchase-orders/${purchaseOrder.id}`}
                  className="flex-1 rounded-lg border px-3 py-2 text-center text-sm font-medium hover:bg-slate-50"
                >
                  View
                </Link>

                {canEditOrder && (
                  <Link
                    href={`/purchase-orders/${purchaseOrder.id}/edit`}
                    className="flex-1 rounded-lg border border-blue-200 px-3 py-2 text-center text-sm font-medium text-blue-600 hover:bg-blue-50"
                  >
                    Edit
                  </Link>
                )}

                {canDeleteOrder && (
                  <Link
                    href={`/purchase-orders/${purchaseOrder.id}/delete`}
                    className="flex-1 rounded-lg border border-red-200 px-3 py-2 text-center text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </Link>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden min-w-0 overflow-hidden rounded-2xl border bg-white lg:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px]">
            <thead className="border-b bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-sm font-semibold">
                  Order #
                </th>
                <th className="px-5 py-4 text-left text-sm font-semibold">
                  Vendor
                </th>
                <th className="px-5 py-4 text-left text-sm font-semibold">
                  Job
                </th>
                <th className="px-5 py-4 text-left text-sm font-semibold">
                  Status
                </th>
                <th className="px-5 py-4 text-right text-sm font-semibold">
                  Items
                </th>
                <th className="px-5 py-4 text-right text-sm font-semibold">
                  Total
                </th>
                <th className="px-5 py-4 text-center text-sm font-semibold">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {purchaseOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-8 py-16 text-center text-slate-500"
                  >
                    No purchase orders found.
                  </td>
                </tr>
              ) : (
                purchaseOrders.map((purchaseOrder) => (
                  <tr
                    key={purchaseOrder.id}
                    className="border-b last:border-0 hover:bg-slate-50"
                  >
                    <td className="max-w-[220px] px-5 py-5">
                      <Link
                        href={`/purchase-orders/${purchaseOrder.id}`}
                        className="break-all text-sm font-semibold text-blue-600 hover:underline"
                      >
                        {purchaseOrder.orderNumber}
                      </Link>
                    </td>

                    <td className="px-5 py-5 text-sm">
                      {purchaseOrder.vendor.companyName}
                    </td>

                    <td className="max-w-[200px] px-5 py-5 text-sm">
                      {purchaseOrder.job ? (
                        <Link
                          href={`/jobs/${purchaseOrder.job.id}`}
                          className="break-words text-blue-600 hover:underline"
                        >
                          {purchaseOrder.job.title}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-5 py-5">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${badgeColor(
                          purchaseOrder.status
                        )}`}
                      >
                        {purchaseOrder.status}
                      </span>
                    </td>

                    <td className="px-5 py-5 text-right text-sm">
                      {purchaseOrder._count.items}
                    </td>

                    <td className="px-5 py-5 text-right text-sm font-semibold">
                      ${money(Number(purchaseOrder.total))}
                    </td>

                    <td className="px-5 py-5">
                      <div className="flex flex-wrap justify-center gap-2">
                        <Link
                          href={`/purchase-orders/${purchaseOrder.id}`}
                          className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-100"
                        >
                          View
                        </Link>

                        {canEditOrder && (
                          <Link
                            href={`/purchase-orders/${purchaseOrder.id}/edit`}
                            className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-100"
                          >
                            Edit
                          </Link>
                        )}

                        {canDeleteOrder && (
                          <Link
                            href={`/purchase-orders/${purchaseOrder.id}/delete`}
                            className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                          >
                            Delete
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <p className="text-center text-sm text-slate-600 sm:text-left">
            Showing page <strong>{currentPage}</strong> of{" "}
            <strong>{totalPages}</strong>
          </p>

          <div className="flex items-center justify-center gap-2">
            <Link
              href={pageUrl(Math.max(currentPage - 1, 1))}
              className={`rounded-xl border px-4 py-2 text-sm ${
                currentPage === 1
                  ? "pointer-events-none opacity-40"
                  : "hover:bg-slate-100"
              }`}
            >
              Previous
            </Link>

            <Link
              href={pageUrl(Math.min(currentPage + 1, totalPages))}
              className={`rounded-xl border px-4 py-2 text-sm ${
                currentPage === totalPages
                  ? "pointer-events-none opacity-40"
                  : "hover:bg-slate-100"
              }`}
            >
              Next
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
