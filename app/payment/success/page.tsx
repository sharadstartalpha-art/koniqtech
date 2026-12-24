"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

type PageStatus = "verifying" | "success" | "error";

function SuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [status, setStatus] = useState<PageStatus>("verifying");
  const [message, setMessage] = useState("Verifying your PayPal subscription...");

  useEffect(() => {
    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const verify = async () => {
      const subscriptionId =
        searchParams.get("subscription_id") ||
        searchParams.get("subscriptionId") ||
        searchParams.get("ba_token");

      const source = searchParams.get("source");

      if (!subscriptionId) {
        setStatus("error");
        setMessage("We couldn't find the PayPal subscription reference.");

        redirectTimer = setTimeout(() => {
          if (!cancelled) {
            router.replace(
              source === "renewal" ? "/billing/plans" : "/register/plan"
            );
          }
        }, 4000);
        return;
      }

      try {
        const response = await fetch("/api/paypal/verify-subscription", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          // The API obtains the organization from the authenticated session.
          body: JSON.stringify({ subscriptionId }),
          cache: "no-store",
          signal: controller.signal,
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message || "We couldn't verify your PayPal subscription."
          );
        }

        if (cancelled) return;

        setStatus("success");
        setMessage("Your KoniqTech subscription is now active.");

        redirectTimer = setTimeout(() => {
          if (!cancelled) {
            router.replace(
              source === "renewal" ? "/billing/plans" : "/dashboard"
            );
          }
        }, 2500);
      } catch (error) {
        if (cancelled || (error instanceof Error && error.name === "AbortError")) {
          return;
        }

        console.error("PayPal return verification failed:", error);
        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to verify your PayPal subscription."
        );

        redirectTimer = setTimeout(() => {
          if (!cancelled) {
            router.replace(
              source === "renewal" ? "/billing/plans" : "/register/plan"
            );
          }
        }, 4500);
      }
    };

    void verify();

    return () => {
      cancelled = true;
      controller.abort();
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [router, searchParams]);

  const isSuccess = status === "success";
  const isError = status === "error";

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-xl sm:p-10">
        <div className="flex justify-center">
          <div
            className={`rounded-full p-5 ${
              isSuccess
                ? "bg-green-100"
                : isError
                  ? "bg-red-100"
                  : "bg-orange-50"
            }`}
          >
            {isSuccess ? (
              <CheckCircle2 className="h-14 w-14 text-green-600" />
            ) : isError ? (
              <XCircle className="h-14 w-14 text-red-600" />
            ) : (
              <Loader2 className="h-14 w-14 animate-spin text-orange-600" />
            )}
          </div>
        </div>

        <h1 className="mt-8 text-center text-3xl font-bold text-slate-900">
          {isSuccess
            ? "Subscription Activated"
            : isError
              ? "Verification Needed"
              : "Verifying Payment"}
        </h1>

        <p className="mt-4 text-center text-slate-600">
          {isSuccess
            ? "Thank you for choosing KoniqTech."
            : isError
              ? "Your PayPal approval was received, but we couldn't complete verification."
              : "Please wait while we confirm your subscription with PayPal."}
        </p>

        <div
          className={`mt-10 flex items-center justify-center gap-3 rounded-xl p-4 ${
            isSuccess
              ? "bg-green-50"
              : isError
                ? "bg-red-50"
                : "bg-orange-50"
          }`}
          role="status"
          aria-live="polite"
        >
          {!isSuccess && !isError && (
            <Loader2 className="h-5 w-5 animate-spin text-orange-600" />
          )}
          <span
            className={`text-center font-medium ${
              isSuccess
                ? "text-green-700"
                : isError
                  ? "text-red-700"
                  : "text-orange-700"
            }`}
          >
            {message}
          </span>
        </div>

        {isSuccess && (
          <div className="mt-8 rounded-xl border border-green-200 bg-green-50 p-4">
            <ul className="space-y-2 text-sm text-green-800">
              <li>✓ PayPal subscription verified</li>
              <li>✓ KoniqTech subscription activated</li>
              <li>✓ Redirecting to your account...</li>
            </ul>
          </div>
        )}

        {isError && (
          <p className="mt-6 text-center text-sm text-slate-500">
            If you have completed the PayPal approval, please contact support
            before attempting another payment.
          </p>
        )}
      </div>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
        </div>
      }
    >
      <SuccessContent />
    </Suspense>
  );
}
