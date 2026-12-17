
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canEdit } from "@/shared/lib/permissions";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    crewId: string;
  }>;
}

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

  if (!user || user.status !== "active") {
    redirect("/login");
  }

  if (!user.orgId) {
    redirect("/welcome");
  }

  const permissions =
    user.organizationRole?.permissions ?? [];

  const isOwner =
    user.organizationRole?.name === "Owner";

  if (!canEdit(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

  return user;
}

export default async function EditCrewPage({
  params,
}: PageProps) {
  const { crewId } = await params;

  const dbUser = await getAuthorizedUser();

  const crew = await prisma.crewMember.findFirst({
    where: {
      id: crewId,
      orgId: dbUser.orgId,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
        },
      },
    },
  });

  if (!crew) {
    notFound();
  }

  // Show active organization accounts and retain the
  // currently linked account even if it is inactive.
  const users = await prisma.user.findMany({
    where: {
      orgId: dbUser.orgId,
      OR: [
        {
          status: "active",
        },
        ...(crew.userId ? [{ id: crew.userId }] : []),
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      organizationRole: {
        select: {
          name: true,
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  async function updateCrew(formData: FormData) {
    "use server";

    const actor = await getAuthorizedUser();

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
      formData.get("active")?.toString() ?? "";

    const linkedUserId =
      formData.get("userId")?.toString().trim() || null;

    if (
      !name ||
      name.length > 100 ||
      !roles.includes(role) ||
      (activeValue !== "true" && activeValue !== "false") ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      (email && email.length > 254) ||
      (phone && phone.length > 30)
    ) {
      throw new Error("Please check the information entered.");
    }

    const active = activeValue === "true";

    // Confirm the crew member belongs to this organization.
    const existingCrew = await prisma.crewMember.findFirst({
      where: {
        id: crewId,
        orgId: actor.orgId,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!existingCrew) {
      notFound();
    }

    // Prevent duplicate crew emails.
    if (email) {
      const duplicateCrew = await prisma.crewMember.findFirst({
        where: {
          orgId: actor.orgId,
          email: {
            equals: email,
            mode: "insensitive",
          },
          NOT: {
            id: crewId,
          },
        },
        select: {
          id: true,
        },
      });

      if (duplicateCrew) {
        throw new Error(
          "Another crew member already uses this email."
        );
      }
    }

    // Validate the selected login account.
    if (linkedUserId) {
      const linkedUser = await prisma.user.findFirst({
        where: {
          id: linkedUserId,
          orgId: actor.orgId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (!linkedUser) {
        throw new Error(
          "The selected account does not belong to your organization."
        );
      }

      // Permit retaining an existing inactive linked account,
      // but do not allow linking a new inactive account.
      if (
        linkedUser.status !== "active" &&
        linkedUserId !== existingCrew.userId
      ) {
        throw new Error(
          "You can only link an active login account."
        );
      }

      // A login account can only belong to one crew member.
      const alreadyLinked = await prisma.crewMember.findFirst({
        where: {
          orgId: actor.orgId,
          userId: linkedUserId,
          NOT: {
            id: crewId,
          },
        },
        select: {
          name: true,
        },
      });

      if (alreadyLinked) {
        throw new Error(
          `This login account is already linked to ${alreadyLinked.name}.`
        );
      }
    }

    // Save the crew record and synchronize the linked
    // login's name and phone in one transaction.
    await prisma.$transaction(async (tx) => {
      const updatedCrew = await tx.crewMember.updateMany({
        where: {
          id: crewId,
          orgId: actor.orgId,
        },
        data: {
          name,
          email,
          phone,
          role,
          active,
          userId: linkedUserId,
        },
      });

      if (updatedCrew.count !== 1) {
        throw new Error(
          "Crew member could not be updated."
        );
      }

      // Sync profile details only when a login is linked.
      // Never change login email, password or account status here.
      if (linkedUserId) {
        const updatedUser = await tx.user.updateMany({
          where: {
            id: linkedUserId,
            orgId: actor.orgId,
          },
          data: {
            name,
            phone,
          },
        });

        if (updatedUser.count !== 1) {
          throw new Error(
            "Linked Team Member could not be updated."
          );
        }
      }
    });

    redirect(`/crew/${crewId}`);
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">
            Edit Crew Member
          </h1>

          <p className="mt-2 text-slate-600">
            Update crew information and login account connection.
          </p>
        </div>

        <Link
          href={`/crew/${crew.id}`}
          className="rounded-xl border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50"
        >
          Back
        </Link>
      </div>

      <form action={updateCrew} className="space-y-8">

        {/* Crew Information */}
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
                defaultValue={crew.name}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Crew Role *
              </label>

              <select
                name="role"
                defaultValue={crew.role}
                required
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              >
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
                defaultValue={crew.email ?? ""}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />

              <p className="mt-1 text-xs text-slate-500">
                Crew contact email. This does not change the login email.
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
                defaultValue={crew.phone ?? ""}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Crew Status
              </label>

              <select
                name="active"
                defaultValue={crew.active ? "true" : "false"}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>

          </div>
        </div>

        {/* Login Account */}
        <div className="rounded-3xl border bg-white p-6 sm:p-8">

          <h2 className="mb-2 text-xl font-semibold">
            Linked Login Account
          </h2>

          <p className="mb-6 text-sm text-slate-500">
            Connect this crew member to an existing Team Member login.
            This connection identifies the technician in Dispatch.
          </p>

          <label className="mb-2 block text-sm font-medium">
            Select User Account
          </label>

          <select
            name="userId"
            defaultValue={crew.userId ?? ""}
            className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
          >
            <option value="">
              No linked login account
            </option>

            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name} ({user.email}) —{" "}
                {user.organizationRole?.name ?? "No role"}
                {user.status !== "active" ? " — Inactive" : ""}
              </option>
            ))}
          </select>

          {crew.user && (
            <div className="mt-4 rounded-xl bg-green-50 p-4">
              <p className="text-sm font-medium text-green-800">
                Login account currently linked
              </p>

              <p className="mt-1 break-all text-sm text-green-700">
                {crew.user.name} ({crew.user.email})
              </p>

              <p className="mt-1 text-xs text-green-700">
                Account status: {crew.user.status}
              </p>
            </div>
          )}

          <div className="mt-5 rounded-xl bg-blue-50 p-4 text-sm text-blue-800">
            <p className="font-semibold">
              Important
            </p>

            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Linking does not change login credentials.</li>
              <li>Login email and password remain unchanged.</li>
              <li>Name and phone changes sync to the linked Team Member.</li>
              <li>Unlinking does not delete the Team Member account.</li>
              <li>Crew status and login status are managed separately.</li>
            </ul>
          </div>

        </div>

        {/* Information */}
        <div className="rounded-3xl border bg-white p-6 sm:p-8">

          <h2 className="mb-5 text-xl font-semibold">
            Information
          </h2>

          <ul className="space-y-3 text-sm text-slate-600">
            <li>• Name and role are required.</li>
            <li>• Crew email must be unique within your organization.</li>
            <li>• One login account can be linked to only one crew member.</li>
            <li>• Inactive crew members remain in historical records.</li>
            <li>• Existing job and dispatch assignments are preserved.</li>
          </ul>

        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse justify-end gap-4 sm:flex-row">

          <Link
            href={`/crew/${crew.id}`}
            className="rounded-xl border border-slate-300 px-6 py-3 text-center font-medium hover:bg-slate-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            className="rounded-xl bg-orange-500 px-6 py-3 font-medium text-white hover:bg-orange-600"
          >
            Save Changes
          </button>

        </div>

      </form>
    </div>
  );
}
