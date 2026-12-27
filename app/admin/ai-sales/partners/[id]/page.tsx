
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Globe2,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Zap,
  Users,
  AlertCircle,
  Link2,
  Save,
  Plus,
  Trash2,
  MapPin,
  Settings2,
} from "lucide-react";

type Market = {
  id?: string;
  countryCode: string | null;
  countryName: string;
  region: string | null;
  industries: string[];
  enabled: boolean;
};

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

type Partner = {
  id: string;
  name: string;
  email: string | null;
  partnerType: string;
  status: string;
  country: string | null;
  city: string | null;
  phone: string | null;
  website?: string | null;
  notes?: string | null;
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
    defaultPresenterUserId: string | null;
    markets: Market[];
    integrations: Integration[];
  } | null;
  invitations: {
    id: string;
    email: string;
    status: string;
    expiresAt: string;
    acceptedAt: string | null;
    createdAt: string;
  }[];
  members: {
    id: string;
    memberRole: string;
    status: string;
    partnerAccountId: string | null;
    userId: string | null;
  }[];
  leads?: unknown[];
  _count?: {
    leads: number;
    commissions: number;
    payouts: number;
  };
};

type FormState = {
  name: string;
  email: string;
  country: string;
  city: string;
  phone: string;
  website: string;
  notes: string;
  enabled: boolean;
  autonomousProspecting: boolean;
  autonomousOutreach: boolean;
  autonomousFollowUps: boolean;
  autonomousDemoBooking: boolean;
  dailyProspectLimit: number;
  dailyEmailLimit: number;
  dailyCallLimit: number;
  workingHoursStart: string;
  workingHoursEnd: string;
  workingTimezone: string;
};

