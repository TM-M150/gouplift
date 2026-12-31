import { SETTINGS_PATH } from "@gouplift/shared/sign-in-methods";
import { SITE_URL } from "@gouplift/shared/site";
import {
  escapeHtml,
  firstName,
  formatReceiptDate,
  kes,
  oneLine,
  type BuiltEmail,
} from "./receiptEmail";

// The emails that tell someone how a review or a payout turned out. Pure, like
// the receipt: they take what happened and return the subject, the HTML and the
// plain text, so they can be tested and looked at without sending anything.
//
// What they leave out is on purpose. A reason a reviewer wrote for turning
// something down, and anything the staff keep to themselves (why a transfer
// failed), stay on the site, where the person has to be signed in to read them.
// An email can be forwarded, read over a shoulder or sent to an address that
// isn't theirs, and a rejection reason can mention what is wrong with someone's
// ID or account. The email says what happened and where to read the rest.
//
// Everything that came from a person (a name, a title) is escaped before it
// goes into the HTML, and kept to one line in the subject.

export type NotificationEmailData =
  | {
      kind: "KYC_APPROVED" | "KYC_REJECTED";
      recipientName: string | null;
      tier: 1 | 2;
    }
  | {
      kind: "ORGANIZATION_VERIFIED" | "ORGANIZATION_REJECTED";
      recipientName: string | null;
      organizationName: string;
      organizationSlug: string;
    }
  | {
      kind: "PAYOUT_ACCOUNT_VERIFIED" | "PAYOUT_ACCOUNT_REJECTED";
      recipientName: string | null;
      // See describePayoutAccount.
      account: string;
    }
  | {
      kind: "PAYOUT_APPROVED" | "PAYOUT_REJECTED" | "PAYOUT_FAILED";
      recipientName: string | null;
      fundraiserTitle: string;
      amount: number;
      account: string;
    }
  | {
      kind: "DONATION_RECEIVED";
      recipientName: string | null;
      fundraiserId: string;
      fundraiserTitle: string;
      amount: number;
      // Null when the donor chose to give anonymously, or gave no name.
      donorName: string | null;
      isMonthly: boolean;
      // Only for a fundraiser counted in shillings, so the two can't be mixed.
      progress: { raised: number; goal: number } | null;
      receivedAt: number;
    }
  | {
      kind: "PAYOUT_PAID";
      recipientName: string | null;
      fundraiserTitle: string;
      amount: number;
      account: string;
      transferFee: number;
      reference: string | null;
      paidAt: number;
    };

export type NotificationKind = NotificationEmailData["kind"];

const BRAND_DARK = "#072b19";
const BRAND_GREEN = "#09cc60";
const TEXT = "#1c1917";
const MUTED = "#79716b";
const BORDER = "#e7e5e4";

/**
 * Where an account is, in a few words and without the whole number: "M-Pesa
 * number ending 678", "Equity Bank account ending 6789". The full number is
 * the person's own, but an email is a worse place for it than the site is.
 */
export function describePayoutAccount(account: {
  method: "MPESA" | "BANK";
  mpesaNumber?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
}): string {
  if (account.method === "MPESA") {
    const digits = (account.mpesaNumber ?? "").replace(/\D/g, "");
    return digits.length >= 3
      ? `M-Pesa number ending ${digits.slice(-3)}`
      : "your M-Pesa number";
  }
  const digits = (account.bankAccountNumber ?? "").replace(/\D/g, "");
  const bank = oneLine(account.bankName ?? "", 60) || "bank";
  return digits.length >= 4
    ? `${bank} account ending ${digits.slice(-4)}`
    : `your ${bank} account`;
}

type Row = readonly [label: string, value: string];

interface Content {
  subject: string;
  // The short line mail apps show beside the subject.
  preview: string;
  paragraphs: string[];
  rows?: Row[];
  button: { label: string; path: string };
  // For emails that can be turned off: where to do it.
  note?: { text: string; label: string; path: string };
}

