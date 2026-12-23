import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  // Only the Docker image runs the standalone server; everything else uses next start.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  turbopack: {
    root: __dirname,
  },

  serverExternalPackages: ["groq-sdk"],

  experimental: {
    // The CSV employee import sends up to 2,000 rows (a 5 MB file) through one server action.
    serverActions: {
      bodySizeLimit: "6mb",
    },
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    qualities: [75, 100],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
        port: ""
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: ""
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
        port: ""
      },
      {
        protocol: "https",
        hostname: "pub-b7fd9c30cdbf439183b75041f5f71b92.r2.dev",
        port: ""
      }
    ]
  }
};

export default nextConfig;
