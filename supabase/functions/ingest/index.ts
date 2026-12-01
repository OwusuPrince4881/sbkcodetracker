// `ingest` — receives batched activity from the editor extension.
//
// Flow: Bearer vst_… token -> sha256 -> authenticate_token (rate limited)
//       -> validate batch + each item -> clock-skew correction
//       -> ingest_batch (idempotent inserts) -> today's totals for the status bar.
//
// Contract with the client: a 200 response means every item in the batch is
// final (stored, duplicate, or permanently rejected) and can be deleted from
// the client's queue. Any non-2xx means "keep the batch and retry later",
// except 400 (malformed batch) and 401 (bad token).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import {
  batchSchema,
  CLOCK_SKEW_TOLERANCE_MS,
  commitSchema,
  describeIssues,
  eventSchema,
  heartbeatSchema,
  type IngestResponse,
  MAX_AGE_MS,
  MAX_BODY_BYTES,
  MAX_FUTURE_MS,
} from "../_shared/contract.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TOKEN_RE = /^Bearer\s+(vst_[A-Za-z0-9_-]{20,100})$/;

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...extra },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function shiftIso(iso: string, shiftMs: number): string {
  return shiftMs === 0 ? iso : new Date(Date.parse(iso) + shiftMs).toISOString();
}

type Row = Record<string, unknown>;

interface Prepared {
  heartbeats: Row[];
  events: Row[];
  commits: Row[];
}

interface IngestResult {
  heartbeats: number;
  events: number;
  commits: number;
  today: IngestResponse["today"];
}

async function callIngest(userId: string, device: unknown, p: Prepared): Promise<IngestResult> {
  const { data, error } = await supabase.rpc("ingest_batch", {
    p_user: userId,
    p_device: device,
    p_heartbeats: p.heartbeats,
    p_events: p.events,
    p_commits: p.commits,
  });
  if (error) throw error;
  return data as IngestResult;
}

function isDataError(error: unknown): string | null {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  // 22xxx = data exception, 23xxx = integrity constraint violation.
  return code.startsWith("22") || code.startsWith("23") ? code : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const match = TOKEN_RE.exec(req.headers.get("authorization") ?? "");
  if (!match) return json({ error: "invalid_token" }, 401);

  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);

  const { data: authRows, error: authError } = await supabase.rpc("authenticate_token", {
    p_hash: await sha256Hex(match[1]!),
  });
  if (authError) {
    console.error("authenticate_token failed", authError);
    return json({ error: "server_error" }, 500);
  }
  const auth = (authRows as { user_id: string; token_id: string; rate_ok: boolean }[] | null)?.[0];
  if (!auth) return json({ error: "invalid_token" }, 401);
  if (!auth.rate_ok) return json({ error: "rate_limited" }, 429, { "Retry-After": "60" });

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const batch = batchSchema.safeParse(body);
  if (!batch.success) {
    return json({ error: "invalid_batch", detail: describeIssues(batch.error) }, 400);
  }

  const serverNow = Date.now();
  const skew = serverNow - Date.parse(batch.data.sent_at);
  const shift = Math.abs(skew) > CLOCK_SKEW_TOLERANCE_MS ? skew : 0;

  const prepared: Prepared = { heartbeats: [], events: [], commits: [] };
  const rejected: IngestResponse["rejected"] = [];

  const reject = (item: unknown, reason: string) => {
    const id = (item as { id?: unknown } | null)?.id;
    rejected.push({ id: typeof id === "string" ? id : null, reason });
  };
  const outOfRange = (iso: string): string | null => {
    const t = Date.parse(iso);
    if (t > serverNow + MAX_FUTURE_MS) return "time_in_future";
    if (t < serverNow - MAX_AGE_MS) return "time_too_old";
    return null;
  };

  for (const item of batch.data.items) {
    const type = (item as { type?: unknown } | null)?.type;
    if (type === "heartbeat") {
      const r = heartbeatSchema.safeParse(item);
      if (!r.success) {
        reject(item, describeIssues(r.error));
        continue;
      }
      const { type: _t, ...hb } = r.data;
      const time = shiftIso(hb.time, shift);
      const bad = outOfRange(time);
      if (bad) {
        reject(item, bad);
        continue;
      }
      prepared.heartbeats.push({ ...hb, time, client_time: hb.time });
    } else if (type === "event") {
      const r = eventSchema.safeParse(item);
      if (!r.success) {
        reject(item, describeIssues(r.error));
        continue;
      }
      const { type: _t, ...ev } = r.data;
      const started_at = shiftIso(ev.started_at, shift);
      const bad = outOfRange(started_at);
      if (bad) {
        reject(item, bad);
        continue;
      }
      const ended_at = ev.ended_at === null ? null : shiftIso(ev.ended_at, shift);
      prepared.events.push({ ...ev, started_at, ended_at });
    } else if (type === "commit") {
      const r = commitSchema.safeParse(item);
      if (!r.success) {
        reject(item, describeIssues(r.error));
        continue;
      }
      const { type: _t, ...cm } = r.data;
      const authored_at = shiftIso(cm.authored_at, shift);
      const bad = outOfRange(authored_at);
      if (bad) {
        reject(item, bad);
        continue;
      }
      prepared.commits.push({ ...cm, authored_at });
    } else {
      reject(item, "unknown_item_type");
    }
  }

  const valid = prepared.heartbeats.length + prepared.events.length + prepared.commits.length;
  let inserted = 0;
  let dbRejected = 0;
  let today: IngestResponse["today"] = null;

  try {
    const result = await callIngest(auth.user_id, batch.data.device, prepared);
    inserted = result.heartbeats + result.events + result.commits;
    today = result.today;
  } catch (error) {
    if (!isDataError(error)) {
      console.error("ingest_batch failed", error);
      return json({ error: "server_error" }, 500);
    }
    // An item slipped past validation. Insert one at a time to isolate it, so
    // the rest of the batch is stored instead of being retried forever.
    console.warn("ingest_batch data error, falling back to per-item inserts", error);
    const singles: [keyof Prepared, Row][] = [
      ...prepared.heartbeats.map((r): [keyof Prepared, Row] => ["heartbeats", r]),
      ...prepared.events.map((r): [keyof Prepared, Row] => ["events", r]),
      ...prepared.commits.map((r): [keyof Prepared, Row] => ["commits", r]),
    ];
    for (const [table, row] of singles) {
      const one: Prepared = { heartbeats: [], events: [], commits: [] };
      one[table].push(row);
      try {
        const result = await callIngest(auth.user_id, batch.data.device, one);
        inserted += result.heartbeats + result.events + result.commits;
        today = result.today;
      } catch (rowError) {
        const code = isDataError(rowError);
        if (!code) {
          console.error("ingest_batch failed during fallback", rowError);
          return json({ error: "server_error" }, 500);
        }
        dbRejected++;
        reject(row, `db_rejected_${code}`);
      }
    }
  }

  const response: IngestResponse = {
    accepted: inserted,
    duplicates: Math.max(0, valid - inserted - dbRejected),
    rejected,
    clock_shift_ms: shift,
    today,
  };
  return json(response);
});
