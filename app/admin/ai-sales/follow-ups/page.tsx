import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock3,
  MessageCircle,
  PauseCircle,
  ShieldCheck,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

const followUpStages = [
  {
    title: "Due",
    description: "Follow-ups that have reached their scheduled date and time.",
    icon: Bell,
  },
  {
    title: "Scheduled",
    description: "Approved follow-ups waiting for their next permitted time slot.",
    icon: CalendarClock,
  },
  {
    title: "In progress",
    description: "Follow-ups currently being processed by an assigned AI partner.",
    icon: Clock3,
  },
  {
    title: "Replied",
    description: "Prospect responses that need classification or human attention.",
    icon: MessageCircle,
  },
  {
    title: "Paused",
    description: "Sequences paused by an operator, an opt-out or a safety rule.",
    icon: PauseCircle,
  },
];

export default function AiSalesFollowUpsPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <CalendarClock size={14} />
              AI Sales operations
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Follow-ups
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Oversee prospect follow-up activity, upcoming touchpoints and
              replies across AI Sales Partners. Follow-ups must respect each
              partner&apos;s working hours, outreach limits, consent status and
              prospect communication preferences.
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
          {
            label: "Due follow-ups",
            icon: Bell,
            note: "Awaiting follow-up data",
          },
          {
            label: "Scheduled",
            icon: CalendarClock,
            note: "Awaiting schedule data",
          },
          {
            label: "Prospect replies",
            icon: MessageCircle,
            note: "Awaiting reply data",
          },
          {
            label: "Completed",
            icon: CheckCircle2,
            note: "Awaiting completion data",
          },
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
              <p className="mt-1 text-xs text-slate-500">{metric.note}</p>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-amber-700 shadow-sm">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Follow-up data is not connected yet
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              The current migrated API inventory does not establish dedicated
              follow-up list, scheduling or sequence endpoints. This page
              therefore does not invent activity counts or provide controls
              that could imply a follow-up was scheduled or sent.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Follow-up queue
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Scheduled prospect touchpoints and their latest outcomes will
              appear here when the follow-up service is connected.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
            <PauseCircle size={14} />
            Not connected
          </span>
        </div>

        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-12 text-center">
          <span className="rounded-2xl bg-white p-4 text-slate-500 shadow-sm">
            <CalendarClock size={27} />
          </span>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No follow-up records available
          </h3>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
            Once the follow-up API is implemented, this queue can show the
            prospect, assigned AI partner, channel, next scheduled action,
            attempt history, reply status and required human action.
          </p>
          <Link
            href="/admin/ai-sales/lead-discovery"
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            Open lead discovery <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-950">
          Follow-up lifecycle
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Intended queue states for the follow-up workflow.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {followUpStages.map((stage, index) => {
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
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Required before enabling automated follow-ups
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              <li>• Persist follow-up tasks, sequence steps and attempt history.</li>
              <li>• Implement list, schedule, reschedule, pause and cancel APIs.</li>
              <li>• Check consent and suppression status before every attempt.</li>
              <li>• Enforce partner working hours and daily channel limits.</li>
              <li>• Stop sequences when a prospect opts out or requests no contact.</li>
              <li>• Record provider delivery, bounce, reply and failure events.</li>
              <li>• Route replies needing judgment to the appropriate human reviewer.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
