/** @type {import("next").NextConfig} */
const config = {
  output: "standalone",
  devIndicators: false,
  poweredByHeader: false,
  allowedDevOrigins: ["web", process.env.DEV_HOST].filter(Boolean),
};

export default config;
