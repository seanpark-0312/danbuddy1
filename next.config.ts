import type { NextConfig } from "next";

const securityHeaders = [
  // no other site may frame this one (clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // camera and microphone are for video chat on this site only; everything else is off
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), display-capture=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
