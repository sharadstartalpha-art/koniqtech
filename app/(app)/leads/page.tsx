
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import {
  canView,
  canCreate,
  canEdit,
  canDelete,
} from "@/shared/lib/permissions";
import type { Permission } from "@/shared/lib/permissions";
import DataTable from "@/components/DataTable";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const orgId = session.user.orgId;

  if (!orgId) {
    redirect("/welcome");
  }

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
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

  if (!user) {
    redirect("/login");
  }

  const permissions: Permission[] =
    (user.organizationRole?.permissions as Permission[]) ?? [];

  const isOwner =
    String(
      user.organizationRole?.name ??
      session.user.organizationRole ??
      ""
    ).toLowerCase() === "owner";

  // A user must have Leads > View permission to access this page.
  if (!canView(permissions, "Leads", isOwner)) {
    redirect("/dashboard");
  }

  const leads = await prisma.lead.findMany({
    where: {
      orgId,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      status: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return (
    <DataTable
      title="Leads"
      buttonLabel="New Lead"
      buttonHref="/leads/create"
      editPath="/leads/edit"
      onDeletePath="/api/leads"
      rowHref="/leads"
      canCreate={canCreate(permissions, "Leads", isOwner)}
      canEdit={canEdit(permissions, "Leads", isOwner)}
      canDelete={canDelete(permissions, "Leads", isOwner)}
      columns={[
        {
          key: "name",
          label: "Name",
        },
        {
          key: "email",
          label: "Email",
        },
        {
          key: "phone",
          label: "Phone",
        },
        {
          key: "status",
          label: "Status",
        },
      ]}
      rows={leads.map((lead) => ({
        id: lead.id,
        name: `${lead.firstName} ${lead.lastName ?? ""}`.trim(),
        email: lead.email,
        phone: lead.phone,
        status: lead.status,
      }))}
    />
  );
}
