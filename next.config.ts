import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const blob = "https://*.public.blob.vercel-storage.com";

// 'unsafe-inline' for scripts covers Next's inline bootstrap, the theme script
// and the early motion script without forcing every page to render dynamically
// (nonces would). Everything else is tightly listed.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${blob}`,
  `media-src 'self' blob: ${blob}`,
  "font-src 'self' data:",
  `connect-src 'self' ${blob} https://*.vercel-storage.com https://vercel.com https://challenges.cloudflare.com https://va.vercel-scripts.com`,
  "frame-src 'self' https://challenges.cloudflare.com",
  // only the site itself may show its pages in a frame (Umi's snaps in the chat)
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Device orientation stays allowed for the hero's tilt effect; the microphone
  // only for this site's own pages (talking to Umi)
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // a picture shared with Umi travels with the message (Vercel caps bodies at 4.5 MB)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
