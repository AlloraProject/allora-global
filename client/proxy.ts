import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs per request on the Node.js runtime, so these deployment settings are read at runtime and
 * one build can serve any environment:
 *   API_ORIGIN       where the Fastify API listens. /api/* is proxied there, so the browser only
 *                    talks to this origin: first-party session cookies and no CORS.
 *   CSP_CONNECT_SRC  comma-separated origins the browser may call directly. The only one is the
 *                    Allora RPC that broadcasts wallet-signed transactions.
 */
const DEFAULT_API_ORIGIN = "http://127.0.0.1:4000";
const DEFAULT_CONNECT_SRC = "https://*.allora.network";
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

function contentSecurityPolicy(): string {
  const connect = (process.env.CSP_CONNECT_SRC ?? DEFAULT_CONNECT_SRC)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return [
    "default-src 'self'",
    // App Router hydration uses inline scripts; a nonce-based policy is a documented hardening step.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tiles.openfreemap.org https://explorer-api.walletconnect.com https://imagedelivery.net https://walletconnect.com https://api.web3modal.org",
    "font-src 'self'",
    "worker-src 'self' blob:",
    `connect-src ${["'self'", ...connect, "https://tiles.openfreemap.org", "https://explorer-api.walletconnect.com", "https://verify.walletconnect.com", "https://verify.walletconnect.org", "https://rpc.walletconnect.com", "https://rpc.walletconnect.org", "https://pulse.walletconnect.org", "https://api.web3modal.org", "https://api.web3modal.com", "wss://relay.walletconnect.com", "wss://relay.walletconnect.org"].join(" ")}`,
    "frame-src https://verify.walletconnect.com https://verify.walletconnect.org",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL(`${pathname}${search}`, process.env.API_ORIGIN ?? DEFAULT_API_ORIGIN));
  }

  // Optimistic redirect only: the API authorizes every request itself, so a stale cookie still gets a 401.
  // In local development the app pages themselves explain why they are closed, including when a
  // the account email is being checked, so this redirect stays off there.
  const isAppRoute = pathname === "/app" || pathname.startsWith("/app/");
  if (process.env.NODE_ENV !== "development" && isAppRoute && !SESSION_COOKIES.some((name) => request.cookies.has(name))) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  const response = NextResponse.next();
  // Development needs eval for React Refresh, so the policy applies to production servers only.
  if (process.env.NODE_ENV === "production") response.headers.set("Content-Security-Policy", contentSecurityPolicy());
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
