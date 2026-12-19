
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import {
  Prisma,
  InvoiceStatus,
} from "@prisma/client";

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.orgId) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    const orgId = session.user.orgId;

    const body = await request.json();

    const {
      customerId,
      jobId,
      invoiceNumber,
      dueDate,
      status,
    } = body;

    if (!customerId || !jobId || !invoiceNumber) {
      return NextResponse.json(
        {
          error:
            "Customer, job and invoice number are required.",
        },
        { status: 400 }
      );
    }

    const cleanInvoiceNumber = String(invoiceNumber).trim();

    if (!cleanInvoiceNumber) {
      return NextResponse.json(
        { error: "Invoice number is required." },
        { status: 400 }
      );
    }

    const validStatuses = Object.values(InvoiceStatus);

    if (
      status &&
      !validStatuses.includes(status as InvoiceStatus)
    ) {
      return NextResponse.json(
        { error: "Invalid invoice status." },
        { status: 400 }
      );
    }

    if (
      dueDate &&
      (
        typeof dueDate !== "string" ||
        Number.isNaN(new Date(`${dueDate}T00:00:00`).getTime())
      )
    ) {
      return NextResponse.json(
        { error: "Invalid due date." },
        { status: 400 }
      );
    }

    const job = await prisma.job.findFirst({
      where: {
        id: String(jobId),
        orgId,
        customerId: String(customerId),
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

    if (quote.customerId !== String(customerId)) {
      return NextResponse.json(
        { error: "The linked quote belongs to a different customer." },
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

    const existingInvoice = await prisma.invoice.findUnique({
      where: {
        invoiceNumber: cleanInvoiceNumber,
      },
      select: {
        id: true,
      },
    });

    if (existingInvoice) {
      return NextResponse.json(
        { error: "Invoice number already exists." },
        { status: 409 }
      );
    }

    // Always calculate amounts from the approved quote.
    const subtotal = new Prisma.Decimal(quote.subtotal);
    const tax = new Prisma.Decimal(quote.tax);
    const total = subtotal.plus(tax);

    const invoice = await prisma.invoice.create({
      data: {
        orgId,
        locationId: job.locationId,
        customerId: String(customerId),
        jobId: job.id,
        invoiceNumber: cleanInvoiceNumber,
        subtotal,
        tax,
        total,
        dueDate: dueDate
          ? new Date(`${dueDate}T00:00:00`)
          : null,
        status: status
          ? (status as InvoiceStatus)
          : InvoiceStatus.draft,
      },
      include: {
        customer: true,
        job: true,
      },
    });

    return NextResponse.json(
      {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        customerId: invoice.customerId,
        jobId: invoice.jobId,
        subtotal: Number(invoice.subtotal),
        tax: Number(invoice.tax),
        total: Number(invoice.total),
        dueDate: invoice.dueDate,
        status: invoice.status,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("CREATE INVOICE ERROR:", error);

    return NextResponse.json(
      {
        error: error?.message || "Failed to create invoice.",
        code: error?.code || null,
      },
      { status: 500 }
    );
  }
}
