import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

// Sent with every response. The pages hold invoices and customer details, so
// no other site may frame them (clickjacking), browsers mustn't guess content
// types, and full URLs aren't leaked to other sites in the Referer header.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  typedRoutes: true,
  cacheComponents: true,
  experimental: {
    // Vercel restores Turbopack's disk cache between builds, and a reused
    // cache has made the build run src/instrumentation.ts through PostCSS
    // ("CssSyntaxError: Unknown word SENTRY_TUNNEL") in pats-pretrips.
    // Production builds start clean instead; `next dev` keeps its cache.
    turbopackFileSystemCacheForBuild: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.clerk.com",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withSentryConfig(nextConfig, {
  org: "pat-mac",
  project: "invoices",
  // Source maps upload only when SENTRY_AUTH_TOKEN is set (on Vercel), so
  // stack traces in Sentry, and the issues Claude fixes, show real code.
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  silent: !process.env.CI,
  telemetry: false,
});
