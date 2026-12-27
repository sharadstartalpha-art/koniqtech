
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  Zap,
  Globe2,
  Phone,
  AlertCircle,
} from "lucide-react";

type Integration = {
  id: string;
  provider: string;
  integrationType: string;
  accountEmail: string | null;
  accountName: string | null;
  status: string;
  connectedAt: string | null;
  lastCheckedAt: string | null;
};

type Market = {
  id: string;
  countryCode: string | null;
  countryName: string;
  region: string | null;
  industries: string[];
  enabled: boolean;
};

type Invitation = {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

type AiSalesPartner = {
  id: string;
  name: string;
  email: string | null;
  partnerType: string;
  status: string;
  country: string | null;
  city: string | null;
  phone: string | null;
  createdAt: string;
  aiSalesPartnerConfig: {
    id: string;
    enabled: boolean;
    autonomousProspecting: boolean;
    autonomousOutreach: boolean;
    autonomousFollowUps: boolean;
    autonomousDemoBooking: boolean;
    dailyProspectLimit: number;
    dailyEmailLimit: number;
    dailyCallLimit: number;
    workingHoursStart: string | null;
    workingHoursEnd: string | null;
    workingTimezone: string | null;
    markets: Market[];
    integrations: Integration[];
  } | null;
  invitations: Invitation[];
  members: {
    id: string;
    memberRole: string;
    status: string;
    partnerAccountId: string | null;
    userId: string | null;
  }[];
};

type ApiResponse = {
  success?: boolean;
  partners?: AiSalesPartner[];
  error?: string;
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10";

const labelClass =
  "mb-1.5 block text-sm font-medium text-slate-700";

function formatDate(value: string) {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();

  const styles: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    connected: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    accepted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    pending: "bg-amber-50 text-amber-700 ring-amber-200",
    disconnected: "bg-slate-100 text-slate-600 ring-slate-200",
    suspended: "bg-red-50 text-red-700 ring-red-200",
    terminated: "bg-red-50 text-red-700 ring-red-200",
    expired: "bg-red-50 text-red-700 ring-red-200",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${
        styles[normalized] ??
        "bg-slate-100 text-slate-600 ring-slate-200"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function MetricCard({
  label,
  value,
  description,
  icon,
}: {
  label: string;
  value: number;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{description}</p>
        </div>

        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          {icon}
        </div>
      </div>
    </div>
  );
}

export default function AiSalesPartnersPage() {
  const [partners, setPartners] = useState<AiSalesPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const [form, setForm] = useState({
    name: "",
    email: "",
    country: "",
    city: "",
    phone: "",
    markets: "",
    industries: "HVAC, Roofing, Plumbing",
    dailyProspectLimit: "50",
    dailyEmailLimit: "30",
    dailyCallLimit: "20",
    workingHoursStart: "09:00",
    workingHoursEnd: "18:00",
    workingTimezone: "Asia/Kolkata",
  });

  const loadPartners = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const response = await fetch("/api/admin/ai-sales/partners", {
        method: "GET",
        cache: "no-store",
        headers: {
          Accept: "application/json",
        },
      });

      const data = (await response.json()) as ApiResponse;

      if (!response.ok) {
        throw new Error(data.error || "Unable to load AI Sales Partners.");
      }

      setPartners(Array.isArray(data.partners) ? data.partners : []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading partners.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPartners();
  }, [loadPartners]);

  const filteredPartners = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return partners;

    return partners.filter((partner) => {
      const config = partner.aiSalesPartnerConfig;

      const searchable = [
        partner.name,
        partner.email,
        partner.country,
        partner.city,
        ...(config?.markets ?? []).map((market) => market.countryName),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [partners, search]);

  const metrics = useMemo(() => {
    const enabled = partners.filter(
      (partner) => partner.aiSalesPartnerConfig?.enabled,
    ).length;

    const pending = partners.filter(
      (partner) =>
        partner.invitations?.[0]?.status === "pending",
    ).length;

    const connected = partners.filter((partner) => {
      const integrations =
        partner.aiSalesPartnerConfig?.integrations ?? [];

      return integrations.some(
        (integration) => integration.status === "connected",
      );
    }).length;

    return {
      total: partners.length,
      enabled,
      pending,
      connected,
    };
  }, [partners]);

  function updateForm(
    field: keyof typeof form,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function createPartner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitting(true);
    setError("");
    setSuccessMessage("");

    const marketNames = form.markets
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const industries = form.industries
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (marketNames.length === 0) {
      setError("Enter at least one target market or country.");
      setSubmitting(false);
      return;
    }

    const payload = {
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      country: form.country.trim(),
      city: form.city.trim(),
      phone: form.phone.trim(),
      markets: marketNames.map((countryName) => ({
        countryName,
        industries,
      })),
      dailyProspectLimit: Number(form.dailyProspectLimit),
      dailyEmailLimit: Number(form.dailyEmailLimit),
      dailyCallLimit: Number(form.dailyCallLimit),
      workingHoursStart: form.workingHoursStart,
      workingHoursEnd: form.workingHoursEnd,
      workingTimezone: form.workingTimezone,
    };

    try {
      const response = await fetch("/api/admin/ai-sales/partners", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not create AI Sales Partner.");
      }

      setSuccessMessage(
        data.message || "AI Sales Partner created successfully.",
      );

      setShowCreate(false);

      setForm({
        name: "",
        email: "",
        country: "",
        city: "",
        phone: "",
        markets: "",
        industries: "HVAC, Roofing, Plumbing",
        dailyProspectLimit: "50",
        dailyEmailLimit: "30",
        dailyCallLimit: "20",
        workingHoursStart: "09:00",
        workingHoursEnd: "18:00",
        workingTimezone: "Asia/Kolkata",
      });

      await loadPartners(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while creating the AI partner.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Page header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-slate-500">
            <Bot size={16} className="text-blue-600" />
            AI Sales Department
            <span className="text-slate-300">/</span>
            <span className="text-slate-700">AI Sales Partners</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            AI Sales Partners
          </h1>

          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Manage AI sales employees, assigned markets, outreach limits,
            account activation and connected sales channels.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadPartners(true)}
            disabled={refreshing || loading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => {
              setError("");
              setShowCreate(true);
            }}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus size={17} />
            Add AI Sales Partner
          </button>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setError("")}
            className="ml-auto text-red-500 hover:text-red-700"
            aria-label="Dismiss error"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <p>{successMessage}</p>
          <button
            type="button"
            onClick={() => setSuccessMessage("")}
            className="ml-auto text-emerald-600 hover:text-emerald-800"
            aria-label="Dismiss message"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* Metrics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total AI Partners"
          value={metrics.total}
          description="Registered AI sales employees"
          icon={<Users size={21} />}
        />

        <MetricCard
          label="Enabled AI Partners"
          value={metrics.enabled}
          description="Currently enabled for execution"
          icon={<Zap size={21} />}
        />

        <MetricCard
          label="Pending Invitations"
          value={metrics.pending}
          description="Awaiting account activation"
          icon={<Mail size={21} />}
        />

        <MetricCard
          label="Connected Partners"
          value={metrics.connected}
          description="At least one connected integration"
          icon={<Activity size={21} />}
        />
      </section>

      {/* Operational note */}
      <section className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm">
            <ShieldCheck size={20} />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-blue-950">
              Activation and demo ownership
            </h2>

            <p className="mt-1 text-sm leading-6 text-blue-900/80">
              Newly created AI partners remain disabled until their invitation
              is accepted and the required integrations are connected.
              Confirmed demos use the Super Admin as the default presenter.
              Presenter changes remain under Super Admin control.
            </p>
          </div>
        </div>
      </section>

      {/* Partner directory */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              AI Partner Directory
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              AI partners, assigned markets and activation status.
            </p>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, market..."
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        {loading ? (
          <div className="flex min-h-64 items-center justify-center">
            <div className="flex items-center gap-3 text-sm text-slate-500">
              <RefreshCw size={18} className="animate-spin" />
              Loading AI Sales Partners...
            </div>
          </div>
        ) : filteredPartners.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center px-5 py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Bot size={30} />
            </div>

            <h3 className="mt-4 text-base font-semibold text-slate-900">
              {search
                ? "No matching AI partners"
                : "No AI Sales Partners created yet"}
            </h3>

            <p className="mt-1 max-w-md text-sm text-slate-500">
              {search
                ? "Try another name, email address or market."
                : "Create your first AI Sales Partner to start setting up your AI sales department."}
            </p>

            {!search && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus size={16} />
                Create First AI Partner
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="border-b border-slate-100 px-5 py-3 text-xs text-slate-500">
              Showing{" "}
              <strong className="text-slate-800">
                {filteredPartners.length}
              </strong>{" "}
              of{" "}
              <strong className="text-slate-800">{partners.length}</strong>{" "}
              AI partners
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4 font-semibold">AI Partner</th>
                    <th className="px-5 py-4 font-semibold">Markets</th>
                    <th className="px-5 py-4 font-semibold">Invitation</th>
                    <th className="px-5 py-4 font-semibold">Integrations</th>
                    <th className="px-5 py-4 font-semibold">AI Status</th>
                    <th className="px-5 py-4 font-semibold">Created</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredPartners.map((partner) => {
                    const config = partner.aiSalesPartnerConfig;
                    const invitation = partner.invitations?.[0];

                    const connectedCount =
                      config?.integrations?.filter(
                        (integration) =>
                          integration.status === "connected",
                      ).length ?? 0;

                    return (
                      <tr
                        key={partner.id}
                        className="transition hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                              <Bot size={20} />
                            </div>

                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">
                                {partner.name}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                                <Mail size={12} />
                                {partner.email || "No email"}
                              </p>
                              {partner.country && (
                                <p className="mt-0.5 text-xs text-slate-400">
                                  {partner.city
                                    ? `${partner.city}, `
                                    : ""}
                                  {partner.country}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex max-w-[230px] flex-wrap gap-1.5">
                            {config?.markets?.length ? (
                              config.markets.slice(0, 3).map((market) => (
                                <span
                                  key={market.id}
                                  className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700"
                                >
                                  {market.countryName}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-slate-400">
                                No markets assigned
                              </span>
                            )}

                            {(config?.markets?.length ?? 0) > 3 && (
                              <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-700">
                                +{(config?.markets.length ?? 0) - 3}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          {invitation ? (
                            <div className="space-y-1.5">
                              <StatusBadge status={invitation.status} />
                              <p className="text-xs text-slate-400">
                                Expires {formatDate(invitation.expiresAt)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              No invitation
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-slate-800">
                              {connectedCount} connected
                            </p>
                            <p className="text-xs text-slate-500">
                              {config?.integrations?.length ?? 0} configured
                            </p>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          {config?.enabled ? (
                            <StatusBadge status="active" />
                          ) : (
                            <div className="space-y-1">
                              <StatusBadge status="disabled" />
                              <p className="text-xs text-slate-400">
                                Setup required
                              </p>
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4 text-xs text-slate-500">
                          {formatDate(partner.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Create partner modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-3 backdrop-blur-sm sm:items-center sm:p-6">
          <div className="my-4 w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
              <div>
                <div className="flex items-center gap-2 text-blue-600">
                  <Bot size={20} />
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    AI Sales Department
                  </span>
                </div>

                <h2 className="mt-1 text-xl font-bold text-slate-950">
                  Create AI Sales Partner
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Register the AI partner and send its account invitation.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCreate(false)}
                disabled={submitting}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close form"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={createPartner}>
              <div className="max-h-[70vh] space-y-6 overflow-y-auto p-5 sm:p-6">
                <section>
                  <h3 className="mb-4 text-sm font-semibold text-slate-900">
                    Partner Information
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        AI Partner Name *
                      </label>
                      <input
                        required
                        value={form.name}
                        onChange={(event) =>
                          updateForm("name", event.target.value)
                        }
                        placeholder="KoniqTech AI Sales USA"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>
                        Dedicated Partner Email *
                      </label>
                      <input
                        required
                        type="email"
                        value={form.email}
                        onChange={(event) =>
                          updateForm("email", event.target.value)
                        }
                        placeholder="ai.sales@yourdomain.com"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>Country</label>
                      <input
                        value={form.country}
                        onChange={(event) =>
                          updateForm("country", event.target.value)
                        }
                        placeholder="India"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>City</label>
                      <input
                        value={form.city}
                        onChange={(event) =>
                          updateForm("city", event.target.value)
                        }
                        placeholder="Bengaluru"
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelClass}>Phone</label>
                      <input
                        value={form.phone}
                        onChange={(event) =>
                          updateForm("phone", event.target.value)
                        }
                        placeholder="+91..."
                        className={inputClass}
                      />
                    </div>
                  </div>
                </section>

                <div className="border-t border-slate-100" />

                <section>
                  <div className="mb-4 flex items-center gap-2">
                    <Globe2 size={17} className="text-blue-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Assigned Markets
                    </h3>
                  </div>

                  <div>
                    <label className={labelClass}>
                      Countries / Markets *
                    </label>
                    <input
                      required
                      value={form.markets}
                      onChange={(event) =>
                        updateForm("markets", event.target.value)
                      }
                      placeholder="USA, UAE, India, Niger"
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Separate multiple countries with commas.
                    </p>
                  </div>

                  <div className="mt-4">
                    <label className={labelClass}>Target Industries</label>
                    <input
                      value={form.industries}
                      onChange={(event) =>
                        updateForm("industries", event.target.value)
                      }
                      placeholder="HVAC, Roofing, Plumbing"
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Separate industries with commas.
                    </p>
                  </div>
                </section>

                <div className="border-t border-slate-100" />

                <section>
                  <div className="mb-4 flex items-center gap-2">
                    <Activity size={17} className="text-blue-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Daily Activity Limits
                    </h3>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className={labelClass}>
                        Prospects / Day
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        value={form.dailyProspectLimit}
                        onChange={(event) =>
                          updateForm(
                            "dailyProspectLimit",
                            event.target.value,
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>
                        Emails / Day
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="500"
                        value={form.dailyEmailLimit}
                        onChange={(event) =>
                          updateForm("dailyEmailLimit", event.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>
                        Calls / Day
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="300"
                        value={form.dailyCallLimit}
                        onChange={(event) =>
                          updateForm("dailyCallLimit", event.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                </section>

                <div className="border-t border-slate-100" />

                <section>
                  <div className="mb-4 flex items-center gap-2">
                    <CalendarClock size={17} className="text-blue-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Working Schedule
                    </h3>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className={labelClass}>Start Time</label>
                      <input
                        type="time"
                        required
                        value={form.workingHoursStart}
                        onChange={(event) =>
                          updateForm(
                            "workingHoursStart",
                            event.target.value,
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>End Time</label>
                      <input
                        type="time"
                        required
                        value={form.workingHoursEnd}
                        onChange={(event) =>
                          updateForm(
                            "workingHoursEnd",
                            event.target.value,
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>Timezone</label>
                      <input
                        required
                        value={form.workingTimezone}
                        onChange={(event) =>
                          updateForm(
                            "workingTimezone",
                            event.target.value,
                          )
                        }
                        placeholder="Asia/Kolkata"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </section>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck
                      size={17}
                      className="mt-0.5 shrink-0 text-amber-700"
                    />
                    <p className="text-xs leading-5 text-amber-900">
                      The invitation will be sent to the dedicated partner
                      email. The AI partner will remain disabled until the
                      invitation is accepted and integrations are configured.
                      The Super Admin is assigned as the default demo presenter.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  disabled={submitting}
                  className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" />
                      Creating Partner...
                    </>
                  ) : (
                    <>
                      <Plus size={17} />
                      Create & Send Invitation
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
