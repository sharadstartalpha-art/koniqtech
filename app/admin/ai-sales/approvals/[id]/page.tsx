
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired";

type Agent = {
  id: string;
  name: string;
  slug?: string | null;
  status?: string | null;
  description?: string | null;
} | null;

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
  agent?: Agent;
};

type DetailResponse = {
  success: boolean;
  error?: string;
  approval?: Approval;
  agent?: Agent;
  access?: {
    readOnly?: boolean;
    canApprove?: boolean;
    canReject?: boolean;
    canExecute?: boolean;
  };
};

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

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

    default:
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

function InfoItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-500">
        {label}
      </p>

      <p
        className={`mt-1 break-words text-sm text-slate-800 ${
          mono ? "font-mono text-xs" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

export default function AIApprovalDetailPage() {
  const params = useParams<{ id: string }>();
  const approvalId = params?.id;

  const [approval, setApproval] = useState<Approval | null>(null);
  const [agent, setAgent] = useState<Agent>(null);

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<
    "approve" | "reject" | null
  >(null);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadApproval = useCallback(async () => {
    if (!approvalId) {
      setError("Approval ID is missing.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/approvals/${encodeURIComponent(
          approvalId
        )}`,
        {
          method: "GET",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        }
      );

      const data = (await response.json()) as DetailResponse;

      if (
        !response.ok ||
        !data.success ||
        !data.approval
      ) {
        throw new Error(
          data.error || "Unable to load this approval request."
        );
      }

      setApproval(data.approval);

      // The detail API may return the agent inside approval
      // or as a separate response property.
      setAgent(data.agent ?? data.approval.agent ?? null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load this approval request."
      );

      setApproval(null);
      setAgent(null);
    } finally {
      setLoading(false);
    }
  }, [approvalId]);

  useEffect(() => {
    void loadApproval();
  }, [loadApproval]);

  async function decide(action: "approve" | "reject") {
    if (
      !approval ||
      approval.status !== "pending" ||
      busyAction
    ) {
      return;
    }

    const confirmed = window.confirm(
      action === "approve"
        ? "Approve this AI action request? This records approval only. It does not execute the action."
        : "Reject this AI action request? The proposed action will not be executed."
    );

    if (!confirmed) return;

    setBusyAction(action);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/ai-sales/approvals/${encodeURIComponent(
          approval.id
        )}/${action}`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
          },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            `Unable to ${action} this approval request.`
        );
      }

      setNotice(
        action === "approve"
          ? "Approval recorded successfully. The action has not been executed."
          : "Approval rejected successfully. No action was executed."
      );

      await loadApproval();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${action} this request.`
      );
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <main className="px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-6xl rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-600" />

          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading approval request...
          </p>
        </div>
      </main>
    );
  }

  if (!approval) {
    return (
      <main className="px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            !
          </div>

          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Approval request unavailable
          </h1>

          <p className="mt-2 text-sm text-rose-700">
            {error || "Approval request not found."}
          </p>

          <Link
            href="/admin/ai-sales/approvals"
            className="mt-6 inline-flex rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Back to Approval Inbox
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-6 px-4 pb-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <Link
              href="/admin/ai-sales"
              className="hover:text-indigo-700"
            >
              AI Sales
            </Link>

            <span>/</span>

            <Link
              href="/admin/ai-sales/approvals"
              className="hover:text-indigo-700"
            >
              Approvals
            </Link>

            <span>/</span>

            <span className="text-slate-800">
              Approval Details
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Approval Details
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Review the AI-proposed action before making a decision.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadApproval()}
            disabled={loading || !!busyAction}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Refresh
          </button>

          <Link
            href="/admin/ai-sales/approvals"
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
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
            className="font-bold"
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
            className="font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Approval summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Proposed action
            </p>

            <h2 className="mt-2 break-words text-xl font-bold text-slate-900">
              {approval.actionType}
            </h2>

            <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">
              {approval.description}
            </p>
          </div>

          <span
            className={`inline-flex w-fit shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold capitalize ${statusClasses(
              approval.status
            )}`}
          >
            {approval.status}
          </span>
        </div>

        <div className="mt-6 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem
            label="Approval ID"
            value={approval.id}
            mono
          />

          <InfoItem
            label="Created"
            value={formatDate(approval.createdAt)}
          />

          <InfoItem
            label="Expires"
            value={formatDate(approval.expiresAt)}
          />

          <InfoItem
            label="Submitted by user"
            value={approval.userId}
            mono
          />

          <InfoItem
            label="Conversation ID"
            value={approval.conversationId || "—"}
            mono
          />

          <InfoItem
            label="Approved at"
            value={formatDate(approval.approvedAt)}
          />

          <InfoItem
            label="Rejected at"
            value={formatDate(approval.rejectedAt)}
          />
        </div>
      </section>

      {/* Agent information */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-lg text-indigo-700">
            AI
          </div>

          <div>
            <h2 className="font-bold text-slate-900">
              Requesting AI agent
            </h2>

            <p className="text-sm text-slate-500">
              Agent identity associated with this request.
            </p>
          </div>
        </div>

        {agent ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem
              label="Agent name"
              value={agent.name}
            />

            <InfoItem
              label="Agent slug"
              value={agent.slug || "—"}
            />

            <InfoItem
              label="Agent status"
              value={agent.status || "Unknown"}
            />

            <div className="sm:col-span-2 lg:col-span-3">
              <InfoItem
                label="Description"
                value={agent.description || "No description available."}
              />
            </div>

            <div>
              <Link
                href={`/admin/ai-sales/workforce/${encodeURIComponent(
                  agent.id
                )}`}
                className="inline-flex text-sm font-semibold text-indigo-700 hover:underline"
              >
                View agent configuration →
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">
              {approval.agentId
                ? "The associated agent could not be found."
                : "This approval is not linked to an AI agent."}
            </p>
          </div>
        )}
      </section>

      {/* Human decision */}
      {approval.status === "pending" && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-lg text-amber-800">
              !
            </div>

            <div>
              <h2 className="font-bold text-amber-950">
                Super Admin review required
              </h2>

              <p className="mt-1 text-sm leading-6 text-amber-900">
                Review the proposed action and its payload carefully.
                Approval records authorization only. It does not execute
                the action automatically.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => void decide("reject")}
              disabled={!!busyAction}
              className="rounded-xl border border-rose-300 bg-white px-5 py-3 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === "reject"
                ? "Rejecting..."
                : "Reject request"}
            </button>

            <button
              type="button"
              onClick={() => void decide("approve")}
              disabled={!!busyAction}
              className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === "approve"
                ? "Approving..."
                : "Approve request"}
            </button>
          </div>
        </section>
      )}

      {approval.status === "approved" && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
          <h2 className="font-bold text-emerald-950">
            Approval recorded
          </h2>

          <p className="mt-2 text-sm leading-6 text-emerald-900">
            This request has been approved by the Super Admin.
            Approval does not mean the proposed action has been executed.
            Execution will be handled through a separate controlled workflow.
          </p>
        </section>
      )}

      {approval.status === "rejected" && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6">
          <h2 className="font-bold text-rose-950">
            Request rejected
          </h2>

          <p className="mt-2 text-sm leading-6 text-rose-900">
            This request was rejected. The proposed action must not be
            executed.
          </p>
        </section>
      )}

      {approval.status === "expired" && (
        <section className="rounded-2xl border border-slate-200 bg-slate-100 p-5 sm:p-6">
          <h2 className="font-bold text-slate-900">
            Approval expired
          </h2>

          <p className="mt-2 text-sm text-slate-600">
            This approval request has expired and cannot be approved
            or rejected.
          </p>
        </section>
      )}

      {/* Request payload */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="font-bold text-slate-900">
            Request payload
          </h2>

          <p className="mt-1 text-xs leading-5 text-slate-500">
            Technical data submitted by the AI workflow. Treat this
            content as untrusted input.
          </p>
        </div>

        <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap break-words bg-slate-950 p-5 text-xs leading-6 text-slate-100 sm:p-6">
          {stringifyPayload(approval.payload)}
        </pre>
      </section>

      <div className="flex justify-end">
        <Link
          href="/admin/ai-sales/approvals"
          className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Return to Approval Inbox
        </Link>
      </div>
    </main>
  );
}
