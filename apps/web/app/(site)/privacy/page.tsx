import type { Metadata } from "next";
import { LEGAL_UPDATED } from "@gouplift/shared/legal";
import { LegalDocument } from "@/components/web/info/legal-document";

export const metadata: Metadata = {
  title: "Privacy Policy | GoUplift",
  description:
    "Learn how GoUplift collects, uses, stores, and protects your personal data when using our fundraising platform and related services.",
  keywords: [
    "GoUplift",
    "Privacy Policy",
    "data protection",
    "personal data",
    "fundraising platform",
    "Kenya",
    "mobile money",
  ],
  authors: [{ name: "Darius Densel" }],
  creator: "Tommy Maro",
  publisher: "GoUplift",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Privacy Policy | GoUplift",
    description:
      "Official Privacy Policy for the GoUplift fundraising platform. Understand how we handle your personal information.",
    type: "website",
    url: "https://www.gouplift.africa/privacy",
    siteName: "GoUplift",
  },
  twitter: {
    card: "summary",
    title: "Privacy Policy | GoUplift",
    description:
      "Official Privacy Policy for the GoUplift fundraising platform.",
  },
  alternates: {
    canonical: "https://www.gouplift.africa/privacy",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument
      file="privacy.md"
      title="Privacy Policy"
      updated={LEGAL_UPDATED}
    />
  );
}
