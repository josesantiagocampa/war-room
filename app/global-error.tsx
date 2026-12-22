"use client"; // Like error.tsx, this is an error boundary, so it has to be a Client Component.

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// error.tsx sits below the root layout, so it cannot catch an error thrown by the layout itself.
// This file can: it replaces the whole page, which is why it brings its own <html> and <body>.
// It also skips globals.css, so the styling here is inline.
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  // Same rule as error.tsx: a digest means the server already reported it (D53).
  useEffect(() => {
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "sans-serif", maxWidth: "48rem", margin: "0 auto", padding: "1.5rem" }}>
        <h1>We couldn&apos;t load this page</h1>
        <p>Something went wrong on our end, not yours. Try again in a moment.</p>
        <p style={{ fontSize: "0.875rem" }}>Reference: {error.digest}</p>
        <button onClick={() => retry()}>Try again</button>
      </body>
    </html>
  );
}
