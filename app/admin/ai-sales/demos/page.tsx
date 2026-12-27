import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

const demoStages = [
  {
    title: "Requested",
    description: "A prospect has expressed interest in a product demonstration.",
    icon: ClipboardList,
  },
  {
    title: "Confirmed",
    description: "The date and time have been agreed with the prospect.",
    icon: CalendarCheck,
  },
  {
    title: "Presenter review",
    description: "The Super Admin reviews availability and decides who will present.",
    icon: UserCheck,
  },
  {
    title: "Completed",
    description: "The demonstration has taken place and its outcome can be recorded.",
    icon: CheckCircle2,
    },
];

export default function AiSalesDemosPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <CalendarCheck size={14} />
              AI Sales operations
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Demo management
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Review AI-booked product demonstrations, confirm meeting details
              and manage presenter assignments. The Super Admin remains the
              default presenter and makes the final decision whenever a demo
              needs to be delegated.
            </p>
          </div>
          <Link
            href="/admin/ai-sales/partners"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
          >
            <Users size={16} />
            View AI partners
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Upcoming demos", icon: CalendarClock },
          { label: "Awaiting presenter review", icon: UserCheck },
          { label: "Confirmed demos", icon: CalendarCheck },
          { label: "Completed demos", icon: CheckCircle2 },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Icon size={17} />
                {metric.label}
              </div>
              <p className="mt-3 text-2xl font-semibold text-slate-950">—</p>
              <p className="mt-1 text-xs text-slate-500">
                Meeting data connection required
              </p>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-blue-700 shadow-sm">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Presenter assignment policy
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              The AI Sales Agent can schedule and confirm a demo with the
              prospect. The Super Admin is the default presenter. If the Super
              Admin is unavailable, the Super Admin manually assigns the
              appropriate regional team member. The AI must never choose or
              change the presenter by itself.
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Changing the presenter must not cancel or unconfirm the meeting.
              Keep the presenter assignment history so previous assignments
              remain auditable.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-amber-700 shadow-sm">
            <CalendarClock size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Live meeting list is not connected on this page yet
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              The migration includes the meeting presenter fields and
              presenter-history model. The exact meeting list and assignment
              API contract has not been verified here, so this page does not
              make unverified requests or display invented meeting records.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Demo schedule
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Confirmed meetings, prospect details and presenter decisions will
              appear in this workspace when the meeting API is connected.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
            <CalendarClock size={14} />
            Awaiting API connection
          </span>
        </div>

        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-12 text-center">
          <span className="rounded-2xl bg-white p-4 text-slate-500 shadow-sm">
            <CalendarCheck size={27} />
          </span>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No meeting records loaded
          </h3>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
            The connected meeting workflow should show the prospect, company,
            meeting date and time, timezone, meeting link, confirmation status,
            assigned presenter and presenter assignment history.
          </p>
          <Link
            href="/admin/ai-sales/approvals"
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            Review approvals <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-950">
          Demo lifecycle
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Intended operational stages for each booked demonstration.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {demoStages.map((stage, index) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.title}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400">
                    STEP {index + 1}
                  </span>
                  <Icon size={17} className="text-slate-500" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  {stage.title}
                </h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  {stage.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-slate-100 p-2.5 text-slate-700">
            <UserCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Required demo management behavior
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              <li>• AI books the meeting and confirms the details with the prospect.</li>
              <li>• Super Admin is the default presenter for every market.</li>
              <li>• Super Admin reviews availability and manually delegates when unavailable.</li>
              <li>• Regional team members can be selected by the Super Admin.</li>
              <li>• Presenter changes preserve the confirmed meeting status.</li>
              <li>• Every presenter assignment change is recorded in history.</li>
              <li>• AI cannot independently assign or reassign a presenter.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
