import { documentHeader, type WireRecord } from "../schema.js";
import {
  error,
  type Issue,
  validateDocumentCore,
} from "../validate-document.js";
import {
  type MappingContext,
  type MappingResult,
  mapperVersion,
  namespacedId,
} from "./shared.js";

const MAX_GPX_BYTES = 16_777_216;

type TrackPoint = {
  lat: number;
  lon: number;
  ele?: number;
  timeMs?: number;
  hr?: number;
  cad?: number;
};

function readTagContent(xml: string, tag: string): string | undefined {
  const open = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${tag}\\b[^>]*>([^<]*)</(?:[a-zA-Z0-9_-]+:)?${tag}>`,
    "i",
  );
  const match = open.exec(xml);
  return match?.[1]?.trim();
}

/**
 * Bounded GPX 1.1 trackpoint mapper.
 * Skips untimed trackpoints with explicit warnings instead of inventing timestamps.
 */
export function mapGpx(
  xmlText: string,
  context: MappingContext,
  options: { id?: string; sport?: string } = {},
): MappingResult {
  const issues: Issue[] = [];
  if (
    typeof xmlText !== "string" ||
    new TextEncoder().encode(xmlText).byteLength > MAX_GPX_BYTES
  ) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [
          error("input_limit", "", "GPX input is missing or exceeds 16 MiB."),
        ],
      },
    };
  }
  if (!/<gpx\b/i.test(xmlText)) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [error("invalid_gpx", "", "Expected a GPX root element.")],
      },
    };
  }

  const name = readTagContent(xmlText, "name");
  const trkptRe = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  const timed: Array<TrackPoint & { timeMs: number }> = [];
  let untimedCount = 0;
  for (const match of xmlText.matchAll(trkptRe)) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    const latM = /\blat="([^"]+)"/i.exec(attrs);
    const lonM = /\blon="([^"]+)"/i.exec(attrs);
    const lat = latM ? Number(latM[1]) : Number.NaN;
    const lon = lonM ? Number(lonM[1]) : Number.NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const timeRaw = readTagContent(body, "time");
    const timeMs = timeRaw ? Date.parse(timeRaw) : Number.NaN;
    if (!Number.isFinite(timeMs)) {
      untimedCount++;
      continue;
    }
    const eleRaw = readTagContent(body, "ele");
    const hrRaw = readTagContent(body, "hr");
    const cadRaw = readTagContent(body, "cad");
    const ele = eleRaw !== undefined ? Number(eleRaw) : undefined;
    const hr = hrRaw !== undefined ? Number(hrRaw) : undefined;
    const cad = cadRaw !== undefined ? Number(cadRaw) : undefined;
    timed.push({
      lat,
      lon,
      timeMs,
      ...(ele !== undefined && Number.isFinite(ele) ? { ele } : {}),
      ...(hr !== undefined && Number.isFinite(hr) ? { hr } : {}),
      ...(cad !== undefined && Number.isFinite(cad) ? { cad } : {}),
    });
  }

  if (untimedCount > 0) {
    issues.push({
      code: "untimed_trackpoints_skipped",
      path: "/trkpt",
      message: `${untimedCount} untimed GPX trackpoint(s) skipped; timestamps are not inferred.`,
      severity: "warning",
    });
  }
  if (!timed.length) {
    return {
      status: "rejected",
      report: {
        sourceItems: untimedCount,
        acceptedItems: 0,
        rejectedItems: Math.max(1, untimedCount),
        outputRecords: 0,
        issues: [
          ...issues,
          error(
            "no_timed_points",
            "",
            "GPX file contains no timed trackpoints.",
          ),
        ],
      },
    };
  }

  timed.sort((a, b) => a.timeMs - b.timeMs);
  // Deduplicate identical timestamps while keeping order strictly increasing.
  const deduped: Array<TrackPoint & { timeMs: number }> = [];
  for (const pt of timed) {
    const prev = deduped[deduped.length - 1];
    if (!prev || pt.timeMs > prev.timeMs) deduped.push(pt);
  }
  const first = deduped[0];
  const last = deduped[deduped.length - 1];
  if (!first || !last) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [
          error(
            "no_timed_points",
            "",
            "GPX file contains no timed trackpoints.",
          ),
        ],
      },
    };
  }

  const startIso = new Date(first.timeMs).toISOString();
  const durationSeconds = (last.timeMs - first.timeMs) / 1000;
  const externalId = options.id ?? startIso;
  const workoutId = namespacedId("gpx", context.subject, "workout", externalId);
  const seriesId = namespacedId("gpx", context.subject, "route", externalId);

  const hasEle = deduped.some((p) => p.ele !== undefined);
  const hasHr = deduped.some((p) => p.hr !== undefined);
  const hasCad = deduped.some((p) => p.cad !== undefined);

  const channels: Array<{ metric: string; unit: string }> = [
    { metric: "fitdata:latitude", unit: "deg" },
    { metric: "fitdata:longitude", unit: "deg" },
  ];
  if (hasEle) channels.push({ metric: "fitdata:altitude", unit: "m" });
  if (hasHr) channels.push({ metric: "fitdata:heart_rate", unit: "/min" });
  if (hasCad) channels.push({ metric: "fitdata:cadence", unit: "/min" });

  const samples = deduped.map((p) => {
    const row: Array<number | null> = [p.lat, p.lon];
    if (hasEle) row.push(p.ele ?? null);
    if (hasHr) row.push(p.hr ?? null);
    if (hasCad) row.push(p.cad ?? null);
    return row;
  });

  const interval = { start: startIso, durationSeconds };
  const provenance = {
    kind: "imported" as const,
    source: { provider: "gpx", externalId },
    mapper: { id: "fitdata:gpx", version: mapperVersion },
  };
  const records: WireRecord[] = [
    {
      kind: "fitness.workout",
      id: workoutId,
      revision: context.revision,
      subject: context.subject,
      recordedAt: context.importedAt,
      provenance,
      sport: options.sport ?? "fitdata:outdoor_activity",
      ...(name ? { name } : {}),
      interval,
      status: "completed",
    },
    {
      kind: "core.series",
      id: seriesId,
      revision: context.revision,
      subject: context.subject,
      recordedAt: context.importedAt,
      provenance,
      interval,
      channels,
      timing: {
        kind: "irregular",
        offsetsSeconds: deduped.map((p) => (p.timeMs - first.timeMs) / 1000),
      },
      samples,
      resolution: "source",
      links: [
        {
          relation: "part_of",
          target: { id: workoutId, revision: context.revision },
        },
      ],
    },
  ];

  const validated = validateDocumentCore({ ...documentHeader, records });
  if (!validated.ok) {
    return {
      status: "rejected",
      report: {
        sourceItems: 1,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [...issues, ...validated.issues],
      },
    };
  }
  return {
    status: "complete",
    document: validated.value,
    report: {
      sourceItems: 1,
      acceptedItems: 1,
      rejectedItems: 0,
      outputRecords: validated.value.records.length,
      issues: [...issues, ...validated.issues],
    },
  };
}
