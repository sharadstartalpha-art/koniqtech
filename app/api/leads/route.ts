
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import {
  canView,
  canCreate,
  canAssign,
  type Permission,
} from "@/shared/lib/permissions";

const INDUSTRIES = [
  "roofing",
  "hvac",
  "plumbing",
  "landscaping",
] as const;

const LEAD_STATUSES = [
  "new",
  "contacted",
  "estimate",
  "won",
  "lost",
  "converted",
] as const;

async function getLeadAccess() {
  const session = await auth();

  if (
    !session?.user?.id ||
    !session.user.orgId ||
    session.user.status !== "active"
  ) {
    return { response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    ) };
  }

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
      orgId: session.user.orgId,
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
    return { response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    ) };
  }

  const permissions: Permission[] =
    user.organizationRole?.permissions ?? [];

  const isOwner =
    user.organizationRole?.name?.toLowerCase() === "owner";

  return {
    user,
    permissions,
    isOwner,
  };
}

export async function GET() {
  try {
    const access = await getLeadAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canView(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        { error: "You do not have permission to view leads." },
        { status: 403 }
      );
    }

    const leads = await prisma.lead.findMany({
      where: {
        orgId: user.orgId,
      },
      include: {
        notes: {
          orderBy: {
            createdAt: "desc",
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(leads);
  } catch (error) {
    console.error("GET leads error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve leads." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const access = await getLeadAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canCreate(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        { error: "You do not have permission to create leads." },
        { status: 403 }
      );
    }

    const body = await req.json();

    const firstName = String(
      body.firstName ?? body.name ?? ""
    ).trim();

    if (!firstName) {
      return NextResponse.json(
        { error: "Lead name is required." },
        { status: 400 }
      );
    }

    const status = body.status ?? "new";

    if (!LEAD_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: "Invalid lead status." },
        { status: 400 }
      );
    }

    const industry = body.industry
      ? String(body.industry).toLowerCase()
      : null;

    if (
      industry &&
      !INDUSTRIES.includes(industry as typeof INDUSTRIES[number])
    ) {
      return NextResponse.json(
        { error: "Invalid industry." },
        { status: 400 }
      );
    }

    let assignedToId: string | null = null;

    if (body.assignedToId) {
      if (!canAssign(permissions, "Leads", isOwner)) {
        return NextResponse.json(
          { error: "You do not have permission to assign leads." },
          { status: 403 }
        );
      }

      const assignedUser = await prisma.user.findFirst({
        where: {
          id: String(body.assignedToId),
          orgId: user.orgId,
          status: "active",
        },
        select: {
          id: true,
        },
      });

      if (!assignedUser) {
        return NextResponse.json(
          { error: "Invalid lead assignee." },
          { status: 400 }
        );
      }

      assignedToId = assignedUser.id;
    }

    const location = await prisma.organizationLocation.findFirst({
      where: {
        orgId: user.orgId,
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
      return NextResponse.json(
        {
          error: "No active location is configured for this organization.",
        },
        { status: 400 }
      );
    }

    const budget =
      body.budget === undefined ||
      body.budget === null ||
      body.budget === ""
        ? null
        : Number(body.budget);

    if (
      budget !== null &&
      (!Number.isFinite(budget) || budget < 0)
    ) {
      return NextResponse.json(
        { error: "Invalid lead budget." },
        { status: 400 }
      );
    }

    const noteContent = String(body.notes ?? "").trim();

    const lead = await prisma.lead.create({
      data: {
        orgId: user.orgId,
        locationId: location.id,
        firstName,
        lastName: body.lastName
          ? String(body.lastName).trim()
          : null,
        email: body.email
          ? String(body.email).trim()
          : null,
        phone: body.phone
          ? String(body.phone).trim()
          : null,
        companyName: body.companyName || null,
        address: body.address || null,
        budget,
        priority: body.priority || "Medium",
        tags: body.tags || null,
        attachment: body.attachment || null,
        industry: industry as typeof INDUSTRIES[number] | null,
        status,
        source: body.source || "website",
        assignedToId,
        ...(noteContent
          ? {
              notes: {
                create: {
                  content: noteContent,
                  createdBy: user.id,
                },
              },
            }
          : {}),
      },
      include: {
        notes: true,
      },
    });

    return NextResponse.json(lead, { status: 201 });
  } catch (error) {
    console.error("POST lead error:", error);

    return NextResponse.json(
      { error: "Failed to create lead." },
      { status: 500 }
    );
  }
}
