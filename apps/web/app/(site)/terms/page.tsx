import type { Metadata } from "next";
import { LEGAL_UPDATED } from "@gouplift/shared/legal";
import { LegalDocument } from "@/components/web/info/legal-document";

export const metadata: Metadata = {
  title: "Terms of Use | GoUplift",
  description:
    "Read the Terms of Use governing access to and use of the GoUplift fundraising platform and related services.",
  keywords: [
    "GoUplift",
    "Terms of Use",
    "Terms of Service",
    "fundraising platform",
    "mobile money",
    "Kenya",
    "arbitration",
  ],
  authors: [{ name: "Darius Densel" }],
  creator: "Tommy Maro",
  publisher: "GoUplift",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Terms of Use | GoUplift",
    description:
      "Official Terms of Use for the GoUplift fundraising platform. Learn about accounts, custody of funds, withdrawals, liability, and arbitration.",
    type: "website",
    url: "https://www.gouplift.africa/terms",
    siteName: "GoUplift",
  },
  twitter: {
    card: "summary",
    title: "Terms of Use | GoUplift",
    description: "Official Terms of Use for the GoUplift fundraising platform.",
  },
  alternates: {
    canonical: "https://www.gouplift.africa/terms",
  },
};

export default function TermsOfServicePage() {
  return (
    <LegalDocument
      file="terms.md"
      title="Terms of Use"
      updated={LEGAL_UPDATED}
    />
  );
}
