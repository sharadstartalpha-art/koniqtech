
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const roles = ["owner", "manager", "salesperson", "setter"];

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

async function verifyPartnerAccess(partnerId: string) {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId;

  if (!orgId) redirect("/login");

  const partner = await prisma.salesPartner.findFirst({
    where: { id: partnerId, orgId },
    select: { id: true },
  });

  if (!partner) notFound();

  return partner;
}

async function addPartnerMember(partnerId: string, formData: FormData) {
  "use server";

  await verifyPartnerAccess(partnerId);

  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();

  const memberRole = String(formData.get("memberRole") || "salesperson");

  if (!email) {
    throw new Error("Member email is required.");
  }

  if (!roles.includes(memberRole)) {
    throw new Error("Invalid partner member role.");
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      partnerMembership: {
        select: {
          id: true,
          partnerId: true,
        },
      },
    },
  });

  if (!user) {
    throw new Error(
      "No existing KoniqTech user was found with this email. Create the user account first."
    );
  }

  if (user.partnerMembership) {
    throw new Error(
      "This user is already assigned to an external partner."
    );
  }

  await prisma.partnerMember.create({
    data: {
      partnerId,
      userId: user.id,
      memberRole,
      status: "active",
    },
  });

  revalidatePath(`/admin/partners/${partnerId}/members`);
  revalidatePath(`/admin/partners/${partnerId}`);

  redirect(`/admin/partners/${partnerId}/members`);
}

async function updateMemberStatus(
  partnerId: string,
  memberId: string,
  formData: FormData
) {
  "use server";

  await verifyPartnerAccess(partnerId);

  const status = String(formData.get("status") || "");

  if (!["active", "inactive"].includes(status)) {
    throw new Error("Invalid member status.");
  }

  const member = await prisma.partnerMember.findFirst({
    where: {
      id: memberId,
      partnerId,
    },
    select: { id: true },
  });

  if (!member) notFound();

  await prisma.partnerMember.update({
    where: { id: memberId },
    data: { status },
  });

  revalidatePath(`/admin/partners/${partnerId}/members`);
  revalidatePath(`/admin/partners/${partnerId}`);

  redirect(`/admin/partners/${partnerId}/members`);
}

async function updateMemberRole(
  partnerId: string,
  memberId: string,
  formData: FormData
) {
  "use server";

  await verifyPartnerAccess(partnerId);

  const memberRole = String(formData.get("memberRole") || "");

  if (!roles.includes(memberRole)) {
    throw new Error("Invalid partner member role.");
  }

  const member = await prisma.partnerMember.findFirst({
    where: {
      id: memberId,
      partnerId,
    },
    select: { id: true },
  });

  if (!member) notFound();

  await prisma.partnerMember.update({
    where: { id: memberId },
    data: { memberRole },
  });

  revalidatePath(`/admin/partners/${partnerId}/members`);

  redirect(`/admin/partners/${partnerId}/members`);
}

export default async function PartnerMembersPage({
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
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          _count: {
            select: {
              assignedLeads: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!partner) notFound();

  const members = partner.members;

  const activeMembers = members.filter(
    (member) => member.status === "active"
  ).length;

  const inactiveMembers = members.filter(
    (member) => member.status === "inactive"
  ).length;

  const owners = members.filter(
    (member) => member.memberRole === "owner"
  ).length;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div>
        <Link
          href={`/admin/partners/${partner.id}`}
          className="text-sm text-blue-600 hover:underline"
        >
          ← Back to Partner Profile
        </Link>

        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Partner Team Members
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Manage the people working under {partner.name}.
            </p>
          </div>

          <Link
            href={`/admin/partners/${partner.id}/leads`}
            className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Manage Partner Leads
          </Link>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Members",
            value: members.length,
            color: "text-gray-900",
          },
          {
            label: "Active Members",
            value: activeMembers,
            color: "text-green-600",
          },
          {
            label: "Inactive Members",
            value: inactiveMembers,
            color: "text-red-600",
          },
          {
            label: "Owners",
            value: owners,
            color: "text-blue-600",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className={`mt-2 text-2xl font-bold ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Add member */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Add Team Member
        </h2>

        <p className="mb-5 mt-1 text-sm text-gray-500">
          Add an existing KoniqTech user to this partner. The user must
          already have an account.
        </p>

        <form
          action={addPartnerMember.bind(null, partner.id)}
          className="grid grid-cols-1 items-end gap-4 md:grid-cols-3"
        >
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-gray-700">
              User Email *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className={inputClass}
              placeholder="member@example.com"
            />
          </div>

          <div>
            <label htmlFor="memberRole" className="mb-1.5 block text-sm font-medium text-gray-700">
              Partner Role
            </label>
            <select
              id="memberRole"
              name="memberRole"
              defaultValue="salesperson"
              className={inputClass}
            >
              <option value="owner">Owner</option>
              <option value="manager">Manager</option>
              <option value="salesperson">Salesperson</option>
              <option value="setter">Setter</option>
            </select>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Add Team Member
          </button>
        </form>
      </section>

      {/* Members table */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Team Directory
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Manage member roles and access status.
          </p>
        </div>

        {members.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <h3 className="font-semibold text-gray-900">
              No team members added
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Add an existing user using the form above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Member</th>
                  <th className="px-5 py-4 font-semibold">Role</th>
                  <th className="px-5 py-4 font-semibold">Assigned Leads</th>
                  <th className="px-5 py-4 font-semibold">Joined</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {members.map((member) => (
                  <tr key={member.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-gray-900">
                       {member.user?.name || "Unnamed User"}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {member.user?.email || "No email linked"}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <form
                        action={updateMemberRole.bind(
                          null,
                          partner.id,
                          member.id
                        )}
                        className="flex items-center gap-2"
                      >
                        <select
                          name="memberRole"
                          defaultValue={member.memberRole}
                          className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs"
                        >
                          {roles.map((role) => (
                            <option key={role} value={role}>
                              {titleCase(role)}
                            </option>
                          ))}
                        </select>

                        <button
                          type="submit"
                          className="text-xs font-medium text-blue-600 hover:underline"
                        >
                          Save
                        </button>
                      </form>
                    </td>

                    <td className="px-5 py-4 font-medium text-gray-800">
                      {member._count.assignedLeads}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-gray-500">
                      {new Date(member.createdAt).toLocaleDateString("en-IN")}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          member.status === "active"
                            ? "bg-green-100 text-green-700"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {titleCase(member.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <form
                        action={updateMemberStatus.bind(
                          null,
                          partner.id,
                          member.id
                        )}
                      >
                        <input
                          type="hidden"
                          name="status"
                          value={
                            member.status === "active"
                              ? "inactive"
                              : "active"
                          }
                        />

                        <button
                          type="submit"
                          className={`text-xs font-semibold hover:underline ${
                            member.status === "active"
                              ? "text-red-600"
                              : "text-green-600"
                          }`}
                        >
                          {member.status === "active"
                            ? "Deactivate"
                            : "Activate"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {members.length > 0 && (
          <div className="border-t border-gray-200 px-5 py-3 text-sm text-gray-500">
            Showing {members.length} team member
            {members.length === 1 ? "" : "s"}.
          </div>
        )}
      </section>
    </div>
  );
}
