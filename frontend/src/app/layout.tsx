import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Twiggy Genie — Order Food From Any AI Assistant, Over MCP",
  description:
    "AI-powered food ordering with deterministic dietary/allergen guardrails, remote Streamable HTTP MCP server, and cryptographically protected order confirmation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} w-full`}>
      <body className="font-sans w-full min-h-[100dvh] max-w-none overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
