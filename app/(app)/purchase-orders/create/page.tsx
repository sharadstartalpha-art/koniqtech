
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import PurchaseOrderItems from "./PurchaseOrderItems";

export const dynamic = "force-dynamic";

const statuses = ["draft", "ordered", "cancelled"] as const;

export default async function CreatePurchaseOrderPage() {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId as string | undefined;

  if (!orgId) redirect("/welcome");

  const [vendors, jobs, inventoryItems, warehouses] = await Promise.all([
    prisma.vendor.findMany({
      where: { orgId },
      orderBy: { companyName: "asc" },
      select: { id: true, companyName: true },
    }),
    prisma.job.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true },
    }),
    prisma.inventoryItem.findMany({
      where: { orgId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        sku: true,
        unitPrice: true,
      },
    }),
    prisma.warehouse.findMany({
      where: { orgId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  async function createPurchaseOrder(formData: FormData) {
    "use server";

    const currentSession = await auth();

    if (!currentSession?.user) redirect("/login");

    const currentOrgId = (currentSession.user as any).orgId as
      | string
      | undefined;

    if (!currentOrgId) redirect("/welcome");

    const vendorId = String(formData.get("vendorId") ?? "").trim();
    const warehouseId = String(formData.get("warehouseId") ?? "").trim();
    const jobId = String(formData.get("jobId") ?? "").trim();
    const status = String(formData.get("status") ?? "draft");
    const orderedAt = String(formData.get("orderedAt") ?? "").trim();
    const expectedDate = String(formData.get("expectedDate") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim();

    const tax = Number(formData.get("tax") ?? 0);
    const discount = Number(formData.get("discount") ?? 0);
    const shipping = Number(formData.get("shipping") ?? 0);

    const descriptions = formData
      .getAll("itemDescription")
      .map((value) => String(value).trim());

    const inventoryItemIds = formData
      .getAll("itemInventoryItemId")
      .map((value) => String(value).trim());

    const quantities = formData
      .getAll("itemQuantity")
      .map((value) => Number(value));

    const unitPrices = formData
      .getAll("itemUnitPrice")
      .map((value) => Number(value));

    if (!vendorId) throw new Error("Please select a vendor.");
    if (!warehouseId) throw new Error("Please select a warehouse.");

    if (!statuses.includes(status as (typeof statuses)[number])) {
      throw new Error("Invalid purchase order status.");
    }

    if (
      !Number.isFinite(tax) ||
      !Number.isFinite(discount) ||
      !Number.isFinite(shipping) ||
      tax < 0 ||
      discount < 0 ||
      shipping < 0
    ) {
      throw new Error("Please enter valid tax, discount and shipping amounts.");
    }

    if (
      (orderedAt && Number.isNaN(Date.parse(orderedAt))) ||
      (expectedDate && Number.isNaN(Date.parse(expectedDate)))
    ) {
      throw new Error("Please enter valid dates.");
    }

    const itemCount = descriptions.length;

    if (
      itemCount === 0 ||
      inventoryItemIds.length !== itemCount ||
      quantities.length !== itemCount ||
      unitPrices.length !== itemCount
    ) {
      throw new Error("Please add at least one valid purchase order item.");
    }

    const items = descriptions.map((description, index) => {
      const quantity = quantities[index];
      const unitPrice = unitPrices[index];

      if (
        !description ||
        !Number.isFinite(quantity) ||
        !Number.isFinite(unitPrice) ||
        quantity <= 0 ||
        unitPrice < 0
      ) {
        throw new Error(`Please check the details for item ${index + 1}.`);
      }

      return {
        description,
        quantity,
        unitPrice,
        total: quantity * unitPrice,
        inventoryItemId: inventoryItemIds[index] || null,
      };
    });

    const inventoryIds = items
      .map((item) => item.inventoryItemId)
      .filter((id): id is string => Boolean(id));

    const [vendor, job, warehouse, validInventoryItems] = await Promise.all([
      prisma.vendor.findFirst({
        where: { id: vendorId, orgId: currentOrgId },
        select: { id: true },
      }),
      jobId
        ? prisma.job.findFirst({
            where: { id: jobId, orgId: currentOrgId },
            select: { id: true },
          })
        : Promise.resolve(null),
      prisma.warehouse.findFirst({
        where: {
          id: warehouseId,
          orgId: currentOrgId,
          active: true,
        },
        select: { id: true },
      }),
      inventoryIds.length > 0
        ? prisma.inventoryItem.findMany({
            where: {
              id: { in: inventoryIds },
              orgId: currentOrgId,
            },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);

    if (!vendor) throw new Error("Selected vendor was not found.");
    if (jobId && !job) throw new Error("Selected job was not found.");
    if (!warehouse) throw new Error("Selected warehouse was not found or is inactive.");

    if (validInventoryItems.length !== new Set(inventoryIds).size) {
      throw new Error("One or more selected inventory items are invalid.");
    }

    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const total = subtotal + tax + shipping - discount;

    if (
      !Number.isFinite(subtotal) ||
      !Number.isFinite(total) ||
      total < 0
    ) {
      throw new Error("The purchase order total is invalid.");
    }

    const orderNumber = `PO-${crypto.randomUUID()
      .replace(/-/g, "")
      .toUpperCase()}`;

    const purchaseOrder = await prisma.purchaseOrder.create({
      data: {
        orgId: currentOrgId,
        vendorId,
        warehouseId,
        jobId: jobId || null,
        orderNumber,
        status,
        subtotal,
        tax,
        discount,
        shipping,
        total,
        orderedAt: orderedAt ? new Date(orderedAt) : null,
        expectedDate: expectedDate ? new Date(expectedDate) : null,
        notes: notes || null,
        items: {
          create: items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: item.total,
            inventoryItemId: item.inventoryItemId,
          })),
        },
      },
      select: { id: true },
    });

    redirect(`/purchase-orders/${purchaseOrder.id}`);
  }

  const clientInventoryItems = inventoryItems.map((item) => ({
    id: item.id,
    name: item.name,
    sku: item.sku,
    unitPrice: Number(item.unitPrice),
  }));

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-6 px-3 py-5 sm:px-5 sm:py-8">
      <div>
        <Link
          href="/purchase-orders"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          ← Back to Purchase Orders
        </Link>

        <h1 className="mt-3 text-2xl font-bold sm:text-4xl">
          Create Purchase Order
        </h1>

        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Create a purchase order with multiple products and a destination warehouse.
        </p>
      </div>

      {vendors.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          No vendors found. Please create a vendor before creating a purchase order.
          <div className="mt-2">
            <Link href="/vendors/create" className="font-semibold underline">
              Create Vendor
            </Link>
          </div>
        </div>
      )}

      {warehouses.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          No active warehouses found. Please create or activate a warehouse before creating a purchase order.
          <div className="mt-2">
            <Link href="/warehouses" className="font-semibold underline">
              Manage Warehouses
            </Link>
          </div>
        </div>
      )}

      <form action={createPurchaseOrder} className="space-y-6 sm:space-y-8">
        <section className="rounded-2xl border bg-white p-4 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Purchase Order Information
          </h2>

          <div className="mt-6 grid min-w-0 gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">
                Order Number
              </label>
              <input
                value="Automatically generated"
                readOnly
                className="w-full rounded-xl border bg-slate-50 px-4 py-3 text-slate-600"
              />
              <p className="mt-1 text-xs text-slate-500">
                A unique order number is assigned when you save.
              </p>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Status</label>
              <select
                name="status"
                defaultValue="draft"
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="draft">Draft</option>
                <option value="ordered">Ordered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Vendor *</label>
              <select
                name="vendorId"
                required
                defaultValue=""
                disabled={vendors.length === 0}
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="">Select Vendor</option>
                {vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>
                    {vendor.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Destination Warehouse *
              </label>
              <select
                name="warehouseId"
                required
                defaultValue=""
                disabled={warehouses.length === 0}
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="">Select Warehouse</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name} ({warehouse.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Job</label>
              <select
                name="jobId"
                defaultValue=""
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="">No Job</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Ordered Date
              </label>
              <input
                type="date"
                name="orderedAt"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Expected Delivery
              </label>
              <input
                type="date"
                name="expectedDate"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>
          </div>
        </section>

        <PurchaseOrderItems inventoryItems={clientInventoryItems} />

        <section className="rounded-2xl border bg-white p-4 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Additional Charges
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            These amounts apply to the entire purchase order.
          </p>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">Tax</label>
              <input
                type="number"
                name="tax"
                min="0"
                step="0.01"
                defaultValue="0"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Discount</label>
              <input
                type="number"
                name="discount"
                min="0"
                step="0.01"
                defaultValue="0"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">Shipping</label>
              <input
                type="number"
                name="shipping"
                min="0"
                step="0.01"
                defaultValue="0"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-4 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">Notes</h2>
          <textarea
            name="notes"
            rows={5}
            maxLength={5000}
            placeholder="Internal notes, shipping instructions, vendor notes..."
            className="mt-5 w-full rounded-xl border px-4 py-3"
          />
        </section>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/purchase-orders"
            className="rounded-xl border px-6 py-3 text-center font-medium hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={vendors.length === 0 || warehouses.length === 0}
            className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create Purchase Order
          </button>
        </div>
      </form>
    </div>
  );
}
