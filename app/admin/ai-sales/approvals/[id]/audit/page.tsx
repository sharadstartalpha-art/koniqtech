
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  FileSearch,
  RefreshCw,
  ShieldCheck,
  UserRound,
  XCircle,
} from "lucide-react";

type AuditActor = {
  id?: string | null;
  name?: string | null;
  email?: string | null;
};

type AuditEvent = {
  id: string;
  action?: string | null;
  actorType?: string | null;
  actorUserId?: string | null;
  actor?: AuditActor | null;
  createdAt?: string | null;
  details?: unknown;
  resourceType?: string | null;
  resourceId?: string | null;
  agentId?: string | null;
};

type ApprovalUser = {
  id?: string | null;
  name?: string | null;
  email?: string | null;
};

type Approval = {
  id: string;
  actionType?: string | null;
  description?: string | null;
  status?: string | null;
  decisionNote?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  decidedAt?: string | null;
  expiresAt?: string | null;
  requestedById?: string | null;
  decidedById?: string | null;
  requestedBy?: ApprovalUser | null;
  decidedBy?: ApprovalUser | null;
};

type ApiResponse = {
  success?: boolean;
  error?: string;
  approval?: Approval;
  auditLogs?: AuditEvent[];
  audit?: AuditEvent[];
  summary?: {
    totalEvents?: number;
    latestEventAt?: string | null;
  };
};

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusClasses(status?: string | null) {
  switch (String(status ?? "").toLowerCase()) {
    case "approved":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
    case "rejected":
      return "bg-rose-50 text-rose-700 ring-rose-600/20";
    case "pending":
      return "bg-amber-50 text-amber-700 ring-amber-600/20";
    case "expired":
    case "cancelled":
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
  }
}

