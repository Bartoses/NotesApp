// Kept in the environment so every build worker stamps the same value.
process.env.SB_BUILD ??= Date.now().toString(36);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { SB_BUILD: process.env.SB_BUILD },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
};
export default nextConfig;
