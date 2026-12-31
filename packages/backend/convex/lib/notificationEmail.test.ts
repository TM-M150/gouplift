import { describe, expect, it } from "vitest";
import {
  buildNotificationEmail,
  describePayoutAccount,
  type NotificationEmailData,
  type NotificationKind,
} from "./notificationEmail";

const SITE = "https://gouplift.example";
const NAME = "Wanjiru Kamau";

const build = (data: NotificationEmailData) =>
  buildNotificationEmail(data, SITE);

// One of each kind, so a test can run over all of them.
const ALL: {
  [K in NotificationKind]: NotificationEmailData & { kind: K };
} = {
  KYC_APPROVED: { kind: "KYC_APPROVED", recipientName: NAME, tier: 1 },
  KYC_REJECTED: { kind: "KYC_REJECTED", recipientName: NAME, tier: 2 },
  ORGANIZATION_VERIFIED: {
    kind: "ORGANIZATION_VERIFIED",
    recipientName: NAME,
    organizationName: "Kajiado Youth Trust",
    organizationSlug: "kajiado-youth-trust",
  },
  ORGANIZATION_REJECTED: {
    kind: "ORGANIZATION_REJECTED",
    recipientName: NAME,
    organizationName: "Kajiado Youth Trust",
    organizationSlug: "kajiado-youth-trust",
  },
  PAYOUT_ACCOUNT_VERIFIED: {
    kind: "PAYOUT_ACCOUNT_VERIFIED",
    recipientName: NAME,
    account: "M-Pesa number ending 678",
  },
  PAYOUT_ACCOUNT_REJECTED: {
    kind: "PAYOUT_ACCOUNT_REJECTED",
    recipientName: NAME,
    account: "M-Pesa number ending 678",
  },
  PAYOUT_APPROVED: {
    kind: "PAYOUT_APPROVED",
    recipientName: NAME,
    fundraiserTitle: "Water for Kajiado",
    amount: 4000,
    account: "M-Pesa number ending 678",
  },
  PAYOUT_REJECTED: {
    kind: "PAYOUT_REJECTED",
    recipientName: NAME,
    fundraiserTitle: "Water for Kajiado",
    amount: 4000,
    account: "M-Pesa number ending 678",
  },
  DONATION_RECEIVED: {
    kind: "DONATION_RECEIVED",
    recipientName: NAME,
    fundraiserId: "jd7abc123",
    fundraiserTitle: "Water for Kajiado",
    amount: 1500,
    donorName: "Grace Njeri",
    isMonthly: false,
    progress: { raised: 21500, goal: 100000 },
    receivedAt: Date.UTC(2026, 10, 12, 9, 30),
  },
  PAYOUT_PAID: {
    kind: "PAYOUT_PAID",
    recipientName: NAME,
    fundraiserTitle: "Water for Kajiado",
    amount: 4000,
    account: "M-Pesa number ending 678",
    transferFee: 33,
    reference: "SLK1A2B3C4",
    paidAt: Date.UTC(2026, 10, 12, 9, 30),
  },
  PAYOUT_FAILED: {
    kind: "PAYOUT_FAILED",
    recipientName: NAME,
    fundraiserTitle: "Water for Kajiado",
    amount: 4000,
    account: "M-Pesa number ending 678",
  },
};

describe("every kind", () => {
  for (const [kind, data] of Object.entries(ALL)) {
    describe(kind, () => {
      const email = build(data);

      it("has a one-line subject, and says it in the HTML and the text", () => {
        expect(email.subject).not.toMatch(/\n/);
        expect(email.subject.length).toBeGreaterThan(10);
        expect(email.html).toContain(
          `<title>${email.subject.replace(/'/g, "&#39;")}</title>`,
        );
      });

      it("greets the person by first name", () => {
        expect(email.text.startsWith("Hello Wanjiru,")).toBe(true);
        expect(email.html).toContain("Hello Wanjiru,");
      });

      it("links to a page on the site, and to help", () => {
        const links = email.text.match(/https:\/\/\S+/g) ?? [];
        expect(links.length).toBeGreaterThanOrEqual(2);
        for (const link of links) expect(link.startsWith(SITE)).toBe(true);
        expect(email.text).toContain(`${SITE}/help`);
      });

      it("says why they are getting it, and has no unsubscribe", () => {
        expect(email.text).toContain("You are getting this because");
        expect(email.html.toLowerCase()).not.toContain("unsubscribe");
        expect(email.text.toLowerCase()).not.toContain("unsubscribe");
      });
    });
  }

  it("says Hello when it has no name", () => {
    for (const data of Object.values(ALL)) {
      const email = build({ ...data, recipientName: null });
      expect(email.text.startsWith("Hello,\n")).toBe(true);
    }
  });

  it("never mentions a reason, because reasons stay on the site", () => {
    for (const data of Object.values(ALL)) {
      const email = build(data);
      expect(`${email.subject}\n${email.text}`).not.toMatch(
        /reason:|because the|blurry|doesn't match/i,
      );
    }
  });
});

