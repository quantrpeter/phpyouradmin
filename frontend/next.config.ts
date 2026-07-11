import type { NextConfig } from "next";

// BUILD_STATIC=1 produces a plain HTML/JS/CSS export in out/ that can be
// embedded into the Laravel backend's public/ directory (npm run embed).
// Without it, the regular server build (`next build` + `next start`) is used.
const nextConfig: NextConfig = {
  output: process.env.BUILD_STATIC ? "export" : undefined,
  // Emit page/index.html instead of page.html so plain file servers
  // (php -S, nginx try_files $uri/) resolve routes without help.
  trailingSlash: Boolean(process.env.BUILD_STATIC),
};

export default nextConfig;
