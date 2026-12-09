import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (frontend/Dockerfile).
  output: "standalone",
  // e2e only (playwright.config.ts sets NEXT_TEST_PROXY=1 on its dev server): lets a spec
  // stand in server-side API responses via next/experimental/testmode. Off in every other run, and never in a production build.
  experimental: { testProxy: process.env.NEXT_TEST_PROXY === "1" && process.env.NODE_ENV !== "production" },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_ORIGIN ?? "http://localhost:8000"}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
