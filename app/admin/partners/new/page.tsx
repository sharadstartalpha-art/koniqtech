
import { auth } from "@/auth";
import prisma from "@/shared/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

async function createPartner(formData: FormData) {
  "use server";

  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const orgId = (session.user as any).orgId;

  if (!orgId) {
    throw new Error("Organization not found in your session.");
  }

  const name = String(formData.get("name") || "").trim();

  if (!name) {
    throw new Error("Partner name is required.");
  }

  const optionalText = (key: string) => {
    const value = String(formData.get(key) || "").trim();
    return value || null;
  };

  const optionalNumber = (key: string) => {
    const value = String(formData.get(key) || "").trim();
    if (!value) return null;

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };

  const partner = await prisma.salesPartner.create({
    data: {
      orgId,
      name,
      legalName: optionalText("legalName"),
      partnerType: String(formData.get("partnerType") || "individual"),
      country: optionalText("country"),
      city: optionalText("city"),
      email: optionalText("email"),
      phone: optionalText("phone"),
      website: optionalText("website"),
      status: String(formData.get("status") || "active"),
      notes: optionalText("notes"),

      agreements: {
        create: {
          agreementName:
            String(formData.get("agreementName") || "").trim() ||
            `${name} - Partner Agreement`,

          compensationType: String(
            formData.get("compensationType") || "commission_only"
          ),

          leadGenerationPercent: optionalNumber("leadGenerationPercent"),
          meetingBookingPercent: optionalNumber("meetingBookingPercent"),
          closingPercent: optionalNumber("closingPercent"),
          recurringPercent: optionalNumber("recurringPercent"),
          fixedAmount: optionalNumber("fixedAmount"),

          currency: String(formData.get("currency") || "USD"),
          commissionBasis: String(
            formData.get("commissionBasis") || "first_payment"
          ),

          commissionDuration: optionalNumber("commissionDuration"),
          paymentCondition: String(
            formData.get("paymentCondition") || "payment_received"
          ),

          effectiveFrom: new Date(
            String(formData.get("effectiveFrom") || new Date().toISOString().slice(0, 10))
          ),

          effectiveTo: optionalText("effectiveTo")
            ? new Date(String(formData.get("effectiveTo")))
            : null,

          status: "draft",
          notes: optionalText("agreementNotes"),
        },
      },
    },
  });

  revalidatePath("/admin/partners");
  revalidatePath("/admin/partners/list");

  redirect(`/admin/partners/${partner.id}`);
}

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const labelClass = "mb-1.5 block text-sm font-medium text-gray-700";

function Field({
  label,
  name,
  type = "text",
  required = false,
  placeholder = "",
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        className={inputClass}
      />
    </div>
  );
}

