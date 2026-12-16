
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import {
  canView,
  canEdit,
  type Permission,
} from "@/shared/lib/permissions";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

async function getLeadNoteAccess() {
  const session = await auth();

  if (
    !session?.user?.id ||
    !session.user.orgId ||
    session.user.status !== "active"
  ) {
    return {
      response: NextResponse.json(
        {
          success: false,
          message: "Unauthorized.",
        },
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
      response: NextResponse.json(
        {
          success: false,
          message: "Unauthorized.",
        },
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

async function verifyLeadOwnership(
  leadId: string,
  orgId: string
) {
  return prisma.lead.findFirst({
    where: {
      id: leadId,
      orgId,
    },
    select: {
      id: true,
    },
  });
}

// GET LEAD NOTES

export async function GET(
  _req: Request,
  { params }: RouteContext
) {
  try {
    const access = await getLeadNoteAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canView(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to view leads.",
        },
        { status: 403 }
      );
    }

    const { id: leadId } = await params;

    const lead = await verifyLeadOwnership(
      leadId,
      user.orgId
    );

    if (!lead) {
      return NextResponse.json(
        {
          success: false,
          message: "Lead not found.",
        },
        { status: 404 }
      );
    }

    const notes = await prisma.leadNote.findMany({
      where: {
        leadId,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        leadId: true,
        content: true,
        createdAt: true,
        createdBy: true,
        author: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      notes,
    });
  } catch (error) {
    console.error("GET LEAD NOTES ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to load lead notes.",
      },
      { status: 500 }
    );
  }
}

// CREATE LEAD NOTE

export async function POST(
  req: Request,
  { params }: RouteContext
) {
  try {
    const access = await getLeadNoteAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canEdit(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to add lead notes.",
        },
        { status: 403 }
      );
    }

    const { id: leadId } = await params;

    const lead = await verifyLeadOwnership(
      leadId,
      user.orgId
    );

    if (!lead) {
      return NextResponse.json(
        {
          success: false,
          message: "Lead not found.",
        },
        { status: 404 }
      );
    }

    const body = await req.json();

    const content =
      typeof body.content === "string"
        ? body.content.trim()
        : "";

    if (!content) {
      return NextResponse.json(
        {
          success: false,
          message: "Note content is required.",
        },
        { status: 400 }
      );
    }

    if (content.length > 5000) {
      return NextResponse.json(
        {
          success: false,
          message: "Note cannot exceed 5000 characters.",
        },
        { status: 400 }
      );
    }

    const note = await prisma.$transaction(async (tx) => {
      const createdNote = await tx.leadNote.create({
        data: {
          leadId,
          content,
          createdBy: user.id,
        },
        select: {
          id: true,
          leadId: true,
          content: true,
          createdAt: true,
          createdBy: true,
          author: {
            select: {
              id: true,
              name: true,
              email: true,
              avatar: true,
            },
          },
        },
      });

      await tx.leadActivity.create({
        data: {
          leadId,
          type: "note",
          title: "A new note was added",
        },
      });

      return createdNote;
    });

    return NextResponse.json(
      {
        success: true,
        message: "Note added successfully.",
        note,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE LEAD NOTE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to create lead note.",
      },
      { status: 500 }
    );
  }
}
