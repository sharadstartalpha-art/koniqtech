
"use client";

import { useState } from "react";
import Link from "next/link";

type PurchaseOrderItem = {
  description: string;
  inventoryItemId: string;
  quantity: number;
  unitPrice: number;
  tax: number;
};

type Props = {
  action: (formData: FormData) => Promise<void>;
  purchaseOrder: {
    id: string;
    orderNumber: string;
    vendorId: string;
    jobId: string;
    status: string;
    orderedAt: string;
    expectedDate: string;
    receivedAt: string;
    tax: number;
    discount: number;
    shipping: number;
    notes: string;
    items: PurchaseOrderItem[];
  };
  vendors: { id: string; companyName: string }[];
  jobs: { id: string; title: string }[];
  inventoryItems: {
    id: string;
    name: string;
    sku: string | null;
  }[];
};

const inputClass =
  "w-full min-w-0 rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function EditPurchaseOrderForm({
  action,
  purchaseOrder,
  vendors,
  jobs,
  inventoryItems,
}: Props) {
  const [items, setItems] = useState<PurchaseOrderItem[]>(
    purchaseOrder.items.length
      ? purchaseOrder.items
      : [
          {
            description: "",
            inventoryItemId: "",
            quantity: 1,
            unitPrice: 0,
            tax: 0,
          },
        ]
  );

  const [discount, setDiscount] = useState(purchaseOrder.discount);
  const [tax, setTax] = useState(purchaseOrder.tax);
  const [shipping, setShipping] = useState(purchaseOrder.shipping);

  const subtotal = items.reduce(
    (sum, item) =>
      sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0
  );

  const total = subtotal + tax + shipping - discount;

  function updateItem(
    index: number,
    field: keyof PurchaseOrderItem,
    value: string
  ) {
    setItems((current) =>
      current.map((item, i) => {
        if (i !== index) return item;

        return {
          ...item,
          [field]:
            field === "description" || field === "inventoryItemId"
              ? value
              : Number(value),
        };
      })
    );
  }

  function addItem() {
    setItems((current) => [
      ...current,
      {
        description: "",
        inventoryItemId: "",
        quantity: 1,
        unitPrice: 0,
        tax: 0,
      },
    ]);
  }

  function removeItem(index: number) {
    if (items.length === 1) {
      alert("A purchase order must contain at least one item.");
      return;
    }

    setItems((current) => current.filter((_, i) => i !== index));
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <div>
        <Link
          href={`/purchase-orders/${purchaseOrder.id}`}
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          ← Back to Purchase Order
        </Link>

        <h1 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
          Edit Purchase Order
        </h1>

        <p className="mt-2 text-slate-600">
          Update purchase order information and manage multiple items.
        </p>
      </div>

      <form action={action} className="space-y-8">
        {/* Purchase Order Information */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Purchase Order Information
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">
                Order Number
              </label>

              <input
                value={purchaseOrder.orderNumber}
                readOnly
                className={`${inputClass} cursor-not-allowed bg-slate-100 text-slate-600`}
              />

              <p className="mt-1 text-xs text-slate-500">
                Order number cannot be changed.
              </p>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Status
              </label>
              <select
                name="status"
                defaultValue={purchaseOrder.status}
                className={inputClass}
              >
                <option value="draft">Draft</option>
                <option value="ordered">Ordered</option>
                <option value="received">Received</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Vendor
              </label>
              <select
                name="vendorId"
                defaultValue={purchaseOrder.vendorId}
                required
                className={inputClass}
              >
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
                defaultValue={purchaseOrder.jobId}
                className={inputClass}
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
                defaultValue={purchaseOrder.orderedAt}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Expected Delivery
              </label>
              <input
                type="date"
                name="expectedDate"
                defaultValue={purchaseOrder.expectedDate}
                className={inputClass}
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">
                Received Date
              </label>
              <input
                type="date"
                name="receivedAt"
                defaultValue={purchaseOrder.receivedAt}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Multiple Purchase Order Items */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold sm:text-2xl">
                Purchase Order Items
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Edit existing items, add new items or remove unwanted items.
              </p>
            </div>

            <button
              type="button"
              onClick={addItem}
              className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              + Add Item
            </button>
          </div>

          <div className="mt-6 space-y-6">
            {items.map((item, index) => (
              <div
                key={index}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-slate-800">
                    Item {index + 1}
                  </h3>

                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium">
                      Inventory Item
                    </label>

                    <select
                      name="itemInventoryItemId"
                      value={item.inventoryItemId}
                      onChange={(e) =>
                        updateItem(index, "inventoryItemId", e.target.value)
                      }
                      className={inputClass}
                    >
                      <option value="">Custom Item</option>
                      {inventoryItems.map((inventoryItem) => (
                        <option
                          key={inventoryItem.id}
                          value={inventoryItem.id}
                        >
                          {inventoryItem.name}
                          {inventoryItem.sku
                            ? ` (${inventoryItem.sku})`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium">
                      Description
                    </label>
                    <input
                      name="itemDescription"
                      value={item.description}
                      onChange={(e) =>
                        updateItem(index, "description", e.target.value)
                      }
                      required
                      className={inputClass}
                      placeholder="Enter item description"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Quantity
                    </label>
                    <input
                      type="number"
                      name="itemQuantity"
                      min="0.01"
                      step="0.01"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(index, "quantity", e.target.value)
                      }
                      required
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Unit Price
                    </label>
                    <input
                      type="number"
                      name="itemUnitPrice"
                      min="0"
                      step="0.01"
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(index, "unitPrice", e.target.value)
                      }
                      required
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Item Tax
                    </label>
                    <input
                      type="number"
                      name="itemTax"
                      min="0"
                      step="0.01"
                      value={item.tax}
                      onChange={(e) =>
                        updateItem(index, "tax", e.target.value)
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Line Total
                    </label>
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 font-semibold">
                      $
                      {(
                        Number(item.quantity) * Number(item.unitPrice)
                      ).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Financial Information */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold sm:text-2xl">
            Financial Summary
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium">
                Tax
              </label>
              <input
                type="number"
                name="tax"
                min="0"
                step="0.01"
                value={tax}
                onChange={(e) => setTax(Number(e.target.value))}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Discount
              </label>
              <input
                type="number"
                name="discount"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Shipping
              </label>
              <input
                type="number"
                name="shipping"
                min="0"
                step="0.01"
                value={shipping}
                onChange={(e) => setShipping(Number(e.target.value))}
                className={inputClass}
              />
            </div>
          </div>

          <div className="mt-8 rounded-xl bg-blue-50 p-5">
            <div className="flex justify-between py-2 text-sm">
              <span>Subtotal</span>
              <strong>${subtotal.toFixed(2)}</strong>
            </div>

            <div className="flex justify-between py-2 text-sm">
              <span>Tax</span>
              <strong>${tax.toFixed(2)}</strong>
            </div>

            <div className="flex justify-between py-2 text-sm">
              <span>Discount</span>
              <strong>-${discount.toFixed(2)}</strong>
            </div>

            <div className="flex justify-between py-2 text-sm">
              <span>Shipping</span>
              <strong>${shipping.toFixed(2)}</strong>
            </div>

            <div className="mt-3 flex justify-between border-t border-blue-200 pt-4 text-lg font-bold">
              <span>Total</span>
              <span>${total.toFixed(2)}</span>
            </div>
          </div>
        </section>

        {/* Notes */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold">Notes</h2>

          <textarea
            name="notes"
            rows={5}
            defaultValue={purchaseOrder.notes}
            placeholder="Internal notes, delivery instructions..."
            className={`${inputClass} mt-5`}
          />
        </section>

        {/* Actions */}
        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <Link
            href={`/purchase-orders/${purchaseOrder.id}`}
            className="rounded-xl border border-slate-300 px-6 py-3 text-center font-medium hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="rounded-xl bg-blue-600 px-7 py-3 font-semibold text-white hover:bg-blue-700"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