function contentFor(data: NotificationEmailData): Content {
  switch (data.kind) {
    case "KYC_APPROVED":
      return {
        subject: `Your Level ${data.tier} verification is approved`,
        preview: `Your Level ${data.tier} verification on GoUplift has been approved.`,
        paragraphs: [
          `Your Level ${data.tier} verification on GoUplift has been approved.`,
          "Your verification page shows your level and what you can do next.",
        ],
        button: { label: "View my verification", path: "/verification" },
      };
    case "KYC_REJECTED":
      return {
        subject: `We couldn't approve your Level ${data.tier} verification`,
        preview: "Sign in to see what to fix. You can apply again.",
        paragraphs: [
          `We couldn't approve your Level ${data.tier} verification yet.`,
          "Sign in to see what to fix. You can send your details again once you have.",
        ],
        button: { label: "See what to fix", path: "/verification" },
      };
    case "ORGANIZATION_VERIFIED": {
      const name = oneLine(data.organizationName, 80);
      return {
        subject: `${oneLine(name, 60)} is verified on GoUplift`,
        preview: `${name} has been verified.`,
        paragraphs: [
          `${name} has been verified.`,
          "Its public page now shows that it is verified.",
        ],
        button: {
          label: "Open your organization",
          path: `/organizations/${encodeURIComponent(data.organizationSlug)}/dashboard`,
        },
      };
    }
    case "ORGANIZATION_REJECTED": {
      const name = oneLine(data.organizationName, 80);
      return {
        subject: `We couldn't verify ${oneLine(name, 60)}`,
        preview: "Sign in to see what needs to change.",
        paragraphs: [
          `We couldn't verify ${name} yet.`,
          "Sign in to see what needs to change.",
        ],
        button: {
          label: "See what to change",
          path: `/organizations/${encodeURIComponent(data.organizationSlug)}/dashboard`,
        },
      };
    }
    case "PAYOUT_ACCOUNT_VERIFIED":
      return {
        subject: "Your payout account is verified",
        preview: `The account ${data.account} is verified.`,
        paragraphs: [
          `Your payout account (${data.account}) is verified, so money can be sent to it.`,
        ],
        button: { label: "Go to payouts", path: "/payouts#accounts" },
      };
    case "PAYOUT_ACCOUNT_REJECTED":
      return {
        subject: "We couldn't verify your payout account",
        preview: "Sign in to see what to fix.",
        paragraphs: [
          `We couldn't verify your payout account (${data.account}).`,
          "Sign in to see what to fix. You can add the account again, or add a different one.",
        ],
        button: { label: "See what to fix", path: "/payouts#accounts" },
      };
    case "PAYOUT_APPROVED": {
      const title = oneLine(data.fundraiserTitle, 100);
      return {
        subject: `Your ${kes(data.amount)} withdrawal is approved`,
        preview: `We'll send ${kes(data.amount)} to ${data.account} next.`,
        paragraphs: [
          `Your withdrawal of ${kes(data.amount)} from "${title}" is approved. We'll send it to ${data.account} next, and email you again when it has been sent.`,
          "Any transfer charge from the mobile network or bank comes off the amount.",
        ],
        rows: [
          ["Amount", kes(data.amount)],
          ["Going to", data.account],
        ],
        button: { label: "See my payouts", path: "/payouts" },
      };
    }
    case "PAYOUT_REJECTED": {
      const title = oneLine(data.fundraiserTitle, 100);
      return {
        subject: `Your ${kes(data.amount)} withdrawal wasn't approved`,
        preview: "The money is still in your fundraiser's balance.",
        paragraphs: [
          `We couldn't approve your withdrawal of ${kes(data.amount)} from "${title}".`,
          "The money is still in your fundraiser's balance. Sign in to see why, and what to do next.",
        ],
        button: { label: "See why", path: "/payouts" },
      };
    }
    case "DONATION_RECEIVED": {
      const title = oneLine(data.fundraiserTitle, 100);
      const donor = data.donorName ? oneLine(data.donorName, 60) : "";
      const who = donor || "Someone";
      return {
        subject: `${kes(data.amount)} donated to ${oneLine(title, 60)}`,
        preview: donor
          ? `${donor} gave ${kes(data.amount)}.`
          : `Someone gave ${kes(data.amount)}.`,
        paragraphs: [
          `${who} donated ${kes(data.amount)} to "${title}".${
            data.isMonthly
              ? " It is a monthly donation, so it will come again."
              : ""
          }`,
          ...(donor
            ? []
            : ["They chose not to show their name, so we haven't either."]),
        ],
        rows: [
          ["Donation", kes(data.amount)],
          ...(data.progress
            ? ([
                [
                  "Raised so far",
                  `${kes(data.progress.raised)} of ${kes(data.progress.goal)}`,
                ],
              ] as Row[])
            : []),
          ["Date", formatReceiptDate(data.receivedAt)],
        ],
        button: {
          label: "See your fundraiser",
          path: `/fundraiser/${encodeURIComponent(data.fundraiserId)}`,
        },
        note: {
          text: "You get this each time someone donates.",
          label: "Turn these emails off",
          path: SETTINGS_PATH,
        },
      };
    }
    case "PAYOUT_PAID": {
      const title = oneLine(data.fundraiserTitle, 100);
      const rows: Row[] = [
        ["Withdrawn", kes(data.amount)],
        ...(data.transferFee > 0
          ? ([
              ["Transfer charge", kes(data.transferFee)],
              ["You receive", kes(data.amount - data.transferFee)],
            ] as Row[])
          : []),
        ["Sent to", data.account],
        ["Date", formatReceiptDate(data.paidAt)],
        ...(data.reference ? ([["Reference", data.reference]] as Row[]) : []),
      ];
      return {
        subject: `Your ${kes(data.amount)} withdrawal has been sent`,
        preview: `We've sent your withdrawal to ${data.account}.`,
        paragraphs: [
          `We've sent your withdrawal of ${kes(data.amount)} from "${title}" to ${data.account}.`,
          data.transferFee > 0
            ? "The transfer charge from the mobile network or bank comes off the amount, so you receive a little less."
            : "It should reach you within a few minutes.",
        ],
        rows,
        button: { label: "See my payouts", path: "/payouts" },
      };
    }
    case "PAYOUT_FAILED": {
      const title = oneLine(data.fundraiserTitle, 100);
      return {
        subject: "Your withdrawal couldn't be sent",
        preview: "The money is back in your fundraiser's balance.",
        paragraphs: [
          `We tried to send your withdrawal of ${kes(data.amount)} from "${title}" to ${data.account}, but the transfer didn't go through.`,
          "Nothing was taken. The money is back in your fundraiser's balance, and you can ask for the withdrawal again. If it fails again, get in touch with us.",
        ],
        button: { label: "Ask again", path: "/payouts" },
      };
    }
  }
}

