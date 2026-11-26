import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  /* config options here */
  output: "export",
  // Relative asset URLs so the exported build also loads over file:// in Electron.
  // In development this must stay absolute: a relative prefix breaks the
  // client runtime/HMR and leaves the page server-rendered but not interactive.
  assetPrefix: isDev ? undefined : "./",
  images: {
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
