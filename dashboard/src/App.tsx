import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppLayout } from "./components/Layout";
import { Skeleton } from "./components/ui";
import { useAuth } from "./lib/auth";
import { isConfigured } from "./lib/supabase";
import { Landing } from "./pages/Landing";
import { Login } from "./pages/Login";
import { Privacy } from "./pages/Privacy";

// Signed-in pages (and the chart library) load on demand, keeping the landing page light.
const Overview = lazy(() => import("./pages/Overview").then((m) => ({ default: m.Overview })));
const Projects = lazy(() => import("./pages/Projects").then((m) => ({ default: m.Projects })));
const ProjectDetail = lazy(() =>
  import("./pages/ProjectDetail").then((m) => ({ default: m.ProjectDetail })),
);
const Activity = lazy(() => import("./pages/Activity").then((m) => ({ default: m.Activity })));
const Goals = lazy(() => import("./pages/Goals").then((m) => ({ default: m.Goals })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const Onboarding = lazy(() =>
  import("./pages/Onboarding").then((m) => ({ default: m.Onboarding })),
);

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Skeleton className="m-8 h-40" />;
  return session ? (
    <Suspense fallback={<Skeleton className="m-8 h-40" />}>{children}</Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

export function App() {
  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-lg p-10 text-sm text-ink-2">
        Missing <code>VITE_SUPABASE_URL</code> / <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>. Copy{" "}
        <code>dashboard/.env.example</code> to <code>.env.local</code> and fill them in.
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Overview />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:key" element={<ProjectDetail />} />
        <Route path="activity" element={<Activity />} />
        <Route path="goals" element={<Goals />} />
        <Route path="settings" element={<Settings />} />
        <Route path="welcome" element={<Onboarding />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