const REASON =
  "You are getting this because it is about your GoUplift account or fundraiser.";

export function buildNotificationEmail(
  data: NotificationEmailData,
  siteUrl: string = SITE_URL,
): BuiltEmail {
  const base = siteUrl.replace(/\/+$/, "");
  const content = contentFor(data);
  const name = firstName(data.recipientName);
  const hello = name ? `Hello ${name},` : "Hello,";
  const buttonUrl = `${base}${content.button.path}`;
  const helpUrl = `${base}/help`;

  const text = [
    hello,
    "",
    ...content.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...(content.rows
      ? [...content.rows.map(([label, value]) => `${label}: ${value}`), ""]
      : []),
    `${content.button.label}: ${buttonUrl}`,
    "",
    REASON,
    ...(content.note
      ? [
          content.note.text,
          `${content.note.label}: ${base}${content.note.path}`,
        ]
      : []),
    `Questions? ${helpUrl}`,
    "",
    "GoUplift",
  ].join("\n");

  const paragraphsHtml = content.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:22px;color:${TEXT};">${escapeHtml(paragraph)}</p>`,
    )
    .join("\n                ");

  const rowsHtml = content.rows
    ? `<tr>
              <td style="padding:6px 28px 8px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${BORDER};">
                  ${content.rows
                    .map(
                      ([label, value]) => `<tr>
                    <td style="padding:10px 0;border-bottom:1px solid ${BORDER};font-size:14px;line-height:20px;color:${MUTED};">${escapeHtml(label)}</td>
                    <td align="right" style="padding:10px 0;border-bottom:1px solid ${BORDER};font-size:14px;line-height:20px;color:${TEXT};font-weight:bold;">${escapeHtml(value)}</td>
                  </tr>`,
                    )
                    .join("\n                  ")}
                </table>
              </td>
            </tr>`
    : "";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(content.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f5f5f4;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preview)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:${TEXT};">
            <tr>
              <td style="background:${BRAND_DARK};padding:20px 28px;font-size:22px;line-height:28px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;">GO<span style="color:${BRAND_GREEN};">UPLIFT</span></td>
            </tr>
            <tr>
              <td style="padding:28px 28px 8px 28px;">
                <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:${MUTED};">${escapeHtml(hello)}</p>
                ${paragraphsHtml}
              </td>
            </tr>
            ${rowsHtml}
            <tr>
              <td style="padding:12px 28px 8px 28px;">
                <a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:${BRAND_DARK};color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:bold;padding:12px 20px;border-radius:8px;">${escapeHtml(content.button.label)}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px 24px 28px;">
                <div style="border-top:1px solid ${BORDER};padding-top:16px;font-size:12px;line-height:18px;color:${MUTED};">
                  ${escapeHtml(REASON)}<br />
                  ${
                    content.note
                      ? `${escapeHtml(content.note.text)} <a href="${escapeHtml(`${base}${content.note.path}`)}" style="color:${MUTED};">${escapeHtml(content.note.label)}</a><br />`
                      : ""
                  }
                  <a href="${escapeHtml(helpUrl)}" style="color:${MUTED};">Help</a>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: content.subject, html, text };
}
