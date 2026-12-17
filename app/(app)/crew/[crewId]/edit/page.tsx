
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import Link from "next/link";
import {
  notFound,
  redirect,
} from "next/navigation";
import {
  canEdit,
} from "@/shared/lib/permissions";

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

export default async function EditCrewPage({
  params,
}: PageProps) {
  const { crewId } = await params;

  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const sessionUser = session.user as any;
  const userId = sessionUser.id;
  const orgId = sessionUser.orgId;

  if (!userId || !orgId) {
    redirect("/login");
  }

  // Verify current user and Crew edit permission.
  const dbUser = await prisma.user.findFirst({
    where: {
      id: userId,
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

  if (!dbUser) {
    redirect("/login");
  }

  const permissions =
    dbUser.organizationRole?.permissions ?? [];

  const isOwner =
    dbUser.organizationRole?.name === "Owner";

  if (!canEdit(permissions, "Crew", isOwner)) {
    redirect("/unauthorized");
  }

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
          status: true,
        },
      },
    },
  });

  if (!crew) {
    notFound();
  }

  // Load active organization users and retain the currently
  // linked user even if that account is inactive.
  const users = await prisma.user.findMany({
    where: {
      orgId: dbUser.orgId,
      OR: [
        {
          status: "active",
        },
        ...(crew.userId
          ? [{ id: crew.userId }]
          : []),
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

    const currentSession = await auth();

    if (!currentSession?.user) {
      redirect("/login");
    }

    const currentUser = currentSession.user as any;
    const currentUserId = currentUser.id;
    const currentOrgId = currentUser.orgId;

    if (!currentUserId || !currentOrgId) {
      redirect("/login");
    }

    // Recheck authorization inside the server action.
    const actor = await prisma.user.findFirst({
      where: {
        id: currentUserId,
        orgId: currentOrgId,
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

    if (!actor) {
      redirect("/login");
    }

    const actorPermissions =
      actor.organizationRole?.permissions ?? [];

    const actorIsOwner =
      actor.organizationRole?.name === "Owner";

    if (
      !canEdit(
        actorPermissions,
        "Crew",
        actorIsOwner
      )
    ) {
      redirect("/unauthorized");
    }

    const existingCrew =
      await prisma.crewMember.findFirst({
        where: {
          id: crewId,
          orgId: actor.orgId,
        },
      });

    if (!existingCrew) {
      notFound();
    }

    const name =
      formData.get("name")?.toString().trim() ?? "";

    const email =
      formData.get("email")?.toString().trim() || null;

    const phone =
      formData.get("phone")?.toString().trim() || null;

    const role =
      formData.get("role")?.toString().trim() ?? "";

    const active =
      formData.get("active") === "true";

    const linkedUserId =
      formData.get("userId")?.toString().trim() || null;

    if (!name) {
      throw new Error("Name is required.");
    }

    if (!roles.includes(role)) {
      throw new Error("Please select a valid crew role.");
    }

    if (email) {
      const existingEmail =
        await prisma.crewMember.findFirst({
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

      if (existingEmail) {
        throw new Error(
          "Another crew member already uses this email."
        );
      }
    }

    // Validate selected login account belongs to this organization.
    if (linkedUserId) {
      const linkedUser =
        await prisma.user.findFirst({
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
          "The selected login account does not belong to your organization."
        );
      }

      if (linkedUser.status !== "active") {
        throw new Error(
          "You can only link an active login account."
        );
      }

      // A User can be connected to only one CrewMember.
      const alreadyLinked =
        await prisma.crewMember.findFirst({
          where: {
            orgId: actor.orgId,
            userId: linkedUserId,
            NOT: {
              id: crewId,
            },
          },
          select: {
            id: true,
            name: true,
          },
        });

      if (alreadyLinked) {
        throw new Error(
          `This login account is already linked to ${alreadyLinked.name}.`
        );
      }
    }

    await prisma.crewMember.update({
      where: {
        id: crewId,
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

    redirect(`/crew/${crewId}`);
  }

  return (
    <div className="space-y-8">

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-4xl font-bold">
            Edit Crew Member
          </h1>

          <p className="mt-2 text-slate-600">
            Update crew information and connect a login account.
          </p>
        </div>

        <Link
          href={`/crew/${crew.id}`}
          className="rounded-xl border border-slate-300 px-5 py-3 font-medium hover:bg-slate-50"
        >
          Back
        </Link>
      </div>

      <form
        action={updateCrew}
        className="space-y-8"
      >

        <div className="rounded-3xl border bg-white p-8">
          <h2 className="mb-6 text-xl font-semibold">
            Crew Information
          </h2>

          <div className="grid gap-6 md:grid-cols-2">

            <div>
              <label className="mb-2 block text-sm font-medium">
                Full Name
              </label>

              <input
                type="text"
                name="name"
                required
                defaultValue={crew.name}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Role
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
                defaultValue={crew.email ?? ""}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Phone
              </label>

              <input
                type="tel"
                name="phone"
                defaultValue={crew.phone ?? ""}
                className="w-full rounded-xl border px-4 py-3 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Status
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

        {/* LOGIN ACCOUNT LINK */}
        <div className="rounded-3xl border bg-white p-8">
          <h2 className="mb-2 text-xl font-semibold">
            Linked Login Account
          </h2>

          <p className="mb-6 text-sm text-slate-500">
            Connect this crew member to an existing employee login.
            This connection is used to identify the technician in Dispatch.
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
              <option
                key={user.id}
                value={user.id}
              >
                {user.name} ({user.email}) —{" "}
                {user.organizationRole?.name ?? "No role"}
                {user.status !== "active"
                  ? " — Inactive"
                  : ""}
              </option>
            ))}
          </select>

          {crew.user && (
            <p className="mt-3 text-sm text-green-700">
              Currently linked to: {crew.user.name} ({crew.user.email})
            </p>
          )}

          <div className="mt-5 rounded-xl bg-blue-50 p-4 text-sm text-blue-800">
            Linking an account does not change its login credentials,
            role, or email. It only connects the login to this crew record.
          </div>
        </div>

        <div className="rounded-3xl border bg-white p-8">
          <h2 className="mb-6 text-xl font-semibold">
            Information
          </h2>

          <div className="rounded-2xl bg-slate-50 p-6">
            <ul className="space-y-3 text-sm text-slate-600">
              <li>• Name and role are required.</li>
              <li>• Crew email must be unique within your organization.</li>
              <li>• A login account can be linked to only one crew member.</li>
              <li>• Inactive crew members remain in the system.</li>
              <li>• Existing job and dispatch assignments are preserved.</li>
            </ul>
          </div>
        </div>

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
