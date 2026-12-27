import { NextRequest, NextResponse } from "next/server";
import { requirePlatformSuperAdmin } from "@/shared/lib/require-platform-super-admin";
import { prisma } from "@/shared/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SELECTION_COUNT = 100;
const MAX_BODY_BYTES = 16_000;

type RequestBody = {
  candidateIds?: unknown;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  // Authorize every request before accessing prospect records.
  const access = await requirePlatformSuperAdmin();

  if (access.response) {
    return access.response;
  }

  const orgId = access.user.orgId;

  if (typeof orgId !== "string" || !orgId.trim()) {
    return jsonError(
      "Your account is missing the organization information required for Lead Finder.",
      403,
    );
  }

  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);

    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_BODY_BYTES
    ) {
      return jsonError("The selection request is too large.", 413);
    }

    let body: RequestBody;

    try {
      body = (await request.json()) as RequestBody;
    } catch {
      return jsonError("Invalid JSON request body.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError("Invalid request body.", 400);
    }

    const candidateIds = Array.isArray(body.candidateIds)
      ? [
          ...new Set(
            body.candidateIds
              .filter(
                (id): id is string =>
                  typeof id === "string" && id.trim().length > 0,
              )
              .map((id) => id.trim()),
          ),
        ]
      : [];

    if (candidateIds.length === 0) {
      return jsonError("Select at least one prospect.", 400);
    }

    if (candidateIds.length > MAX_SELECTION_COUNT) {
      return jsonError(
        `You can select up to ${MAX_SELECTION_COUNT} prospects at a time.`,
        400,
      );
    }

    const candidates = await prisma.aiLeadCandidate.findMany({
      where: {
        id: { in: candidateIds },
        orgId,
      },
      select: {
        id: true,
        businessName: true,
        status: true,
      },
    });

    if (candidates.length !== candidateIds.length) {
      return jsonError(
        "One or more prospects were not found in the platform database.",
        404,
      );
    }

    const alreadyQualified = candidates.filter(
      (candidate) => candidate.status === "qualified",
    );

    const toQualify = candidates.filter(
      (candidate) => candidate.status === "discovered",
    );

    const unsupported = candidates.filter(
      (candidate) =>
        candidate.status !== "discovered" &&
        candidate.status !== "qualified",
    );

    if (unsupported.length > 0) {
      return jsonError(
        "Some selected prospects have been dismissed, disqualified, or processed already. Refresh the results and select eligible prospects.",
        409,
      );
    }

    let updatedCount = 0;

    if (toQualify.length > 0) {
      const updateResult = await prisma.aiLeadCandidate.updateMany({
        where: {
          id: { in: toQualify.map((candidate) => candidate.id) },
          orgId,
          status: "discovered",
        },
        data: {
          status: "qualified",
        },
      });

      updatedCount = updateResult.count;

      // Another request may have changed a candidate after the initial read.
      // Do not report an inaccurate success count or silently omit a conflict.
      if (updatedCount !== toQualify.length) {
        const latestCandidates = await prisma.aiLeadCandidate.findMany({
          where: {
            id: { in: candidateIds },
            orgId,
          },
          select: {
            id: true,
            businessName: true,
            status: true,
          },
        });

        const latestById = new Map(
          latestCandidates.map((candidate) => [candidate.id, candidate]),
        );

        const allNowQualified = candidateIds.every(
          (id) => latestById.get(id)?.status === "qualified",
        );

        if (!allNowQualified) {
          return jsonNoStore(
            {
              error:
                "Some prospects changed while you were saving. Refresh the results and review their current status.",
              conflict: true,
              savedCount: updatedCount,
            },
            409,
          );
        }
      }
    }

    const saved = await prisma.aiLeadCandidate.findMany({
      where: {
        id: { in: candidateIds },
        orgId,
        status: "qualified",
      },
      select: {
        id: true,
        businessName: true,
      },
    });

    const savedIds = new Set(saved.map((candidate) => candidate.id));
    const notSaved = candidateIds.filter((id) => !savedIds.has(id));

    if (notSaved.length > 0) {
      return jsonNoStore(
        {
          error:
            "Some prospects could not be qualified. Refresh the results and try again.",
          conflict: true,
          savedCount: saved.length,
        },
        409,
      );
    }

    const alreadySavedCount = alreadyQualified.length;
    const savedCount = saved.length - alreadySavedCount;

    return jsonNoStore({
      success: true,
      savedCount,
      alreadySavedCount,
      saved: saved.map((candidate) => ({
        candidateId: candidate.id,
        businessName: candidate.businessName,
      })),
      message: `${savedCount} prospect(s) qualified; ${alreadySavedCount} were already qualified. No customer CRM leads were created.`,
    });
  } catch (error) {
    console.error("Platform Lead Finder prospect update failed:", error);

    return jsonError(
      "Could not update the selected prospects. Please try again.",
      500,
    );
  }
}
