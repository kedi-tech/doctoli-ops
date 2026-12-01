import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@doctoli/console-ui", "@doctoli/domain", "@doctoli/console-session"],
};

export default nextConfig;
