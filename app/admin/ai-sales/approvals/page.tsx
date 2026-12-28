
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";

type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "cancelled";

type Approval = {
  id: string;
  taskId: string | null;
  requestedById: string;
  decidedById: string | null;
  actionType: string;
  description: string;
  payload: unknown;
  status: ApprovalStatus;
  decisionNote: string | null;
  expiresAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  requestedBy?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  decidedBy?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  task?: {
    id: string;
    title: string;
    taskType: string;
    status: string;
  } | null;
};

type ApprovalSummary = {
  pending: number;
  approved: number;
  rejected: number;
  expired: number;
  cancelled: number;
};

const EMPTY_SUMMARY: ApprovalSummary = {
  pending: 0,
  approved: 0,
  rejected: 0,
  expired: 0,
  cancelled: 0,
};

const STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "all", label: "All approvals" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
];

const PAGE_SIZE = 10;

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusClasses(status: string) {
  switch (status) {
    case "pending":
      return "bg-amber-50 text-amber-700 ring-amber-600/20";
    case "approved":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
    case "rejected":
      return "bg-rose-50 text-rose-700 ring-rose-600/20";
    case "expired":
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
    case "cancelled":
      return "bg-orange-50 text-orange-700 ring-orange-600/20";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
  }
}

function prettyJson(value: unknown) {
  if (value === null || value === undefined) {
    return "No payload supplied.";
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function displayUser(
  user:
    | {
        name: string | null;
        email: string;
      }
    | null
    | undefined,
) {
  if (!user) return "Not available";
  return user.name?.trim() || user.email || "Unknown user";
}

function MetricCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className={`rounded-xl p-2.5 ${tone}`}>{icon}</span>
      </div>

      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
        {value.toLocaleString()}
      </p>
    </div>
  );
}

