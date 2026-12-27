"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Candidate = {
  id: string;
  businessName: string;
  website?: string | null;
  businessPhone?: string | null;
  industry?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  sourceUrl?: string | null;
  status?: string | null;
  matchScore?: number | null;
};

type SearchHistoryItem = {
  id: string;
  query: string;
  industry?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  status: string;
  resultCount: number;
  createdAt: string;
};

const INDUSTRIES = [
  "HVAC",
  "Roofing",
  "Plumbing",
  "Landscaping",
  "Electrical",
  "Construction",
  "Cleaning",
  "Other",
];

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:cursor-not-allowed disabled:bg-slate-50";

function formatDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function locationText(candidate: Candidate) {
  return (
    [candidate.city, candidate.state, candidate.country]
      .filter(Boolean)
      .join(", ") ||
    candidate.address ||
    "Location not listed"
  );
}

function isQualified(candidate: Candidate) {
  return candidate.status?.toLowerCase() === "qualified";
}

export default function LeadFinderPage() {
  const [industry, setIndustry] = useState("HVAC");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [country, setCountry] = useState("USA");
  const [keywords, setKeywords] = useState("");
  const [limit, setLimit] = useState("10");

  const [results, setResults] = useState<Candidate[]>([]);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);

  const [isSearching, setIsSearching] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);

    try {
      const response = await fetch("/api/admin/ai-sales/lead-discovery/search", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Could not load search history.");
      }

      setHistory(Array.isArray(data.searches) ? data.searches : []);
    } catch (err) {
      // History is secondary; keep the search workspace usable if it fails.
      console.error("Lead Finder history error:", err);
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const selectedOnScreen = useMemo(
    () => results.filter((candidate) => selected.includes(candidate.id)),
    [results, selected],
  );

  const qualifiedCount = useMemo(
    () => results.filter(isQualified).length,
    [results],
  );

  const selectableCount = results.length - qualifiedCount;

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setResults([]);
    setSelected([]);
    setActiveSearchId(null);

    if (!city.trim()) {
      setError("Enter a city to search in, so your results are targeted.");
      return;
    }

    setIsSearching(true);

    try {
      const response = await fetch("/api/admin/ai-sales/lead-discovery/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          industry,
          city: city.trim(),
          state: state.trim(),
          country: country.trim() || "USA",
          keywords: keywords.trim(),
          limit: Number(limit),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "The business search failed.");
      }

      const nextResults = Array.isArray(data.results)
        ? (data.results as Candidate[])
        : [];

      setResults(nextResults);
      setActiveSearchId(
        typeof data.searchId === "string" ? data.searchId : null,
      );

      const qualified = nextResults.filter(isQualified).length;
      const available = nextResults.length - qualified;

      if (nextResults.length === 0) {
        setNotice("No results returned. Try broader keywords or another city.");
      } else {
        setNotice(
          `Found ${nextResults.length} business${nextResults.length === 1 ? "" : "es"}. ${
            available
              ? `${available} available to qualify`
              : "All results are already qualified"
          }${qualified ? ` · ${qualified} already qualified` : ""}.`,
        );
      }

      await loadHistory();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "The business search failed.",
      );
    } finally {
      setIsSearching(false);
    }
  }

  function toggleCandidate(id: string) {
    const candidate = results.find((item) => item.id === id);

    if (!candidate || isQualified(candidate)) {
      return;
    }

    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  function toggleAll() {
    const selectableIds = results
      .filter((candidate) => !isQualified(candidate))
      .map((candidate) => candidate.id);

    const allSelectableSelected =
      selectableIds.length > 0 &&
      selectableIds.every((id) => selected.includes(id));

    setSelected((current) =>
      allSelectableSelected
        ? current.filter((id) => !selectableIds.includes(id))
        : Array.from(new Set([...current, ...selectableIds])),
    );
  }

  async function handleImport() {
    setError("");
    setNotice("");

    const candidateIds = results
      .filter(
        (candidate) =>
          selected.includes(candidate.id) && !isQualified(candidate),
      )
      .map((candidate) => candidate.id);

    if (candidateIds.length === 0) {
      setError("Select at least one prospect that has not been qualified.");
      return;
    }

    setIsImporting(true);

    try {
      const response = await fetch("/api/admin/ai-sales/lead-discovery/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ candidateIds }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Could not qualify selected prospects.");
      }

      const savedIds = Array.isArray(data.saved)
        ? data.saved
            .map((item: { candidateId?: unknown }) => item?.candidateId)
            .filter(
              (id: unknown): id is string =>
                typeof id === "string" && id.length > 0,
            )
        : [];

      const savedIdSet = new Set(savedIds);

      setResults((current) =>
        current.map((candidate) =>
          savedIdSet.has(candidate.id)
            ? { ...candidate, status: "qualified" }
            : candidate,
        ),
      );

      setSelected((current) =>
        current.filter((id) => !savedIdSet.has(id)),
      );

      setNotice(
        data.message ||
          `Qualified ${Number(data.savedCount) || savedIds.length} prospect(s) successfully.`,
      );

      await loadHistory();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not qualify selected prospects.",
      );
    } finally {
      setIsImporting(false);
    }
  }

  const allSelectableSelected =
    selectableCount > 0 &&
    results
      .filter((candidate) => !isQualified(candidate))
      .every((candidate) => selected.includes(candidate.id));

  return (
    <main className="min-h-screen bg-slate-50/70 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              AI SALES TOOL
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              AI Lead Finder
            </h1>
            <p className="text-xs text-slate-500">Search · Review · Qualify</p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              ✦
            </span>
            <div>
              <p className="font-semibold">Prospecting workspace</p>
              <p className="text-xs text-slate-500">Search · Review · Qualify</p>
            </div>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setError("")}
              className="font-semibold"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            <p>{notice}</p>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="font-semibold"
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.85fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold">Find businesses</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Narrow your search to the market you want to reach.
                </p>
              </div>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                New search
              </span>
            </div>

            <form onSubmit={handleSearch} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Industry
                  <select
                    className={inputClass}
                    value={industry}
                    onChange={(event) => setIndustry(event.target.value)}
                    disabled={isSearching}
                  >
                    {INDUSTRIES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-medium text-slate-700">
                  Number of results
                  <select
                    className={inputClass}
                    value={limit}
                    onChange={(event) => setLimit(event.target.value)}
                    disabled={isSearching}
                  >
                    <option value="5">5 businesses</option>
                    <option value="10">10 businesses</option>
                    <option value="15">15 businesses</option>
                    <option value="20">20 businesses</option>
                    <option value="25">25 businesses</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  City <span className="text-red-500">*</span>
                  <input
                    className={inputClass}
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="e.g. Dallas"
                    required
                    disabled={isSearching}
                  />
                </label>

                <label className="block text-sm font-medium text-slate-700">
                  State / region
                  <input
                    className={inputClass}
                    value={state}
                    onChange={(event) => setState(event.target.value)}
                    placeholder="e.g. Texas"
                    disabled={isSearching}
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Country
                  <input
                    className={inputClass}
                    value={country}
                    onChange={(event) => setCountry(event.target.value)}
                    placeholder="USA"
                    disabled={isSearching}
                  />
                </label>

                <label className="block text-sm font-medium text-slate-700">
                  Extra keywords{" "}
                  <span className="font-normal text-slate-400">(optional)</span>
                  <input
                    className={inputClass}
                    value={keywords}
                    onChange={(event) => setKeywords(event.target.value)}
                    placeholder="e.g. residential, family-owned"
                    disabled={isSearching}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-slate-500">
                  Search results depend on the configured provider and publicly
                  indexed information.
                </p>
                <button
                  type="submit"
                  disabled={isSearching || isImporting}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSearching ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      Searching…
                    </>
                  ) : (
                    <>⌕ Search businesses</>
                  )}
                </button>
              </div>
            </form>
          </section>

          <aside className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Platform Prospects</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Qualify selected businesses in KoniqTech&apos;s internal
                prospect database. These prospects will not become customer CRM
                leads.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                  <span className="block text-xs text-slate-500">
                    Selected
                  </span>
                  <span className="mt-1 block text-lg font-bold tabular-nums">
                    {selected.length}
                  </span>
                </div>
                <div className="rounded-xl bg-emerald-50 px-3.5 py-3">
                  <span className="block text-xs text-emerald-700">
                    Qualified
                  </span>
                  <span className="mt-1 block text-lg font-bold tabular-nums text-emerald-800">
                    {qualifiedCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleImport}
                disabled={
                  isImporting || isSearching || selectedOnScreen.length === 0
                }
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isImporting
                  ? "Qualifying prospects…"
                  : `Qualify ${selectedOnScreen.length || "selected"} prospects`}
              </button>

              <p className="mt-3 text-xs leading-5 text-slate-400">
                Only Platform Super Admin can access this prospecting workflow.
              </p>
            </section>

            <section className="rounded-2xl border border-blue-100 bg-blue-50/70 p-5">
              <h3 className="text-sm font-bold text-slate-900">
                A quick prospecting tip
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">
                Start with one city and one industry. Review each business
                before qualifying it, then personalize your outreach instead
                of sending the same message to everyone.
              </p>
            </section>
          </aside>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="text-base font-bold">Search results</h2>
              <p className="mt-1 text-sm text-slate-500">
                {results.length
                  ? `${results.length} businesses returned · ${qualifiedCount} already qualified`
                  : "Your discovered businesses will appear here."}
              </p>
            </div>

            {selectableCount > 0 && (
              <button
                type="button"
                onClick={toggleAll}
                disabled={isImporting}
                className="self-start rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
              >
                {allSelectableSelected ? "Deselect available" : "Select available"}
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl text-slate-500">
                ⌕
              </div>
              <h3 className="mt-4 text-sm font-bold">
                No prospects to show yet
              </h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
                Choose an industry and location above, then search to discover
                potential customers.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {results.map((candidate) => {
                const qualified = isQualified(candidate);
                const isSelected = selected.includes(candidate.id);

                return (
                  <article
                    key={candidate.id}
                    className={`flex gap-3 p-4 transition sm:gap-4 sm:px-6 ${
                      isSelected ? "bg-blue-50/50" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="pt-1">
                      <input
                        type="checkbox"
                        aria-label={`Select ${candidate.businessName}`}
                        checked={isSelected}
                        disabled={qualified || isImporting}
                        onChange={() => toggleCandidate(candidate.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">
                          {candidate.businessName}
                        </h3>

                        {qualified && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            Qualified
                          </span>
                        )}

                        {candidate.industry && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            {candidate.industry}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-sm text-slate-500">
                        {locationText(candidate)}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                        {candidate.website && (
                          <a
                            href={candidate.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="break-all font-medium text-blue-700 hover:underline"
                          >
                            Website ↗
                          </a>
                        )}

                        {candidate.businessPhone && (
                          <a
                            href={`tel:${candidate.businessPhone}`}
                            className="text-slate-600 hover:text-slate-900"
                          >
                            {candidate.businessPhone}
                          </a>
                        )}

                        {candidate.sourceUrl && (
                          <a
                            href={candidate.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-500 hover:text-slate-800"
                          >
                            Source ↗
                          </a>
                        )}
                      </div>
                    </div>

                    {typeof candidate.matchScore === "number" && (
                      <div className="hidden shrink-0 text-right sm:block">
                        <p className="text-lg font-bold tabular-nums">
                          {candidate.matchScore}%
                        </p>
                        <p className="text-xs text-slate-400">Match</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {results.length > 0 && (
            <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 sm:px-6">
              {selectedOnScreen.length} of {results.length} visible prospects
              selected
              {activeSearchId ? ` · Search ${activeSearchId}` : ""}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">Recent searches</h2>
              <p className="mt-1 text-sm text-slate-500">
                Your latest saved prospecting activity.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={isLoadingHistory}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoadingHistory ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {history.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-5 text-sm text-slate-500">
              {isLoadingHistory ? "Loading search history…" : "No saved searches yet."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                    <th className="pb-3 pr-4 font-semibold">Search</th>
                    <th className="pb-3 pr-4 font-semibold">Location</th>
                    <th className="pb-3 pr-4 font-semibold">Results</th>
                    <th className="pb-3 pr-4 font-semibold">Status</th>
                    <th className="pb-3 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="max-w-[260px] py-3 pr-4 font-medium text-slate-800">
                        {item.industry || item.query}
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {[item.city, item.state, item.country]
                          .filter(Boolean)
                          .join(", ") || "—"}
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">
                        {item.resultCount}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium capitalize text-slate-600">
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3 text-slate-500">
                        {formatDate(item.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
