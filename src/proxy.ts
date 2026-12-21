import { NextResponse, type NextRequest } from "next/server";

// Nonce-based script CSP. style-src keeps 'unsafe-inline' because React inline style props
// (used by the wallet onboarding UI) cannot carry nonces. Styles are still restricted to self.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const rpcOrigins = [
    process.env.BSC_TESTNET_RPC_URL ||
      "https://bsc-testnet-rpc.publicnode.com",
    process.env.SEPOLIA_RPC_URL ||
      "https://ethereum-sepolia-rpc.publicnode.com",
  ].flatMap((value) => {
    if (!value) return [];
    try {
      return [new URL(value).origin];
    } catch {
      return [];
    }
  });
  const connectSources = [
    "'self'",
    ...(isDev ? ["ws:", "wss:"] : []),
    "https://relayer.testnet.zama.org",
    "https://*.s3.amazonaws.com",
    "https://s3.amazonaws.com",
    "https://*.s3.eu-west-3.amazonaws.com",
    "https://s3.eu-west-3.amazonaws.com",
    ...rpcOrigins,
  ];
  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
