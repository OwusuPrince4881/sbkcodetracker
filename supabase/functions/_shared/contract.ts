/**
 * Wire contract between the editor extension and the `ingest` Edge Function.
 *
 * SINGLE SOURCE OF TRUTH: the extension bundles this file (esbuild) and the
 * Edge Function imports it (Deno, `zod` mapped in deno.json). Keep it free of
 * runtime-specific APIs. Limits mirror the database constraints so an item
 * that passes validation can always be inserted.
 */
import { z } from "zod";

export const CONTRACT_VERSION = 1;
export const MAX_BATCH_ITEMS = 500;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
/** If the client clock is off by more than this, all times in the batch are shifted. */
export const CLOCK_SKEW_TOLERANCE_MS = 2 * 60 * 1000;
export const MAX_FUTURE_MS = 10 * 60 * 1000;
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const CATEGORIES = [
  "coding",
  "reading",
  "debugging",
  "building",
  "reviewing",
  "terminal",
  "notebook",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const EVENT_KINDS = [
  "debug_session",
  "task_run",
  "terminal_command",
  "diagnostics",
  "file_create",
  "file_delete",
  "file_rename",
  "queue_dropped",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

const isoTime = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().max(max);
const optText = (max: number) => z.string().max(max).nullable();
const counter = z.number().int().min(0).max(10_000_000);

export const heartbeatSchema = z.object({
  type: z.literal("heartbeat"),
  id: z.uuid(),
  time: isoTime,
  project: optText(200),
  project_key: optText(128),
  entity: optText(1024),
  language: optText(64),
  category: z.enum(CATEGORIES),
  is_write: z.boolean(),
  branch: optText(255),
  lines_added: counter,
  lines_removed: counter,
  chars_typed: counter,
  chars_pasted: counter,
  chars_bulk: counter,
  chars_deleted: counter,
  undo_redo: counter,
  saves: counter,
});

const eventDataValue = z.union([z.string().max(300), z.number(), z.boolean(), z.null()]);

export const eventSchema = z
  .object({
    type: z.literal("event"),
    id: z.uuid(),
    kind: z.enum(EVENT_KINDS),
    started_at: isoTime,
    ended_at: isoTime.nullable(),
    project: optText(200),
    project_key: optText(128),
    data: z
      .record(z.string().max(40), eventDataValue)
      .refine((o) => Object.keys(o).length <= 24, "too many data keys"),
  })
  .refine((e) => e.ended_at === null || Date.parse(e.ended_at) >= Date.parse(e.started_at), {
    message: "ended_at before started_at",
  });

export const commitSchema = z.object({
  type: z.literal("commit"),
  id: z.uuid(),
  sha: z.string().regex(/^[0-9a-f]{7,64}$/),
  project: optText(200),
  project_key: text(128).min(1),
  branch: optText(255),
  authored_at: isoTime,
  files_changed: counter,
  insertions: counter,
  deletions: counter,
  message: optText(500),
});

export const itemSchema = z.union([heartbeatSchema, eventSchema, commitSchema]);

export const deviceSchema = z.object({
  machine_id: text(128).min(1),
  editor: text(64).min(1),
  name: optText(128),
  editor_version: text(32),
  extension_version: text(32),
  os: text(64),
  timezone: text(64),
});

export const batchSchema = z.object({
  version: z.literal(CONTRACT_VERSION),
  sent_at: isoTime,
  device: deviceSchema,
  // Items are validated one by one so a single bad item cannot sink a batch.
  items: z.array(z.unknown()).max(MAX_BATCH_ITEMS),
});

export type Heartbeat = z.infer<typeof heartbeatSchema>;
export type TrackerEvent = z.infer<typeof eventSchema>;
export type Commit = z.infer<typeof commitSchema>;
export type Item = Heartbeat | TrackerEvent | Commit;
export type Device = z.infer<typeof deviceSchema>;
export interface Batch {
  version: typeof CONTRACT_VERSION;
  sent_at: string;
  device: Device;
  items: Item[];
}

export interface TodaySummary {
  date: string;
  timezone: string;
  seconds: number;
  goal_seconds: number;
}

export interface IngestResponse {
  accepted: number;
  duplicates: number;
  rejected: { id: string | null; reason: string }[];
  clock_shift_ms: number;
  today: TodaySummary | null;
}

/** Returns a short human-readable reason for a failed item validation. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join(".") || "item"}: ${i.message}`)
    .join("; ");
}
