
import prisma from "@/shared/lib/prisma";
import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const orgId = (session.user as any).orgId;

    if (!orgId) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 400 }
      );
    }

    const jobs = await prisma.job.findMany({
      where: {
        orgId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(jobs);
  } catch (error) {
    console.error("GET jobs error:", error);

    return NextResponse.json(
      { error: "Failed to fetch jobs." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const orgId = (session.user as any).orgId;

    if (!orgId) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 400 }
      );
    }

    const body = await req.json();

    const customerId = String(body.customerId ?? "").trim();
    const title = String(body.title ?? "Job").trim();
    const quoteId = String(body.quoteId ?? "").trim();
    const status = String(body.status ?? "scheduled");

    if (!customerId || !title) {
      return NextResponse.json(
        { error: "Customer and job title are required." },
        { status: 400 }
      );
    }

    const allowedStatuses = [
      "scheduled",
      "in_progress",
      "completed",
      "cancelled",
    ];

    if (!allowedStatuses.includes(status)) {
      return NextResponse.json(
        { error: "Invalid job status." },
        { status: 400 }
      );
    }

    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        orgId,
      },
      select: {
        id: true,
      },
    });

    if (!customer) {
      return NextResponse.json(
        { error: "Invalid customer selected." },
        { status: 400 }
      );
    }

    let locationId: string | null = null;

    if (quoteId) {
      const quote = await prisma.quote.findFirst({
        where: {
          id: quoteId,
          orgId,
          customerId,
          status: "approved",
        },
        select: {
          id: true,
          locationId: true,
        },
      });

      if (!quote) {
        return NextResponse.json(
          {
            error:
              "The selected quote is not approved or does not belong to this customer.",
          },
          { status: 400 }
        );
      }

      const existingJob = await prisma.job.findFirst({
        where: {
          orgId,
          quoteId: quote.id,
        },
        select: {
          id: true,
        },
      });

      if (existingJob) {
        return NextResponse.json(
          {
            error: "This quote is already linked to another job.",
          },
          { status: 409 }
        );
      }

      locationId = quote.locationId;
    } else {
      const location = await prisma.organizationLocation.findFirst({
        where: {
          orgId,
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

      locationId = location.id;
    }

    if (!locationId) {
      return NextResponse.json(
        { error: "A valid job location could not be determined." },
        { status: 400 }
      );
    }

    const job = await prisma.job.create({
      data: {
        orgId,
        locationId,
        customerId,
        title,
        status: status as any,
        quoteId: quoteId || null,
      },
    });

    return NextResponse.json(job, { status: 201 });
  } catch (error) {
    console.error("POST jobs error:", error);

    return NextResponse.json(
      { error: "Failed to create job." },
      { status: 500 }
    );
  }
}
