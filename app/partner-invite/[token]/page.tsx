
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";
import { createHash } from "crypto";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function titleCase(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

async function acceptInvitation(token: string) {
  "use server";

  const session = await auth();

  if (!session?.user) {
    redirect(
      `/login?callbackUrl=${encodeURIComponent(
        `/partner-invite/${token}`
      )}`
    );
  }

  const email = String(session.user.email || "")
    .trim()
    .toLowerCase();

  const userId = (session.user as any).id;

  if (!email || !userId) {
    throw new Error("Your account session could not be verified. Please sign in again.");
  }

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw new Error("This invitation link is invalid.");
  }

  const tokenHash = hashToken(token);

  const invitation = await prisma.partnerInvitation.findUnique({
    where: {
      tokenHash,
    },
    include: {
      partner: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
    },
  });

  if (!invitation) {
    throw new Error("This invitation link is invalid or no longer available.");
  }

  if (invitation.email.toLowerCase() !== email) {
    throw new Error(
      `This invitation was sent to ${invitation.email}. Please sign in using that email address.`
    );
  }

  if (invitation.status !== "pending") {
    if (invitation.status === "accepted") {
      redirect(`/partner-invite/${token}?accepted=1`);
    }

    throw new Error("This invitation is no longer active.");
  }

  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new Error("This invitation has expired. Please request a new invitation.");
  }

  if (invitation.partner.status !== "active") {
    throw new Error("This partner account is not currently active.");
  }

  if (
    !["owner", "manager", "salesperson", "setter"].includes(
      invitation.memberRole
    )
  ) {
    throw new Error("This invitation contains an invalid partner role.");
  }

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      id: true,
      email: true,
      status: true,
    },
  });

  if (
    !user ||
    user.email.toLowerCase() !== email ||
    user.status.toLowerCase() !== "active"
  ) {
    throw new Error("Your user account is not active or could not be verified.");
  }

  const existingMembership = await prisma.partnerMember.findUnique({
    where: {
      userId: user.id,
    },
    select: {
      id: true,
      partnerId: true,
    },
  });

  if (existingMembership) {
    if (existingMembership.partnerId === invitation.partnerId) {
      redirect(`/partner-invite/${token}?accepted=1`);
    }

    throw new Error(
      "This user account is already assigned to another external partner."
    );
  }

  await prisma.$transaction(async (tx) => {
    // Claim the invitation only if it is still pending and unexpired.
    const claimed = await tx.partnerInvitation.updateMany({
      where: {
        id: invitation.id,
        tokenHash,
        status: "pending",
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        status: "accepted",
        acceptedAt: new Date(),
      },
    });

    if (claimed.count !== 1) {
      throw new Error(
        "This invitation has already been used, revoked or expired."
      );
    }

    await tx.partnerMember.create({
      data: {
        partnerId: invitation.partnerId,
        userId: user.id,
        memberRole: invitation.memberRole,
        status: "active",
      },
    });
  });

  revalidatePath(`/admin/partners/${invitation.partnerId}`);
  revalidatePath(`/admin/partners/${invitation.partnerId}/members`);
  revalidatePath(`/admin/partners/${invitation.partnerId}/invitations`);

  redirect(`/partner-invite/${token}?accepted=1`);
}

export default async function PartnerInvitationAcceptancePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ accepted?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return (
      <InvitationMessage
        title="Invalid invitation"
        description="This invitation link is not valid."
      />
    );
  }

  const invitation = await prisma.partnerInvitation.findUnique({
    where: {
      tokenHash: hashToken(token),
    },
    include: {
      partner: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
    },
  });

  if (!invitation) {
    return (
      <InvitationMessage
        title="Invitation not found"
        description="This invitation link is invalid or no longer available."
      />
    );
  }

  const session = await auth();

  const signedInEmail = String(session?.user?.email || "")
    .trim()
    .toLowerCase();

  const isAccepted =
    invitation.status === "accepted" ||
    query.accepted === "1";

  const isExpired =
    invitation.status === "pending" &&
    invitation.expiresAt.getTime() <= Date.now();

  if (isAccepted) {
    return (
      <InvitationMessage
        success
        title="Invitation accepted"
        description={`You have successfully joined ${invitation.partner.name}. Your partner role is ${titleCase(invitation.memberRole)}.`}
      />
    );
  }

  if (invitation.status === "revoked") {
    return (
      <InvitationMessage
        title="Invitation revoked"
        description="This invitation has been revoked. Contact the partner administrator for a new invitation."
      />
    );
  }

  if (isExpired) {
    return (
      <InvitationMessage
        title="Invitation expired"
        description="This invitation has expired. Ask the partner administrator to send you a new invitation."
      />
    );
  }

  if (invitation.status !== "pending") {
    return (
      <InvitationMessage
        title="Invitation unavailable"
        description="This invitation cannot be accepted."
      />
    );
  }

  if (invitation.partner.status !== "active") {
    return (
      <InvitationMessage
        title="Partner unavailable"
        description="This partner account is not currently active."
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-2xl">
          <span>✉️</span>
        </div>

        <p className="text-sm font-semibold text-blue-600">
          KONIQTECH PARTNER INVITATION
        </p>

        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          You're invited to join {invitation.partner.name}
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-600">
          You have been invited to join this external partner team on
          KoniqTech CRM.
        </p>

        <div className="mt-6 space-y-3 rounded-xl bg-slate-50 p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:justify-between">
            <span className="text-sm text-slate-500">Invited email</span>
            <span className="break-all text-sm font-medium text-slate-900">
              {invitation.email}
            </span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-sm text-slate-500">Partner role</span>
            <span className="text-sm font-semibold text-slate-900">
              {titleCase(invitation.memberRole)}
            </span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-sm text-slate-500">Expires</span>
            <span className="text-sm text-slate-700">
              {invitation.expiresAt.toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        {!session?.user ? (
          <div className="mt-6">
            <p className="mb-3 text-sm text-slate-600">
              Sign in using the email address that received this invitation
              before accepting.
            </p>

            <Link
              href={`/login?callbackUrl=${encodeURIComponent(
                `/partner-invite/${token}`
              )}`}
              className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign In to Accept Invitation
            </Link>
          </div>
        ) : signedInEmail !== invitation.email.toLowerCase() ? (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-900">
              Different account signed in
            </p>
            <p className="mt-1 text-sm text-amber-800">
              You are signed in as {signedInEmail}. Sign in with{" "}
              {invitation.email} to accept this invitation.
            </p>

            <Link
              href={`/login?callbackUrl=${encodeURIComponent(
                `/partner-invite/${token}`
              )}`}
              className="mt-3 inline-flex text-sm font-semibold text-amber-900 underline"
            >
              Switch account
            </Link>
          </div>
        ) : (
          <form
            action={acceptInvitation.bind(null, token)}
            className="mt-6"
          >
            <p className="mb-3 text-sm text-slate-600">
              You are signed in as {signedInEmail}. Accepting will add you
              to this partner team with the role shown above.
            </p>

            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Accept Partner Invitation
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          KoniqTech CRM · Secure partner onboarding
        </p>
      </div>
    </main>
  );
}

function InvitationMessage({
  title,
  description,
  success = false,
}: {
  title: string;
  description: string;
  success?: boolean;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full text-2xl ${
            success
              ? "bg-green-100 text-green-700"
              : "bg-red-100 text-red-700"
          }`}
        >
          {success ? "✓" : "!"}
        </div>

        <h1 className="mt-5 text-2xl font-bold text-slate-950">
          {title}
        </h1>

        <p className="mt-2 text-sm leading-6 text-slate-600">
          {description}
        </p>

        <Link
          href="/login"
          className="mt-6 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Go to Login
        </Link>
      </div>
    </main>
  );
}
