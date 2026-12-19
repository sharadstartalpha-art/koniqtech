
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { Prisma, InvoiceStatus } from "@prisma/client";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const session = await auth();

    if (!session?.user?.orgId) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    const orgId = session.user.orgId;
    const { id } = await params;

    const invoice = await prisma.invoice.findFirst({
      where: { id, orgId },
    });

    if (!invoice) {
      return NextResponse.json(
        { error: "Invoice not found." },
        { status: 404 }
      );
    }

    const body = await request.json();

    const {
      customerId,
      jobId,
      invoiceNumber,
      dueDate,
      status,
    } = body;

    if (
      typeof customerId !== "string" ||
      !customerId.trim() ||
      typeof jobId !== "string" ||
      !jobId.trim() ||
      typeof invoiceNumber !== "string" ||
      !invoiceNumber.trim()
    ) {
      return NextResponse.json(
        {
          error:
            "Customer, job and invoice number are required.",
        },
        { status: 400 }
      );
    }

    const cleanInvoiceNumber = invoiceNumber.trim();

    if (
      status !== undefined &&
      !Object.values(InvoiceStatus).includes(
        status as InvoiceStatus
      )
    ) {
      return NextResponse.json(
        { error: "Invalid invoice status." },
        { status: 400 }
      );
    }

    if (
      dueDate !== undefined &&
      dueDate !== null &&
      (
        typeof dueDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
        Number.isNaN(
          new Date(`${dueDate}T00:00:00`).getTime()
        )
      )
    ) {
      return NextResponse.json(
        { error: "Invalid due date." },
        { status: 400 }
      );
    }

    const job = await prisma.job.findFirst({
      where: {
        id: jobId,
        orgId,
        customerId,
      },
      include: {
        quote: {
          select: {
            id: true,
            quoteNumber: true,
            status: true,
            subtotal: true,
            tax: true,
            total: true,
            customerId: true,
            orgId: true,
          },
        },
      },
    });

    if (!job) {
      return NextResponse.json(
        { error: "Job not found for this customer." },
        { status: 404 }
      );
    }

    const quote = job.quote;

    if (!quote || quote.orgId !== orgId) {
      return NextResponse.json(
        {
          error:
            "This job does not have a linked quote. Create a quote first.",
        },
        { status: 400 }
      );
    }

    if (quote.customerId !== customerId) {
      return NextResponse.json(
        {
          error:
            "The linked quote belongs to a different customer.",
        },
        { status: 400 }
      );
    }

    if (quote.status !== "approved") {
      return NextResponse.json(
        {
          error:
            `Quote ${quote.quoteNumber} is ${quote.status}. Only approved quotes can be invoiced.`,
        },
        { status: 400 }
      );
    }

    const duplicate = await prisma.invoice.findFirst({
      where: {
        invoiceNumber: cleanInvoiceNumber,
        NOT: { id },
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: "Invoice number already exists." },
        { status: 409 }
      );
    }

    // Ignore any amount sent by the browser.
    // The approved quote is the source of truth.
    const subtotal = new Prisma.Decimal(quote.subtotal);
    const tax = new Prisma.Decimal(quote.tax);
    const total = subtotal.plus(tax);

    const updated = await prisma.invoice.update({
      where: { id },
      data: {
        customerId,
        jobId: job.id,
        locationId: job.locationId,
        invoiceNumber: cleanInvoiceNumber,
        subtotal,
        tax,
        total,
        dueDate:
          dueDate
            ? new Date(`${dueDate}T00:00:00`)
            : null,
        status:
          status !== undefined
            ? (status as InvoiceStatus)
            : invoice.status,
      },
    });

    return NextResponse.json({
      id: updated.id,
      invoiceNumber: updated.invoiceNumber,
      customerId: updated.customerId,
      jobId: updated.jobId,
      subtotal: Number(updated.subtotal),
      tax: Number(updated.tax),
      total: Number(updated.total),
      dueDate: updated.dueDate,
      status: updated.status,
    });
  } catch (error: unknown) {
    console.error("UPDATE INVOICE ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update invoice.",
        code:
          error instanceof Prisma.PrismaClientKnownRequestError
            ? error.code
            : null,
      },
      { status: 500 }
    );
  }
}

/* =====================================================
   DELETE / ARCHIVE INVOICE
===================================================== */

export async function DELETE(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const session = await auth();

    if (!session?.user?.orgId) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    const orgId = session.user.orgId;
    const userId = session.user.id;
    const { id } = await params;

    const invoice = await prisma.invoice.findFirst({
      where: {
        id,
        orgId,
      },
    });

    if (!invoice) {
      return NextResponse.json(
        { error: "Invoice not found." },
        { status: 404 }
      );
    }

    if (invoice.archivedAt) {
      return NextResponse.json(
        { error: "Invoice is already archived." },
        { status: 400 }
      );
    }

    const archived = await prisma.invoice.update({
      where: { id },
      data: {
        archivedAt: new Date(),
        archivedById: userId,
      },
    });

    return NextResponse.json({
      success: true,
      archived: true,
      invoiceId: archived.id,
    });
  } catch (error: unknown) {
    console.error("ARCHIVE INVOICE ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to archive invoice.",
      },
      { status: 500 }
    );
  }
}
