// Backend origin for /ws/live-positions. The URL carries the trading token, so only https is used
// (http only for a backend on this machine in development); anything else leaves the socket off
// and the 5 s live-positions poll carries live P&L, only slower (NB-03).
export function liveSocketBase(raw: string | undefined, development = process.env.NODE_ENV === "development") {
  const base = raw?.trim().replace(/\/+$/, "");
  if (!base) return undefined;
  try {
    const { protocol, hostname, username, password } = new URL(base);
    if (username || password) return undefined;
    if (protocol === "https:") return base;
    return development && protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname) ? base : undefined;
  } catch {
    return undefined;
  }
}
