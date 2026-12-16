
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";
import NewLeadForm from "./NewLeadForm";

export default async function NewLead() {
  const session = await auth();

  if (
    !session?.user?.id ||
    !session.user.orgId ||
    session.user.status !== "active"
  ) {
    redirect("/login");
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
    redirect("/login");
  }

  const isOwner =
    user.organizationRole?.name?.toLowerCase() === "owner";

  const leadsPermission =
    user.organizationRole?.permissions.find(
      (permission) => permission.module === "Leads"
    );

  if (!isOwner && !leadsPermission?.canView) {
    redirect("/dashboard");
  }

  return <NewLeadForm />;
}
