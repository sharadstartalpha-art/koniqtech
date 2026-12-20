
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const labelClass = "mb-1.5 block text-sm font-medium text-gray-700";

const statuses = [
  "new",
  "contacted",
  "qualified",
  "demo_scheduled",
  "converted",
  "lost",
];

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusStyle(status: string) {
  switch (status) {
    case "converted":
      return "bg-green-100 text-green-700";
    case "qualified":
      return "bg-blue-100 text-blue-700";
    case "demo_scheduled":
      return "bg-purple-100 text-purple-700";
    case "lost":
      return "bg-red-100 text-red-700";
    case "contacted":
      return "bg-yellow-100 text-yellow-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

async function addPartnerLead(partnerId: string, formData: FormData) {
  "use server";

  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    throw new Error("Organization not found.");
  }

  const partner = await prisma.salesPartner.findFirst({
    where: { id: partnerId, orgId },
    select: { id: true },
  });

  if (!partner) notFound();

  const companyName = String(formData.get("companyName") || "").trim();

  if (!companyName) {
    throw new Error("Company name is required.");
  }

  const assignedMemberId =
    String(formData.get("assignedMemberId") || "").trim() || null;

  if (assignedMemberId) {
    const member = await prisma.partnerMember.findFirst({
      where: {
        id: assignedMemberId,
        partnerId,
        status: "active",
      },
      select: { id: true },
    });

    if (!member) {
      throw new Error("Invalid partner team member selected.");
    }
  }

  const estimatedValue = String(
    formData.get("estimatedMonthlyValue") || ""
  ).trim();

  await prisma.partnerLead.create({
    data: {
      partnerId,
      companyName,
      contactName: String(formData.get("contactName") || "").trim() || null,
      email: String(formData.get("email") || "").trim() || null,
      phone: String(formData.get("phone") || "").trim() || null,
      website: String(formData.get("website") || "").trim() || null,
      country: String(formData.get("country") || "").trim() || null,
      city: String(formData.get("city") || "").trim() || null,
      industry: String(formData.get("industry") || "").trim() || null,
      source: String(formData.get("source") || "").trim() || null,
      status: "new",
      assignedMemberId,
      estimatedMonthlyValue: estimatedValue
        ? Number(estimatedValue)
        : null,
      currency: String(formData.get("currency") || "USD"),
      notes: String(formData.get("notes") || "").trim() || null,
    },
  });

  revalidatePath(`/admin/partners/${partnerId}/leads`);
  revalidatePath(`/admin/partners/${partnerId}`);

  redirect(`/admin/partners/${partnerId}/leads`);
}

export default async function PartnerLeadsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId;

  if (!orgId) redirect("/login");

  const { id } = await params;

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id,
      orgId,
    },
    include: {
      members: {
        where: { status: "active" },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!partner) notFound();

  const leads = await prisma.partnerLead.findMany({
    where: { partnerId: partner.id },
    include: {
      assignedMember: {
        include: {
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const totalLeads = leads.length;
  const newLeads = leads.filter((lead) => lead.status === "new").length;
  const qualifiedLeads = leads.filter(
    (lead) => lead.status === "qualified"
  ).length;
  const convertedLeads = leads.filter(
    (lead) => lead.status === "converted"
  ).length;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href={`/admin/partners/${partner.id}`}
          className="text-sm text-blue-600 hover:underline"
        >
          ← Back to Partner Profile
        </Link>

        <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Partner Leads
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Leads submitted by {partner.name}.
            </p>
          </div>

          <span className="w-fit rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
            {partner.name}
          </span>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total Leads", value: totalLeads },
          { label: "New Leads", value: newLeads },
          { label: "Qualified Leads", value: qualifiedLeads },
          { label: "Converted Leads", value: convertedLeads },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Add lead form */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Add New Lead
        </h2>
        <p className="mb-5 mt-1 text-sm text-gray-500">
          Register a company or prospect referred by this partner.
        </p>

        <form
          action={addPartnerLead.bind(null, partner.id)}
          className="space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="companyName" className={labelClass}>
                Company Name *
              </label>
              <input
                id="companyName"
                name="companyName"
                required
                className={inputClass}
                placeholder="Company name"
              />
            </div>

            <div>
              <label htmlFor="contactName" className={labelClass}>
                Contact Person
              </label>
              <input
                id="contactName"
                name="contactName"
                className={inputClass}
                placeholder="Contact name"
              />
            </div>

            <div>
              <label htmlFor="email" className={labelClass}>
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                className={inputClass}
                placeholder="contact@company.com"
              />
            </div>

            <div>
              <label htmlFor="phone" className={labelClass}>
                Phone
              </label>
              <input
                id="phone"
                name="phone"
                className={inputClass}
                placeholder="+1..."
              />
            </div>

            <div>
              <label htmlFor="website" className={labelClass}>
                Website
              </label>
              <input
                id="website"
                name="website"
                className={inputClass}
                placeholder="https://company.com"
              />
            </div>

            <div>
              <label htmlFor="industry" className={labelClass}>
                Industry
              </label>
              <select id="industry" name="industry" className={inputClass}>
                <option value="">Select industry</option>
                <option value="HVAC">HVAC</option>
                <option value="Roofing">Roofing</option>
                <option value="Plumbing">Plumbing</option>
                <option value="Landscaping">Landscaping</option>
                <option value="Construction">Construction</option>
                <option value="Cleaning">Cleaning</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="country" className={labelClass}>
                Country
              </label>
              <input
                id="country"
                name="country"
                className={inputClass}
                placeholder="Country"
              />
            </div>

            <div>
              <label htmlFor="city" className={labelClass}>
                City
              </label>
              <input
                id="city"
                name="city"
                className={inputClass}
                placeholder="City"
              />
            </div>

            <div>
              <label htmlFor="source" className={labelClass}>
                Lead Source
              </label>
              <select id="source" name="source" className={inputClass}>
                <option value="">Select source</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Email">Email</option>
                <option value="Calling">Calling</option>
                <option value="Referral">Referral</option>
                <option value="Website">Website</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="assignedMemberId" className={labelClass}>
                Assign to Partner Member
              </label>
              <select
                id="assignedMemberId"
                name="assignedMemberId"
                className={inputClass}
                defaultValue=""
              >
                <option value="">Not assigned</option>
                {partner.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.user.name || member.user.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="estimatedMonthlyValue"
                className={labelClass}
              >
                Estimated Monthly Value
              </label>
              <input
                id="estimatedMonthlyValue"
                name="estimatedMonthlyValue"
                type="number"
                min="0"
                step="0.01"
                className={inputClass}
                placeholder="0.00"
              />
            </div>

            <div>
              <label htmlFor="currency" className={labelClass}>
                Currency
              </label>
              <select
                id="currency"
                name="currency"
                defaultValue="USD"
                className={inputClass}
              >
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="INR">INR</option>
                <option value="EUR">EUR</option>
                <option value="XOF">XOF</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              className={inputClass}
              placeholder="Additional lead information..."
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 sm:w-auto"
            >
              Add Partner Lead
            </button>
          </div>
        </form>
      </section>

      {/* Leads table */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            All Partner Leads
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {totalLeads} lead{totalLeads === 1 ? "" : "s"} registered.
          </p>
        </div>

        {leads.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h3 className="font-semibold text-gray-900">
              No leads available
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Add the first lead using the form above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Company</th>
                  <th className="px-5 py-3 font-semibold">Contact</th>
                  <th className="px-5 py-3 font-semibold">Location</th>
                  <th className="px-5 py-3 font-semibold">Assigned Member</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Created</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-gray-900">
                        {lead.companyName}
                      </p>
                      {lead.industry && (
                        <p className="mt-1 text-xs text-gray-500">
                          {lead.industry}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <p className="text-gray-800">
                        {lead.contactName || "—"}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {lead.email || lead.phone || "No contact details"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {[lead.city, lead.country].filter(Boolean).join(", ") ||
                        "—"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {lead.assignedMember?.user.name ||
                        lead.assignedMember?.user.email ||
                        "Unassigned"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                          lead.status
                        )}`}
                      >
                        {statusLabel(lead.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-gray-500">
                      {new Date(lead.createdAt).toLocaleDateString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
