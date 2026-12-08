import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { cn } from "@/lib/utils";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_PEOPLE,
  SITE_TITLE,
  SITE_URL,
} from "@/lib/site";
import { ConvexClientProvider } from "@/components/providers/convex-provider";
import { Toaster } from "@/components/ui/sonner";
import { AuthNoticeToast } from "@/components/web/auth-notice-toast";
import { PhoneGate } from "@/components/web/phone-gate";
import { TooltipProvider } from "@/components/ui/tooltip";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // Pages inherit these: only openGraph and twitter are replaced by a page's own.
  authors: [{ name: SITE_PEOPLE.idea }, { name: SITE_PEOPLE.builder }],
  creator: SITE_PEOPLE.builder,
  // Pages that define their own openGraph/twitter replace these wholesale,
  // so the defaults carry no per-page url.
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_KE",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-GB"
      className={cn(
        "h-full",
        "antialiased",
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        inter.variable,
      )}
    >
      <body className="min-h-full flex flex-col">
        <ConvexClientProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position="bottom-right" richColors />
          <AuthNoticeToast />
          <PhoneGate />
          <Analytics />
          <SpeedInsights />
        </ConvexClientProvider>
      </body>
    </html>
  );
}
