import { describe, expect, it } from "vitest";
import {
  commitSchema,
  eventSchema,
  heartbeatSchema,
} from "../../../supabase/functions/_shared/contract";
import { uuidv7 } from "../../src/core/uuid";

describe("uuidv7", () => {
  it("is a valid RFC 9562 v7 UUID and sorts by time", () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});

describe("contract", () => {
  const base = {
    type: "heartbeat" as const,
    id: uuidv7(),
    time: new Date().toISOString(),
    project: "app",
    project_key: "git:abc",
    entity: "src/a.ts",
    language: "typescript",
    category: "coding" as const,
    is_write: true,
    branch: "main",
    lines_added: 1,
    lines_removed: 0,
    chars_typed: 10,
    chars_pasted: 0,
    chars_bulk: 0,
    chars_deleted: 0,
    undo_redo: 0,
    saves: 1,
  };

  it("accepts what the extension produces", () => {
    expect(heartbeatSchema.safeParse(base).success).toBe(true);
  });

  it("rejects values the database would refuse", () => {
    expect(heartbeatSchema.safeParse({ ...base, chars_typed: -1 }).success).toBe(false);
    expect(heartbeatSchema.safeParse({ ...base, category: "sleeping" }).success).toBe(false);
    expect(
      eventSchema.safeParse({
        type: "event",
        id: uuidv7(),
        kind: "task_run",
        started_at: "2026-11-29T10:00:00Z",
        ended_at: "2026-11-29T09:00:00Z",
        project: null,
        project_key: null,
        data: {},
      }).success,
    ).toBe(false);
    expect(
      commitSchema.safeParse({
        type: "commit",
        id: uuidv7(),
        sha: "NOT-A-SHA",
        project: null,
        project_key: "k",
        branch: null,
        authored_at: "2026-11-29T10:00:00Z",
        files_changed: 0,
        insertions: 0,
        deletions: 0,
        message: null,
      }).success,
    ).toBe(false);
  });
});
