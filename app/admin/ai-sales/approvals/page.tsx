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

type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

type Approval = {
  id: string;
  orgId: string;
  locationId: string | null;
  conversationId: string | null;
  userId: string;
  actionType: string;
  description: string;
  payload: unknown;
  status: ApprovalStatus;
  agentId: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  executionStatus?: "not_started" | "running" | "succeeded" | "failed" | null;
  executionAttemptId?: string | null;
  executionStartedAt?: string | null;
  executionCompletedAt?: string | null;
  executionError?: string | null;
  executionResult?: unknown;
};

type ApprovalCounts = Record<ApprovalStatus, number>;

type ApprovalDetail = {
  approval: Approval;
  agent: {
    id: string;
    name: string;
    slug: string;
    status: string;
  } | null;
  audit: Array<{
    id: string;
    userId: string;
    action: string;
    metadata: unknown;
    createdAt: string;
  }>;
  availableActions: {
    canApprove?: boolean;
    canReject?: boolean;
    canExecute?: boolean;
    canRetry?: boolean;
  };
};

const EMPTY_COUNTS: ApprovalCounts = {
  pending: 0,
  approved: 0,
  rejected: 0,
  expired: 0,
};

const STATUS_OPTIONS = [
  { value: "all", label: "All approvals" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
] as const;

function formatDate(value: string | null) {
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
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
  }
}

