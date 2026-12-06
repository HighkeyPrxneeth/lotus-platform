// The two whole-page states the router shows outside any screen: a loading placeholder while a
// screen's code downloads, and the error page when a route fails.
import { RotateCcw } from "lucide-react";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { Button, LogoMark, Skeleton } from "@/design";

/** Shown while the first screen's code loads. Shaped like a page, not a spinner. */
export function PageFallback() {
  return (
    <div
      className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6"
      aria-busy="true"
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-8 w-24" />
      </div>
      <Skeleton className="mt-10 h-10 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    </div>
  );
}

/** Route-level error boundary: failed chunk loads (common after a deploy) and unexpected errors. */
export function RouteError() {
  const error = useRouteError();
  // Browsers word a failed lazy import differently (Chrome and Firefox, then Safari). It usually
  // means a new release replaced the file names this open page still points at.
  const chunkFailed =
    error instanceof Error &&
    /dynamically imported module|Importing a module script failed/i.test(error.message);
  const title =
    isRouteErrorResponse(error) && error.status === 404 ? "Page not found" : "Something went wrong";
  const message = chunkFailed
    ? "LOTUS was updated while this page was open. Reload to get the latest version."
    : "This screen hit an unexpected problem. Reloading usually fixes it; your records are safe on the ledger.";
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm text-center">
        <LogoMark className="mx-auto size-9" />
        <h1 className="mt-5 text-xl font-semibold text-fg">{title}</h1>
        <p className="mt-2 text-base text-fg-muted">{message}</p>
        <Button
          className="mt-6"
          onClick={() => window.location.reload()}
          leadingIcon={<RotateCcw aria-hidden />}
        >
          Reload
        </Button>
      </div>
    </main>
  );
}
