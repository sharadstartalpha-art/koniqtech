"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

type Agent = {
  id: string;
  name: string;
  slug?: string | null;
  description?: string | null;
  status?: string;
  model?: string;
} | null;

type AuditEvent = {
  id: string;
  action: string;
  entity?: string;
  entityId?: string;
  userId: string;
  metadata: unknown;
  createdAt: string;
};

type Approval = {
  id: string;
  orgId: string;
  userId: string;
  conversationId?: string | null;
  actionType: string;
  description: string;
  payload: unknown;
  status: ApprovalStatus;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  agentId?: string | null;
  executionStatus?: "not_started" | "running" | "succeeded" | "failed" | null;
  executionAttemptId?: string | null;
  executionStartedAt?: string | null;
  executionCompletedAt?: string | null;
  executionError?: string | null;
  executionResult?: unknown;
};

type DetailResponse = {
  success: boolean;
  error?: string;
  approval?: Approval;
  agent?: Agent;
  audit?: AuditEvent[];
  availableActions?: string[];
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function statusClasses(status: ApprovalStatus) {
  switch (status) {
    case "pending":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "rejected":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "expired":
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function stringifyPayload(payload: unknown) {
  if (payload === null || payload === undefined) {
    return "No additional payload was provided.";
  }

  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return "The payload could not be displayed.";
  }
}

function stringifyMetadata(metadata: unknown) {
  if (metadata === null || metadata === undefined) return "";
  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return "Metadata could not be displayed.";
  }
}

export default function AIApprovalDetailPage() {
  const params = useParams<{ approvalId: string }>();
  const router = useRouter();
  const approvalId = params?.approvalId;

  const [approval, setApproval] = useState<Approval | null>(null);
  const [agent, setAgent] = useState<Agent>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<"approve" | "reject" | "execute" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadApproval = useCallback(async () => {
    if (!approvalId) return;

    setLoading(true);
    setError("");

    try {
      const [detailResponse, auditResponse] = await Promise.all([
        fetch(`/api/admin/ai/approvals/${approvalId}`, {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        }),
        fetch(`/api/admin/ai/approvals/${approvalId}/audit?limit=100&offset=0`, {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        }),
      ]);

      const detailData = (await detailResponse.json()) as DetailResponse;
      const auditData = await auditResponse.json();

      if (!detailResponse.ok || !detailData.success || !detailData.approval) {
        throw new Error(detailData.error || "Unable to load this approval request.");
      }

      setApproval(detailData.approval);
      setAgent(detailData.agent ?? null);
      setAudit(
        auditResponse.ok && auditData.success && Array.isArray(auditData.audit)
          ? auditData.audit
          : Array.isArray(detailData.audit)
            ? detailData.audit
            : []
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load this approval request."
      );
    } finally {
      setLoading(false);
    }
  }, [approvalId]);

  useEffect(() => {
    void loadApproval();
  }, [loadApproval]);

  async function decide(action: "approve" | "reject") {
    if (!approval || approval.status !== "pending" || busyAction) return;

    const confirmed = window.confirm(
      action === "approve"
        ? "Approve this request? This records approval only and does not execute the action."
        : "Reject this request? The requested action will not be executed."
    );

    if (!confirmed) return;

    setBusyAction(action);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/ai/approvals/${approval.id}/${action}`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || `Unable to ${action} this request.`);
      }

      setNotice(
        action === "approve"
          ? "Approval recorded successfully. The action has not been executed."
          : "Request rejected successfully. No action was executed."
      );

      await loadApproval();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to ${action} this request.`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function executeApproved() {
    if (
      !approval ||
      approval.status !== "approved" ||
      busyAction ||
      approval.executionStatus === "running" ||
      approval.executionStatus === "succeeded" ||
      approval.executionStatus === "failed"
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Execute this approved action now? This may create or update CRM data."
    );
    if (!confirmed) return;

    setBusyAction("execute");
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/ai/approvals/${approval.id}/execute`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "The approved action could not be executed."
        );
      }

      setNotice(
        data.alreadyExecuted
          ? "This action had already been executed. The saved result is shown below."
          : "Approved action executed successfully."
      );

      await loadApproval();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The approved action could not be executed."
      );
      await loadApproval();
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
          Loading approval request...
        </div>
      </main>
    );
  }

  if (!approval) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-semibold text-rose-700">
            {error || "Approval request not found."}
          </p>
          <Link
            href="/admin/ai/approvals"
            className="mt-5 inline-flex rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Back to Approval Inbox
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <Link href="/admin/ai" className="hover:text-slate-800">
                AI Command Center
              </Link>
              <span>/</span>
              <Link href="/admin/ai/approvals" className="hover:text-slate-800">
                Approval Inbox
              </Link>
              <span>/</span>
              <span className="text-slate-700">Details</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Approval Details
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Review the proposed action, its context and its audit history.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadApproval()}
              disabled={loading || !!busyAction}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Refresh
            </button>
            <Link
              href="/admin/ai/approvals"
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
            >
              Back to inbox
            </Link>
          </div>
        </div>

        {notice && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <p>{notice}</p>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Action type
              </p>
              <h2 className="mt-1 break-words text-xl font-bold text-slate-900">
                {approval.actionType}
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                {approval.description}
              </p>
            </div>
            <span
              className={`inline-flex w-fit shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold capitalize ${statusClasses(
                approval.status
              )}`}
            >
              {approval.status}
            </span>
          </div>

          <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Approval ID</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-800">
                {approval.id}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Created</p>
              <p className="mt-1 text-sm text-slate-800">
                {formatDate(approval.createdAt)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Expires</p>
              <p className="mt-1 text-sm text-slate-800">
                {formatDate(approval.expiresAt)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Submitted by user</p>
              <p className="mt-1 break-all text-sm text-slate-800">
                {approval.userId}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">AI agent</p>
              {agent ? (
                <Link
                  href={`/admin/ai/agents/${agent.id}`}
                  className="mt-1 inline-flex text-sm font-semibold text-indigo-700 hover:underline"
                >
                  {agent.name}
                </Link>
              ) : (
                <p className="mt-1 text-sm text-slate-800">
                  {approval.agentId ? "Agent unavailable" : "Manual / unlinked"}
                </p>
              )}
              {agent?.status && (
                <p className="mt-1 text-xs capitalize text-slate-500">
                  Agent status: {agent.status}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Conversation ID</p>
              <p className="mt-1 break-all text-sm text-slate-800">
                {approval.conversationId || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Approved at</p>
              <p className="mt-1 text-sm text-slate-800">
                {formatDate(approval.approvedAt)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Rejected at</p>
              <p className="mt-1 text-sm text-slate-800">
                {formatDate(approval.rejectedAt)}
              </p>
            </div>
          </div>
        </section>

        {approval.status === "approved" && (
          <section className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-semibold text-indigo-950">Approved action execution</h2>
                <p className="mt-1 text-sm leading-6 text-indigo-900">
                  Approval authorizes this action, but execution is a separate step. Review the action and execute it only when you are ready.
                </p>
                <p className="mt-2 text-xs text-indigo-800">
                  Execution status: <strong className="capitalize">{approval.executionStatus || "not_started"}</strong>
                </p>
              </div>
              {approval.executionStatus === "not_started" || !approval.executionStatus ? (
                <button
                  type="button"
                  onClick={() => void executeApproved()}
                  disabled={!!busyAction}
                  className="shrink-0 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyAction === "execute" ? "Executing..." : "Execute approved action"}
                </button>
              ) : null}
            </div>

            {approval.executionStatus === "running" && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Execution is marked as running. Do not retry or reset it until the server-side outcome has been checked.
              </p>
            )}

            {approval.executionStatus === "succeeded" && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4">
                <p className="font-semibold text-emerald-800">Execution completed successfully</p>
                <p className="mt-1 text-xs text-slate-500">
                  Completed: {formatDate(approval.executionCompletedAt)}
                </p>
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                  {stringifyPayload(approval.executionResult)}
                </pre>
              </div>
            )}

            {approval.executionStatus === "failed" && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-white p-4">
                <p className="font-semibold text-rose-800">Execution failed</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-rose-700">
                  {approval.executionError || "The execution failed. Review the audit record and server logs before taking further action."}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  A new approval is required before retrying this action.
                </p>
              </div>
            )}

            {(approval.executionStartedAt || approval.executionAttemptId) && (
              <div className="mt-3 space-y-1 text-xs text-indigo-900">
                {approval.executionStartedAt && (
                  <p>Started: {formatDate(approval.executionStartedAt)}</p>
                )}
                {approval.executionAttemptId && (
                  <p className="break-all">Attempt ID: {approval.executionAttemptId}</p>
                )}
              </div>
            )}
          </section>
        )}

        {approval.status === "pending" && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
            <h2 className="font-semibold text-amber-950">Review required</h2>
            <p className="mt-1 text-sm leading-6 text-amber-900">
              Review the description and payload before deciding. Approval records authorization only; it does not execute the proposed action.
            </p>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => void decide("reject")}
                disabled={!!busyAction}
                className="rounded-lg border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyAction === "reject" ? "Rejecting..." : "Reject request"}
              </button>
              <button
                type="button"
                onClick={() => void decide("approve")}
                disabled={!!busyAction}
                className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyAction === "approve" ? "Approving..." : "Approve request"}
              </button>
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
            <h2 className="font-semibold text-slate-900">Request payload</h2>
            <p className="mt-1 text-xs text-slate-500">
              Data submitted for review. Treat this content as untrusted input.
            </p>
          </div>
          <pre className="max-h-[520px] overflow-auto bg-slate-950 p-5 text-xs leading-5 text-slate-100 sm:p-6">
            {stringifyPayload(approval.payload)}
          </pre>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">Audit history</h2>
              <p className="mt-1 text-sm text-slate-500">
                Recorded events for this approval request.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {audit.length} events loaded
            </span>
          </div>

          {audit.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              No audit events are available for this request.
            </div>
          ) : (
            <ol className="mt-5 space-y-4">
              {audit.map((event) => (
                <li key={event.id} className="relative rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {event.action.replaceAll("_", " ")}
                      </p>
                      <p className="mt-1 break-all text-xs text-slate-500">
                        User ID: {event.userId}
                      </p>
                    </div>
                    <time className="shrink-0 text-xs text-slate-500">
                      {formatDate(event.createdAt)}
                    </time>
                  </div>
                  {event.metadata !== null && event.metadata !== undefined && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-xs font-semibold text-slate-600 hover:text-slate-900">
                        View event metadata
                      </summary>
                      <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                        {stringifyMetadata(event.metadata)}
                      </pre>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => router.push("/admin/ai/approvals")}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Return to Approval Inbox
          </button>
        </div>
      </div>
    </main>
  );
}