function prettyJson(value: unknown) {
  if (value === null || value === undefined) {
    return "No additional details recorded.";
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function readableAction(action?: string | null) {
  if (!action) return "Activity recorded";

  return action
    .replaceAll(".", " ")
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function eventIcon(action?: string | null) {
  const value = String(action ?? "").toLowerCase();

  if (value.includes("approved")) {
    return <CheckCircle2 size={18} />;
  }

  if (value.includes("rejected")) {
    return <XCircle size={18} />;
  }

  if (value.includes("created") || value.includes("requested")) {
    return <FileSearch size={18} />;
  }

  return <Clock3 size={18} />;
}

function displayUser(user?: ApprovalUser | null, fallbackId?: string | null) {
  if (user?.name?.trim()) return user.name;
  if (user?.email?.trim()) return user.email;
  if (fallbackId) return fallbackId;
  return "Not available";
}

export default function ApprovalAuditPage() {
  const params = useParams<{ id: string }>();
  const approvalId = params?.id ?? "";

  const [approval, setApproval] = useState<Approval | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [summary, setSummary] = useState<ApiResponse["summary"]>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadAudit = useCallback(
    async (refresh = false) => {
      if (!approvalId) {
        setError("Approval ID is missing.");
        setLoading(false);
        return;
      }

      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const response = await fetch(
          `/api/admin/ai-sales/approvals/${encodeURIComponent(
            approvalId
          )}/audit`,
          {
            method: "GET",
            cache: "no-store",
          }
        );

        const data = (await response.json()) as ApiResponse;

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Unable to load approval audit history."
          );
        }

        setApproval(data.approval ?? null);

        const auditEvents = data.auditLogs ?? data.audit ?? [];

        setEvents(
          Array.isArray(auditEvents) ? auditEvents : []
        );

        setSummary(data.summary);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load approval audit history."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [approvalId]
  );

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const orderedEvents = useMemo(() => {
    return [...events].sort((a, b) => {
      const first = new Date(a.createdAt ?? 0).getTime();
      const second = new Date(b.createdAt ?? 0).getTime();

      return second - first;
    });
  }, [events]);

  return (
    <main className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <Link
              href="/admin/ai-sales"
              className="hover:text-blue-700"
            >
              AI Workforce
            </Link>

            <span>/</span>

            <Link
              href="/admin/ai-sales/approvals"
              className="hover:text-blue-700"
            >
              Approvals
            </Link>

            <span>/</span>

            <span className="text-slate-700">Audit history</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-700">
              <ShieldCheck size={24} />
            </span>

            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
                Approval Audit History
              </h1>

              <p className="mt-1 text-sm leading-6 text-slate-500">
                Review the recorded history and decisions for this
                AI workforce approval request.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/ai-sales/approvals"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <ArrowLeft size={16} />
            Back to approvals
          </Link>

          <button
            type="button"
            onClick={() => void loadAudit(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </header>

      <section className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4">
        <ShieldCheck
          size={21}
          className="mt-0.5 shrink-0 text-blue-700"
        />

        <div>
          <h2 className="text-sm font-semibold text-blue-950">
            Protected audit record
          </h2>

          <p className="mt-1 text-sm leading-6 text-blue-800">
            This page is read-only. It displays recorded approval
            activity and does not modify approval status or execute
            AI actions.
          </p>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle size={19} className="mt-0.5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-72 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <div className="text-center">
            <RefreshCw
              size={24}
              className="mx-auto animate-spin text-blue-600"
            />
            <p className="mt-3 text-sm text-slate-500">
              Loading audit history...
            </p>
          </div>
        </div>
      ) : (
        <>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Approval request
                </p>

                <h2 className="mt-1 text-lg font-semibold text-slate-950">
                  {readableAction(approval?.actionType)}
                </h2>
              </div>

              <span
                className={`inline-flex w-fit rounded-full px-3 py-1.5 text-xs font-semibold capitalize ring-1 ring-inset ${statusClasses(
                  approval?.status
                )}`}
              >
                {approval?.status ?? "Unknown status"}
              </span>
            </div>

            <div className="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Request ID
                </p>
                <p className="mt-1 break-all text-sm font-semibold text-slate-800">
                  {approval?.id ?? approvalId}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">
                  Requested by
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {displayUser(
                    approval?.requestedBy,
                    approval?.requestedById
                  )}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">
                  Decided by
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {displayUser(
                    approval?.decidedBy,
                    approval?.decidedById
                  )}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">
                  Created
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {formatDate(approval?.createdAt)}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">
                  Decision date
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {formatDate(approval?.decidedAt)}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">
                  Expiration date
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {formatDate(approval?.expiresAt)}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-100 p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Request description
              </h3>

              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                {approval?.description ||
                  "No description was supplied for this request."}
              </p>

              {approval?.decisionNote && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Decision note
                  </p>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {approval.decisionNote}
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-950">
                  Activity timeline
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Recorded events associated with this approval.
                </p>
              </div>

              <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {summary?.totalEvents ?? orderedEvents.length} events
              </span>
            </div>

            {summary?.latestEventAt && (
              <p className="mt-3 text-xs text-slate-500">
                Latest activity: {formatDate(summary.latestEventAt)}
              </p>
            )}

            {orderedEvents.length === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-5 py-12 text-center">
                <span className="rounded-2xl bg-slate-100 p-4 text-slate-500">
                  <Clock3 size={25} />
                </span>

                <h3 className="mt-4 text-sm font-semibold text-slate-900">
                  No audit events recorded
                </h3>

                <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
                  No audit entries were returned for this approval.
                  Events will appear here when the system records
                  activity for this request.
                </p>
              </div>
            ) : (
              <div className="mt-7">
                <div className="relative space-y-6 before:absolute before:bottom-5 before:left-[17px] before:top-5 before:w-px before:bg-slate-200">
                  {orderedEvents.map((event, index) => (
                    <article
                      key={event.id || `${event.action}-${index}`}
                      className="relative flex gap-4"
                    >
                      <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-sm">
                        {eventIcon(event.action)}
                      </span>

                      <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              {readableAction(event.action)}
                            </h3>

                            <p className="mt-1 text-xs text-slate-500">
                              {event.actor?.name ||
                                event.actor?.email ||
                                event.actorType ||
                                "Actor not specified"}
                            </p>
                          </div>

                          <time className="shrink-0 text-xs text-slate-400">
                            {formatDate(event.createdAt)}
                          </time>
                        </div>

                        {(event.actorUserId ||
                          event.agentId ||
                          event.resourceType) && (
                          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
                            {event.actorUserId && (
                              <span className="inline-flex items-center gap-1.5">
                                <UserRound size={13} />
                                User: {event.actorUserId}
                              </span>
                            )}

                            {event.agentId && (
                              <span>
                                Agent: {event.agentId}
                              </span>
                            )}

                            {event.resourceType && (
                              <span>
                                Resource: {event.resourceType}
                              </span>
                            )}
                          </div>
                        )}

                        {event.details !== undefined &&
                          event.details !== null && (
                            <details className="mt-4">
                              <summary className="cursor-pointer text-xs font-semibold text-blue-700 hover:text-blue-900">
                                View event details
                              </summary>

                              <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                                {prettyJson(event.details)}
                              </pre>
                            </details>
                          )}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
