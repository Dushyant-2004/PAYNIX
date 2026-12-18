import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "PAYNIX — Money moves. Privacy stays.",
    template: "%s | PAYNIX",
  },
  description:
    "A considered approach to digital finance. Private payments and payroll records are on our roadmap; wallet verification runs on BNB Smart Chain Testnet while on-chain transfers and FHE are not active yet.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Required so Next.js can attach the per-request CSP nonce to its scripts.
  await connection();
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
