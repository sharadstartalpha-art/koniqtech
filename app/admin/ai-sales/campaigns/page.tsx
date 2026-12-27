import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CirclePause,
  Mail,
  Megaphone,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

const campaignStages = [
  {
    label: "Draft",
    description: "Prepare the audience, message sequence and sending schedule.",
    icon: Megaphone,
  },
  {
    label: "Review",
    description: "Check targeting, content, consent and approval requirements.",
    icon: ShieldCheck,
  },
  {
    label: "Scheduled",
    description: "Queue approved outreach for the partner's permitted working hours.",
    icon: CalendarDays,
  },
  {
    label: "Active",
    description: "Monitor delivery, replies, opt-outs and campaign outcomes.",
    icon: CheckCircle2,
  },
  {
    label: "Paused",
    description: "Stop further outreach while preserving campaign history.",
    icon: CirclePause,
  },
];

export default function AiSalesCampaignsPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <Megaphone size={14} />
              AI Sales operations
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Campaigns
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Plan and oversee AI-assisted prospecting campaigns across email
              and other approved outreach channels. Campaign execution should
              respect partner permissions, working hours, sending limits and
              prospect opt-outs.
            </p>
          </div>
          <Link
            href="/admin/ai-sales/lead-discovery"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
          >
            <Users size={16} />
            Find prospects
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Megaphone size={17} />
            Campaign records
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-950">—</p>
          <p className="mt-1 text-xs text-slate-500">
            Awaiting campaign API
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Mail size={17} />
            Messages sent
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-950">—</p>
          <p className="mt-1 text-xs text-slate-500">
            No delivery data connected
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Users size={17} />
            Prospects reached
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-950">—</p>
          <p className="mt-1 text-xs text-slate-500">
            No campaign audience data connected
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <CheckCircle2 size={17} />
            Replies
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-950">—</p>
          <p className="mt-1 text-xs text-slate-500">
            No reply tracking connected
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-amber-700 shadow-sm">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Campaign execution is not connected yet
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              This page is the campaign management entry point. The current
              migration inventory does not yet identify campaign persistence
              or campaign API endpoints, so it does not display invented
              campaign counts or offer controls that would appear to send
              messages without a working backend.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Campaign workspace
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Campaigns will appear here after the campaign data model and
              endpoints are connected.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
            <CirclePause size={14} />
            Not connected
          </span>
        </div>

        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-12 text-center">
          <span className="rounded-2xl bg-white p-4 text-slate-500 shadow-sm">
            <Megaphone size={27} />
          </span>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No campaign data available
          </h3>
          <p className="mt-2 max-w-lg text-sm leading-6 text-slate-500">
            Once campaign APIs are implemented, this workspace can show
            campaign status, target audience, channel, schedule, delivery,
            replies, conversions and pause or resume controls.
          </p>
          <Link
            href="/admin/ai-sales/partners"
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            Review AI partners <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-950">
          Planned campaign lifecycle
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          The intended workflow for a campaign once its backend is available.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {campaignStages.map((stage, index) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.label}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400">
                    STEP {index + 1}
                  </span>
                  <Icon size={17} className="text-slate-500" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  {stage.label}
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
            <Plus size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Before enabling campaigns
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              <li>• Define campaign and campaign-recipient data models.</li>
              <li>• Implement create, list, detail, pause and resume endpoints.</li>
              <li>• Connect approved email or calling integrations.</li>
              <li>• Enforce consent, suppression lists, opt-outs and daily limits.</li>
              <li>• Record delivery, reply, failure and conversion events.</li>
              <li>• Add approval gates and a complete audit trail.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