describe("verification", () => {
  it("says which level was approved", () => {
    const email = build({ ...ALL.KYC_APPROVED, kind: "KYC_APPROVED", tier: 2 });
    expect(email.subject).toBe("Your Level 2 verification is approved");
    expect(email.text).toContain(`${SITE}/verification`);
  });

  it("tells a rejected applicant to sign in rather than giving the reason", () => {
    const email = build(ALL.KYC_REJECTED);
    expect(email.subject).toBe("We couldn't approve your Level 2 verification");
    expect(email.text).toContain("Sign in to see what to fix");
    expect(email.text).toContain(`${SITE}/verification`);
  });
});

describe("organizations", () => {
  it("names the organization and links to its dashboard", () => {
    const verified = build(ALL.ORGANIZATION_VERIFIED);
    expect(verified.subject).toBe(
      "Kajiado Youth Trust is verified on GoUplift",
    );
    expect(verified.text).toContain(
      `${SITE}/organizations/kajiado-youth-trust/dashboard`,
    );

    const rejected = build(ALL.ORGANIZATION_REJECTED);
    expect(rejected.subject).toBe("We couldn't verify Kajiado Youth Trust");
    expect(rejected.text).toContain(
      `${SITE}/organizations/kajiado-youth-trust/dashboard`,
    );
  });

  it("escapes a name in the HTML and keeps the subject to one line", () => {
    const email = build({
      ...ALL.ORGANIZATION_VERIFIED,
      kind: "ORGANIZATION_VERIFIED",
      organizationName: 'Evil <script>alert("x")</script>\nSecond line',
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.subject).not.toMatch(/\n/);
  });

  it("cuts a very long name short in the subject", () => {
    const email = build({
      ...ALL.ORGANIZATION_VERIFIED,
      kind: "ORGANIZATION_VERIFIED",
      organizationName: "N".repeat(500),
    });
    expect(email.subject.length).toBeLessThan(100);
  });

  it("keeps a slug with odd characters safe in the link", () => {
    const email = build({
      ...ALL.ORGANIZATION_VERIFIED,
      kind: "ORGANIZATION_VERIFIED",
      organizationSlug: 'a"b/c?d',
    });
    expect(email.text).toContain("/organizations/a%22b%2Fc%3Fd/dashboard");
    expect(email.html).not.toContain('a"b');
  });
});

describe("payout accounts", () => {
  it("shows the account only as its last digits", () => {
    const verified = build(ALL.PAYOUT_ACCOUNT_VERIFIED);
    expect(verified.subject).toBe("Your payout account is verified");
    expect(verified.text).toContain("M-Pesa number ending 678");
    expect(verified.text).toContain(`${SITE}/payouts#accounts`);

    const rejected = build(ALL.PAYOUT_ACCOUNT_REJECTED);
    expect(rejected.subject).toBe("We couldn't verify your payout account");
  });
});

describe("describePayoutAccount", () => {
  it("gives the last three digits of an M-Pesa number and nothing before them", () => {
    const text = describePayoutAccount({
      method: "MPESA",
      mpesaNumber: "+254712345678",
    });
    expect(text).toBe("M-Pesa number ending 678");
    expect(text).not.toContain("254");
    expect(text).not.toContain("12345");
  });

  it("gives the bank and the last four digits of a bank account", () => {
    const text = describePayoutAccount({
      method: "BANK",
      bankName: "Equity Bank",
      bankAccountNumber: "0123 456 789",
    });
    expect(text).toBe("Equity Bank account ending 6789");
    expect(text).not.toContain("0123");
  });

  it("doesn't invent digits when there are too few", () => {
    expect(describePayoutAccount({ method: "MPESA", mpesaNumber: "07" })).toBe(
      "your M-Pesa number",
    );
    expect(describePayoutAccount({ method: "MPESA" })).toBe(
      "your M-Pesa number",
    );
    expect(
      describePayoutAccount({
        method: "BANK",
        bankName: "Equity Bank",
        bankAccountNumber: "12",
      }),
    ).toBe("your Equity Bank account");
    expect(describePayoutAccount({ method: "BANK" })).toBe("your bank account");
  });
});

describe("payouts", () => {
  it("says an approved withdrawal is on its way", () => {
    const email = build(ALL.PAYOUT_APPROVED);
    expect(email.subject).toBe("Your KES 4,000 withdrawal is approved");
    expect(email.text).toContain('"Water for Kajiado"');
    expect(email.text).toContain("Amount: KES 4,000");
    expect(email.text).toContain("Going to: M-Pesa number ending 678");
    expect(email.text).toContain(`${SITE}/payouts`);
  });

  it("says a rejected withdrawal left the money where it was", () => {
    const email = build(ALL.PAYOUT_REJECTED);
    expect(email.subject).toBe("Your KES 4,000 withdrawal wasn't approved");
    expect(email.text).toContain("still in your fundraiser's balance");
  });

  it("shows what reached them after the transfer charge", () => {
    const email = build(ALL.PAYOUT_PAID);
    expect(email.subject).toBe("Your KES 4,000 withdrawal has been sent");
    expect(email.text).toContain("Withdrawn: KES 4,000");
    expect(email.text).toContain("Transfer charge: KES 33");
    expect(email.text).toContain("You receive: KES 3,967");
    expect(email.text).toContain("Sent to: M-Pesa number ending 678");
    expect(email.text).toContain("Reference: SLK1A2B3C4");
    expect(email.text).toContain("12 Nov 2026");
  });

  it("leaves out the charge rows when there was no charge", () => {
    const email = build({
      ...ALL.PAYOUT_PAID,
      kind: "PAYOUT_PAID",
      transferFee: 0,
      reference: null,
    });
    expect(email.text).not.toContain("Transfer charge");
    expect(email.text).not.toContain("You receive");
    expect(email.text).not.toContain("Reference:");
    expect(email.text).toContain("Withdrawn: KES 4,000");
  });

  it("says a failed transfer put the money back, without the staff's reason", () => {
    const email = build(ALL.PAYOUT_FAILED);
    expect(email.subject).toBe("Your withdrawal couldn't be sent");
    expect(email.text).toContain("money is back in your fundraiser's balance");
    expect(email.text).toContain("ask for the withdrawal again");
  });

  it("escapes a fundraiser title and keeps it on one line", () => {
    const email = build({
      ...ALL.PAYOUT_PAID,
      kind: "PAYOUT_PAID",
      fundraiserTitle: '<img src=x onerror="steal()">\nline two',
    });
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img");
    expect(email.text).not.toContain("\nline two");
  });
});

describe("a donation", () => {
  const donation = ALL.DONATION_RECEIVED;

  it("says who gave what, and how far the fundraiser has come", () => {
    const email = build(donation);
    expect(email.subject).toBe("KES 1,500 donated to Water for Kajiado");
    expect(email.text).toContain(
      'Grace Njeri donated KES 1,500 to "Water for Kajiado".',
    );
    expect(email.text).toContain("Donation: KES 1,500");
    expect(email.text).toContain("Raised so far: KES 21,500 of KES 100,000");
    expect(email.text).toContain("Date: 12 Nov 2026");
    expect(email.text).toContain(`${SITE}/fundraiser/jd7abc123`);
    // A named donor needs no explanation.
    expect(email.text).not.toContain("chose not to show");
  });

  it("doesn't name an anonymous donor, and says why", () => {
    const email = build({
      ...donation,
      kind: "DONATION_RECEIVED",
      donorName: null,
    });
    expect(email.text).toContain(
      'Someone donated KES 1,500 to "Water for Kajiado".',
    );
    expect(email.text).toContain("chose not to show their name");
    expect(email.text).not.toContain("Grace");
  });

  it("says when it is a monthly donation", () => {
    const email = build({
      ...donation,
      kind: "DONATION_RECEIVED",
      isMonthly: true,
    });
    expect(email.text).toContain("monthly donation");
    expect(build(donation).text).not.toContain("monthly");
  });

  it("leaves out the total when it can't be shown in shillings", () => {
    const email = build({
      ...donation,
      kind: "DONATION_RECEIVED",
      progress: null,
    });
    expect(email.text).not.toContain("Raised so far");
    expect(email.text).toContain("Donation: KES 1,500");
  });

  it("is the only email that says how to turn it off, and where", () => {
    const email = build(donation);
    expect(email.text).toContain(
      `Turn these emails off: ${SITE}/profile?tab=settings`,
    );
    expect(email.html).toContain(`href="${SITE}/profile?tab=settings"`);
    for (const [kind, data] of Object.entries(ALL)) {
      if (kind === "DONATION_RECEIVED") continue;
      expect(build(data).text).not.toContain("Turn these emails off");
    }
  });

  it("escapes a donor's name and keeps it on one line", () => {
    const email = build({
      ...donation,
      kind: "DONATION_RECEIVED",
      donorName: '<img src=x onerror="steal()">\nSecond line',
    });
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img");
    expect(email.text).not.toContain("\nSecond line");
    expect(email.subject).not.toMatch(/\n/);
  });
});

describe("what a person typed", () => {
  it("is escaped in the rows of a payout email as well as the text", () => {
    const email = build({
      ...ALL.PAYOUT_PAID,
      kind: "PAYOUT_PAID",
      account: "<b>Bank</b> account ending 6789",
      reference: '"><i>ref</i>',
    });
    expect(email.html).not.toContain("<b>Bank");
    expect(email.html).not.toContain("<i>ref");
    expect(email.html).toContain("&lt;b&gt;Bank&lt;/b&gt;");
  });
});

describe("the site address", () => {
  it("ignores trailing slashes", () => {
    const email = buildNotificationEmail(ALL.KYC_APPROVED, `${SITE}//`);
    expect(email.text).toContain(`${SITE}/verification`);
    expect(email.text).not.toContain(`${SITE}//`);
  });
});
