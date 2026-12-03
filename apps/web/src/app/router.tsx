import type { ComponentType } from "react";
import {
  Navigate,
  Outlet,
  ScrollRestoration,
  createBrowserRouter,
  type RouteObject,
} from "react-router";
import { sections } from "./console/sections";
import { PageFallback, RouteError } from "./RouteStates";

/** Lazy route module: each screen is its own chunk, loaded on first visit. */
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

const consoleRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="overview" replace /> },
  ...sections.map((section) => ({ path: section.id, lazy: page(section.load) })),
  { path: "*", lazy: page(() => import("./console/ConsoleNotFound")) },
];

const patientRoutes: RouteObject[] = [
  { index: true, lazy: page(() => import("@/features/patient/home")) },
  { path: "medicines", lazy: page(() => import("@/features/patient/medicines")) },
  { path: "code", lazy: page(() => import("@/features/patient/code")) },
  { path: "settings", lazy: page(() => import("@/features/patient/settings")) },
  { path: "settings/guardians", lazy: page(() => import("@/features/patient/guardians")) },
  { path: "settings/backup", lazy: page(() => import("@/features/patient/backup")) },
  { path: "settings/about", lazy: page(() => import("@/features/patient/about")) },
  { path: "alerts", lazy: page(() => import("@/features/patient/alerts")) },
  { path: "recovery", lazy: page(() => import("@/features/patient/recovery")) },
  { path: "recovered", lazy: page(() => import("@/features/patient/recovery/Recovered")) },
  { path: "*", element: <Navigate to="/patient" replace /> },
];

const guardianRoutes: RouteObject[] = [
  { index: true, lazy: page(() => import("@/features/guardian/vault")) },
  { path: "accept", lazy: page(() => import("@/features/guardian/accept")) },
  { path: "*", element: <Navigate to="/guardian" replace /> },
];

export const routes: RouteObject[] = [
  {
    path: "/",
    Component: Root,
    ErrorBoundary: RouteError,
    HydrateFallback: PageFallback,
    children: [
      { index: true, lazy: page(() => import("@/features/landing/LandingPage")) },
      { path: "login", lazy: page(() => import("@/features/auth/LoginPage")) },
      { path: "setup", lazy: page(() => import("@/features/auth/SetupPage")) },
      // Invitation links are issued as /join?invite=<token>; /join/<token> is the canonical form.
      { path: "join", lazy: page(() => import("@/features/auth/JoinPage")) },
      { path: "join/:token", lazy: page(() => import("@/features/auth/JoinPage")) },
      { path: "verify", lazy: page(() => import("@/features/verify/VerifyPage")) },
      { path: "guide", lazy: page(() => import("@/features/guide/GuidePage")) },
      {
        path: "console",
        lazy: page(() => import("./console/ConsoleShell")),
        children: consoleRoutes,
      },
      {
        path: "patient",
        lazy: page(() => import("./patient/PatientShell")),
        children: patientRoutes,
      },
      {
        path: "guardian",
        lazy: page(() => import("./guardian/GuardianShell")),
        children: guardianRoutes,
      },
      { path: "design", lazy: page(() => import("@/features/design/DesignPage")) },
      { path: "*", lazy: page(() => import("./NotFoundPage")) },
    ],
  },
];

export const router = createBrowserRouter(routes);
