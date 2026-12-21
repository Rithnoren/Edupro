import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  // Dev uses its own folder so it never clobbers a running production build
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  devIndicators: false,
  poweredByHeader: false,
  // Old /list/... addresses keep working
  async redirects() {
    return [{ source: "/list/:path*", destination: "/:path*", permanent: false }];
  },
};

export default nextConfig;
