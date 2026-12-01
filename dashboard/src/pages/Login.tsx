import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";
import { Logo } from "../components/Layout";
import { Pip } from "../components/Pip";

const GREETINGS = [
  "Welcome back, legend. Your commits missed you.",
  "Are you a login? Because you just made my session.",
  "Sign in — today's streak isn't going to start itself.",
  "You had me at hello world. Now let's see those stats.",
];
import { Button, ErrorNote } from "../components/ui";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

export function Login() {
  const { session } = useAuth();
  const [greeting] = useState(() => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]!);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (session) return <Navigate to="/app" replace />;
  const redirectTo = `${window.location.origin}/app`;

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    setBusy(false);
    if (error) setError(error);
    else setSent(true);
  };

  const github = async () => {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo },
    });
    if (error) setError(error);
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 inline-block">
          <Logo />
        </Link>
        <div className="mb-3 flex items-end gap-2">
          <Pip state="waving" size={64} />
          <p className="enter mb-6 rounded-lg border border-line-strong bg-surface px-3 py-2 font-mono text-[12px] leading-relaxed text-ink">
            {greeting}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-6">
          <h1 className="text-lg font-semibold text-ink">Sign in</h1>
          {sent ? (
            <p className="mt-3 text-sm text-ink-2" role="status">
              Check <strong className="text-ink">{email}</strong> for a sign-in link. You can close
              this tab.
            </p>
          ) : (
            <>
              <form onSubmit={sendLink} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-ink-2" htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink"
                  placeholder="you@example.com"
                />
                <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                  {busy ? "Sending…" : "Email me a sign-in link"}
                </Button>
              </form>
              <div className="my-4 flex items-center gap-3 text-xs text-ink-3">
                <div className="h-px flex-1 bg-line" /> or <div className="h-px flex-1 bg-line" />
              </div>
              <Button className="w-full" onClick={github}>
                Continue with GitHub
              </Button>
            </>
          )}
          {error !== null && (
            <div className="mt-4">
              <ErrorNote error={error} />
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-ink-3">
          By signing in you agree to the{" "}
          <Link to="/privacy" className="underline">
            privacy notice
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