export default async function NewPartnerPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <a
          href="/admin/partners"
          className="text-sm text-blue-600 hover:underline"
        >
          ← Back to External Partners
        </a>

        <h1 className="mt-3 text-2xl font-bold text-gray-900">
          Add New Partner
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Register an external sales partner and create their initial agreement.
        </p>
      </div>

      <form action={createPartner} className="space-y-6">
        {/* Partner information */}
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-5 text-lg font-semibold text-gray-900">
            Partner Information
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Partner Name" name="name" required />
            <Field label="Legal / Company Name" name="legalName" />

            <div>
              <label htmlFor="partnerType" className={labelClass}>
                Partner Type
              </label>
              <select
                id="partnerType"
                name="partnerType"
                defaultValue="individual"
                className={inputClass}
              >
                <option value="individual">Individual</option>
                <option value="agency">Agency</option>
                <option value="company">Company</option>
              </select>
            </div>

            <div>
              <label htmlFor="status" className={labelClass}>
                Partner Status
              </label>
              <select
                id="status"
                name="status"
                defaultValue="active"
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>

            <Field label="Country" name="country" />
            <Field label="City" name="city" />
            <Field label="Email" name="email" type="email" />
            <Field label="Phone / WhatsApp" name="phone" />
            <Field label="Website" name="website" />
          </div>

          <div className="mt-4">
            <label htmlFor="notes" className={labelClass}>
              Partner Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              className={inputClass}
              placeholder="Background, market coverage, responsibilities..."
            />
          </div>
        </section>

        {/* Agreement */}
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-1 text-lg font-semibold text-gray-900">
            Partner Agreement
          </h2>
          <p className="mb-5 text-sm text-gray-500">
            These terms will be saved as a draft agreement.
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field
              label="Agreement Name"
              name="agreementName"
              placeholder="Sales Partner Agreement"
            />

            <div>
              <label htmlFor="compensationType" className={labelClass}>
                Compensation Type
              </label>
              <select
                id="compensationType"
                name="compensationType"
                defaultValue="commission_only"
                className={inputClass}
              >
                <option value="commission_only">Commission Only</option>
                <option value="fixed">Fixed Payment</option>
                <option value="hybrid">Fixed + Commission</option>
              </select>
            </div>

            <Field
              label="Lead Generation Commission (%)"
              name="leadGenerationPercent"
              type="number"
              placeholder="0"
            />
            <Field
              label="Meeting Booking Commission (%)"
              name="meetingBookingPercent"
              type="number"
              placeholder="0"
            />
            <Field
              label="Closing Commission (%)"
              name="closingPercent"
              type="number"
              placeholder="0"
            />
            <Field
              label="Recurring Commission (%)"
              name="recurringPercent"
              type="number"
              placeholder="0"
            />
            <Field
              label="Fixed Amount"
              name="fixedAmount"
              type="number"
              placeholder="0"
            />

            <div>
              <label htmlFor="currency" className={labelClass}>
                Currency
              </label>
              <select
                id="currency"
                name="currency"
                defaultValue="USD"
                className={inputClass}
              >
                <option value="USD">USD - US Dollar</option>
                <option value="AED">AED - UAE Dirham</option>
                <option value="INR">INR - Indian Rupee</option>
                <option value="EUR">EUR - Euro</option>
                <option value="XOF">XOF - West African CFA Franc</option>
              </select>
            </div>

            <div>
              <label htmlFor="commissionBasis" className={labelClass}>
                Commission Basis
              </label>
              <select
                id="commissionBasis"
                name="commissionBasis"
                defaultValue="first_payment"
                className={inputClass}
              >
                <option value="first_payment">First Payment Only</option>
                <option value="every_payment">Every Payment</option>
                <option value="first_n_payments">First N Payments</option>
              </select>
            </div>

            <Field
              label="Commission Duration (number of payments)"
              name="commissionDuration"
              type="number"
              placeholder="Leave blank if not applicable"
            />

            <div>
              <label htmlFor="paymentCondition" className={labelClass}>
                Payment Condition
              </label>
              <select
                id="paymentCondition"
                name="paymentCondition"
                defaultValue="payment_received"
                className={inputClass}
              >
                <option value="payment_received">
                  After Customer Payment Received
                </option>
                <option value="subscription_active">
                  While Subscription Is Active
                </option>
              </select>
            </div>

            <Field
              label="Agreement Start Date"
              name="effectiveFrom"
              type="date"
              required
            />
            <Field
              label="Agreement End Date (optional)"
              name="effectiveTo"
              type="date"
            />
          </div>

          <div className="mt-4">
            <label htmlFor="agreementNotes" className={labelClass}>
              Agreement Notes
            </label>
            <textarea
              id="agreementNotes"
              name="agreementNotes"
              rows={3}
              className={inputClass}
              placeholder="Special commission terms, territory, targets, payment schedule..."
            />
          </div>
        </section>

        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <a
            href="/admin/partners"
            className="rounded-lg border border-gray-300 px-5 py-2.5 text-center text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </a>

          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Create Partner
          </button>
        </div>
      </form>
    </div>
  );
}
