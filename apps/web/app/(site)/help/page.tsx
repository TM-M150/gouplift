import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { PLATFORM_FEE_RATE } from "@gouplift/shared/constants/platform-fee";
import {
  InfoCta,
  InfoPage,
  READING_STYLES,
} from "@/components/web/info/info-page";
import { cn } from "@/lib/utils";
import { PAYPAL_SETTLEMENT_DELAY_DAYS } from "@gouplift/shared/payouts";
import { SHARE_IMAGE, SITE_URL, SUPPORT_EMAIL } from "@gouplift/shared/site";

const TITLE = "Help Center | GoUplift";
const DESCRIPTION =
  "Answers to common questions about donating on GoUplift, starting a fundraiser, fees, verification and payouts.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/help` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/help`,
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE],
  },
};

const feePercent = Number((PLATFORM_FEE_RATE * 100).toFixed(2));

const faqs: Array<{ question: string; answer: React.ReactNode }> = [
  {
    question: "Do I need an account to donate?",
    answer: (
      <p>
        No. You can donate without signing in. You&apos;ll be asked for an email
        address so we can send your receipt.
      </p>
    ),
  },
  {
    question: "How can I pay?",
    answer: (
      <p>
        In Kenyan shillings through SasaPay, using M-Pesa, Airtel Money, a
        SasaPay wallet or a card. Or in US dollars through PayPal.
      </p>
    ),
  },
  {
    question: "Will I get a receipt?",
    answer: (
      <>
        <p>
          Yes. When your donation goes through, we email a receipt to the
          address you gave. It shows the amount, the date, how you paid and your
          payment reference. It usually arrives within a few minutes. If it
          doesn&apos;t, check your spam folder.
        </p>
        <p>
          If you donated without giving an email address, there is nothing to
          send a receipt to.
        </p>
      </>
    ),
  },
  {
    question: "Does GoUplift charge donors?",
    answer: (
      <p>
        GoUplift doesn&apos;t add anything to your donation. Its {feePercent}%
        platform fee comes out of the donation. Your mobile network or payment
        provider may apply its own charges. See{" "}
        <Link href="/pricing">Pricing &amp; Fees</Link>.
      </p>
    ),
  },
  {
    question: "What happens to the message I write when I donate?",
    answer: (
      <>
        <p>It isn&apos;t shown publicly.</p>
        <p>
          To say something on the fundraiser&apos;s page, leave a comment once
          your donation is complete. If you gave without an account, use the
          &ldquo;Leave a comment&rdquo; link in your receipt email.
        </p>
      </>
    ),
  },
  {
    question: "Can I leave a testimonial about GoUplift?",
    answer: (
      <>
        <p>
          Yes. If you have an account, open your profile, choose the Impact tab,
          and fill in &ldquo;Your testimonial&rdquo;: a star rating, a few
          words, and, if you like, a private suggestion for our team.
        </p>
        <p>
          Our team reads every testimonial before it can appear on the homepage,
          under your first name and the initial of your last name, and only for
          accounts with approved identity verification, such as people approved
          to receive payouts. Your suggestion is only ever read by our team. You
          can change or withdraw your testimonial any time; changing the rating
          or the words sends it back for review.
        </p>
      </>
    ),
  },
  {
    question: "What can I raise money for?",
    answer: (
      <p>
        Medical bills, education, emergencies, funerals, community harambees,
        business startups, sports, creative arts, animal welfare, the
        environment, disaster relief and nonprofit work. Anything unlawful is
        not allowed. See the categories on the{" "}
        <Link href="/fundraisers">fundraisers page</Link>.
      </p>
    ),
  },
  {
    question: "Can I start a fundraiser before I'm verified?",
    answer: (
      <p>
        Yes. You can raise funds while you wait, but nothing can be paid out to
        you until you are verified. See{" "}
        <Link href="/trust">Trust &amp; Verification</Link>.
      </p>
    ),
  },
  {
    question: "How do I get verified?",
    answer: (
      <p>
        Sign in and open the <Link href="/verification">verification page</Link>
        . It shows what each level needs and where your application stands.
      </p>
    ),
  },
  {
    question: "How do I tell you where to send the money?",
    answer: (
      <p>
        Add a payout account, an M-Pesa number or a bank account, from your{" "}
        <Link href="/payouts">payouts page</Link>. It also explains{" "}
        <Link href="/payouts#checks">how accounts are checked</Link>.
      </p>
    ),
  },
  {
    question: "How do I withdraw the money I have raised?",
    answer: (
      <p>
        Open your <Link href="/payouts">payouts page</Link>, find the fundraiser
        and ask to withdraw. We review each request, then send the money to your
        payout account. Any transfer charge comes off the amount. See{" "}
        <Link href="/withdrawals">how withdrawals work</Link>.
      </p>
    ),
  },
  {
    question: "Why can't I withdraw a donation yet?",
    answer: (
      <p>
        {`Donations paid by M-Pesa, Airtel Money, SasaPay or card are ready straight away. Donations paid through PayPal become ready ${PAYPAL_SETTLEMENT_DELAY_DAYS} days after they arrive. You also need to be verified and have a payout account. Your payouts page shows what is holding things up.`}
      </p>
    ),
  },
  {
    question: "Can an organization raise money?",
    answer: (
      <p>
        Yes. <Link href="/organizations/new">Create an organization</Link>,
        submit its verification documents and run fundraisers under its name.
      </p>
    ),
  },
];

export default function HelpPage() {
  return (
    <InfoPage
      title="Help center"
      path="/help"
      lead="Quick answers about donating, starting a fundraiser, fees, verification and payouts."
    >
      <div className="divide-y overflow-hidden rounded-2xl border">
        {faqs.map((item) => (
          <details
            key={item.question}
            className="group px-4 open:bg-mint/40 sm:px-5"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-medium text-foreground [&::-webkit-details-marker]:hidden">
              {item.question}
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-primary transition-transform group-open:rotate-180"
              />
            </summary>
            <div className={cn("-mt-1 space-y-3 pb-5", READING_STYLES)}>
              {item.answer}
            </div>
          </details>
        ))}
      </div>

      {SUPPORT_EMAIL && (
        <p className="text-foreground/80">
          Still stuck? Email{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="font-medium text-primary underline decoration-secondary decoration-2 underline-offset-4"
          >
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      )}

      <InfoCta />
    </InfoPage>
  );
}
