
import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createHash, randomBytes } from "crypto";
import { Resend } from "resend";

export const dynamic = "force-dynamic";

const resend = new Resend(process.env.RESEND_API_KEY);

const roles = ["owner", "manager", "salesperson", "setter"];

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
}

function formatDate(value: Date) {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function invitationStatus(invitation: {
  status: string;
  expiresAt: Date;
}) {
  if (
    invitation.status === "pending" &&
    invitation.expiresAt.getTime() < Date.now()
  ) {
    return "expired";
  }

  return invitation.status;
}

function statusStyle(status: string) {
  switch (status) {
    case "pending":
      return "bg-yellow-100 text-yellow-700";
    case "accepted":
      return "bg-green-100 text-green-700";
    case "expired":
      return "bg-gray-100 text-gray-700";
    case "revoked":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

async function getPartner(partnerId: string) {
  const session = await auth();

  if (!session?.user) redirect("/login");

  const orgId = (session.user as any).orgId;

  if (!orgId) redirect("/login");

  const partner = await prisma.salesPartner.findFirst({
    where: {
      id: partnerId,
      orgId,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!partner) notFound();

  return partner;
}

async function sendInvitationEmail({
  email,
  partnerName,
  role,
  inviteUrl,
}: {
  email: string;
  partnerName: string;
  role: string;
  inviteUrl: string;
}) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const result = await resend.emails.send({
    from: "KoniqTech <noreply@koniqtech.com>",
    to: email,
    subject: `Invitation to join ${partnerName} on KoniqTech`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="margin:0;padding:30px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">
        <div style="max-width:560px;margin:auto;background:#ffffff;padding:32px;border:1px solid #e2e8f0;border-radius:14px;">
          <h2 style="margin-top:0;">You're invited to KoniqTech</h2>

          <p style="line-height:1.6;color:#475569;">
            You have been invited to join
            <strong>${escapeHtml(partnerName)}</strong>
            as a <strong>${escapeHtml(titleCase(role))}</strong>.
          </p>

          <p style="line-height:1.6;color:#475569;">
            Accept the invitation using the button below.
            This invitation expires in seven days.
          </p>

          <p style="margin:28px 0;">
            <a href="${inviteUrl}"
              style="display:inline-block;background:#2563eb;color:white;text-decoration:none;padding:13px 22px;border-radius:8px;font-weight:bold;">
              Accept Invitation
            </a>
          </p>

          <p style="font-size:13px;color:#64748b;">
            If you were not expecting this invitation, you can ignore this email.
          </p>

          <p style="font-size:12px;color:#94a3b8;margin-top:28px;">
            KoniqTech CRM
          </p>
        </div>
      </body>
      </html>
    `,
  });

  if (result.error) {
    throw new Error(result.error.message);
  }
}

async function createInvitation(
  partnerId: string,
  formData: FormData
) {
  "use server";

  const partner = await getPartner(partnerId);

  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();

  const memberRole = String(
    formData.get("memberRole") || "salesperson"
  );

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  if (!roles.includes(memberRole)) {
    throw new Error("Invalid partner role.");
  }

  const existingMember = await prisma.partnerMember.findFirst({
    where: {
      partnerId,
      user: {
        email,
      },
    },
    select: {
      id: true,
    },
  });

  if (existingMember) {
    throw new Error("This person is already a member of this partner.");
  }

  const existingPending = await prisma.partnerInvitation.findFirst({
    where: {
      partnerId,
      email,
      status: "pending",
      expiresAt: {
        gt: new Date(),
      },
    },
  });

  if (existingPending) {
    throw new Error(
      "A valid pending invitation already exists for this email. Use Resend below."
    );
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  const invitation = await prisma.partnerInvitation.create({
    data: {
      partnerId,
      email,
      memberRole,
      tokenHash,
      status: "pending",
      expiresAt,
    },
  });

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://koniqtech.com";

  const inviteUrl =
    `${appUrl.replace(/\/$/, "")}/partner-invite/${token}`;

  try {
    await sendInvitationEmail({
      email,
      partnerName: partner.name,
      role: memberRole,
      inviteUrl,
    });
  } catch (error) {
    await prisma.partnerInvitation.delete({
      where: {
        id: invitation.id,
      },
    });

    throw error;
  }

  revalidatePath(`/admin/partners/${partnerId}/invitations`);

  redirect(`/admin/partners/${partnerId}/invitations`);
}

async function revokeInvitation(
  partnerId: string,
  invitationId: string
) {
  "use server";

  await getPartner(partnerId);

  const invitation = await prisma.partnerInvitation.findFirst({
    where: {
      id: invitationId,
      partnerId,
      status: "pending",
    },
  });

  if (!invitation) {
    throw new Error("Pending invitation not found.");
  }

  await prisma.partnerInvitation.update({
    where: {
      id: invitation.id,
    },
    data: {
      status: "revoked",
      revokedAt: new Date(),
    },
  });

  revalidatePath(`/admin/partners/${partnerId}/invitations`);

  redirect(`/admin/partners/${partnerId}/invitations`);
}

async function resendInvitation(
  partnerId: string,
  invitationId: string
) {
  "use server";

  const partner = await getPartner(partnerId);

  const invitation = await prisma.partnerInvitation.findFirst({
    where: {
      id: invitationId,
      partnerId,
    },
  });

  if (!invitation) {
    throw new Error("Invitation not found.");
  }

  const currentStatus = invitationStatus(invitation);

  if (!["pending", "expired"].includes(currentStatus)) {
    throw new Error("Only pending or expired invitations can be resent.");
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://koniqtech.com";

  const inviteUrl =
    `${appUrl.replace(/\/$/, "")}/partner-invite/${token}`;

  // Invalidate the old invitation before sending the replacement.
  await prisma.partnerInvitation.update({
    where: {
      id: invitation.id,
    },
    data: {
      status: "revoked",
      revokedAt: new Date(),
    },
  });

  const replacement = await prisma.partnerInvitation.create({
    data: {
      partnerId,
      email: invitation.email,
      memberRole: invitation.memberRole,
      tokenHash,
      status: "pending",
      expiresAt,
    },
  });

  try {
    await sendInvitationEmail({
      email: invitation.email,
      partnerName: partner.name,
      role: invitation.memberRole,
      inviteUrl,
    });
  } catch (error) {
    await prisma.partnerInvitation.delete({
      where: {
        id: replacement.id,
      },
    });

    throw error;
  }

  revalidatePath(`/admin/partners/${partnerId}/invitations`);

  redirect(`/admin/partners/${partnerId}/invitations`);
}

export default async function PartnerInvitationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const partner = await getPartner(id);

  const invitations = await prisma.partnerInvitation.findMany({
    where: {
      partnerId: partner.id,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  const rows = invitations.map(invitation => ({
    ...invitation,
    displayStatus: invitationStatus(invitation),
  }));

  const pending = rows.filter(
    invitation => invitation.displayStatus === "pending"
  ).length;

  const accepted = rows.filter(
    invitation => invitation.displayStatus === "accepted"
  ).length;

  const expired = rows.filter(
    invitation => invitation.displayStatus === "expired"
  ).length;

  const revoked = rows.filter(
    invitation => invitation.displayStatus === "revoked"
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
              Partner Invitations
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Invite and manage team access for {partner.name}.
            </p>
          </div>

          <Link
            href={`/admin/partners/${partner.id}/members`}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Manage Team Members
          </Link>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Pending", value: pending, color: "text-yellow-600" },
          { label: "Accepted", value: accepted, color: "text-green-600" },
          { label: "Expired", value: expired, color: "text-gray-600" },
          { label: "Revoked", value: revoked, color: "text-red-600" },
        ].map(item => (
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

      {/* Invitation form */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Send New Invitation
        </h2>

        <p className="mb-5 mt-1 text-sm text-gray-500">
          Invite someone to join this external partner team. The invitation
          expires after seven days.
        </p>

        <form
          action={createInvitation.bind(null, partner.id)}
          className="grid grid-cols-1 items-end gap-4 md:grid-cols-3"
        >
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              Email Address *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className={inputClass}
              placeholder="person@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="memberRole"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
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
            Send Invitation
          </button>
        </form>
      </section>

      {/* Invitation history */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Invitation History
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Track invitations sent to this partner's team.
          </p>
        </div>

        {rows.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <h3 className="font-semibold text-gray-900">
              No invitations yet
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Send your first invitation using the form above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Email</th>
                  <th className="px-5 py-4 font-semibold">Role</th>
                  <th className="px-5 py-4 font-semibold">Sent</th>
                  <th className="px-5 py-4 font-semibold">Expires</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {rows.map(invitation => (
                  <tr key={invitation.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4 font-medium text-gray-900">
                      {invitation.email}
                    </td>

                    <td className="px-5 py-4 text-gray-700">
                      {titleCase(invitation.memberRole)}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-gray-600">
                      {formatDate(invitation.createdAt)}
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-gray-600">
                      {formatDate(invitation.expiresAt)}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(
                          invitation.displayStatus
                        )}`}
                      >
                        {titleCase(invitation.displayStatus)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-3">
                        {["pending", "expired"].includes(
                          invitation.displayStatus
                        ) && (
                          <form
                            action={resendInvitation.bind(
                              null,
                              partner.id,
                              invitation.id
                            )}
                          >
                            <button
                              type="submit"
                              className="text-xs font-semibold text-blue-600 hover:underline"
                            >
                              Resend
                            </button>
                          </form>
                        )}

                        {invitation.displayStatus === "pending" && (
                          <form
                            action={revokeInvitation.bind(
                              null,
                              partner.id,
                              invitation.id
                            )}
                          >
                            <button
                              type="submit"
                              className="text-xs font-semibold text-red-600 hover:underline"
                            >
                              Revoke
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > 0 && (
          <div className="border-t border-gray-200 px-5 py-3 text-sm text-gray-500">
            Showing {rows.length} invitation{rows.length === 1 ? "" : "s"}.
          </div>
        )}
      </section>
    </div>
  );
}
