
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { LeadStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  canEdit,
  canDelete,
  type Permission,
} from "@/shared/lib/permissions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function getLeadAccess() {
  const session = await auth();

  if (
    !session?.user?.id ||
    !session.user.orgId ||
    session.user.status !== "active"
  ) {
    return {
      response: NextResponse.json(
        { success: false, message: "Unauthorized." },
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
        { success: false, message: "Unauthorized." },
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

async function findLead(id: string, orgId: string) {
  return prisma.lead.findFirst({
    where: {
      id,
      orgId,
    },
  });
}

function isValidStatus(value: string): value is LeadStatus {
  return Object.values(LeadStatus).includes(value as LeadStatus);
}

// UPDATE LEAD - FORM DATA

export async function POST(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const access = await getLeadAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canEdit(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to edit leads.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existingLead = await findLead(id, user.orgId);

    if (!existingLead) {
      return NextResponse.json(
        { success: false, message: "Lead not found." },
        { status: 404 }
      );
    }

    const form = await req.formData();

    const firstName = String(
      form.get("firstName") || ""
    ).trim();

    if (!firstName) {
      return NextResponse.json(
        { success: false, message: "Lead name is required." },
        { status: 400 }
      );
    }

    const status = String(
      form.get("status") || "new"
    );

    if (!isValidStatus(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid lead status." },
        { status: 400 }
      );
    }

    await prisma.lead.update({
      where: { id },
      data: {
        firstName,
        lastName: String(form.get("lastName") || "").trim(),
        email: String(form.get("email") || "").trim() || null,
        phone: String(form.get("phone") || "").trim() || null,
        status,
      },
    });

    return NextResponse.redirect(new URL("/leads", req.url));
  } catch (error) {
    console.error("POST LEAD UPDATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Lead update failed.",
      },
      { status: 500 }
    );
  }
}

// UPDATE LEAD - JSON

export async function PUT(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const access = await getLeadAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canEdit(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to edit leads.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existingLead = await findLead(id, user.orgId);

    if (!existingLead) {
      return NextResponse.json(
        { success: false, message: "Lead not found." },
        { status: 404 }
      );
    }

    const body = await req.json();

    const firstName = String(
      body.firstName ?? body.name ?? existingLead.firstName
    ).trim();

    if (!firstName) {
      return NextResponse.json(
        { success: false, message: "Lead name is required." },
        { status: 400 }
      );
    }

    const status = String(
      body.status ?? existingLead.status
    );

    if (!isValidStatus(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid lead status." },
        { status: 400 }
      );
    }

    const noteContent =
      typeof body.notes === "string"
        ? body.notes.trim()
        : "";

    const lead = await prisma.lead.update({
      where: { id },
      data: {
        firstName,
        lastName:
          body.lastName !== undefined
            ? String(body.lastName).trim() || null
            : existingLead.lastName,
        email:
          body.email !== undefined
            ? String(body.email).trim() || null
            : existingLead.email,
        phone:
          body.phone !== undefined
            ? String(body.phone).trim() || null
            : existingLead.phone,
        status,
        source:
          body.source !== undefined
            ? body.source || null
            : existingLead.source,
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

    return NextResponse.json(lead);
  } catch (error) {
    console.error("PUT LEAD UPDATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Lead update failed.",
      },
      { status: 500 }
    );
  }
}

// DELETE LEAD

export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext
) {
  try {
    const access = await getLeadAccess();

    if ("response" in access) {
      return access.response;
    }

    const { user, permissions, isOwner } = access;

    if (!canDelete(permissions, "Leads", isOwner)) {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to delete leads.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    const lead = await findLead(id, user.orgId);

    if (!lead) {
      return NextResponse.json(
        { success: false, message: "Lead not found." },
        { status: 404 }
      );
    }

    const customer = await prisma.customer.findFirst({
      where: {
        leadId: id,
        orgId: user.orgId,
      },
      select: {
        id: true,
      },
    });

    if (customer) {
      return NextResponse.json(
        {
          success: false,
          message: "Converted customer cannot be deleted.",
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.leadActivity.deleteMany({
        where: { leadId: id },
      });

      await tx.leadNote.deleteMany({
        where: { leadId: id },
      });

      await tx.lead.delete({
        where: { id },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Lead deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE LEAD ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Lead delete failed.",
      },
      { status: 500 }
    );
  }
}