const emptyForm: FormState = {
  name: "",
  email: "",
  country: "",
  city: "",
  phone: "",
  website: "",
  notes: "",
  enabled: false,
  autonomousProspecting: false,
  autonomousOutreach: false,
  autonomousFollowUps: false,
  autonomousDemoBooking: false,
  dailyProspectLimit: 50,
  dailyEmailLimit: 50,
  dailyCallLimit: 20,
  workingHoursStart: "09:00",
  workingHoursEnd: "18:00",
  workingTimezone: "Asia/Kolkata",
};

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function StatusBadge({ status }: { status: string }) {
  const value = status.toLowerCase();

  const styles: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    connected: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    accepted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    assigned: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    pending: "bg-amber-50 text-amber-700 ring-amber-200",
    disconnected: "bg-slate-100 text-slate-600 ring-slate-200",
    disabled: "bg-slate-100 text-slate-600 ring-slate-200",
    suspended: "bg-red-50 text-red-700 ring-red-200",
    expired: "bg-red-50 text-red-700 ring-red-200",
  };

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${
        styles[value] ?? "bg-slate-100 text-slate-600 ring-slate-200"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function Section({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          {icon}
        </div>
        <div>
          <h2 className="font-semibold text-slate-950">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          )}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  disabled = false,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
      </span>
      <input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
      />
    </label>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-4 last:border-0">
      <div>
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="mt-0.5 text-xs text-slate-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-disabled={disabled}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "bg-blue-600" : "bg-slate-300"
        }`}
      >
        <span
          className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${
            checked ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

function makeForm(partner: Partner): FormState {
  const config = partner.aiSalesPartnerConfig;

  return {
    name: partner.name ?? "",
    email: partner.email ?? "",
    country: partner.country ?? "",
    city: partner.city ?? "",
    phone: partner.phone ?? "",
    website: partner.website ?? "",
    notes: partner.notes ?? "",
    enabled: config?.enabled ?? false,
    autonomousProspecting: config?.autonomousProspecting ?? false,
    autonomousOutreach: config?.autonomousOutreach ?? false,
    autonomousFollowUps: config?.autonomousFollowUps ?? false,
    autonomousDemoBooking: config?.autonomousDemoBooking ?? false,
    dailyProspectLimit: config?.dailyProspectLimit ?? 50,
    dailyEmailLimit: config?.dailyEmailLimit ?? 50,
    dailyCallLimit: config?.dailyCallLimit ?? 20,
    workingHoursStart: config?.workingHoursStart ?? "09:00",
    workingHoursEnd: config?.workingHoursEnd ?? "18:00",
    workingTimezone: config?.workingTimezone ?? "Asia/Kolkata",
  };
}

export default function AiSalesPartnerProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const partnerId = params.id;

  const [partner, setPartner] = useState<Partner | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState(false);

  const [newMarket, setNewMarket] = useState({
    countryName: "",
    countryCode: "",
    region: "",
    industries: "",
  });

  const loadPartner = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);

    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/partners/${encodeURIComponent(partnerId)}`,
        {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.partner) {
        throw new Error(data.error || "Unable to load partner.");
      }

      const result = data.partner as Partner;

      setPartner(result);
      setForm(makeForm(result));
      setMarkets(result.aiSalesPartnerConfig?.markets ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load partner.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [partnerId]);

  useEffect(() => {
    if (partnerId) void loadPartner();
  }, [partnerId, loadPartner]);

  function updateField<K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveChanges() {
    // Never allow the UI to enable autonomous execution until the account
    // invitation/membership is active and at least one integration is connected.
    const hasAcceptedInvitation = Boolean(
      partner?.invitations?.some(
        (item) =>
          item.status.toLowerCase() === "accepted" && Boolean(item.acceptedAt),
      ),
    );
    const hasActiveMember = Boolean(
      partner?.members?.some(
        (item) =>
          item.status.toLowerCase() === "active" &&
          Boolean(item.partnerAccountId || item.userId),
      ),
    );
    const hasConnectedIntegration = Boolean(
      partner?.aiSalesPartnerConfig?.integrations?.some(
        (item) => item.status.toLowerCase() === "connected",
      ),
    );

    if (form.enabled && !(hasAcceptedInvitation || hasActiveMember) ||
        form.enabled && !hasConnectedIntegration) {
      setError(
        "Cannot enable this AI partner yet. Accept the invitation or activate its membership, then connect at least one integration.",
      );
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const payload = {
        ...form,
        markets: markets.map((market) => ({
          countryCode: market.countryCode,
          countryName: market.countryName,
          region: market.region,
          industries: market.industries,
          enabled: market.enabled,
        })),
      };

      const response = await fetch(
        `/api/admin/ai-sales/partners/${encodeURIComponent(partnerId)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.error || data?.message ||
            `Unable to save partner (HTTP ${response.status}).`,
        );
      }

      if (data.partner) {
        const updated = data.partner as Partner;
        setPartner(updated);
        setForm(makeForm(updated));
        setMarkets(updated.aiSalesPartnerConfig?.markets ?? []);
      } else {
        await loadPartner(true);
      }

      setEditing(false);
      setSuccess("AI Sales Partner settings saved successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save changes.",
      );
    } finally {
      setSaving(false);
    }
  }

  function addMarket() {
    const countryName = newMarket.countryName.trim();

    if (!countryName) {
      setError("Enter a country name before adding a market.");
      return;
    }

    if (
      markets.some(
        (market) =>
          market.countryName.toLowerCase() === countryName.toLowerCase(),
      )
    ) {
      setError("This country is already assigned.");
      return;
    }

    setMarkets((current) => [
      ...current,
      {
        countryName,
        countryCode: newMarket.countryCode.trim() || null,
        region: newMarket.region.trim() || null,
        industries: newMarket.industries
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        enabled: true,
      },
    ]);

    setNewMarket({
      countryName: "",
      countryCode: "",
      region: "",
      industries: "",
    });

    setError("");
  }

  function removeMarket(index: number) {
    setMarkets((current) => current.filter((_, i) => i !== index));
  }

  function toggleMarket(index: number) {
    setMarkets((current) =>
      current.map((market, i) =>
        i === index ? { ...market, enabled: !market.enabled } : market,
      ),
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <RefreshCw size={18} className="animate-spin" />
          Loading AI Sales Partner...
        </div>
      </div>
    );
  }

  if (!partner) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <AlertCircle className="mx-auto text-red-500" size={32} />
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Partner unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {error || "AI Sales Partner not found."}
          </p>
          <button
            type="button"
            onClick={() => router.push("/admin/ai-sales/partners")}
            className="mt-5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Back to AI Partners
          </button>
        </div>
      </div>
    );
  }

  const config = partner.aiSalesPartnerConfig;
  const integrations = config?.integrations ?? [];
  const connectedIntegrations = integrations.filter(
    (item) => item.status.toLowerCase() === "connected",
  );

  const invitationAccepted = partner.invitations?.some(
    (item) =>
      item.status.toLowerCase() === "accepted" && Boolean(item.acceptedAt),
  );

  const activeMember = partner.members?.some(
    (item) =>
      item.status.toLowerCase() === "active" &&
      Boolean(item.partnerAccountId || item.userId),
  );

  const accountActivated = invitationAccepted || activeMember;
  const canEnable = accountActivated && connectedIntegrations.length > 0;

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <button
            type="button"
            onClick={() => router.push("/admin/ai-sales/partners")}
            className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-600"
          >
            <ArrowLeft size={16} />
            Back to AI Sales Partners
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <Bot size={26} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                  {partner.name}
                </h1>
                <StatusBadge status={config?.enabled ? "active" : "disabled"} />
              </div>
              <p className="mt-1 text-sm text-slate-500">
                AI Sales Partner configuration and operations
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadPartner(true)}
            disabled={refreshing || saving}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "animate-spin" : ""}
            />
            Refresh
          </button>

          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setError("");
                setSuccess("");
              }}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Settings2 size={16} />
              Edit Settings
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setForm(makeForm(partner));
                  setMarkets(config?.markets ?? []);
                  setEditing(false);
                  setError("");
                }}
                disabled={saving}
                className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveChanges()}
                disabled={saving}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 size={18} className="shrink-0" />
          {success}
        </div>
      )}

      {/* Status */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${
              config?.enabled
                ? "bg-emerald-50 text-emerald-600"
                : "bg-amber-50 text-amber-600"
            }`}>
              {config?.enabled ? (
                <CheckCircle2 size={22} />
              ) : (
                <Clock3 size={22} />
              )}
            </div>
            <div>
              <h2 className="font-semibold text-slate-950">
                {config?.enabled
                  ? "AI Partner is enabled"
                  : "AI Partner is disabled"}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {config?.enabled
                  ? "The AI partner configuration is enabled."
                  : "Complete account activation and connect an integration before enabling autonomous execution."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <StatusBadge status={accountActivated ? "accepted" : "pending"} />
            <StatusBadge
              status={
                connectedIntegrations.length > 0
                  ? "connected"
                  : "disconnected"
              }
            />
          </div>
        </div>

        {editing && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <Toggle
              label="Enable AI Sales Partner"
              description={
                canEnable
                  ? "Allow this partner's configured AI workflows to operate."
                  : "Requires an accepted invitation and at least one connected integration."
              }
              checked={form.enabled}
              disabled={!canEnable && !form.enabled}
              onChange={(value) => {
                if (value && !canEnable) {
                  setError(
                    "Accept the partner invitation and connect at least one integration before enabling the AI partner.",
                  );
                  return;
                }
                setError("");
                updateField("enabled", value);
              }}
            />
            {!canEnable && !form.enabled && (
              <p className="mt-2 text-xs text-amber-700">
                This control can be enabled after account activation and integration setup.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Assigned Markets",
            value: markets.length,
            icon: <Globe2 size={20} />,
          },
          {
            label: "Daily Prospects",
            value: form.dailyProspectLimit,
            icon: <Users size={20} />,
          },
          {
            label: "Daily Emails",
            value: form.dailyEmailLimit,
            icon: <Mail size={20} />,
          },
          {
            label: "Daily Calls",
            value: form.dailyCallLimit,
            icon: <Phone size={20} />,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{item.label}</p>
              <span className="text-blue-600">{item.icon}</span>
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-950">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Partner information */}
        <Section
          title="Partner Information"
          description="Registered AI Sales Partner details"
          icon={<Building2 size={20} />}
        >
          {editing ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Partner name"
                value={form.name}
                onChange={(v) => updateField("name", v)}
              />
              <Field
                label="Email"
                value={form.email}
                onChange={(v) => updateField("email", v)}
                type="email"
              />
              <Field
                label="Country"
                value={form.country}
                onChange={(v) => updateField("country", v)}
              />
              <Field
                label="City"
                value={form.city}
                onChange={(v) => updateField("city", v)}
              />
              <Field
                label="Phone"
                value={form.phone}
                onChange={(v) => updateField("phone", v)}
              />
              <Field
                label="Website"
                value={form.website}
                onChange={(v) => updateField("website", v)}
              />
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Notes
                </span>
                <textarea
                  rows={4}
                  value={form.notes}
                  onChange={(event) => updateField("notes", event.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {[
                ["Partner name", partner.name, <Bot size={15} />],
                ["Email", partner.email, <Mail size={15} />],
                ["Country", partner.country, <Globe2 size={15} />],
                ["City", partner.city, <MapPin size={15} />],
                ["Phone", partner.phone, <Phone size={15} />],
                ["Website", partner.website, <Link2 size={15} />],
                ["Partner type", partner.partnerType, <Users size={15} />],
                ["Created", formatDate(partner.createdAt), <CalendarClock size={15} />],
              ].map(([label, value, icon]) => (
                <div key={String(label)}>
                  <p className="text-xs font-medium text-slate-500">{label}</p>
                  <div className="mt-1.5 flex items-center gap-2 break-words text-sm font-medium text-slate-900">
                    <span className="text-slate-400">{icon}</span>
                    {value || "—"}
                  </div>
                </div>
              ))}
              {partner.notes && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-slate-500">Notes</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                    {partner.notes}
                  </p>
                </div>
              )}
            </div>
          )}
        </Section>

        {/* Limits and schedule */}
        <Section
          title="Operating Limits & Schedule"
          description="Daily execution limits and working hours"
          icon={<CalendarClock size={20} />}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Daily prospect limit"
              type="number"
              value={form.dailyProspectLimit}
              onChange={(v) => updateField("dailyProspectLimit", Number(v))}
              disabled={!editing}
            />
            <Field
              label="Daily email limit"
              type="number"
              value={form.dailyEmailLimit}
              onChange={(v) => updateField("dailyEmailLimit", Number(v))}
              disabled={!editing}
            />
            <Field
              label="Daily call limit"
              type="number"
              value={form.dailyCallLimit}
              onChange={(v) => updateField("dailyCallLimit", Number(v))}
              disabled={!editing}
            />
            <Field
              label="Timezone"
              value={form.workingTimezone}
              onChange={(v) => updateField("workingTimezone", v)}
              disabled={!editing}
              placeholder="Asia/Kolkata"
            />
            <Field
              label="Working start"
              type="time"
              value={form.workingHoursStart}
              onChange={(v) => updateField("workingHoursStart", v)}
              disabled={!editing}
            />
            <Field
              label="Working end"
              type="time"
              value={form.workingHoursEnd}
              onChange={(v) => updateField("workingHoursEnd", v)}
              disabled={!editing}
            />
          </div>
        </Section>

        {/* Permissions */}
        <Section
          title="Autonomous Permissions"
          description="Control which AI sales activities are permitted"
          icon={<Zap size={20} />}
        >
          <Toggle
            label="Autonomous prospecting"
            description="Find and research potential customers."
            checked={form.autonomousProspecting}
            onChange={(v) => updateField("autonomousProspecting", v)}
          />
          <Toggle
            label="Email outreach"
            description="Send prospect outreach through connected email."
            checked={form.autonomousOutreach}
            onChange={(v) => updateField("autonomousOutreach", v)}
          />
          <Toggle
            label="Automated follow-ups"
            description="Follow up and manage prospect replies."
            checked={form.autonomousFollowUps}
            onChange={(v) => updateField("autonomousFollowUps", v)}
          />
          <Toggle
            label="Autonomous demo booking"
            description="Discuss availability and book confirmed demos."
            checked={form.autonomousDemoBooking}
            onChange={(v) => updateField("autonomousDemoBooking", v)}
          />

          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={17} className="mt-0.5 shrink-0 text-blue-600" />
              <p className="text-xs leading-5 text-blue-900">
                The AI can book demos, but presenter assignment remains under
                Super Admin control. Follow applicable marketing, privacy,
                opt-out and provider sending rules.
              </p>
            </div>
          </div>
        </Section>

        {/* Markets */}
        <Section
          title="Assigned Markets"
          description="Countries, regions and industries managed by this AI partner"
          icon={<Globe2 size={20} />}
        >
          <div className="space-y-3">
            {markets.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
                No markets assigned yet.
              </p>
            )}

            {markets.map((market, index) => (
              <div
                key={`${market.countryName}-${index}`}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {market.countryName}
                      {market.countryCode && (
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          {market.countryCode}
                        </span>
                      )}
                    </p>
                    {market.region && (
                      <p className="mt-1 text-xs text-slate-500">
                        {market.region}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={market.enabled ? "active" : "disabled"} />
                    {editing && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleMarket(index)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Toggle
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMarket(index)}
                          className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                          aria-label={`Remove ${market.countryName}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {market.industries.map((industry) => (
                    <span
                      key={industry}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700"
                    >
                      {industry}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {editing && (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 p-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-800">
                Add a market
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Country name"
                  value={newMarket.countryName}
                  onChange={(v) => setNewMarket((s) => ({ ...s, countryName: v }))}
                  placeholder="United States"
                />
                <Field
                  label="Country code"
                  value={newMarket.countryCode}
                  onChange={(v) => setNewMarket((s) => ({ ...s, countryCode: v }))}
                  placeholder="US"
                />
                <Field
                  label="Region"
                  value={newMarket.region}
                  onChange={(v) => setNewMarket((s) => ({ ...s, region: v }))}
                  placeholder="North America"
                />
                <Field
                  label="Industries (comma separated)"
                  value={newMarket.industries}
                  onChange={(v) => setNewMarket((s) => ({ ...s, industries: v }))}
                  placeholder="HVAC, Roofing, Plumbing"
                />
              </div>
              <button
                type="button"
                onClick={addMarket}
                className="mt-3 inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Plus size={16} />
                Add Market
              </button>
            </div>
          )}
        </Section>
      </div>

      {/* Integrations */}
      <Section
        title="Connected Integrations"
        description="Connected email, voice and sales services"
        icon={<Link2 size={20} />}
      >
        {integrations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-5 py-10 text-center">
            <Link2 size={28} className="mx-auto text-slate-400" />
            <h3 className="mt-3 font-semibold text-slate-900">
              No integrations connected
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Integration connection management will be added in the
              integrations workflow.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {integrations.map((integration) => (
              <div
                key={integration.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    {integration.integrationType.toLowerCase().includes("email")
                      ? <Mail size={19} />
                      : integration.integrationType.toLowerCase().includes("voice")
                        ? <Phone size={19} />
                        : <Link2 size={19} />}
                  </div>
                  <StatusBadge status={integration.status} />
                </div>
                <h3 className="mt-3 font-semibold text-slate-900">
                  {integration.provider}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {integration.integrationType.replaceAll("_", " ")}
                </p>
                {integration.accountEmail && (
                  <p className="mt-3 break-all text-xs text-slate-600">
                    {integration.accountEmail}
                  </p>
                )}
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-400">
                    Connected: {formatDate(integration.connectedAt)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Last checked: {formatDate(integration.lastCheckedAt)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Invitation */}
      <Section
        title="Account Invitation"
        description="Existing partner invitation and membership"
        icon={<Mail size={20} />}
      >
        {partner.invitations?.length ? (
          <div className="space-y-3">
            {partner.invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {invitation.email}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Created: {formatDate(invitation.createdAt)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Expires: {formatDate(invitation.expiresAt)}
                  </p>
                  {invitation.acceptedAt && (
                    <p className="mt-1 text-xs text-emerald-600">
                      Accepted: {formatDate(invitation.acceptedAt)}
                    </p>
                  )}
                </div>
                <StatusBadge status={invitation.status} />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No invitation record found.
          </p>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-sm font-semibold text-slate-800">
            Partner Membership
          </p>
          {partner.members?.length ? (
            <div className="mt-3 space-y-2">
              {partner.members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {member.memberRole.replaceAll("_", " ")}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {member.partnerAccountId
                        ? "Partner account linked"
                        : member.userId
                          ? "User linked"
                          : "Account not linked"}
                    </p>
                  </div>
                  <StatusBadge status={member.status} />
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              No membership linked yet.
            </p>
          )}
        </div>
      </Section>

      {/* Demo presenter */}
      <Section
        title="Demo Presenter Assignment"
        description="Default presenter for demos booked by this AI partner"
        icon={<ShieldCheck size={20} />}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Default presenter
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {config?.defaultPresenterUserId
                ? "Super Admin is configured as the default presenter."
                : "No default presenter is configured."}
            </p>
          </div>
          <StatusBadge
            status={config?.defaultPresenterUserId ? "assigned" : "pending"}
          />
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 p-4">
          <p className="text-xs leading-5 text-slate-600">
            AI can book and confirm demos, but cannot independently reassign
            presenters. Super Admin reviews confirmed meetings and manually
            delegates when necessary. Presenter assignment history is retained.
          </p>
        </div>
      </Section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-4">
        <p className="text-xs text-slate-400">
          AI Sales Partner ID: {partner.id}
        </p>
        {editing && (
          <button
            type="button"
            onClick={() => void saveChanges()}
            disabled={saving}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        )}
      </div>
    </div>
  );
}
