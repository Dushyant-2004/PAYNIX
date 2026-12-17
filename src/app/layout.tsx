import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "PAYNIX — Money moves. Privacy stays.",
    template: "%s | PAYNIX",
  },
  description:
    "A considered approach to digital finance. Private payments and payroll are on our roadmap; no FHE or blockchain transfers are active yet.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
