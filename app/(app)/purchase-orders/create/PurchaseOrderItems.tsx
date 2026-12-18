
"use client";

import { useState } from "react";

interface InventoryItem {
  id: string;
  name: string;
  sku: string | null;
  unitPrice: number;
}

interface PurchaseOrderItemsProps {
  inventoryItems: InventoryItem[];
}

interface ItemRow {
  id: number;
  inventoryItemId: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

export default function PurchaseOrderItems({
  inventoryItems,
}: PurchaseOrderItemsProps) {
  const [items, setItems] = useState<ItemRow[]>([
    {
      id: 1,
      inventoryItemId: "",
      description: "",
      quantity: "1",
      unitPrice: "0",
    },
  ]);

  const [nextId, setNextId] = useState(2);

  function updateItem(
    id: number,
    field: keyof Omit<ItemRow, "id">,
    value: string
  ) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    );
  }

  function selectInventoryItem(id: number, inventoryItemId: string) {
    const selected = inventoryItems.find(
      (item) => item.id === inventoryItemId
    );

    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              inventoryItemId,
              description: selected
                ? selected.name
                : item.description,
              unitPrice: selected
                ? String(selected.unitPrice)
                : item.unitPrice,
            }
          : item
      )
    );
  }

  function addItem() {
    setItems((current) => [
      ...current,
      {
        id: nextId,
        inventoryItemId: "",
        description: "",
        quantity: "1",
        unitPrice: "0",
      },
    ]);

    setNextId((id) => id + 1);
  }

  function removeItem(id: number) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  const subtotal = items.reduce((sum, item) => {
    const quantity = Number(item.quantity) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    return sum + quantity * unitPrice;
  }, 0);

  return (
    <section className="rounded-2xl border bg-white p-4 sm:rounded-3xl sm:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold sm:text-2xl">
            Purchase Order Items
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Add one or more products to this purchase order.
          </p>
        </div>

        <button
          type="button"
          onClick={addItem}
          className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 sm:w-auto"
        >
          + Add Another Item
        </button>
      </div>

      <div className="mt-6 space-y-5">
        {items.map((item, index) => {
          const lineTotal =
            (Number(item.quantity) || 0) *
            (Number(item.unitPrice) || 0);

          return (
            <div
              key={item.id}
              className="min-w-0 rounded-2xl border bg-slate-50 p-4 sm:p-5"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 className="font-semibold text-slate-800">
                  Item {index + 1}
                </h3>

                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className="mb-2 block text-sm font-medium">
                    Inventory Item
                  </label>

                  <select
                    name="itemInventoryItemId"
                    value={item.inventoryItemId}
                    onChange={(e) =>
                      selectInventoryItem(item.id, e.target.value)
                    }
                    className="w-full min-w-0 rounded-xl border bg-white px-4 py-3"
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
                    Description *
                  </label>

                  <input
                    name="itemDescription"
                    required
                    maxLength={500}
                    value={item.description}
                    onChange={(e) =>
                      updateItem(
                        item.id,
                        "description",
                        e.target.value
                      )
                    }
                    placeholder="Enter item description"
                    className="w-full min-w-0 rounded-xl border bg-white px-4 py-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium">
                    Quantity *
                  </label>

                  <input
                    type="number"
                    name="itemQuantity"
                    min="0.01"
                    step="0.01"
                    required
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(
                        item.id,
                        "quantity",
                        e.target.value
                      )
                    }
                    className="w-full min-w-0 rounded-xl border bg-white px-4 py-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium">
                    Unit Price *
                  </label>

                  <input
                    type="number"
                    name="itemUnitPrice"
                    min="0"
                    step="0.01"
                    required
                    value={item.unitPrice}
                    onChange={(e) =>
                      updateItem(
                        item.id,
                        "unitPrice",
                        e.target.value
                      )
                    }
                    className="w-full min-w-0 rounded-xl border bg-white px-4 py-3"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-between border-t pt-4 text-sm">
                <span className="text-slate-500">Line Total</span>
                <span className="font-bold text-slate-900">
                  ${lineTotal.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex items-center justify-between rounded-xl bg-blue-50 p-4">
        <span className="font-semibold text-blue-900">
          Items Subtotal
        </span>

        <span className="text-xl font-bold text-blue-900">
          ${subtotal.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      </div>
    </section>
  );
}
