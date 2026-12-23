"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  Building2,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  ArrowRight,
} from "lucide-react";

import { Industry, CRMType, BillingCycle, SubscriptionPlan } from "@prisma/client";

import LoadingButton from "@/components/auth/LoadingButton";
import FormInput from "@/components/auth/FormInput";
import PasswordStrength from "@/components/auth/PasswordStrength";
import IndustrySelector from "@/components/auth/IndustrySelector";
import OtpInput from "@/components/auth/OtpInput";
import StepIndicator from "@/components/auth/StepIndicator";

import {
  registerSchema,
  type RegisterSchema,
} from "@/shared/lib/validators/register";

export default function RegisterForm() {
  const router = useRouter();

  const [step, setStep] = useState(1);

  const [sendingOtp, setSendingOtp] = useState(false);

  const [verifying, setVerifying] = useState(false);

  const [secondsLeft, setSecondsLeft] = useState(0);

  const [showPassword, setShowPassword] = useState(false);

  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [apiError, setApiError] =
    useState<string>("");

  const [apiSuccess, setApiSuccess] =
    useState<string>("");

  type RegistrationCountry = {
    countryCode: string;
    countryName: string;
    region: string;
    currency: string;
    paymentGateway: string | null;
    planPrices: {
      plan: SubscriptionPlan;
      billingCycle: BillingCycle;
      price: string | number;
      currency: string;
    }[];
  };

  const [countries, setCountries] = useState<RegistrationCountry[]>([]);
  const [trialSettings, setTrialSettings] = useState({
    enabled: true,
    durationDays: 14,
  });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");



  const {
    register,
    handleSubmit,
    watch,
    trigger,
    setValue,
    getValues,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm<RegisterSchema>({
    resolver: zodResolver(registerSchema),

    mode: "onChange",

    defaultValues: {
      fullName: "",

      companyName: "",

      email: "",

      password: "",

      confirmPassword: "",

      otp: "",

      industry: Industry.roofing,

      crmType: CRMType.roofing,

      phone: "",

      website: "",

      timezone: "UTC",

      currency: "USD",

      language: "en",

      countryCode: "",

      billingCycle: BillingCycle.monthly,

      plan: SubscriptionPlan.professional,

      acceptTerms: false,
    },
  });

  const password = watch("password");

  const industry = watch("industry");
  const selectedPlan = watch("plan");
  const selectedCountryCode = watch("countryCode");
  const selectedBillingCycle = watch("billingCycle");
  const selectedCountry = countries.find(
    (country) => country.countryCode === selectedCountryCode
  );
  const availableCycles = Array.from(
    new Set(selectedCountry?.planPrices.map((item) => item.billingCycle) ?? [])
  );

  const otp = watch("otp") ?? "";

 

  useEffect(() => {
    let cancelled = false;

    async function loadRegistrationOptions() {
      try {
        setOptionsLoading(true);
        setOptionsError("");
        const response = await fetch("/api/auth/registration-options", {
          cache: "no-store",
        });
        const result = await response.json();

        if (!response.ok || !result?.success || !Array.isArray(result.countries)) {
          throw new Error(result?.message ?? "Unable to load registration options.");
        }

        if (cancelled) return;

        const activeCountries = result.countries as RegistrationCountry[];
        setCountries(activeCountries);
        setTrialSettings({
          enabled: Boolean(result.trial?.enabled),
          durationDays: Number(result.trial?.durationDays ?? 14),
        });

        const firstPricedCountry = activeCountries.find(
          (country) => country.planPrices?.length > 0
        );

        if (firstPricedCountry) {
          setValue("countryCode", firstPricedCountry.countryCode, {
            shouldValidate: true,
          });
          setValue("currency", firstPricedCountry.currency);
          const firstCycle = firstPricedCountry.planPrices[0].billingCycle;
          setValue("billingCycle", firstCycle);
          const matchingPlan = firstPricedCountry.planPrices.find(
            (item) => item.plan === selectedPlan && item.billingCycle === firstCycle
          ) ?? firstPricedCountry.planPrices[0];
          setValue("plan", matchingPlan.plan);
        }
      } catch (error) {
        if (!cancelled) {
          setOptionsError(
            error instanceof Error ? error.message : "Unable to load registration options."
          );
        }
      } finally {
        if (!cancelled) setOptionsLoading(false);
      }
    }

    loadRegistrationOptions();
    return () => {
      cancelled = true;
    };
  }, [setValue]);

  useEffect(() => {
    if (!selectedCountry) return;

    setValue("currency", selectedCountry.currency);
    const cycleStillAvailable = selectedCountry.planPrices.some(
      (item) => item.billingCycle === selectedBillingCycle
    );
    if (!cycleStillAvailable && selectedCountry.planPrices.length > 0) {
      setValue("billingCycle", selectedCountry.planPrices[0].billingCycle);
    }

    const currentPlanAvailable = selectedCountry.planPrices.some(
      (item) =>
        item.plan === selectedPlan &&
        item.billingCycle === selectedBillingCycle
    );
    if (!currentPlanAvailable && selectedCountry.planPrices.length > 0) {
      const replacement = selectedCountry.planPrices.find(
        (item) => item.billingCycle === selectedBillingCycle
      ) ?? selectedCountry.planPrices[0];
      setValue("plan", replacement.plan);
    }
  }, [selectedCountryCode, selectedCountry, selectedBillingCycle, selectedPlan, setValue]);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timer = setTimeout(() => {
      setSecondsLeft((v) => v - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [secondsLeft]);






  const goToOtpStep = async () => {
    setApiError("");
    setApiSuccess("");

    const valid = await trigger([
  "fullName",
  "companyName",
  "email",
  "password",
  "confirmPassword",
  "industry",
  "crmType",
  "countryCode",
  "billingCycle",
  "plan",
  "acceptTerms",
]);



if (!valid) {
 
  return;
}

    try {
      setSendingOtp(true);

      const response = await fetch(
        "/api/auth/send-otp",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            email: getValues("email"),
          }),
        }
      );

      const result =
        await response.json();

      if (!response.ok) {
        setApiError(
          result.message ??
            "Unable to send OTP."
        );

        return;
      }

      setApiSuccess(result.message);

      setSecondsLeft(60);

      setStep(2);
    } catch {
      setApiError(
        "Something went wrong."
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const verifyAndRegister = async () => {
    setApiError("");
    setApiSuccess("");

    const otp = getValues("otp");

    if (!otp || otp.length !== 6) {
    setApiError("Please enter the 6-digit OTP.");
     return;
    }
    try {
      setVerifying(true);

      const response = await fetch(
        "/api/auth/register",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify(
            getValues()
          ),
        }
      );

      const result =
        await response.json();

      if (!response.ok) {
        setApiError(
          result.message ??
            "Registration failed."
        );

        return;
      }

      // Create the account first, then sign the new owner in using
      // the same Credentials provider as the existing login page.
      const loginResult = await signIn("credentials", {
        email: getValues("email").trim().toLowerCase(),
        password: getValues("password"),
        redirect: false,
      });

      if (!loginResult?.ok) {
        setApiSuccess(
          "Your account was created. Please sign in to continue your trial."
        );
        setStep(3);
        setTimeout(() => router.replace("/login"), 1500);
        return;
      }

      setApiSuccess(
        trialSettings.enabled
          ? `Your ${trialSettings.durationDays}-day free trial is ready!`
          : "Your account has been created. Subscription activation is pending payment."
      );
      setStep(3);
      setTimeout(() => router.replace("/dashboard"), 1000);




    } catch {
      setApiError(
        "Something went wrong."
      );
    } finally {
      setVerifying(false);
    }
  };

  const resendOtp = async () => {
    if (secondsLeft > 0) return;

    await goToOtpStep();
  };

  const onSubmit = async () => {
  

  if (step === 1) {
    await goToOtpStep();
    return;
  }

  if (step === 2) {
    await verifyAndRegister();
    return;
  }
};

    
  

  return (
    <>
 <form
  onSubmit={handleSubmit(
    onSubmit,
    () => {
  setApiError("Please check the form and correct the highlighted fields.");
}
  )}
  className="space-y-8"
  noValidate
>
    <StepIndicator
      currentStep={step}
      steps={[
        {
          id: 1,
          title: "Account",
        },
        {
          id: 2,
          title: "Verification",
        },
        {
          id: 3,
          title: "Complete",
        },
      ]}
    />

    {apiError && (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
        <p className="text-sm font-medium text-red-700">
          {apiError}
        </p>
      </div>
    )}

    {apiSuccess && (
      <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
        <p className="text-sm font-medium text-green-700">
          {apiSuccess}
        </p>
      </div>
    )}

    {step === 1 && (
      <div className="space-y-6">

        <FormInput
          label="Full Name"
          required
          leftIcon={
            <User className="h-5 w-5 text-slate-400" />
          }
          error={errors.fullName?.message}
          {...register("fullName")}
        />

        <FormInput
          label="Company Name"
          required
          leftIcon={
            <Building2 className="h-5 w-5 text-slate-400" />
          }
          error={errors.companyName?.message}
          {...register("companyName")}
        />

        <FormInput
          label="Business Email"
          type="email"
          required
          leftIcon={
            <Mail className="h-5 w-5 text-slate-400" />
          }
          error={errors.email?.message}
          {...register("email")}
        />

        <div className="space-y-2">

          <FormInput
            label="Password"
            required
            type={
              showPassword
                ? "text"
                : "password"
            }
            leftIcon={
              <Lock className="h-5 w-5 text-slate-400" />
            }
            error={errors.password?.message}
            rightIcon={
              <button
                type="button"
                onClick={() =>
                  setShowPassword((v) => !v)
                }
                className="text-xs font-semibold text-orange-600"
              >
                {showPassword
                  ? "Hide"
                  : "Show"}
              </button>
            }
            {...register("password")}
          />

          <PasswordStrength
            password={password}
           
          />

        </div>

        <FormInput
          label="Confirm Password"
          required
          type={
            showConfirmPassword
              ? "text"
              : "password"
          }
          leftIcon={
            <ShieldCheck className="h-5 w-5 text-slate-400" />
          }
          error={
            errors.confirmPassword?.message
          }
          rightIcon={
            <button
              type="button"
              onClick={() =>
                setShowConfirmPassword(
                  (v) => !v
                )
              }
              className="text-xs font-semibold text-orange-600"
            >
              {showConfirmPassword
                ? "Hide"
                : "Show"}
            </button>
          }
          {...register("confirmPassword")}
        />



        {/* COUNTRY, BILLING CYCLE AND DATABASE-DRIVEN PLAN PRICING */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Choose Your Subscription
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Prices and available billing cycles are loaded from KoniqTech billing settings.
            </p>
          </div>

          {optionsLoading && (
            <p className="text-sm text-slate-500">Loading countries and subscription prices...</p>
          )}
          {optionsError && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{optionsError}</p>
          )}

          <div className="space-y-2">
            <label htmlFor="registration-country" className="text-sm font-semibold text-slate-700">
              Country
            </label>
            <select
              id="registration-country"
              value={selectedCountryCode}
              onChange={(event) => {
                const country = countries.find((item) => item.countryCode === event.target.value);
                setValue("countryCode", event.target.value, { shouldValidate: true });
                if (country) {
                  setValue("currency", country.currency);
                  if (country.planPrices.length > 0) {
                    setValue("billingCycle", country.planPrices[0].billingCycle);
                    setValue("plan", country.planPrices[0].plan);
                  }
                }
              }}
              disabled={optionsLoading}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800"
            >
              <option value="">Select your country</option>
              {countries.map((country) => (
                <option key={country.countryCode} value={country.countryCode}>
                  {country.countryName}
                </option>
              ))}
            </select>
            {errors.countryCode && (
              <p className="text-sm text-red-600">{errors.countryCode.message}</p>
            )}
          </div>

          {selectedCountry && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">
                  Currency: <strong>{selectedCountry.currency}</strong>
                </p>
                {selectedCountry.paymentGateway ? (
                  <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                    {selectedCountry.paymentGateway.toUpperCase()} available
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                    Payments coming soon
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="billing-cycle" className="text-sm font-semibold text-slate-700">
                  Billing cycle
                </label>
                <select
                  id="billing-cycle"
                  value={selectedBillingCycle}
                  onChange={(event) =>
                    setValue("billingCycle", event.target.value as BillingCycle, {
                      shouldValidate: true,
                    })
                  }
                  disabled={availableCycles.length === 0}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800"
                >
                  {availableCycles.map((cycle) => (
                    <option key={cycle} value={cycle}>
                      {cycle.charAt(0).toUpperCase() + cycle.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              {selectedCountry.planPrices.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  Subscription prices have not been configured for {selectedCountry.countryName} yet.
                  Please contact KoniqTech or select another country.
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-slate-700">Select a plan</p>
                  {(["starter", "professional", "enterprise"] as SubscriptionPlan[]).map((plan) => {
                    const price = selectedCountry.planPrices.find(
                      (item) => item.plan === plan && item.billingCycle === selectedBillingCycle
                    );
                    if (!price) return null;

                    const labels: Record<SubscriptionPlan, { name: string; description: string }> = {
                      starter: { name: "Starter", description: "Core CRM features" },
                      professional: { name: "Professional", description: "Full CRM features" },
                      enterprise: { name: "Enterprise", description: "Advanced business operations" },
                    };

                    const isSelected = selectedPlan === plan;
                    const amount = Number(price.price);
                    const formattedPrice = new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: price.currency,
                      maximumFractionDigits: 2,
                    }).format(amount);

                    return (
                      <button
                        key={plan}
                        type="button"
                        onClick={() => setValue("plan", plan, { shouldValidate: true })}
                        className={`w-full rounded-2xl border-2 p-4 text-left transition ${
                          isSelected
                            ? "border-orange-500 bg-orange-50"
                            : "border-slate-200 bg-white hover:border-orange-300"
                        }`}
                        aria-pressed={isSelected}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">{labels[plan].name}</p>
                            <p className="mt-1 text-sm text-slate-600">{labels[plan].description}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xl font-bold text-slate-900">{formattedPrice}</p>
                            <p className="text-xs text-slate-500">/{selectedBillingCycle}</p>
                          </div>
                        </div>
                        <p className={`mt-3 text-sm font-medium ${isSelected ? "text-orange-700" : "text-slate-500"}`}>
                          {isSelected ? "✓ Selected" : "Select plan"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {trialSettings.enabled ? (
                <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">
                  Start with a {trialSettings.durationDays}-day free trial. No payment is required to begin.
                </p>
              ) : (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                  Free trials are currently disabled. Your account will be created with subscription payment pending.
                </p>
              )}

              {selectedCountry.countryCode === "IN" && (
                <p className="text-xs text-slate-500">
                  Online payments for India are coming soon. Your registration can still be submitted when a trial is enabled.
                </p>
              )}
            </>
          )}
        </div>

        <div className="space-y-3">

          <label className="text-sm font-semibold text-slate-700">
            Select Industry
          </label>

          <IndustrySelector
            value={industry}
            onChange={(value) => {
              setValue(
                "industry",
                value as Industry,
                {
                  shouldValidate: true,
                }
              );

              setValue(
                "crmType",
                value as CRMType,
                {
                  shouldValidate: true,
                }
              );
            }}
          />

          {errors.industry && (
            <p className="text-sm text-red-600">
              {errors.industry.message}
            </p>
          )}

        </div>

        <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">

          <input
            type="checkbox"
            className="mt-1 h-5 w-5 rounded"
            {...register("acceptTerms")}
          />

          <span className="text-sm leading-6 text-slate-600">
            I agree to the{" "}
            <a
              href="/terms-and-conditions"
              className="font-semibold text-orange-600"
            >
              Terms
            </a>{" "}
            and{" "}
            <a
              href="/privacy-policy"
              className="font-semibold text-orange-600"
            >
              Privacy Policy
            </a>
          </span>

        </label>

        {errors.acceptTerms && (
          <p className="text-sm text-red-600">
            {errors.acceptTerms.message}
          </p>
        )}

       <button
  type="submit"
  disabled={
    optionsLoading ||
    !selectedCountry ||
    !selectedCountry.planPrices.some(
      (item) =>
        item.plan === selectedPlan &&
        item.billingCycle === selectedBillingCycle
    )
  }
  className="w-full rounded-xl bg-red-600 p-4 text-white disabled:cursor-not-allowed disabled:opacity-50"
>
  Continue
</button>

      </div>
    )}

        {step === 2 && (
      <div className="space-y-8">

        <div className="text-center">

          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
            <Mail className="h-8 w-8 text-orange-600" />
          </div>

          <h2 className="text-2xl font-bold text-slate-900">
            Verify Your Email
          </h2>

          <p className="mt-3 text-slate-600">
            We've sent a 6-digit verification code to
          </p>

          <p className="mt-1 font-semibold text-slate-900">
            {watch("email")}
          </p>

        </div>

        <OtpInput
          value={otp}
          onChange={(value) =>
            setValue("otp", value, {
              shouldValidate: true,
            })
          }
          length={6}
          disabled={verifying}
        />

        {errors.otp && (
          <p className="text-center text-sm font-medium text-red-600">
            {errors.otp.message}
          </p>
        )}

        <div className="rounded-2xl border border-orange-100 bg-orange-50 p-5">

          <div className="flex items-center justify-between">

            <div>
              <p className="font-semibold text-slate-900">
                Didn't receive the code?
              </p>

              <p className="mt-1 text-sm text-slate-600">
                Check your spam folder or resend another OTP.
              </p>
            </div>

            <LoadingButton
              type="button"
              variant="outline"
              size="md"
              loading={sendingOtp}
              disabled={secondsLeft > 0}
              onClick={resendOtp}
            >
              {secondsLeft > 0
                ? `Resend (${secondsLeft}s)`
                : "Resend OTP"}
            </LoadingButton>

          </div>

        </div>

        <div className="flex gap-4">

          <LoadingButton
            type="button"
            variant="outline"
            size="lg"
            fullWidth
            onClick={() => {
              setStep(1);
              setApiError("");
              setApiSuccess("");
            }}
          >
            Back
          </LoadingButton>

          <LoadingButton
            type="submit"
            loading={verifying}
            loadingText="Creating Account..."
            fullWidth
            rightIcon={
              <ArrowRight className="h-5 w-5" />
            }
          >
            Verify & Create Account
          </LoadingButton>

        </div>

      </div>
    )}

        {step === 3 && (
      <div className="space-y-8">

        <div className="flex justify-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-green-100">
            <CheckCircle2 className="h-14 w-14 text-green-600" />
          </div>
        </div>

        <div className="text-center space-y-3">

          <h2 className="text-3xl font-bold text-slate-900">
            Welcome to KoniqTech!
          </h2>

          <p className="mx-auto max-w-lg text-slate-600">
            Your workspace has been created successfully.
            {trialSettings.enabled
              ? `Your ${trialSettings.durationDays}-day free trial is ready.`
              : "Your account has been created. Subscription activation is pending payment."}
            {" "}We're taking you directly to your CRM dashboard.
          </p>

        </div>

        <div className="rounded-2xl border border-green-200 bg-green-50 p-6">

          <div className="space-y-4">

            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-green-600" />

              <span className="font-medium text-slate-800">
                Organization Created 
              </span>
            </div>

            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-green-600" />

              <span className="font-medium text-slate-800">
                Owner Account Ready
              </span>
            </div>

            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-green-600" />

              <span className="font-medium text-slate-800">
                Email Verified
              </span>
            </div>

            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-green-600" />

              <span className="font-medium text-slate-800">
                {trialSettings.enabled ? "Trial Activated" : "Subscription Pending Payment"}
              </span>
            </div>

          </div>

        </div>

        <div className="flex justify-center">

          <div className="flex items-center gap-3 rounded-xl bg-orange-50 px-5 py-3">

            <div className="h-5 w-5 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />

            <span className="font-medium text-orange-700">
              Opening your dashboard...
            </span>

          </div>

        </div>

      </div>
    )}

  </form>
</>
);
}