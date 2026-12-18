
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const statuses = ["draft", "ordered", "received", "cancelled"] as const;

export default async function CreatePurchaseOrderPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId as string | undefined;

  if (!orgId) {
    redirect("/welcome");
  }

  const [vendors, jobs, inventoryItems] = await Promise.all([
    prisma.vendor.findMany({
      where: { orgId },
      orderBy: { companyName: "asc" },
      select: {
        id: true,
        companyName: true,
      },
    }),

    prisma.job.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
      },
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
  ]);

  async function createPurchaseOrder(formData: FormData) {
    "use server";

    const currentSession = await auth();

    if (!currentSession?.user) {
      redirect("/login");
    }

    const currentOrgId = (currentSession.user as any).orgId as
      | string
      | undefined;

    if (!currentOrgId) {
      redirect("/welcome");
    }

    const vendorId = String(formData.get("vendorId") ?? "").trim();
    const jobId = String(formData.get("jobId") ?? "").trim();
    const status = String(formData.get("status") ?? "draft");
    const orderedAt = String(formData.get("orderedAt") ?? "").trim();
    const expectedDate = String(formData.get("expectedDate") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim();

    const description = String(
      formData.get("description") ?? ""
    ).trim();

    const inventoryItemId = String(
      formData.get("inventoryItemId") ?? ""
    ).trim();

    const quantity = Number(formData.get("quantity") ?? 1);
    const unitPrice = Number(formData.get("unitPrice") ?? 0);
    const tax = Number(formData.get("tax") ?? 0);
    const discount = Number(formData.get("discount") ?? 0);
    const shipping = Number(formData.get("shipping") ?? 0);

    if (!vendorId || !description) {
      throw new Error("Vendor and item description are required.");
    }

    if (!statuses.includes(status as (typeof statuses)[number])) {
      throw new Error("Invalid purchase order status.");
    }

    if (
      !Number.isFinite(quantity) ||
      !Number.isFinite(unitPrice) ||
      !Number.isFinite(tax) ||
      !Number.isFinite(discount) ||
      !Number.isFinite(shipping) ||
      quantity <= 0 ||
      unitPrice < 0 ||
      tax < 0 ||
      discount < 0 ||
      shipping < 0
    ) {
      throw new Error("Please enter valid quantity and financial amounts.");
    }

    if (
      (orderedAt && Number.isNaN(Date.parse(orderedAt))) ||
      (expectedDate && Number.isNaN(Date.parse(expectedDate)))
    ) {
      throw new Error("Please enter valid dates.");
    }

    // Verify that the vendor belongs to this organization.
    const vendor = await prisma.vendor.findFirst({
      where: {
        id: vendorId,
        orgId: currentOrgId,
      },
      select: { id: true },
    });

    if (!vendor) {
      throw new Error("Selected vendor was not found.");
    }

    // Verify that the selected job belongs to this organization.
    if (jobId) {
      const job = await prisma.job.findFirst({
        where: {
          id: jobId,
          orgId: currentOrgId,
        },
        select: { id: true },
      });

      if (!job) {
        throw new Error("Selected job was not found.");
      }
    }

    // Verify that the inventory item belongs to this organization.
    if (inventoryItemId) {
      const inventoryItem = await prisma.inventoryItem.findFirst({
        where: {
          id: inventoryItemId,
          orgId: currentOrgId,
        },
        select: { id: true },
      });

      if (!inventoryItem) {
        throw new Error("Selected inventory item was not found.");
      }
    }

    const subtotal = quantity * unitPrice;
    const total = subtotal + tax + shipping - discount;

    if (!Number.isFinite(total) || total < 0) {
      throw new Error("The purchase order total is invalid.");
    }

    // Globally unique order number, independent of organization counts.
    const orderNumber = `PO-${crypto.randomUUID()
      .replace(/-/g, "")
      .toUpperCase()}`;

    const purchaseOrder = await prisma.purchaseOrder.create({
      data: {
        orgId: currentOrgId,
        vendorId,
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
          create: [
            {
              description,
              quantity,
              unitPrice,
              tax,
              total,
              inventoryItemId: inventoryItemId || null,
            },
          ],
        },
      },
    });

    redirect(`/purchase-orders/${purchaseOrder.id}`);
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 sm:space-y-8">
      <div>
        <Link
          href="/purchase-orders"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          ← Back to Purchase Orders
        </Link>

        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
          Create Purchase Order
        </h1>

        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Create a new purchase order for a vendor.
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

      <form action={createPurchaseOrder} className="space-y-6 sm:space-y-8">
        <section className="rounded-2xl border bg-white p-5 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Purchase Order Information
          </h2>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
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
              <label className="mb-2 block text-sm font-medium">
                Status
              </label>
              <select
                name="status"
                defaultValue="draft"
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="draft">Draft</option>
                <option value="ordered">Ordered</option>
                <option value="received">Received</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Vendor *
              </label>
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
                Job
              </label>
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

        <section className="rounded-2xl border bg-white p-5 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            First Purchase Order Item
          </h2>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">
                Inventory Item
              </label>
              <select
                name="inventoryItemId"
                defaultValue=""
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="">Custom Item</option>
                {inventoryItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.sku ? ` (${item.sku})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">
                Description *
              </label>
              <input
                name="description"
                required
                maxLength={500}
                placeholder="Enter item description"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Quantity *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                defaultValue={1}
                name="quantity"
                required
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Unit Price *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                defaultValue={0}
                name="unitPrice"
                required
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Tax
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                defaultValue={0}
                name="tax"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Discount
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                defaultValue={0}
                name="discount"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">
                Shipping
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                defaultValue={0}
                name="shipping"
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-5 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Notes
          </h2>
          <textarea
            name="notes"
            rows={5}
            maxLength={5000}
            placeholder="Internal notes, shipping instructions, vendor notes..."
            className="mt-5 w-full rounded-xl border px-4 py-3"
          />
        </section>

        <section className="rounded-2xl border border-blue-100 bg-blue-50 p-5 sm:rounded-3xl sm:p-8">
          <h2 className="text-lg font-semibold text-blue-900">
            Purchase Order Information
          </h2>

          <div className="mt-4 space-y-3 text-sm leading-6 text-blue-800">
            <p>A new purchase order is created with Draft status by default.</p>
            <p>The first line item is automatically added to the purchase order.</p>
            <p>Additional items can be added after creation.</p>
            <p>
              Total = Quantity × Unit Price + Tax + Shipping − Discount.
            </p>
          </div>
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
            disabled={vendors.length === 0}
            className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create Purchase Order
          </button>
        </div>
      </form>
    </div>
  );
}
