
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import {
  canView,
  canCreate,
  type Permission,
} from "@/shared/lib/permissions";

async function getAuthorizedUser() {
  const session = await auth();

  if (
    !session?.user?.id ||
    !session.user.orgId ||
    session.user.status !== "active"
  ) {
    return {
      error: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      ),
    };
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
    return {
      error: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      ),
    };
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
    const result = await getAuthorizedUser();

    if ("error" in result) {
      return result.error;
    }

    const { user, permissions, isOwner } = result;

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
    const result = await getAuthorizedUser();

    if ("error" in result) {
      return result.error;
    }

    const { user, permissions, isOwner } = result;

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
          error:
            "No active location is configured for this organization.",
        },
        { status: 400 }
      );
    }

    const lead = await prisma.lead.create({
      data: {
        orgId: user.orgId,
        locationId: location.id,
        firstName,
        lastName: String(body.lastName ?? "").trim(),
        email: body.email
          ? String(body.email).trim()
          : null,
        phone: body.phone
          ? String(body.phone).trim()
          : null,
        status: body.status || "new",
        source: body.source || "website",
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
