
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  canCreate,
  canAssign,
} from "@/shared/lib/permissions";
import type { Permission } from "@/shared/lib/permissions";

async function getLeadCreateAccess() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const orgId = session.user.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
      orgId,
      status: "active",
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  });

  if (!user) {
    redirect("/login");
  }

  const permissions: Permission[] =
    (user.organizationRole?.permissions as Permission[]) ?? [];

  const isOwner =
    String(
      user.organizationRole?.name ??
      session.user.organizationRole ??
      ""
    ).toLowerCase() === "owner";

  if (!canCreate(permissions, "Leads", isOwner)) {
    redirect("/dashboard");
  }

  return {
    user,
    orgId,
    permissions,
    isOwner,
    canAssignLeads: canAssign(permissions, "Leads", isOwner),
  };
}

async function createLead(formData: FormData) {
  "use server";

  // Recheck permission inside the server action.
  const access = await getLeadCreateAccess();

  const { user, orgId, canAssignLeads } = access;

  const firstName = String(
    formData.get("firstName") ?? ""
  ).trim();

  if (!firstName) {
    throw new Error("First name is required.");
  }

  const location = await prisma.organizationLocation.findFirst({
    where: {
      orgId,
      active: true,
    },
    orderBy: [
      { isDefault: "desc" },
      { createdAt: "asc" },
    ],
    select: {
      id: true,
    },
  });

  if (!location) {
    throw new Error(
      "No active location is configured for this organization."
    );
  }

  const assignedToId = String(
    formData.get("assignedTo") ?? ""
  ).trim();

  if (assignedToId) {
    if (!canAssignLeads) {
      throw new Error(
        "You do not have permission to assign leads."
      );
    }

    const assignedUser = await prisma.user.findFirst({
      where: {
        id: assignedToId,
        orgId,
        status: "active",
      },
      select: {
        id: true,
      },
    });

    if (!assignedUser) {
      throw new Error("Invalid assigned representative.");
    }
  }

  const budgetValue = String(
    formData.get("budget") ?? ""
  ).trim();

  const budget = budgetValue
    ? Number(budgetValue)
    : null;

  if (
    budget !== null &&
    (!Number.isFinite(budget) || budget < 0)
  ) {
    throw new Error("Please enter a valid budget.");
  }

  const notes = String(
    formData.get("notes") ?? ""
  ).trim();

  const source = String(
    formData.get("source") ?? "Other"
  ).trim();

  await prisma.lead.create({
    data: {
      orgId,
      locationId: location.id,

      source: source || "Other",

      firstName,

      lastName: String(
        formData.get("lastName") ?? ""
      ).trim(),

      email: String(
        formData.get("email") ?? ""
      ).trim(),

      phone: String(
        formData.get("phone") ?? ""
      ).trim(),

      companyName: String(
        formData.get("companyName") ?? ""
      ).trim(),

      address: String(
        formData.get("address") ?? ""
      ).trim(),

      budget,

      priority: String(
        formData.get("priority") ?? "Medium"
      ),

      tags: String(
        formData.get("tags") ?? ""
      ).trim(),

      assignedToId: assignedToId || null,

      ...(notes
        ? {
            notes: {
              create: {
                content: notes,
                createdBy: user.id,
              },
            },
          }
        : {}),
    },
  });

  revalidatePath("/leads");

  redirect("/leads");
}

export default async function Page() {
  const access = await getLeadCreateAccess();

  const { orgId, canAssignLeads } = access;

  const users = canAssignLeads
    ? await prisma.user.findMany({
        where: {
          orgId,
          status: "active",
        },
        orderBy: {
          name: "asc",
        },
        select: {
          id: true,
          name: true,
          role: true,
        },
      })
    : [];

  return (
    <div className="max-w-6xl mx-auto">
      <div className="bg-white border rounded-3xl shadow-sm p-8 md:p-10">

        <div className="mb-8">
          <a
            href="/leads"
            className="inline-flex items-center gap-2 mb-5 px-4 py-2 border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 transition"
          >
            <span aria-hidden="true">←</span>
            Back to Leads
          </a>

          <h1 className="text-5xl font-bold">
            Create Lead
          </h1>

          <p className="text-slate-500 mt-2">
            Capture and qualify a new sales opportunity.
          </p>
        </div>

        <form
          action={createLead}
          className="space-y-8"
        >
          <div className="grid md:grid-cols-2 gap-6">

            <div>
              <label className="font-medium block mb-2">
                First Name
              </label>
              <input
                required
                name="firstName"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

            <div>
              <label className="font-medium block mb-2">
                Last Name
              </label>
              <input
                name="lastName"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

          </div>

          <div className="grid md:grid-cols-2 gap-6">

            <div>
              <label className="font-medium block mb-2">
                Email
              </label>
              <input
                type="email"
                name="email"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

            <div>
              <label className="font-medium block mb-2">
                Phone
              </label>
              <input
                type="tel"
                name="phone"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

          </div>

          <div className="grid md:grid-cols-2 gap-6">

            <div>
              <label className="font-medium block mb-2">
                Company Name
              </label>
              <input
                name="companyName"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

            <div>
              <label className="font-medium block mb-2">
                Lead Source
              </label>
              <select
                name="source"
                defaultValue="Website"
                className="w-full h-14 border rounded-2xl px-4"
              >
                <option>Website</option>
                <option>Google</option>
                <option>Facebook</option>
                <option>Instagram</option>
                <option>Referral</option>
                <option>Walk-in</option>
                <option>Phone Call</option>
                <option>Email</option>
                <option>Trade Show</option>
                <option>Other</option>
              </select>
            </div>

          </div>

          <div>
            <label className="font-medium block mb-2">
              Address
            </label>
            <input
              name="address"
              className="w-full h-14 border rounded-2xl px-4"
            />
          </div>

          <div className={`grid gap-6 ${canAssignLeads ? "md:grid-cols-3" : "md:grid-cols-2"}`}>

            <div>
              <label className="font-medium block mb-2">
                Budget
              </label>
              <input
                type="number"
                min="0"
                step="1"
                name="budget"
                placeholder="5000"
                className="w-full h-14 border rounded-2xl px-4"
              />
            </div>

            <div>
              <label className="font-medium block mb-2">
                Priority
              </label>
              <select
                name="priority"
                defaultValue="Medium"
                className="w-full h-14 border rounded-2xl px-4"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>

            {canAssignLeads && (
              <div>
                <label className="font-medium block mb-2">
                  Assigned Rep
                </label>
                <select
                  name="assignedTo"
                  className="w-full h-14 border rounded-2xl px-4"
                >
                  <option value="">
                    Select Rep
                  </option>

                  {users
                    .filter((user) => user.role !== "super_admin")
                    .map((user) => (
                      <option
                        key={user.id}
                        value={user.id}
                      >
                        {user.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

          </div>

          <div>
            <label className="font-medium block mb-2">
              Tags
            </label>
            <input
              name="tags"
              placeholder="roofing, commercial, urgent"
              className="w-full h-14 border rounded-2xl px-4"
            />
          </div>

          <div>
            <label className="font-medium block mb-2">
              Notes
            </label>
            <textarea
              name="notes"
              rows={5}
              className="w-full border rounded-2xl p-4"
            />
          </div>

          <div className="flex gap-4">
            <button
              type="submit"
              className="px-8 py-4 bg-blue-600 text-white rounded-2xl font-medium hover:bg-blue-700 transition"
            >
              Create Lead
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
