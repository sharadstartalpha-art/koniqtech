import Link from "next/link";
import type { ComponentType } from "react";
import {
  ArrowRight,
  Bot,
  CalendarClock,
  Globe2,
  Mail,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Workflow,
} from "lucide-react";

export const dynamic = "force-dynamic";

const settingsSections = [
  {
    title: "AI partner configuration",
    description:
      "Manage each AI Sales Partner's operating status, autonomy permissions, daily limits and working hours.",
    detail: "Configured per AI partner",
    href: "/admin/ai-sales/partners",
    icon: Bot,
  },
  {
    title: "Markets and territories",
    description:
      "Review the markets assigned to each AI partner, including country, region, target industries and coverage.",
    detail: "Managed per AI partner",
    href: "/admin/ai-sales/partners",
    icon: Globe2,
  },
  {
    title: "Communication integrations",
    description:
      "Connect approved email and calling providers. Credentials should be stored securely by the integration layer.",
    detail: "Connection status is managed per partner",
    href: "/admin/ai-sales/partners",
    icon: Mail,
  },
  {
    title: "Demo scheduling and presenters",
    description:
      "Review demo booking preferences and presenter assignments. The Super Admin remains the default presenter; reassignment is a manual decision.",
    detail: "Presenter assignment remains under Super Admin control",
    href: "/admin/ai-sales/approvals",
    icon: CalendarClock,
  },
  {
    title: "Approval and safety controls",
    description:
      "Review approval requests before sensitive actions are executed. Keep approval and audit history available for oversight.",
    detail: "Review pending approvals",
    href: "/admin/ai-sales/approvals",
    icon: ShieldCheck,
  },
  {
    title: "Workforce and execution",
    description:
      "Monitor AI agents, their permitted tools, workflows and execution activity before enabling autonomous operations.",
    detail: "Review workforce configuration",
    href: "/admin/ai-sales/workforce",
    icon: Workflow,
  },
];

type SettingsCardProps = {
  title: string;
  description: string;
  detail: string;
  href: string;
  icon: ComponentType<{ size?: number; className?: string }>;
};

function SettingsCard({
  title,
  description,
  detail,
  href,
  icon: Icon,
}: SettingsCardProps) {
  return (
    <Link
      href={href}
      className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-4">
        <span className="rounded-xl bg-slate-100 p-3 text-slate-700 transition group-hover:bg-blue-50 group-hover:text-blue-700">
          <Icon size={21} />
        </span>
        <ArrowRight
          size={18}
          className="mt-1 text-slate-400 transition group-hover:translate-x-1 group-hover:text-blue-600"
        />
      </div>
      <h2 className="mt-5 text-base font-semibold text-slate-950">{title}</h2>
      <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">
        {description}
      </p>
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs font-medium text-slate-500">
        {detail}
      </p>
    </Link>
  );
}

export default function AiSalesSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <SlidersHorizontal size={14} />
              AI Sales administration
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Settings &amp; integrations
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Manage how AI Sales Partners operate, which markets they serve,
              which communication providers they use, and where human review
              is required.
            </p>
          </div>
          <Link
            href="/admin/ai-sales/partners"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
          >
            <Users size={16} />
            Manage AI partners
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {settingsSections.map((section) => (
          <SettingsCard key={section.title} {...section} />
        ))}
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-blue-700 shadow-sm">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Security and operating safeguards
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              <li>
                • Do not store mailbox passwords or provider secrets as plain
                text in the application database.
              </li>
              <li>
                • Keep outreach, calling and prospecting within provider rules,
                applicable privacy laws and opt-out requirements.
              </li>
              <li>
                • Require human approval for sensitive actions and retain an
                audit trail of approval decisions and execution outcomes.
              </li>
              <li>
                • AI may book a demo, but it must not independently change the
                assigned presenter. Presenter changes remain a Super Admin
                decision.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-slate-100 p-2.5 text-slate-700">
            <Phone size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-950">
              Configuration model
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              These settings are intentionally managed at the AI partner level
              rather than through unscoped global switches. Open the partner
              list to configure an individual partner's markets, autonomy
              permissions, limits, working hours and connected integrations.
            </p>
            <Link
              href="/admin/ai-sales/partners"
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800"
            >
              Open partner configuration <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
