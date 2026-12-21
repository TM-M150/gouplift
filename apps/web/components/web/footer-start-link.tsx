import Link from "next/link";

/** Same as the homepage button: everyone goes to the form, and a visitor without an account creates one at the end. */
export function FooterStartLink({ className }: { className?: string }) {
  return (
    <Link href="/fundraiser-form" className={className}>
      Start a Fundraiser
    </Link>
  );
}
