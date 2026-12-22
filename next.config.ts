import type { NextConfig } from "next";
// The build-time helper has its own entry point; the main one is the runtime SDK, which has no
// `withSentryConfig` when Node loads this file.
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  /* config options here */
};

// `withSentryConfig` takes our config and returns it with Sentry's build steps added.
export default withSentryConfig(nextConfig, {
  silent: true, // no Sentry output in the build log
  telemetry: false, // do not send build statistics to Sentry
  // Source maps: with SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT set (Vercel only), the build
  // uploads them so Sentry can show our TypeScript lines, then deletes the client copies so
  // visitors cannot download them. Without the token (local, CI) the upload is skipped.
});
