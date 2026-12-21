const production = process.env.NODE_ENV === "production";
const buildId = process.env.GIT_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA;

// The browser opens the market-data feed and the trading engine directly: sockets
// may poll over http(s) and upgrade to ws(s), so both schemes are allowed per origin.
function feedOrigins() {
  const { NEXT_PUBLIC_WS_URL, NEXT_PUBLIC_PRICEFEED_URL, NEXT_PUBLIC_ENGINE_URL } = process.env;
  return [NEXT_PUBLIC_WS_URL, NEXT_PUBLIC_PRICEFEED_URL, NEXT_PUBLIC_ENGINE_URL, ...(process.env.TRADING_SERVICE_ALLOWED_ORIGINS || "").split(",").map(s => s.trim())].flatMap((value) => {
    try {
      const { protocol, host } = new URL(value ?? "");
      const secure = protocol === "https:" || protocol === "wss:";
      return secure ? [`https://${host}`, `wss://${host}`] : [`http://${host}`, `ws://${host}`];
    } catch {
      return [];
    }
  });
}

// Same-origin path for the backend's live-positions socket, so the browser never sees the backend URL.
// The request carries the trading token: https only (http only for this machine in development) and
// only to an allowed host (NB-03). Without it the 5 s poll carries live P&L.
function livePositionsRewrite() {
  let url;
  try {
    url = new URL(process.env.BACKEND_URL?.trim() ?? "");
  } catch {
    return [];
  }
  const local = !production && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const allowed = (process.env.BACKEND_ALLOWED_HOSTS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if ((url.protocol !== "https:" && !local) || url.username || url.password) return [];
  if (allowed.length && !allowed.includes(url.hostname)) return [];
  return [{
    source: "/ws/live-positions",
    destination: `${url.origin}${url.pathname.replace(/\/+$/, "")}/ws/live-positions`,
  }];
}

// Report-only until violations have been reviewed; see docs/operations.md.
// 'unsafe-inline' scripts are needed by the Next.js inline runtime; 'unsafe-eval'
// only by the development server.
function reportOnlyPolicy(frameAncestors) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    ["connect-src 'self'", ...feedOrigins()].join(" "),
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyPolicy("'none'") },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  ...(production
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  ...(buildId ? { deploymentId: buildId } : {}),
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The email preview index frames its sibling templates (same origin). Later
      // entries override earlier ones for the same header key.
      {
        source: "/email-preview/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Content-Security-Policy-Report-Only", value: reportOnlyPolicy("'self'") },
        ],
      },
    ];
  },
  async rewrites() {
    return livePositionsRewrite();
  },
  async redirects() {
    return [
      {
        source: "/email-preview",
        destination: "/email-preview/index.html",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
