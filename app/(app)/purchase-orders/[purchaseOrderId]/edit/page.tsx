
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { notFound, redirect } from "next/navigation";
import EditPurchaseOrderForm from "./EditPurchaseOrderForm";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    purchaseOrderId: string;
  }>;
}

export default async function EditPurchaseOrderPage({
  params,
}: PageProps) {
  const { purchaseOrderId } = await params;
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId;
  if (!orgId) redirect("/welcome");

  const [purchaseOrder, vendors, jobs, inventoryItems] =
    await Promise.all([
      prisma.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          orgId,
        },
        include: {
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
              createdAt: "asc",
            },
          },
        },
      }),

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
        orderBy: { title: "asc" },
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
        },
      }),
    ]);

  if (!purchaseOrder) notFound();

  async function updatePurchaseOrder(formData: FormData) {
    "use server";

    const currentSession = await auth();

    if (!currentSession?.user) redirect("/login");

    const currentOrgId = (currentSession.user as any).orgId;
    if (!currentOrgId) redirect("/welcome");

    const existingOrder = await prisma.purchaseOrder.findFirst({
      where: {
        id: purchaseOrderId,
        orgId: currentOrgId,
      },
      select: {
        id: true,
      },
    });

    if (!existingOrder) notFound();

    const vendorId = String(formData.get("vendorId") ?? "");
    const jobId = String(formData.get("jobId") ?? "");
    const status = String(formData.get("status") ?? "");
    const orderedAt = String(formData.get("orderedAt") ?? "");
    const expectedDate = String(formData.get("expectedDate") ?? "");
    const receivedAt = String(formData.get("receivedAt") ?? "");
    const notes = String(formData.get("notes") ?? "").trim();

    const tax = Number(formData.get("tax"));
    const discount = Number(formData.get("discount"));
    const shipping = Number(formData.get("shipping"));

    const allowedStatuses = [
      "draft",
      "ordered",
      "received",
      "cancelled",
    ];

    if (
      !vendorId ||
      !allowedStatuses.includes(status) ||
      !Number.isFinite(tax) ||
      tax < 0 ||
      !Number.isFinite(discount) ||
      discount < 0 ||
      !Number.isFinite(shipping) ||
      shipping < 0
    ) {
      throw new Error("Please provide valid purchase order information.");
    }

    const validVendor = await prisma.vendor.findFirst({
      where: {
        id: vendorId,
        orgId: currentOrgId,
      },
      select: { id: true },
    });

    if (!validVendor) {
      throw new Error("Invalid vendor selected.");
    }

    if (jobId) {
      const validJob = await prisma.job.findFirst({
        where: {
          id: jobId,
          orgId: currentOrgId,
        },
        select: { id: true },
      });

      if (!validJob) {
        throw new Error("Invalid job selected.");
      }
    }

    const descriptions = formData.getAll("itemDescription");
    const inventoryIds = formData.getAll("itemInventoryItemId");
    const quantities = formData.getAll("itemQuantity");
    const unitPrices = formData.getAll("itemUnitPrice");
    const itemTaxes = formData.getAll("itemTax");

    if (
      !descriptions.length ||
      descriptions.length !== inventoryIds.length ||
      descriptions.length !== quantities.length ||
      descriptions.length !== unitPrices.length ||
      descriptions.length !== itemTaxes.length
    ) {
      throw new Error("Invalid purchase order items.");
    }

    const items = descriptions.map((value, index) => {
      const description = String(value ?? "").trim();
      const inventoryItemId = String(inventoryIds[index] ?? "");
      const quantity = Number(quantities[index]);
      const unitPrice = Number(unitPrices[index]);
      const itemTax = Number(itemTaxes[index]);

      if (
        !description ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        !Number.isFinite(itemTax) ||
        itemTax < 0
      ) {
        throw new Error(`Please check purchase order item ${index + 1}.`);
      }

      return {
        description,
        inventoryItemId,
        quantity,
        unitPrice,
        tax: itemTax,
        total: quantity * unitPrice,
      };
    });

    // Validate every selected inventory item against this organization.
    const selectedInventoryIds = [
      ...new Set(
        items
          .map((item) => item.inventoryItemId)
          .filter(Boolean)
      ),
    ];

    if (selectedInventoryIds.length) {
      const validItems = await prisma.inventoryItem.findMany({
        where: {
          id: { in: selectedInventoryIds },
          orgId: currentOrgId,
        },
        select: { id: true },
      });

      if (validItems.length !== selectedInventoryIds.length) {
        throw new Error("One or more inventory items are invalid.");
      }
    }

    const subtotal = items.reduce(
      (sum, item) => sum + item.total,
      0
    );

    const total = subtotal + tax + shipping - discount;

    if (total < 0) {
      throw new Error("Purchase order total cannot be negative.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.purchaseOrder.update({
        where: {
          id: purchaseOrderId,
          orgId: currentOrgId,
        },
        data: {
          vendorId,
          jobId: jobId || null,
          status,
          subtotal,
          tax,
          discount,
          shipping,
          total,
          orderedAt: orderedAt ? new Date(orderedAt) : null,
          expectedDate: expectedDate ? new Date(expectedDate) : null,
          receivedAt: receivedAt ? new Date(receivedAt) : null,
          notes,
          // orderNumber intentionally remains unchanged.
        },
      });

      // Replace all existing order lines with the submitted lines.
      await tx.purchaseOrderItem.deleteMany({
        where: {
          purchaseOrderId,
        },
      });

      for (const item of items) {
        await tx.purchaseOrderItem.create({
          data: {
            purchaseOrderId,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            tax: item.tax,
            total: item.total,
            inventoryItemId: item.inventoryItemId || null,
          },
        });
      }
    });

    redirect(`/purchase-orders/${purchaseOrderId}`);
  }

  return (
    <EditPurchaseOrderForm
      action={updatePurchaseOrder}
      purchaseOrder={{
        id: purchaseOrder.id,
        orderNumber: purchaseOrder.orderNumber,
        vendorId: purchaseOrder.vendorId,
        jobId: purchaseOrder.jobId ?? "",
        status: purchaseOrder.status,
        orderedAt: purchaseOrder.orderedAt?.toISOString().slice(0, 10) ?? "",
        expectedDate: purchaseOrder.expectedDate?.toISOString().slice(0, 10) ?? "",
        receivedAt: purchaseOrder.receivedAt?.toISOString().slice(0, 10) ?? "",
        tax: Number(purchaseOrder.tax),
        discount: Number(purchaseOrder.discount),
        shipping: Number(purchaseOrder.shipping),
        notes: purchaseOrder.notes ?? "",
        items: purchaseOrder.items.map((item) => ({
          description: item.description,
          inventoryItemId: item.inventoryItemId ?? "",
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          tax: Number(item.tax),
        })),
      }}
      vendors={vendors}
      jobs={jobs}
      inventoryItems={inventoryItems}
    />
  );
}
