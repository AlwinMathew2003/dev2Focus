import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Pomodoro — Focus timer",
  description:
    "A calm, focused Pomodoro timer with custom sessions, breaks, and gentle completion chimes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} min-h-full scroll-none antialiased`}
    >
      <body className="scroll-none flex min-h-dvh flex-col bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
