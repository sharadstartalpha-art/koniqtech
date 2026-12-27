import Link from "next/link";
import {
  ArrowRight,
  Building2,
  ChartNoAxesCombined,
  Compass,
  Globe2,
  Lightbulb,
  MapPinned,
  Search,
  ShieldCheck,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

const marketCards = [
  {
    market: "United States",
    focus: "HVAC, roofing and plumbing businesses",
    note: "Market research and prospect data connection required",
    icon: Globe2,
  },
  {
    market: "GCC",
    focus: "UAE and other Gulf markets",
    note: "Country-level research and prospect data connection required",
    icon: MapPinned,
  },
  {
    market: "Africa",
    focus: "Niger and selected regional markets",
    note: "Local market research and prospect data connection required",
    icon: Compass,
  },
  {
    market: "India",
    focus: "Home services and field-service businesses",
    note: "Industry research and prospect data connection required",
    icon: Building2,
  },
];

const researchAreas = [
  {
    title: "Industry opportunities",
    description:
      "Identify target industries, service categories, business profiles and potential demand signals.",
    icon: Target,
  },
  {
    title: "Competitor landscape",
    description:
      "Compare relevant software providers, positioning, feature gaps and publicly available pricing.",
    icon: ChartNoAxesCombined,
  },
  {
    title: "Ideal customer profiles",
    description:
      "Define company size, service territory, operational needs and qualification criteria for outreach.",
    icon: Users,
  },
  {
    title: "Market signals",
    description:
      "Organize verified business developments, expansion signals and other relevant public information.",
    icon: TrendingUp,
  },
];

export default function AiSalesMarketIntelligencePage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-7">
      <section className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <Compass size={14} />
              AI Sales intelligence
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Market intelligence
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Organize market research, industry opportunities, competitor
              insights and ideal customer profiles for the AI Sales Partner
              program. Use verified information to guide prospect discovery
              and sales decisions.
            </p>
          </div>
          <Link
            href="/admin/ai-sales/lead-discovery"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
          >
            <Search size={16} />
            Open lead discovery
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {marketCards.map((market) => {
          const Icon = market.icon;
          return (
            <article
              key={market.market}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="inline-flex rounded-xl bg-slate-100 p-3 text-slate-700">
                <Icon size={21} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-slate-950">
                {market.market}
              </h2>
              <p className="mt-1 text-sm leading-5 text-slate-600">
                {market.focus}
              </p>
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
                {market.note}
              </p>
            </article>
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
              Research data is not connected yet
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              The current migration inventory does not identify a dedicated
              market-intelligence data model or research API. This page is the
              UI foundation; it does not invent market sizes, competitor
              rankings, lead counts or research findings.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Research workspace
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Market reports and verified research records will appear here
              after the research service is connected.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
            <Search size={14} />
            Awaiting data connection
          </span>
        </div>

        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-12 text-center">
          <span className="rounded-2xl bg-white p-4 text-slate-500 shadow-sm">
            <Globe2 size={27} />
          </span>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No research records available
          </h3>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
            Once connected, this workspace can hold source-linked market
            reports, research dates, geographic coverage, industry segments,
            findings and review status.
          </p>
          <Link
            href="/admin/ai-sales/reports"
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            View AI Sales reports <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {researchAreas.map((area) => {
          const Icon = area.icon;
          return (
            <article
              key={area.title}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <span className="inline-flex rounded-xl bg-slate-100 p-2.5 text-slate-700">
                <Icon size={19} />
              </span>
              <h2 className="mt-4 font-semibold text-slate-950">
                {area.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {area.description}
              </p>
            </article>
          );
        })}
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-white p-2.5 text-blue-700 shadow-sm">
            <Lightbulb size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-slate-950">
              Research quality requirements
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              <li>• Store the source and retrieval date for every research finding.</li>
              <li>• Separate verified facts from estimates and AI-generated hypotheses.</li>
              <li>• Record country, region, industry and relevant business segment.</li>
              <li>• Review information for freshness before using it in prospect outreach.</li>
              <li>• Respect website terms, privacy requirements and applicable data-protection laws.</li>
              <li>• Do not treat an unverified research signal as confirmed prospect consent.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
