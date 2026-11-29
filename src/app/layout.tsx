import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Synapse — Personal Automation & MemRooms Agent",
  description:
    "Synapse automation agent with Gmail OAuth ingestion, MemRooms semantic distillation, and multi-room context retrieval.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <body
        className="antialiased selection:bg-[#E6DCC8] selection:text-ink"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
