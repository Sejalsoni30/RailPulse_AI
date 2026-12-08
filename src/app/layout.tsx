import { AppShell } from "@/components/AppShell";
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
  title: "RailPulse AI — Metro Crowd Intelligence",
  description:
    "Real-time Delhi Metro crowd intelligence, 15-45 min congestion forecasting, multi-agent control room, and passenger smart routing.",
};

const THEME_INIT_SCRIPT = `(function(){try{var m=localStorage.getItem('railpulse-theme-mode');var c=localStorage.getItem('railpulse-control-room')==='true';var p=window.location.pathname==='/passenger';var dark=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)||(!m&&!p);document.documentElement.classList.toggle('dark',dark);document.documentElement.setAttribute('data-control-room',c?'true':'false');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-bg-base text-text-primary">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
