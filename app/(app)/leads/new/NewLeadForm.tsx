
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function NewLeadForm() {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    industry: "hvac",
    notes: "",
  });

  function updateField(
    field: keyof typeof form,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!form.firstName.trim()) {
      setError("Please enter the lead name.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          industry: form.industry,
          notes: form.notes.trim(),
          source: "website",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to create lead."
        );
      }

      setSuccess("Lead created successfully!");

      router.push("/leads");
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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">
          Create Lead
        </h1>

        <p className="text-gray-500 mt-2">
          Add a new potential customer to your CRM.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white p-8 rounded-3xl border space-y-6"
      >
        {error && (
          <div className="bg-red-50 text-red-700 p-4 rounded-xl">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 text-green-700 p-4 rounded-xl">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block mb-2 font-medium">
              First Name *
            </label>

            <input
              required
              value={form.firstName}
              onChange={(e) =>
                updateField("firstName", e.target.value)
              }
              placeholder="First name"
              className="border p-4 rounded-xl w-full"
            />
          </div>

          <div>
            <label className="block mb-2 font-medium">
              Last Name
            </label>

            <input
              value={form.lastName}
              onChange={(e) =>
                updateField("lastName", e.target.value)
              }
              placeholder="Last name"
              className="border p-4 rounded-xl w-full"
            />
          </div>

          <div>
            <label className="block mb-2 font-medium">
              Email
            </label>

            <input
              type="email"
              value={form.email}
              onChange={(e) =>
                updateField("email", e.target.value)
              }
              placeholder="Email address"
              className="border p-4 rounded-xl w-full"
            />
          </div>

          <div>
            <label className="block mb-2 font-medium">
              Phone
            </label>

            <input
              type="tel"
              value={form.phone}
              onChange={(e) =>
                updateField("phone", e.target.value)
              }
              placeholder="Phone number"
              className="border p-4 rounded-xl w-full"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block mb-2 font-medium">
              Industry
            </label>

            <select
              value={form.industry}
              onChange={(e) =>
                updateField("industry", e.target.value)
              }
              className="border p-4 rounded-xl w-full"
            >
              <option value="roofing">Roofing</option>
              <option value="hvac">HVAC</option>
              <option value="plumbing">Plumbing</option>
              <option value="landscaping">Landscaping</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block mb-2 font-medium">
              Notes
            </label>

            <textarea
              value={form.notes}
              onChange={(e) =>
                updateField("notes", e.target.value)
              }
              placeholder="Enter lead notes..."
              className="border p-4 rounded-xl w-full h-40 resize-y"
              maxLength={5000}
            />

            <p className="text-xs text-gray-400 mt-1">
              Maximum 5000 characters.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <button
            type="submit"
            disabled={loading}
            className="bg-blue-600 text-white px-8 py-4 rounded-xl disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save Lead"}
          </button>

          <button
            type="button"
            disabled
            title="AI scoring will be connected separately."
            className="border px-8 py-4 rounded-xl text-gray-400 cursor-not-allowed"
          >
            AI Score (Coming Soon)
          </button>

          <button
            type="button"
            onClick={() => router.push("/leads")}
            disabled={loading}
            className="border px-8 py-4 rounded-xl"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
