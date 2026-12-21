import type { Metadata } from "next";
import Link from "next/link";
import {
  InfoCta,
  InfoPage,
  InfoSection,
  InfoSteps,
} from "@/components/web/info/info-page";
import {
  MAX_OPEN_PAYOUT_ACCOUNTS,
  PAYOUT_METHOD_LABELS,
} from "@gouplift/shared/payout-accounts";
import {
  MIN_PAYOUT_KES,
  PAYPAL_SETTLEMENT_DELAY_DAYS,
} from "@gouplift/shared/payouts";
import { SHARE_IMAGE, SITE_URL } from "@gouplift/shared/site";

const TITLE = "Payout Accounts | GoUplift";
const DESCRIPTION =
  "How GoUplift fundraisers are paid: how a withdrawal works and the M-Pesa and bank accounts you can add.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/withdrawals` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/withdrawals`,
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE],
  },
};

const kes = (amount: number) => `KES ${amount.toLocaleString("en-KE")}`;

export default function WithdrawalsPage() {
  return (
    <InfoPage
      title="Payout accounts"
      path="/withdrawals"
      lead="Before you can be paid, you tell us where the money should go and we check that the account is the right one."
    >
      <InfoSection title="How a withdrawal works">
        <InfoSteps>
          <li>
            Open your <Link href="/payouts#withdraw">payouts page</Link> and
            choose how much to withdraw, from {kes(MIN_PAYOUT_KES)} up to what
            is ready.
          </li>
          <li>
            We review the request. Until then the amount is set aside for you,
            and you can cancel the request.
          </li>
          <li>
            Once it is approved we send the money to your payout account. You
            will see the M-Pesa code or bank reference, and exactly what reached
            you.
          </li>
        </InfoSteps>
        <p>
          {`Donations paid by M-Pesa, Airtel Money, SasaPay or card are ready to withdraw straight away. Donations paid through PayPal become ready ${PAYPAL_SETTLEMENT_DELAY_DAYS} days after they arrive.`}
        </p>
        <p>
          You can have one withdrawal in progress at a time. Any transfer charge
          from the mobile network or bank comes off the amount you withdraw.
        </p>
      </InfoSection>

      <InfoSection title="Where you can be paid">
        <ul>
          <li>{PAYOUT_METHOD_LABELS.MPESA}</li>
          <li>{PAYOUT_METHOD_LABELS.BANK}</li>
        </ul>
        <p>
          The account should be in your name, or your organization&apos;s. It
          can also belong to someone else, like a hospital or a school, if you
          tell us why. You can have up to {MAX_OPEN_PAYOUT_ACCOUNTS} accounts at
          a time.
        </p>
      </InfoSection>

      <InfoSection title="Checks and limits">
        <p>
          How accounts are checked, and how much each verification level can be
          paid, are on your <Link href="/payouts#checks">payouts page</Link>.
        </p>
      </InfoSection>

      <InfoCta />
    </InfoPage>
  );
}
