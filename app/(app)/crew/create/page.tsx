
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
      "A Crew Member with this email already exists and cannot be linked to the supplied account.",
    linked:
      "This Technician Team Member is already linked to another Crew Member.",
    role:
      "This email belongs to a Team Member who is not assigned the Technician role.",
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
      name.length > 100 ||
      !role ||
      !roles.includes(role) ||
      (activeValue !== "true" && activeValue !== "false") ||
      (email &&
        (email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
      (phone && phone.length > 30)
    ) {
      redirect("/crew/create?error=invalid");
    }

    const active = activeValue === "true";

    let destination = "/crew";

    try {
      const result = await prisma.$transaction(async (tx) => {
        let existingUser = null;

        let existingCrew = null;

        if (email) {
          existingUser = await tx.user.findFirst({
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

          existingCrew = await tx.crewMember.findFirst({
            where: {
              orgId,
              email: {
                equals: email,
                mode: "insensitive",
              },
            },
          });
        }

        const isTechnician =
          existingUser?.organizationRole?.name
            ?.trim()
            .toLowerCase() === "technician";

        // An existing Crew record and Technician account
        // should be linked instead of creating a duplicate.
        if (existingCrew && isTechnician && existingUser) {
          if (
            existingCrew.userId &&
            existingCrew.userId !== existingUser.id
          ) {
            return { error: "linked" as const };
          }

          const anotherCrewLink = await tx.crewMember.findUnique({
            where: {
              userId: existingUser.id,
            },
            select: {
              id: true,
            },
          });

          if (
            anotherCrewLink &&
            anotherCrewLink.id !== existingCrew.id
          ) {
            return { error: "linked" as const };
          }

          const updatedCrew = await tx.crewMember.update({
            where: {
              id: existingCrew.id,
            },
            data: {
              userId: existingUser.id,
              name,
              email,
              phone,
              role,
              active,
            },
            select: {
              id: true,
            },
          });

          return {
            error: null,
            crewId: updatedCrew.id,
            linked: true,
          };
        }

        // Existing Crew record without a matching Technician account.
        if (existingCrew) {
          return {
            error: isTechnician ? "linked" as const : "duplicate" as const,
          };
        }

        // Do not silently create an unrelated Crew record
        // using an existing non-Technician login email.
        if (existingUser && !isTechnician) {
          return { error: "role" as const };
        }

        let linkedUserId: string | null = null;

        if (existingUser && isTechnician) {
          const existingLink = await tx.crewMember.findUnique({
            where: {
              userId: existingUser.id,
            },
            select: {
              id: true,
            },
          });

          if (existingLink) {
            return { error: "linked" as const };
          }

          linkedUserId = existingUser.id;
        }

        const newCrew = await tx.crewMember.create({
          data: {
            orgId,
            name,
            email,
            phone,
            role,
            active,
            userId: linkedUserId,
          },
          select: {
            id: true,
          },
        });

        return {
          error: null,
          crewId: newCrew.id,
          linked: !!linkedUserId,
        };
      });

      if (result.error) {
        redirect(`/crew/create?error=${result.error}`);
      }

      destination = result.crewId
        ? `/crew/${result.crewId}`
        : "/crew";
    } catch (error) {
      // Preserve Next.js redirects.
      if (
        error &&
        typeof error === "object" &&
        "digest" in error &&
        typeof error.digest === "string" &&
        error.digest.startsWith("NEXT_REDIRECT")
      ) {
        throw error;
      }

      console.error("Create/link crew member error:", error);

      redirect("/crew/create?error=invalid");
    }

    redirect(destination);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold sm:text-5xl">
            Add Crew Member
          </h1>

          <p className="mt-2 text-slate-600">
            Create a field crew member or link an existing Technician account.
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
                Existing Technician accounts can be linked automatically.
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
              • Existing Technician accounts can be linked to existing or new Crew records.
            </li>
            <li>
              • Existing job assignments are preserved when linking records.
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
            Create / Link Crew Member
          </button>
        </div>
      </form>
    </div>
  );
}