function prettyJson(value: unknown) {
  if (value === null || value === undefined) return "No payload supplied.";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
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
  const [counts, setCounts] = useState<ApprovalCounts>(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ApprovalDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState("");
  const [notice, setNotice] = useState("");

  const loadApprovals = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          status,
          page: String(page),
          limit: "20",
        });
        const response = await fetch(`/api/admin/ai-sales/approvals?${params}`, {
          method: "GET",
          cache: "no-store",
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to load approvals.");
        }

        setApprovals(Array.isArray(data.approvals) ? data.approvals : []);
        setCounts({ ...EMPTY_COUNTS, ...(data.counts ?? {}) });
        setTotal(Number(data.pagination?.total ?? 0));
        setTotalPages(Number(data.pagination?.totalPages ?? 0));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load approvals."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [page, status]
  );

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const openDetails = async (approval: Approval) => {
    setSelected(null);
    setDetailLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/approvals/${encodeURIComponent(approval.id)}`,
        { cache: "no-store" }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load approval details.");
      }

      setSelected(data as ApprovalDetail);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load approval details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const processApproval = async (
    approval: Approval,
    action: "approve" | "reject"
  ) => {
    if (action === "approve" && !approval.agentId) {
      setError(
        "This approval is not linked to an available AI agent and cannot be approved."
      );
      return;
    }

    const confirmed = window.confirm(
      action === "approve"
        ? "Approve this AI action request? This records approval only; it does not execute the action."
        : "Reject this AI action request? The requested action will not be executed."
    );
    if (!confirmed) return;

    setActionLoading(`${approval.id}:${action}`);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/approvals/${encodeURIComponent(approval.id)}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Unable to ${action} approval.`);
      }

      setNotice(
        action === "approve"
          ? "Approval recorded. The action has not been executed."
          : "Approval rejected. No action was executed."
      );
      setSelected(null);
      await loadApprovals(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to ${action} approval.`
      );
    } finally {
      setActionLoading("");
    }
  };

  const selectedApproval = useMemo(
    () => selected?.approval ?? null,
    [selected]
  );

  const executeSelectedApproval = async () => {
    if (
      !selectedApproval ||
      selectedApproval.status !== "approved" ||
      selected?.availableActions?.canExecute !== true ||
      actionLoading ||
      (selectedApproval.executionStatus &&
        selectedApproval.executionStatus !== "not_started")
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Execute this approved action now? This may create or update CRM data."
    );
    if (!confirmed) return;

    setActionLoading(`${selectedApproval.id}:execute`);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/approvals/${encodeURIComponent(selectedApproval.id)}/execute`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to execute approved action.");
      }

      setNotice(
        data.alreadyExecuted
          ? "This action was already executed. Its saved result is displayed."
          : "Approved action executed successfully."
      );

      await openDetails(selectedApproval);
      await loadApprovals(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to execute approved action."
      );
      await openDetails(selectedApproval);
    } finally {
      setActionLoading("");
    }
  };

  return (
    <main className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link href="/admin/ai-sales" className="hover:text-blue-700">
              AI Workforce
            </Link>
            <span>/</span>
            <span className="text-slate-700">Approval inbox</span>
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
                Review proposed AI actions before they are allowed to proceed.
                Approving a request records authorization; it does not execute
                the action.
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

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pending review"
          value={counts.pending}
          icon={<Clock3 size={19} />}
          tone="bg-amber-50 text-amber-700"
        />
        <MetricCard
          label="Approved"
          value={counts.approved}
          icon={<CheckCircle2 size={19} />}
          tone="bg-emerald-50 text-emerald-700"
        />
        <MetricCard
          label="Rejected"
          value={counts.rejected}
          icon={<XCircle size={19} />}
          tone="bg-rose-50 text-rose-700"
        />
        <MetricCard
          label="Expired"
          value={counts.expired}
          icon={<AlertCircle size={19} />}
          tone="bg-slate-100 text-slate-600"
        />
      </section>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <p>{notice}</p>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="ml-auto text-emerald-700 hover:text-emerald-900"
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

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
            <h2 className="font-semibold text-slate-950">Approval requests</h2>
            <p className="mt-1 text-xs text-slate-500">
              {total.toLocaleString()} request{total === 1 ? "" : "s"} found
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-slate-400" />
            <label htmlFor="approval-status" className="sr-only">
              Filter approvals by status
            </label>
            <select
              id="approval-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
                setSelected(null);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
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
              There are no requests in this status. New AI actions requiring
              approval will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {approvals.map((approval) => {
                const busy = actionLoading.startsWith(`${approval.id}:`);
                return (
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
                            approval.status
                          )}`}
                        >
                          {approval.status}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">
                        {approval.description}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span>Created {formatDate(approval.createdAt)}</span>
                        <span>
                          Expires {formatDate(approval.expiresAt)}
                        </span>
                        <span>
                          Agent {approval.agentId ? approval.agentId : "Not linked"}
                        </span>
                        {approval.status === "approved" && (
                          <span className="font-medium text-indigo-600">
                            Execution: {approval.executionStatus || "not started"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openDetails(approval)}
                        disabled={detailLoading}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {detailLoading ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Eye size={15} />
                        )}
                        Details
                      </button>

                      {approval.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void processApproval(approval, "reject")
                            }
                            disabled={busy}
                            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {actionLoading === `${approval.id}:reject` ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <XCircle size={15} />
                            )}
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void processApproval(approval, "approve")
                            }
                            disabled={busy || !approval.agentId}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {actionLoading === `${approval.id}:approve` ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={15} />
                            )}
                            Approve
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-xs text-slate-500">
                Page {page} of {Math.max(totalPages, 1)} · Showing{" "}
                {approvals.length} of {total}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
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
                      totalPages > 0 ? Math.min(totalPages, current + 1) : current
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

      {detailLoading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 p-4">
          <div className="flex items-center gap-3 rounded-xl bg-white px-5 py-4 text-sm font-medium text-slate-700 shadow-xl">
            <Loader2 size={18} className="animate-spin text-blue-600" />
            Loading approval details...
          </div>
        </div>
      )}

      {selected && selectedApproval && (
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
                  {selectedApproval.actionType.replaceAll("_", " ")}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Agent: {selected.agent ? selected.agent.name : "Not linked to an available agent"}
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
                      selectedApproval.status
                    )}`}
                  >
                    {selectedApproval.status}
                  </span>
                  <span className="text-xs text-slate-400">
                    Request ID: {selectedApproval.id}
                  </span>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {selectedApproval.description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Created</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selectedApproval.createdAt)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Expires</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selectedApproval.expiresAt)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Approved at</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selectedApproval.approvedAt)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Rejected at</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(selectedApproval.rejectedAt)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Proposed action payload
                </h3>
                <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-5 text-slate-100">
                  {prettyJson(selectedApproval.payload)}
                </pre>
              </div>

              {selectedApproval.status === "approved" && (
                <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-indigo-950">
                        Approved action execution
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-indigo-900">
                        Approval and execution are separate steps. Execute only after reviewing the payload above.
                      </p>
                      <p className="mt-2 text-xs text-indigo-900">
                        Status: <strong className="capitalize">{selectedApproval.executionStatus || "not_started"}</strong>
                      </p>
                    </div>
                    {selected.availableActions?.canExecute === true &&
                      (!selectedApproval.executionStatus ||
                        selectedApproval.executionStatus === "not_started") && (
                      <button
                        type="button"
                        onClick={() => void executeSelectedApproval()}
                        disabled={Boolean(actionLoading)}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {actionLoading === `${selectedApproval.id}:execute` ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={15} />
                        )}
                        Execute action
                      </button>
                    )}
                  </div>

                  {!selected.availableActions?.canExecute &&
                    (!selectedApproval.executionStatus ||
                      selectedApproval.executionStatus === "not_started") && (
                      <p className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600">
                        Execution is currently unavailable. The server has not
                        authorized this request for execution. Check the agent
                        status, permissions, approval requirements and organization
                        AI settings.
                      </p>
                    )}

                  {selectedApproval.executionStatus === "running" && (
                    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                      Execution is marked as running. Do not retry or reset it until the server-side outcome has been checked.
                    </p>
                  )}

                  {selectedApproval.executionStatus === "succeeded" && (
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3">
                      <p className="text-sm font-semibold text-emerald-800">
                        Execution completed successfully
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Completed {formatDate(selectedApproval.executionCompletedAt ?? null)}
                      </p>
                      <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                        {prettyJson(selectedApproval.executionResult)}
                      </pre>
                    </div>
                  )}

                  {selectedApproval.executionStatus === "failed" && (
                    <div className="mt-3 rounded-lg border border-rose-200 bg-white p-3">
                      <p className="text-sm font-semibold text-rose-800">Execution failed</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-rose-700">
                        {selectedApproval.executionError || "Review the audit history and server logs before taking further action."}
                      </p>
                      <p className="mt-2 text-xs text-slate-500">
                        A new approval is required before retrying this action.
                      </p>
                    </div>
                  )}

                  {(selectedApproval.executionStartedAt || selectedApproval.executionAttemptId) && (
                    <div className="mt-3 space-y-1 text-xs text-indigo-900">
                      {selectedApproval.executionStartedAt && (
                        <p>Started: {formatDate(selectedApproval.executionStartedAt)}</p>
                      )}
                      {selectedApproval.executionAttemptId && (
                        <p className="break-all">Attempt ID: {selectedApproval.executionAttemptId}</p>
                      )}
                    </div>
                  )}
                </section>
              )}

              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Approval audit history
                </h3>
                {selected.audit.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                    No audit events have been recorded for this request yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selected.audit.map((event) => (
                      <div
                        key={event.id}
                        className="border-l-2 border-blue-200 pl-3"
                      >
                        <p className="text-sm font-medium text-slate-800">
                          {event.action.replaceAll("_", " ")}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(event.createdAt)} · User {event.userId}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                Approval records authorization only. The execution endpoint
                separately checks permissions, organization policy, expiry,
                agent status and execution state before performing an action.
              </div>
            </div>

            {selectedApproval.status === "pending" && (
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 p-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() =>
                    void processApproval(selectedApproval, "reject")
                  }
                  disabled={Boolean(actionLoading)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <XCircle size={16} />
                  Reject request
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void processApproval(selectedApproval, "approve")
                  }
                  disabled={Boolean(actionLoading) || !selected.agent}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <CheckCircle2 size={16} />
                  Approve request
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
