import type { Metadata } from "next";
import { Fraunces, DM_Sans } from "next/font/google";
import { cn } from "@/lib/utils";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Trellis — Grow Your AI Team",
  description:
    "Build AI agent teams that collaborate. No code required.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn(fraunces.variable, dmSans.variable, "font-sans")}>
      <body>{children}</body>
    </html>
  );
}