export default function AIApprovalsPage() {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);

  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [summary, setSummary] =
    useState<ApprovalSummary>(EMPTY_SUMMARY);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Approval | null>(null);

  const loadApprovals = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const params = new URLSearchParams({
          status,
          limit: "100",
        });

        const response = await fetch(
          `/api/admin/ai-sales/approvals?${params.toString()}`,
          {
            method: "GET",
            cache: "no-store",
          },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load approval requests.",
          );
        }

        setApprovals(
          Array.isArray(data.approvals) ? data.approvals : [],
        );

        setSummary({
          ...EMPTY_SUMMARY,
          ...(data.summary ?? {}),
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load approval requests.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [status],
  );

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const total = approvals.length;

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE),
  );

  const visibleApprovals = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return approvals.slice(start, start + PAGE_SIZE);
  }, [approvals, page]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [status]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  function changeStatus(value: string) {
    setStatus(value);
  }

  return (
    <main className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link
              href="/admin/ai-sales"
              className="hover:text-blue-700"
            >
              AI Workforce
            </Link>

            <span>/</span>

            <span className="text-slate-700">
              Approval inbox
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-700">
              <ShieldCheck size={23} />
            </span>

            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
                AI Approval Inbox
              </h1>

              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
                Review AI-proposed actions and maintain control over
                sensitive activities performed by your AI workforce.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadApprovals(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={16}
            className={refreshing ? "animate-spin" : ""}
          />
          Refresh inbox
        </button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Pending review"
          value={summary.pending}
          icon={<Clock3 size={19} />}
          tone="bg-amber-50 text-amber-700"
        />

        <MetricCard
          label="Approved"
          value={summary.approved}
          icon={<CheckCircle2 size={19} />}
          tone="bg-emerald-50 text-emerald-700"
        />

        <MetricCard
          label="Rejected"
          value={summary.rejected}
          icon={<XCircle size={19} />}
          tone="bg-rose-50 text-rose-700"
        />

        <MetricCard
          label="Expired"
          value={summary.expired}
          icon={<AlertCircle size={19} />}
          tone="bg-slate-100 text-slate-600"
        />

        <MetricCard
          label="Cancelled"
          value={summary.cancelled}
          icon={<XCircle size={19} />}
          tone="bg-orange-50 text-orange-700"
        />
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />

          <p>{error}</p>

          <button
            type="button"
            onClick={() => setError("")}
            className="ml-auto text-rose-700 hover:text-rose-900"
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-semibold text-slate-950">
              Approval requests
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              {status === "all"
                ? "Showing the latest approval requests"
                : `Showing ${status} approval requests`}
              {" · "}
              {total.toLocaleString()} loaded
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Filter size={16} className="text-slate-400" />

            <label
              htmlFor="approval-status"
              className="sr-only"
            >
              Filter approvals by status
            </label>

            <select
              id="approval-status"
              value={status}
              onChange={(event) =>
                changeStatus(event.target.value)
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {STATUS_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-500">
            <Loader2 size={19} className="animate-spin" />
            Loading approval requests...
          </div>
        ) : approvals.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <span className="rounded-2xl bg-slate-100 p-4 text-slate-500">
              <ShieldCheck size={27} />
            </span>

            <h3 className="mt-4 font-semibold text-slate-900">
              No approval requests found
            </h3>

            <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
              There are no requests in this status. New AI actions
              requiring approval will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {visibleApprovals.map((approval) => (
                <article
                  key={approval.id}
                  className="flex flex-col gap-4 px-4 py-4 transition hover:bg-slate-50/70 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900">
                        {approval.actionType.replaceAll("_", " ")}
                      </h3>

                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ring-inset ${statusClasses(
                          approval.status,
                        )}`}
                      >
                        {approval.status}
                      </span>
                    </div>

                    <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">
                      {approval.description}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>
                        Created {formatDate(approval.createdAt)}
                      </span>

                      <span>
                        Expires {formatDate(approval.expiresAt)}
                      </span>

                      <span>
                        Requested by{" "}
                        {displayUser(approval.requestedBy)}
                      </span>

                      <span>
                        Task {approval.task?.title || "Not linked"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelected(approval)}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Eye size={15} />
                      View details
                    </button>

                    <Link
                      href={`/admin/ai-sales/approvals/${approval.id}/audit`}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <ShieldCheck size={15} />
                      Audit
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-xs text-slate-500">
                Page {page} of {totalPages} · Showing{" "}
                {visibleApprovals.length} of {total} loaded
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={page <= 1 || loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPage((current) =>
                      Math.min(totalPages, current + 1),
                    )
                  }
                  disabled={page >= totalPages || loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            onClick={() => setSelected(null)}
            aria-label="Close approval details"
          />

          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  Approval details
                </p>

                <h2 className="mt-1 text-lg font-semibold text-slate-950">
                  {selected.actionType.replaceAll("_", " ")}
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Request ID: {selected.id}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${statusClasses(
                      selected.status,
                    )}`}
                  >
                    {selected.status}
                  </span>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {selected.description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Requested by</p>
                  <p className="mt-1 break-words text-sm font-medium text-slate-800">
                    {displayUser(selected.requestedBy)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Decided by</p>
                  <p className="mt-1 break-words text-sm font-medium text-slate-800">
                    {displayUser(selected.decidedBy)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Created</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selected.createdAt)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Expires</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selected.expiresAt)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Decision time</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selected.decidedAt)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Related task</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {selected.task?.title || "Not linked"}
                  </p>
                </div>
              </div>

              {selected.decisionNote && (
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Decision note
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                    {selected.decisionNote}
                  </p>
                </div>
              )}

              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Proposed action payload
                </h3>

                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-4 text-xs leading-5 text-slate-100">
                  {prettyJson(selected.payload)}
                </pre>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="text-sm font-semibold text-amber-950">
                  Human approval protection
                </h3>

                <p className="mt-1 text-xs leading-5 text-amber-900">
                  Approval and execution are separate operations.
                  Reviewing or approving a request does not mean that
                  every proposed action is automatically executed.
                  Sensitive actions must have an explicitly implemented
                  and authorized execution handler.
                </p>
              </div>

              <Link
                href={`/admin/ai-sales/approvals/${selected.id}/audit`}
                className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900"
              >
                <ShieldCheck size={16} />
                View approval audit history
              </Link>
            </div>

            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close details
              </button>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
