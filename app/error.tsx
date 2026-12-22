"use client"; // Error boundaries must be Client Components (they rely on browser-side React state).

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Next.js shows this in place of any page below the root layout that throws while rendering.
// The URL does not change. In production, `error.message` for a server error is a generic
// string; `error.digest` is an id that matches the real error in the server log.
// `error` is typed as an Error that may also carry a `digest` (the `&` combines two types).
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  // A boundary swallows the error, so Sentry's global handlers never see it; we report it here.
  // `useEffect` runs after the component has rendered in the browser, and again whenever `error`
  // changes. An error WITH a digest came from the server, where `onRequestError` already reported
  // the real one, so reporting this generic copy again would only add a duplicate issue.
  useEffect(() => {
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-2 text-xl font-bold">We couldn&apos;t load this page</h1>
      <p className="mb-4">
        Something went wrong on our end, not yours. It is sometimes temporary, so try again in a
        moment. If it keeps happening, come back later.
      </p>
      <p className="mb-4 text-sm">Reference: {error.digest}</p>
      <button onClick={() => retry()} className="rounded border px-3 py-1">
        Try again
      </button>
    </main>
  );
}
