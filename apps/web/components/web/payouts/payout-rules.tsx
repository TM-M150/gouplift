import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { COMPACT_CARD, formatKes } from "@/components/web/payouts/format";
import { cn } from "@/lib/utils";
import { tierPayoutLimitKes, type KycTier } from "@gouplift/shared/kyc";
import { PAYOUT_ACCOUNT_CHANGE_HOLD_MS } from "@gouplift/shared/payout-accounts";

// Read from the same constants the payout code uses, so these words can't
// drift from what actually happens.
const HOLD_HOURS = Math.round(PAYOUT_ACCOUNT_CHANGE_HOLD_MS / (60 * 60 * 1000));

const LEVELS: Array<{ tier: KycTier; label: string; rule: string }> = [
  { tier: 0, label: "Not verified", rule: "Nothing can be paid out." },
  {
    tier: 1,
    label: "Level 1",
    rule: `Up to ${formatKes(tierPayoutLimitKes(1))} in total.`,
  },
  {
    tier: 2,
    label: "Level 2",
    rule: `Up to ${formatKes(tierPayoutLimitKes(2))} in total.`,
  },
  {
    tier: 3,
    label: "Above Level 2",
    rule: "Reviewed individually by our compliance team.",
  },
];

function Lead({ children }: { children: React.ReactNode }) {
  return <strong className="font-medium text-foreground">{children}</strong>;
}

function HowAccountsAreChecked() {
  return (
    <Card className={COMPACT_CARD}>
      <CardHeader>
        <CardTitle className="text-xl">How accounts are checked</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <li>
            <Lead>Level 1.</Lead> Payouts go to the mobile number you confirmed
            when you verified. It is ready straight away, and it is the only
            account you can use until you reach Level 2.
          </li>
          <li>
            <Lead>Level 2.</Lead> You can add another M-Pesa number or a bank
            account, with proof that it is yours (or the beneficiary&apos;s).
            Our team reviews it before it can be used.
          </li>
          <li>
            <Lead>Organizations.</Lead> An organization can add accounts once it
            has been verified.
          </li>
          <li>
            <Lead>Changing an account.</Lead> If you change your payout account,
            payouts pause for {HOLD_HOURS} hours after the change, so the real
            owner has time to notice and tell us.
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}

function LimitsByLevel({ tier }: { tier: KycTier | null }) {
  return (
    <Card className={COMPACT_CARD}>
      <CardHeader>
        <CardTitle className="text-xl">Limits by verification level</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2">
          {LEVELS.map((level) => {
            const current = level.tier === tier;
            return (
              <li
                key={level.tier}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4",
                  current && "border-primary/40 bg-primary/5",
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="font-medium">{level.label}</span>
                  {current && <Badge>Your level</Badge>}
                </span>
                <span className="text-muted-foreground">{level.rule}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">
          See{" "}
          <Link
            href="/trust"
            className="text-foreground underline underline-offset-4"
          >
            Trust &amp; Verification
          </Link>{" "}
          for what each level needs.
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * How payout accounts are checked, and how much each verification level can
 * be paid. `tier` marks the reader's own level; null (not signed in) marks
 * none.
 */
export function PayoutRules({ tier }: { tier: KycTier | null }) {
  return (
    <section id="checks" className="scroll-mt-24 space-y-4">
      <h2 className="text-xl font-semibold">Checks and limits</h2>
      <HowAccountsAreChecked />
      <LimitsByLevel tier={tier} />
    </section>
  );
}
