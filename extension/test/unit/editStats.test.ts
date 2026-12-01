import { describe, expect, it } from "vitest";
import {
  addDelta,
  classifyChanges,
  emptyDelta,
  isEmptyDelta,
  needsClipboard,
} from "../../src/core/editStats";

const change = (text: string, rangeLength = 0, rangeLineSpan = 0) => ({
  text,
  rangeLength,
  rangeLineSpan,
});

describe("classifyChanges", () => {
  it("counts single keystrokes as typed", () => {
    const d = classifyChanges([change("a")], { isUndoRedo: false });
    expect(d.chars_typed).toBe(1);
    expect(d.chars_bulk + d.chars_pasted).toBe(0);
  });

  it("counts Enter with auto-indent as one keystroke and one added line", () => {
    const d = classifyChanges([change("\n    ")], { isUndoRedo: false });
    expect(d.chars_typed).toBe(1);
    expect(d.lines_added).toBe(1);
  });

  it("detects a paste by comparing with the clipboard (CRLF-insensitive)", () => {
    const text = "const x = compute(a, b);\nreturn x;";
    const d = classifyChanges([change(text)], {
      isUndoRedo: false,
      clipboard: text.replace(/\n/g, "\r\n"),
    });
    expect(d.chars_pasted).toBe(text.length);
    expect(d.chars_bulk).toBe(0);
  });

  it("detects multi-cursor paste fragments", () => {
    const d = classifyChanges([change("alpha_value"), change("beta_value")], {
      isUndoRedo: false,
      clipboard: "alpha_value\nbeta_value",
    });
    expect(d.chars_pasted).toBe("alpha_value".length + "beta_value".length);
  });

  it("classifies long inserts that are not from the clipboard as bulk (AI/snippet)", () => {
    const text = "function add(a: number, b: number) {\n  return a + b;\n}\n";
    const d = classifyChanges([change(text)], { isUndoRedo: false, clipboard: "something else" });
    expect(d.chars_bulk).toBe(text.length);
    expect(d.lines_added).toBe(3);
  });

  it("counts deletions and removed lines", () => {
    const d = classifyChanges([change("", 42, 3)], { isUndoRedo: false });
    expect(d.chars_deleted).toBe(42);
    expect(d.lines_removed).toBe(3);
    expect(d.chars_typed).toBe(0);
  });

  it("does not count characters or lines for undo/redo", () => {
    const d = classifyChanges([change("lots of restored text here, more than thirty", 0, 0)], {
      isUndoRedo: true,
    });
    expect(d).toEqual({ ...emptyDelta(), undo_redo: 1 });
  });
});

describe("delta helpers", () => {
  it("adds and detects empty deltas", () => {
    const a = emptyDelta();
    expect(isEmptyDelta(a)).toBe(true);
    addDelta(a, { ...emptyDelta(), chars_typed: 3, saves: 1 });
    addDelta(a, { ...emptyDelta(), chars_typed: 2 });
    expect(a.chars_typed).toBe(5);
    expect(a.saves).toBe(1);
    expect(isEmptyDelta(a)).toBe(false);
  });

  it("only reads the clipboard when a change could be a paste", () => {
    expect(needsClipboard([change("a"), change(" ")])).toBe(false);
    expect(needsClipboard([change("abc")])).toBe(true);
  });
});
