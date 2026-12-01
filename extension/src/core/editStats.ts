/**
 * Classifies document edits into typed / pasted / bulk-inserted characters and
 * line churn. Pure so it can be unit-tested without VS Code.
 */

export interface ChangeLike {
  /** Inserted text. */
  text: string;
  /** Number of characters replaced/deleted. */
  rangeLength: number;
  /** end.line - start.line of the replaced range (lines removed). */
  rangeLineSpan: number;
}

export interface EditDelta {
  lines_added: number;
  lines_removed: number;
  chars_typed: number;
  chars_pasted: number;
  chars_bulk: number;
  chars_deleted: number;
  undo_redo: number;
  saves: number;
}

/** Single inserts at least this long (ignoring whitespace) count as bulk (AI completion, snippet, refactor). */
export const BULK_MIN_CHARS = 30;

export function emptyDelta(): EditDelta {
  return {
    lines_added: 0,
    lines_removed: 0,
    chars_typed: 0,
    chars_pasted: 0,
    chars_bulk: 0,
    chars_deleted: 0,
    undo_redo: 0,
    saves: 0,
  };
}

export function addDelta(into: EditDelta, d: EditDelta): EditDelta {
  for (const k of Object.keys(into) as (keyof EditDelta)[]) into[k] += d[k];
  return into;
}

export function isEmptyDelta(d: EditDelta): boolean {
  return Object.values(d).every((v) => v === 0);
}

const normalize = (s: string) => s.replace(/\r\n/g, "\n");

function countNewlines(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}

/** True when any change could be a paste/bulk insert, i.e. reading the clipboard is worthwhile. */
export function needsClipboard(changes: readonly ChangeLike[]): boolean {
  return changes.some((c) => c.text.trim().length > 2);
}

export function classifyChanges(
  changes: readonly ChangeLike[],
  ctx: { clipboard?: string; isUndoRedo: boolean },
): EditDelta {
  const d = emptyDelta();
  if (ctx.isUndoRedo) {
    // Undo/redo replays earlier edits; counting its characters/lines would double count.
    d.undo_redo = 1;
    return d;
  }
  const clip = ctx.clipboard ? normalize(ctx.clipboard) : "";
  const multiCursor = changes.length > 1;

  for (const c of changes) {
    const text = normalize(c.text);
    const newlines = countNewlines(text);
    d.lines_added += newlines;
    d.lines_removed += Math.max(0, c.rangeLineSpan);
    d.chars_deleted += Math.max(0, c.rangeLength);
    if (text.length === 0) continue;

    const trimmed = text.trim();
    if (trimmed.length === 0) {
      d.chars_typed += 1; // Enter / Tab with auto-indent is one keystroke
      continue;
    }
    if (
      clip.length > 0 &&
      trimmed.length > 2 &&
      (text === clip || trimmed === clip.trim() || (multiCursor && clip.includes(trimmed)))
    ) {
      d.chars_pasted += text.length;
      continue;
    }
    if (trimmed.length >= BULK_MIN_CHARS || newlines >= 2) {
      d.chars_bulk += text.length;
      continue;
    }
    d.chars_typed += text.length;
  }
  return d;
}
