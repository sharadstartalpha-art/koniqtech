
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";
import { createHash } from "crypto";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function titleCase(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

const VALID_ROLES = ["owner", "manager", "salesperson", "setter"];

async function acceptInvitation(token: string, formData: FormData) {
  "use server";

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw new Error("This invitation link is invalid.");
  }

  const tokenHash = hashToken(token);

  const invitation = await prisma.partnerInvitation.findUnique({
    where: { tokenHash },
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

  const email = invitation.email.trim().toLowerCase();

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

  if (!VALID_ROLES.includes(invitation.memberRole)) {
    throw new Error("This invitation contains an invalid partner role.");
  }

  const session = await auth();

  let partnerAccountId: string;

  if (session?.user) {
    const sessionUser = session.user as any;
    const signedInEmail = String(session.user.email || "").trim().toLowerCase();

    if (signedInEmail !== email) {
      throw new Error(
        `This invitation was sent to ${email}. Please sign in using that email address.`
      );
    }

    if (
      sessionUser.accountType !== "partner" ||
      !sessionUser.partnerAccountId
    ) {
      throw new Error(
        "This invitation requires an independent partner account. Please contact the partner administrator."
      );
    }

    partnerAccountId = sessionUser.partnerAccountId;

    const account = await prisma.partnerAccount.findUnique({
      where: { id: partnerAccountId },
      select: {
        id: true,
        email: true,
        status: true,
      },
    });

    if (
      !account ||
      account.email.trim().toLowerCase() !== email ||
      account.status.toLowerCase() !== "active"
    ) {
      throw new Error("Your partner account could not be verified.");
    }
  } else {
    const name = String(formData.get("name") || "").trim();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");
    const phone = String(formData.get("phone") || "").trim();

    if (!name) {
      throw new Error("Please enter your full name.");
    }

    if (password.length < 8) {
      throw new Error("Password must contain at least 8 characters.");
    }

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    // Prevent duplicate email identities across internal and partner accounts.
    const existingInternalUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingInternalUser) {
      throw new Error(
        "This email is already registered as an internal KoniqTech user. Please ask the partner administrator to send the invitation to a different email address."
      );
    }

    const existingPartnerAccount = await prisma.partnerAccount.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingPartnerAccount) {
      throw new Error(
        "A partner account already exists with this email. Please sign in first and then accept the invitation."
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const account = await prisma.partnerAccount.create({
      data: {
        name,
        email,
        passwordHash,
        phone: phone || null,
        status: "active",
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });

    partnerAccountId = account.id;
  }

  const existingMembership = await prisma.partnerMember.findUnique({
    where: { partnerAccountId },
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
      "This partner account is already assigned to another external partner."
    );
  }

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.partnerInvitation.updateMany({
      where: {
        id: invitation.id,
        tokenHash,
        status: "pending",
        expiresAt: { gt: new Date() },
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
        partnerAccountId,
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
    where: { tokenHash: hashToken(token) },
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

  const invitedEmail = invitation.email.trim().toLowerCase();

  const sessionUser = session?.user as any;

  const isPartnerSession =
    sessionUser?.accountType === "partner" &&
    Boolean(sessionUser?.partnerAccountId);

  const isAccepted =
    invitation.status === "accepted" || query.accepted === "1";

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

  const existingPartnerAccount = await prisma.partnerAccount.findUnique({
    where: { email: invitedEmail },
    select: { id: true },
  });

  const existingInternalUser = await prisma.user.findUnique({
    where: { email: invitedEmail },
    select: { id: true },
  });

  const emailHasInternalAccount = Boolean(existingInternalUser);

  const needsPartnerRegistration =
    !session?.user && !existingPartnerAccount && !emailHasInternalAccount;

  const needsPartnerLogin =
    !session?.user && Boolean(existingPartnerAccount);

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
          Create your independent partner account to join this team on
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

        {emailHasInternalAccount && !isPartnerSession ? (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">
              Email already registered
            </p>
            <p className="mt-1 text-sm text-amber-800">
              This email belongs to an internal KoniqTech account. Please ask
              the partner administrator to send the invitation to a different
              email address.
            </p>
          </div>
        ) : session?.user && signedInEmail !== invitedEmail ? (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-900">
              Different account signed in
            </p>
            <p className="mt-1 text-sm text-amber-800">
              You are signed in as {signedInEmail}. Sign in using{" "}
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
        ) : session?.user && !isPartnerSession ? (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">
              Partner account required
            </p>
            <p className="mt-1 text-sm text-amber-800">
              This invitation uses independent partner access. Please contact
              the partner administrator for assistance.
            </p>
          </div>
        ) : session?.user ? (
          <form
            action={acceptInvitation.bind(null, token)}
            className="mt-6"
          >
            <p className="mb-3 text-sm text-slate-600">
              You are signed in as {signedInEmail}. Accepting will add your
              account to this partner team.
            </p>

            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Accept Partner Invitation
            </button>
          </form>
        ) : needsPartnerLogin ? (
          <div className="mt-6">
            <p className="mb-3 text-sm text-slate-600">
              A partner account already exists for this email. Sign in first
              and then return to this invitation.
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
        ) : needsPartnerRegistration ? (
          <form
            action={acceptInvitation.bind(null, token)}
            className="mt-6 space-y-4"
          >
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                name="name"
                type="text"
                required
                autoComplete="name"
                placeholder="Enter your full name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Phone number (optional)
              </label>
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="Enter your phone number"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Create password
              </label>
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Confirm password
              </label>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Enter password again"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <p className="text-xs leading-5 text-slate-500">
              Your account will be created independently from regular
              KoniqTech CRM customer and employee accounts.
            </p>

            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Create Account & Accept Invitation
            </button>
          </form>
        ) : null}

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

        <h1 className="mt-5 text-2xl font-bold text-slate-950">{title}</h1>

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
