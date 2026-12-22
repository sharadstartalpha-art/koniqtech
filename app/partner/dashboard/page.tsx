
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";

export const dynamic = "force-dynamic";

function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

function StatCard({
  title,
  value,
  description,
}: {
  title: string;
  value: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-gray-500">{title}</p>
      <h3 className="mt-2 text-2xl font-bold text-gray-900">{value}</h3>
      <p className="mt-1 text-xs text-gray-400">{description}</p>
    </div>
  );
}

export default async function PartnerDashboardPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as any;

  if (
    user.accountType !== "partner" ||
    !user.partnerAccountId
  ) {
    redirect("/login");
  }

  const account = await prisma.partnerAccount.findUnique({
    where: {
      id: user.partnerAccountId,
    },
    include: {
      membership: {
        include: {
          partner: true,
        },
      },
    },
  });

  if (
    !account ||
    account.status !== "active" ||
    !account.membership ||
    account.membership.status !== "active" ||
    account.membership.partner.status !== "active"
  ) {
    redirect("/login");
  }

  const partner = account.membership.partner;
  const member = account.membership;
  const isOwner = member.memberRole.toLowerCase() === "owner";

  const [
    totalLeads,
    convertedLeads,
    newLeads,
    totalMeetings,
    upcomingMeetings,
    commissionSummary,
    pendingPayoutSummary,
    recentLeads,
    activeAgreement,
  ] = await Promise.all([
    prisma.partnerLead.count({
      where: { partnerId: partner.id },
    }),

    prisma.partnerLead.count({
      where: {
        partnerId: partner.id,
        convertedAt: { not: null },
      },
    }),

    prisma.partnerLead.count({
      where: {
        partnerId: partner.id,
        status: "new",
      },
    }),

    prisma.partnerMeeting.count({
      where: {
        lead: {
          partnerId: partner.id,
        },
      },
    }),

    prisma.partnerMeeting.count({
      where: {
        lead: {
          partnerId: partner.id,
        },
        status: "scheduled",
        meetingDate: { gte: new Date() },
      },
    }),

    prisma.partnerCommission.aggregate({
      where: {
        partnerId: partner.id,
        status: {
          in: ["pending", "approved", "payable", "paid"],
        },
      },
      _sum: {
        amount: true,
      },
    }),

    prisma.partnerPayout.aggregate({
      where: {
        partnerId: partner.id,
        status: {
          in: ["pending", "approved", "processing"],
        },
      },
      _sum: {
        amount: true,
      },
    }),

    prisma.partnerLead.findMany({
      where: {
        partnerId: partner.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 5,
      select: {
        id: true,
        companyName: true,
        contactName: true,
        country: true,
        status: true,
        createdAt: true,
        currency: true,
      },
    }),

    prisma.partnerAgreement.findFirst({
      where: {
        partnerId: partner.id,
        status: "active",
      },
      orderBy: {
        effectiveFrom: "desc",
      },
      select: {
        agreementName: true,
        compensationType: true,
        currency: true,
        effectiveFrom: true,
      },
    }),
  ]);

  const commissionAmount = Number(
    commissionSummary._sum.amount ?? 0
  );

  const pendingPayout = Number(
    pendingPayoutSummary._sum.amount ?? 0
  );

  const currency = activeAgreement?.currency || "USD";

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">

        {/* Header */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">
              KONIQTECH PARTNER PORTAL
            </p>

            <h1 className="mt-2 text-3xl font-bold text-gray-900">
              Welcome, {account.name}
            </h1>

            <p className="mt-1 text-gray-500">
              Manage your leads, meetings and commissions.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/partner/leads"
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Manage Leads
            </Link>

            <Link
              href="/partner/commissions"
              className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Commissions
            </Link>
          </div>
        </div>

        {/* Partner Information */}
        <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                {partner.name}
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                {partner.legalName || partner.partnerType}
                {partner.country ? ` · ${partner.country}` : ""}
                {partner.city ? ` · ${partner.city}` : ""}
              </p>
            </div>

            <div className="flex gap-2">
              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                {partner.status}
              </span>

              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                {member.memberRole}
              </span>
            </div>
          </div>
        </div>

        {/* Statistics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Leads"
            value={totalLeads.toString()}
            description={`${newLeads} new leads`}
          />

          <StatCard
            title="Converted Leads"
            value={convertedLeads.toString()}
            description="Successfully converted"
          />

          <StatCard
            title="Total Commissions"
            value={money(commissionAmount, currency)}
            description="Pending, approved, payable and paid"
          />

          <StatCard
            title="Pending Payout"
            value={money(pendingPayout, currency)}
            description="Awaiting payment"
          />
        </div>

        {/* Activity Overview */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">

          <div className="rounded-xl border border-gray-200 bg-white p-6 lg:col-span-2">
            <h2 className="text-lg font-bold text-gray-900">
              Recent Leads
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Your latest submitted prospects.
            </p>

            {recentLeads.length === 0 ? (
              <div className="mt-6 rounded-lg bg-gray-50 p-8 text-center">
                <p className="font-medium text-gray-700">
                  No leads submitted yet.
                </p>

                <p className="mt-1 text-sm text-gray-500">
                  Start adding prospects to grow your pipeline.
                </p>

                <Link
                  href="/partner/leads"
                  className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  Add Your First Lead
                </Link>
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-gray-500">
                      <th className="pb-3 pr-4">Company</th>
                      <th className="pb-3 pr-4">Contact</th>
                      <th className="pb-3 pr-4">Country</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3">Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {recentLeads.map((lead) => (
                      <tr
                        key={lead.id}
                        className="border-b last:border-0"
                      >
                        <td className="py-4 pr-4 font-medium text-gray-900">
                          {lead.companyName}
                        </td>

                        <td className="py-4 pr-4 text-gray-600">
                          {lead.contactName || "—"}
                        </td>

                        <td className="py-4 pr-4 text-gray-600">
                          {lead.country || "—"}
                        </td>

                        <td className="py-4 pr-4">
                          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                            {lead.status}
                          </span>
                        </td>

                        <td className="whitespace-nowrap py-4 text-gray-500">
                          {lead.createdAt.toLocaleDateString("en-US")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {recentLeads.length > 0 && (
              <Link
                href="/partner/leads"
                className="mt-5 inline-block text-sm font-semibold text-blue-600 hover:underline"
              >
                View all leads →
              </Link>
            )}
          </div>

          {/* Quick Overview */}
          <div className="rounded-xl border border-gray-200 bg-white p-6">
            <h2 className="text-lg font-bold text-gray-900">
              Performance Overview
            </h2>

            <div className="mt-6 space-y-5">
              <div>
                <p className="text-sm text-gray-500">
                  Total Meetings
                </p>
                <p className="mt-1 text-2xl font-bold text-gray-900">
                  {totalMeetings}
                </p>
              </div>

              <div>
                <p className="text-sm text-gray-500">
                  Upcoming Meetings
                </p>
                <p className="mt-1 text-2xl font-bold text-gray-900">
                  {upcomingMeetings}
                </p>
              </div>

              <div>
                <p className="text-sm text-gray-500">
                  Lead Conversion Rate
                </p>
                <p className="mt-1 text-2xl font-bold text-gray-900">
                  {totalLeads > 0
                    ? `${((convertedLeads / totalLeads) * 100).toFixed(1)}%`
                    : "0%"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Agreement */}
        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="text-lg font-bold text-gray-900">
            Partner Agreement
          </h2>

          {activeAgreement ? (
            <div className="mt-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <p className="font-medium text-gray-800">
                  {activeAgreement.agreementName}
                </p>

                <p className="mt-1 text-sm text-gray-500">
                  Compensation: {activeAgreement.compensationType}
                  {" · "}
                  Currency: {activeAgreement.currency}
                </p>
              </div>

              <span className="w-fit rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                Active Agreement
              </span>
            </div>
          ) : (
            <p className="mt-3 text-sm text-gray-500">
              No active agreement is currently available. Please contact
              KoniqTech administration.
            </p>
          )}
        </div>

        {/* Owner notice */}
        {isOwner && (
          <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-5">
            <h3 className="font-semibold text-blue-900">
              Partner Owner Access
            </h3>

            <p className="mt-1 text-sm text-blue-800">
              You are the owner of this partner account. Team management
              and member invitations will be available from your partner
              portal.
            </p>
          </div>
        )}

        <p className="mt-8 text-center text-xs text-gray-400">
          KoniqTech CRM · External Partner Portal
        </p>
      </div>
    </div>
  );
}
