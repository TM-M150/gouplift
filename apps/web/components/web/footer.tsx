import Link from "next/link";
import Logo from "../icons/logo";
import { NewsletterForm } from "./newsletter-form";
import { FooterStartLink } from "./footer-start-link";
import { SOCIAL_LINKS, SUPPORT_EMAIL } from "@gouplift/shared/site";

// Only links that go somewhere. A page that doesn't exist yet doesn't get a
// link: add it here once it does.
const footerLinks = [
  {
    name: "Fundraise",
    links: [
      { href: "/fundraisers", label: "Explore Causes" },
      { href: "/pricing", label: "Pricing & Fees" },
    ],
    // First, because it is the main thing people come to do.
    startLink: true,
  },
  {
    name: "Organizers",
    links: [
      { href: "/how-it-works", label: "How It Works" },
      { href: "/trust", label: "Trust & Verification" },
      { href: "/withdrawals", label: "Payout Accounts" },
    ],
  },
  {
    name: "Resources",
    links: [
      { href: "/about", label: "About Us" },
      { href: "/help", label: "Help Center" },
      ...(SUPPORT_EMAIL
        ? [{ href: `mailto:${SUPPORT_EMAIL}`, label: "Contact Support" }]
        : []),
    ],
  },
  {
    name: "Legal",
    links: [
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Use" },
    ],
  },
];

// The links are padded rather than spaced apart, so each one is a full-size
// target for a thumb and the list looks the same as before.
const linkClass =
  "inline-block py-1.5 text-sm text-primary-foreground/70 transition-colors duration-150 hover:text-secondary pointer-coarse:py-3";

/**
 * Always the brand's deep green, in light and dark mode, so it reads as the
 * foot of the page rather than another section.
 */
export function Footer() {
  return (
    <footer className="w-full border-t border-white/10 bg-primary text-primary-foreground">
      <div className="mx-auto max-w-7xl px-4 pb-8 pt-12 sm:px-6 lg:pt-16">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-full space-y-3 lg:col-span-1">
            <Link
              href="/"
              aria-label="GoUplift home"
              className="inline-flex items-center gap-2.5"
            >
              <Logo size={44} className="h-11 w-11 shrink-0" />
              <span className="text-2xl font-extrabold tracking-tight">
                GOUP<span className="text-secondary">LIFT</span>
              </span>
            </Link>
            <p className="max-w-[22ch] text-sm text-primary-foreground/70">
              Crowdfunding for Kenya.
            </p>
          </div>

          {footerLinks.map((group) => (
            <div key={group.name} className="col-span-1">
              <span className="text-sm font-semibold">{group.name}</span>
              <ul className="mt-3 lg:mt-4">
                {group.startLink && (
                  <li>
                    <FooterStartLink className={linkClass} />
                  </li>
                )}
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className={linkClass}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-10 sm:flex-row sm:items-start sm:justify-between">
          <div className="relative w-full max-w-sm rounded-2xl bg-primary-foreground/5 p-5 pb-3 ring-1 ring-primary-foreground/10">
            <NewsletterForm />
          </div>

          {SOCIAL_LINKS.length > 0 && (
            <div>
              <span className="text-sm font-semibold">Community</span>
              <ul className="mt-3">
                {SOCIAL_LINKS.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={linkClass}
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-10 border-t border-primary-foreground/15 pt-6">
          <span className="text-sm text-primary-foreground/60">
            &copy; GoUplift {new Date().getFullYear()}
          </span>
        </div>
      </div>
    </footer>
  );
}
