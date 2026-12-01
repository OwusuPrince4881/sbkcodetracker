import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { useAuth } from "./auth";
import { rangeFromParams, todayIn, type DateRange } from "./range";
import { rpc, supabase } from "./supabase";

// ---- Response shapes of the SQL functions (supabase/migrations/0003_functions.sql) ----

export interface Summary {
  timezone: string;
  from: string;
  to: string;
  total_seconds: number;
  by_day: { day: string; seconds: number }[];
  by_day_project: {
    day: string;
    project_key: string | null;
    project: string | null;
    seconds: number;
  }[];
  by_day_category: { day: string; category: string; seconds: number }[];
  by_project: {
    project_key: string | null;
    project: string | null;
    seconds: number;
    languages: number;
  }[];
  by_language: { language: string; seconds: number }[];
  by_category: { category: string; seconds: number }[];
  by_editor: { editor: string; seconds: number }[];
  by_device: {
    device_id: string | null;
    name: string | null;
    editor: string | null;
    os: string | null;
    seconds: number;
  }[];
  by_hour: { dow: number; hour: number; seconds: number }[];
  by_entity: { entity: string; project: string | null; language: string | null; seconds: number }[];
  by_branch: { branch: string; project: string | null; seconds: number }[];
  edits: {
    lines_added: number;
    lines_removed: number;
    chars_typed: number;
    chars_pasted: number;
    chars_bulk: number;
    chars_deleted: number;
    undo_redo: number;
    saves: number;
    files: number;
  };
  commits: { count: number; insertions: number; deletions: number };
}

export interface Activity {
  tasks: {
    name: string | null;
    group: string | null;
    runs: number;
    failures: number;
    avg_seconds: number | null;
  }[];
  debug: { sessions: number; seconds: number; by_type: { type: string; sessions: number }[] };
  terminal: { command: string; runs: number; failures: number }[];
  diagnostics: {
    time: string;
    project: string | null;
    errors: number | null;
    warnings: number | null;
  }[];
  files: { created: number; deleted: number; renamed: number };
  dropped_items: number;
  commits: {
    sha: string;
    project: string | null;
    project_key: string;
    branch: string | null;
    authored_at: string;
    files_changed: number;
    insertions: number;
    deletions: number;
    message: string | null;
  }[];
}

export interface Streaks {
  today: string;
  timezone: string;
  today_seconds: number;
  goal_seconds: number;
  streak_min_seconds: number;
  current_streak: number;
  longest_streak: number;
  goal_days: number;
  active_days: number;
  calendar: { day: string; seconds: number }[];
}

export interface Span {
  start: string;
  end: string;
  project: string | null;
  project_key: string | null;
  category: string;
  seconds: number;
}

export interface Profile {
  id: string;
  display_name: string | null;
  timezone: string;
  daily_goal_minutes: number;
  streak_min_minutes: number;
  idle_timeout_seconds: number;
  role: Role | null;
  onboarded_at: string | null;
}

export type Role =
  "frontend" | "backend" | "fullstack" | "mobile" | "data" | "devops" | "student" | "other";

export interface ApiToken {
  id: string;
  name: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface Device {
  id: string;
  name: string | null;
  editor: string;
  editor_version: string | null;
  extension_version: string | null;
  os: string | null;
  timezone: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

// ---- Hooks ------------------------------------------------------------------------

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function useProfile() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["profile", session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "id, display_name, timezone, daily_goal_minutes, streak_min_minutes, idle_timeout_seconds, role, onboarded_at",
        )
        .single();
      if (error) throw new Error(error.message);
      return data as Profile;
    },
  });
}

/** The selected date range (from the URL), resolved in the user's timezone. */
export function useRange(): DateRange & { timezone: string } {
  const [params] = useSearchParams();
  const { data: profile } = useProfile();
  const timezone = profile?.timezone ?? browserTz();
  return { ...rangeFromParams(params, todayIn(timezone)), timezone };
}

export function useSummary(range: DateRange, projectKey?: string) {
  return useQuery({
    queryKey: ["summary", range.from, range.to, projectKey ?? null],
    queryFn: () =>
      rpc<Summary>("get_summary", {
        p_from: range.from,
        p_to: range.to,
        p_project_key: projectKey ?? null,
      }),
  });
}

export function useActivity(range: DateRange, projectKey?: string) {
  return useQuery({
    queryKey: ["activity", range.from, range.to, projectKey ?? null],
    queryFn: () =>
      rpc<Activity>("get_activity", {
        p_from: range.from,
        p_to: range.to,
        p_project_key: projectKey ?? null,
      }),
  });
}

export function useStreaks() {
  return useQuery({ queryKey: ["streaks"], queryFn: () => rpc<Streaks>("get_streaks") });
}

export function useTimeline(day: string) {
  return useQuery({
    queryKey: ["timeline", day],
    queryFn: () => rpc<Span[]>("get_timeline", { p_day: day }),
  });
}

export function useTokens() {
  return useQuery({
    queryKey: ["tokens"],
    queryFn: async () => {
      // Column list is explicit: token_hash is not readable by design.
      const { data, error } = await supabase
        .from("api_tokens")
        .select("id, name, token_prefix, created_at, last_used_at, revoked_at")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data as ApiToken[];
    },
  });
}

/** `pollMs` keeps checking (e.g. while onboarding waits for the first heartbeat). */
export function useDevices(pollMs?: number) {
  return useQuery({
    queryKey: ["devices"],
    refetchInterval: pollMs ?? false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("devices")
        .select(
          "id, name, editor, editor_version, extension_version, os, timezone, first_seen_at, last_seen_at",
        )
        .order("last_seen_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data as Device[];
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<Profile, "id">>) => {
      const { data: user } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", user.user?.id ?? "");
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useCreateToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      rpc<{ id: string; name: string; token: string; token_prefix: string }>("create_api_token", {
        p_name: name,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }),
  });
}

export function useRevokeToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => rpc<boolean>("revoke_api_token", { p_id: id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }),
  });
}

export function useDeleteDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("devices").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["devices"] }),
  });
}

/** Downloads every row the user owns, paging through each table. */
export async function exportAllData(): Promise<Blob> {
  const tables = ["profiles", "devices", "heartbeats", "events", "commits"] as const;
  const out: Record<string, unknown[]> = {};
  for (const table of tables) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .range(from, from + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    out[table] = rows;
  }
  out.api_tokens =
    (
      await supabase
        .from("api_tokens")
        .select("id, name, token_prefix, created_at, last_used_at, revoked_at")
    ).data ?? [];
  return new Blob([JSON.stringify({ exported_at: new Date().toISOString(), ...out }, null, 2)], {
    type: "application/json",
  });
}
