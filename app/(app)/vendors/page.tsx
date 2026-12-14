
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Plus,
  Eye,
  Pencil,
  Trash2,
  Building2,
  Phone,
  Mail,
  Star,
  ShoppingCart,
  Users,
  CreditCard,
} from "lucide-react";

import {
  canView,
  canCreate,
  canEdit,
  canDelete,
} from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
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

  if (!canView(permissions, "Vendors", isOwner)) {
    redirect("/unauthorized");
  }

  const orgId = dbUser.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const vendors = await prisma.vendor.findMany({
    where: {
      orgId,
    },
    include: {
      _count: {
        select: {
          contacts: true,
          purchaseOrders: true,
          payments: true,
        },
      },
    },
    orderBy: {
      companyName: "asc",
    },
  });

  const totalVendors = vendors.length;

  const activeVendors = vendors.filter(
    (vendor) => vendor.active
  ).length;

  const inactiveVendors =
    totalVendors - activeVendors;

  const avgRating =
    totalVendors > 0
      ? (
          vendors.reduce(
            (sum, vendor) =>
              sum + (vendor.rating ?? 0),
            0
          ) / totalVendors
        ).toFixed(1)
      : "0.0";

  const totalPurchaseOrders = vendors.reduce(
    (sum, vendor) =>
      sum + vendor._count.purchaseOrders,
    0
  );

  const totalPayments = vendors.reduce(
    (sum, vendor) =>
      sum + vendor._count.payments,
    0
  );

  return (
    <div className="w-full min-w-0 space-y-5 sm:space-y-6">

      {/* PAGE HEADER */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
            Vendors
          </h1>

          <p className="mt-1 text-sm text-muted-foreground sm:text-base">
            Manage suppliers, purchase history,
            contacts and payments.
          </p>
        </div>

        {canCreate(permissions, "Vendors", isOwner) && (
          <Link
            href="/vendors/create"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-blue-700 sm:w-auto"
          >
            <Plus className="h-5 w-5" />
            New Vendor
          </Link>
        )}

      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">

        <div className="min-w-0 rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Total Vendors
          </p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">
            {totalVendors}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Active
          </p>
          <p className="mt-2 text-2xl font-bold text-green-600 sm:text-3xl">
            {activeVendors}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Inactive
          </p>
          <p className="mt-2 text-2xl font-bold text-red-600 sm:text-3xl">
            {inactiveVendors}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Average Rating
          </p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">
            {avgRating}
          </p>
        </div>

      </div>

      {/* DESKTOP TABLE */}

      <div className="hidden overflow-hidden rounded-xl border bg-white shadow-sm lg:block">

        <div className="overflow-x-auto">

          <table className="w-full min-w-[900px] text-sm">

            <thead className="border-b bg-gray-50">
              <tr className="text-left text-gray-600">

                <th className="px-5 py-4 font-semibold">
                  Vendor
                </th>

                <th className="px-5 py-4 font-semibold">
                  Contact
                </th>

                <th className="px-5 py-4 font-semibold">
                  Rating
                </th>

                <th className="px-5 py-4 font-semibold">
                  Purchase Orders
                </th>

                <th className="px-5 py-4 font-semibold">
                  Contacts
                </th>

                <th className="px-5 py-4 font-semibold">
                  Status
                </th>

                <th className="px-5 py-4 text-right font-semibold">
                  Actions
                </th>

              </tr>
            </thead>

            <tbody className="divide-y">

              {vendors.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-16 text-center text-gray-500"
                  >
                    No vendors found.
                  </td>
                </tr>
              )}

              {vendors.map((vendor) => (

                <tr
                  key={vendor.id}
                  className="transition hover:bg-gray-50"
                >

                  <td className="px-5 py-5">
                    <div className="flex items-center gap-3">

                      <div className="rounded-lg bg-blue-100 p-2">
                        <Building2 className="h-5 w-5 text-blue-700" />
                      </div>

                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">
                          {vendor.companyName}
                        </p>

                        <p className="text-xs text-gray-500">
                          {vendor.vendorCode}
                        </p>
                      </div>

                    </div>
                  </td>

                  <td className="px-5 py-5">
                    <div className="space-y-1">

                      {vendor.contactPerson && (
                        <p className="font-medium">
                          {vendor.contactPerson}
                        </p>
                      )}

                      {vendor.phone && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Phone className="h-4 w-4 shrink-0" />
                          {vendor.phone}
                        </div>
                      )}

                      {vendor.email && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Mail className="h-4 w-4 shrink-0" />
                          <span className="break-all">
                            {vendor.email}
                          </span>
                        </div>
                      )}

                    </div>
                  </td>

                  <td className="px-5 py-5">
                    <div className="flex items-center gap-2">
                      <Star className="h-4 w-4 text-yellow-500" />
                      {vendor.rating ?? "-"}
                    </div>
                  </td>

                  <td className="px-5 py-5">
                    {vendor._count.purchaseOrders}
                  </td>

                  <td className="px-5 py-5">
                    {vendor._count.contacts}
                  </td>

                  <td className="px-5 py-5">
                    {vendor.active ? (
                      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-700">
                        Inactive
                      </span>
                    )}
                  </td>

                  <td className="px-5 py-5">
                    <div className="flex justify-end gap-2">

                      <Link
                        href={`/vendors/${vendor.id}`}
                        title="View Vendor"
                        aria-label="View Vendor"
                        className="rounded-lg border p-2 hover:bg-gray-100"
                      >
                        <Eye className="h-4 w-4" />
                      </Link>

                      {canEdit(permissions, "Vendors", isOwner) && (
                        <Link
                          href={`/vendors/${vendor.id}/edit`}
                          title="Edit Vendor"
                          aria-label="Edit Vendor"
                          className="rounded-lg border p-2 hover:bg-gray-100"
                        >
                          <Pencil className="h-4 w-4" />
                        </Link>
                      )}

                      {canDelete(permissions, "Vendors", isOwner) && (
                        <Link
                          href={`/vendors/${vendor.id}/delete`}
                          title="Delete Vendor"
                          aria-label="Delete Vendor"
                          className="rounded-lg border border-red-300 p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Link>
                      )}

                    </div>
                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>
      </div>

      {/* MOBILE AND TABLET VENDOR CARDS */}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:hidden">

        {vendors.length === 0 && (
          <div className="rounded-xl border bg-white p-8 text-center text-sm text-gray-500">
            No vendors found.
          </div>
        )}

        {vendors.map((vendor) => (

          <div
            key={vendor.id}
            className="min-w-0 overflow-hidden rounded-xl border bg-white p-4 shadow-sm sm:p-5"
          >

            {/* Vendor information */}

            <div className="flex min-w-0 items-start gap-3">

              <div className="shrink-0 rounded-lg bg-blue-100 p-3">
                <Building2 className="h-5 w-5 text-blue-700" />
              </div>

              <div className="min-w-0 flex-1">

                <h3 className="break-words font-semibold text-gray-900">
                  {vendor.companyName}
                </h3>

                <p className="mt-1 text-xs text-gray-500">
                  {vendor.vendorCode}
                </p>

                <div className="mt-2">
                  {vendor.active ? (
                    <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                      Active
                    </span>
                  ) : (
                    <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-700">
                      Inactive
                    </span>
                  )}
                </div>

              </div>

              <div className="flex shrink-0 items-center gap-1 text-sm">
                <Star className="h-4 w-4 text-yellow-500" />
                {vendor.rating ?? "-"}
              </div>

            </div>

            {/* Contact details */}

            <div className="mt-4 space-y-2 border-t pt-4 text-sm">

              {vendor.contactPerson && (
                <p className="font-medium text-gray-800">
                  {vendor.contactPerson}
                </p>
              )}

              {vendor.phone && (
                <div className="flex min-w-0 items-center gap-2 text-gray-600">
                  <Phone className="h-4 w-4 shrink-0" />
                  <span className="break-all">
                    {vendor.phone}
                  </span>
                </div>
              )}

              {vendor.email && (
                <div className="flex min-w-0 items-center gap-2 text-gray-600">
                  <Mail className="h-4 w-4 shrink-0" />
                  <span className="break-all">
                    {vendor.email}
                  </span>
                </div>
              )}

            </div>

            {/* Vendor statistics */}

            <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-4">

              <div className="min-w-0">
                <div className="flex items-center gap-1 text-gray-500">
                  <ShoppingCart className="h-4 w-4 shrink-0" />
                  <span className="text-xs">Orders</span>
                </div>

                <p className="mt-1 font-semibold">
                  {vendor._count.purchaseOrders}
                </p>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1 text-gray-500">
                  <Users className="h-4 w-4 shrink-0" />
                  <span className="text-xs">Contacts</span>
                </div>

                <p className="mt-1 font-semibold">
                  {vendor._count.contacts}
                </p>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1 text-gray-500">
                  <CreditCard className="h-4 w-4 shrink-0" />
                  <span className="text-xs">Payments</span>
                </div>

                <p className="mt-1 font-semibold">
                  {vendor._count.payments}
                </p>
              </div>

            </div>

            {/* Actions */}

            <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">

              <Link
                href={`/vendors/${vendor.id}`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50"
              >
                <Eye className="h-4 w-4" />
                View
              </Link>

              {canEdit(permissions, "Vendors", isOwner) && (
                <Link
                  href={`/vendors/${vendor.id}/edit`}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50"
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </Link>
              )}

              {canDelete(permissions, "Vendors", isOwner) && (
                <Link
                  href={`/vendors/${vendor.id}/delete`}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Link>
              )}

            </div>

          </div>

        ))}

      </div>

      {/* ADDITIONAL SUMMARY */}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">

        <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Purchase Orders
          </p>
          <p className="mt-2 text-2xl font-bold">
            {totalPurchaseOrders}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="text-xs text-gray-500 sm:text-sm">
            Vendor Payments
          </p>
          <p className="mt-2 text-2xl font-bold">
            {totalPayments}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border bg-white p-4 shadow-sm sm:p-5 xl:col-span-1">
          <p className="text-xs text-gray-500 sm:text-sm">
            Inactive Vendors
          </p>
          <p className="mt-2 text-2xl font-bold text-red-600">
            {inactiveVendors}
          </p>
        </div>

      </div>

    </div>
  );
}
