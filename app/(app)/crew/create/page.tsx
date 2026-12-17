
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import { canCreate } from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

const roles = [
  "Technician",
  "Installer",
  "Electrician",
  "HVAC Technician",
  "Plumber",
  "Supervisor",
  "Crew Lead",
  "Foreman",
  "Helper",
  "Laborer",
  "Operator",
  "Inspector",
  "Project Manager",
  "Warehouse",
  "Driver",
  "Other",
];

interface PageProps {
  searchParams: Promise<{
    error?: string;
  }>;
}

async function getAuthorizedUser() {
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: {
      email: session.user.email,
    },
    include: {
      organizationRole: {
        include: {
          permissions: true,
        },
      },
    },
  });

  if (!user) redirect("/login");
  if (!user.orgId) redirect("/welcome");

  const permissions = user.organizationRole?.permissions ?? [];
  const isOwner = user.organizationRole?.name === "Owner";

  if (!canCreate(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

  return user;
}

export default async function CreateCrewPage({
  searchParams,
}: PageProps) {
  await getAuthorizedUser();

  const { error } = await searchParams;

  const errorMessages: Record<string, string> = {
    duplicate:
      "A crew member with this email already exists. Please use another email.",
    linked:
      "This Technician Team Member is already linked to a Crew Member.",
    invalid:
      "Please check the information you entered and try again.",
  };

  async function createCrew(formData: FormData) {
    "use server";

    const dbUser = await getAuthorizedUser();
    const orgId = dbUser.orgId;

    const name =
      formData.get("name")?.toString().trim() ?? "";

    const emailInput =
      formData.get("email")?.toString().trim() ?? "";

    const email = emailInput
      ? emailInput.toLowerCase()
      : null;

    const phoneInput =
      formData.get("phone")?.toString().trim() ?? "";

    const phone = phoneInput || null;

    const role =
      formData.get("role")?.toString().trim() ?? "";

    const activeValue =
      formData.get("active")?.toString() ?? "true";

    if (
      !name ||
      !role ||
      !roles.includes(role) ||
      (activeValue !== "true" && activeValue !== "false") ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    ) {
      redirect("/crew/create?error=invalid");
    }

    const active = activeValue === "true";

    // Check for an existing Crew Member.
    if (email) {
      const existingCrew = await prisma.crewMember.findFirst({
        where: {
          orgId,
          email: {
            equals: email,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

      if (existingCrew) {
        redirect("/crew/create?error=duplicate");
      }
    }

    let linkedUserId: string | null = null;

    // Link an existing Technician login when possible.
    if (email) {
      const existingUser = await prisma.user.findFirst({
        where: {
          orgId,
          email: {
            equals: email,
            mode: "insensitive",
          },
        },
        include: {
          organizationRole: {
            select: {
              name: true,
            },
          },
        },
      });

      if (
        existingUser?.organizationRole?.name
          ?.trim()
          .toLowerCase() === "technician"
      ) {
        const existingLink = await prisma.crewMember.findUnique({
          where: {
            userId: existingUser.id,
          },
          select: {
            id: true,
          },
        });

        if (existingLink) {
          redirect("/crew/create?error=linked");
        }

        linkedUserId = existingUser.id;
      }
    }

    await prisma.crewMember.create({
      data: {
        orgId,
        name,
        email,
        phone,
        role,
        active,
        userId: linkedUserId,
      },
    });

    redirect("/crew");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold sm:text-5xl">
            Add Crew Member
          </h1>
          <p className="mt-2 text-slate-600">
            Create a field crew member for your organization.
          </p>
        </div>

        <Link
          href="/crew"
          className="rounded-xl border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50"
        >
          Back to Crew
        </Link>
      </div>

      {error && errorMessages[error] && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
        >
          {errorMessages[error]}
        </div>
      )}

      <form action={createCrew} className="space-y-8">
        <div className="rounded-3xl border bg-white p-6 sm:p-8">
          <h2 className="mb-6 text-xl font-semibold">
            Crew Information
          </h2>

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">
                Full Name *
              </label>
              <input
                type="text"
                name="name"
                required
                maxLength={100}
                placeholder="John Smith"
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Role *
              </label>
              <select
                name="role"
                required
                defaultValue=""
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              >
                <option value="" disabled>
                  Select Role
                </option>
                {roles.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Email
              </label>
              <input
                type="email"
                name="email"
                maxLength={254}
                placeholder="john@example.com"
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                An existing Technician Team Member can be linked using
                their email address.
              </p>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Phone
              </label>
              <input
                type="tel"
                name="phone"
                maxLength={30}
                placeholder="+1 555 123 4567"
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Status
              </label>
              <select
                name="active"
                defaultValue="true"
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border bg-white p-6 sm:p-8">
          <h2 className="mb-4 text-xl font-semibold">
            Important Information
          </h2>

          <ul className="space-y-3 text-sm text-slate-600">
            <li>
              • Crew Members do not automatically receive login access.
            </li>
            <li>
              • Use Team Management to invite someone who needs login access.
            </li>
            <li>
              • Existing Technician accounts can be linked to Crew Members.
            </li>
            <li>
              • Inactive crew members remain in historical records.
            </li>
          </ul>
        </div>

        <div className="flex flex-col-reverse justify-end gap-4 sm:flex-row">
          <Link
            href="/crew"
            className="rounded-xl border border-slate-300 px-6 py-3 text-center font-medium hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="rounded-xl bg-orange-500 px-6 py-3 font-medium text-white hover:bg-orange-600"
          >
            Create Crew Member
          </button>
        </div>
      </form>
    </div>
  );
}
