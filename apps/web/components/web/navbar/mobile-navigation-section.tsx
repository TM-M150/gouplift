import Link from "next/link";

import { NavigationItem } from "./navigation-data";

interface MobileNavigationSectionProps {
  label: string;
  items: NavigationItem[];
  onNavigate: () => void;
}

/**
 * One group of links in the phone menu. Every link is showing, with no
 * folding groups to open first: there are only a few, and people on a phone
 * shouldn't have to tap twice to reach one.
 */
export function MobileNavigationSection({
  label,
  items,
  onNavigate,
}: MobileNavigationSectionProps) {
  return (
    <section className="py-3">
      <h2 className="px-3 pb-1 text-sm font-medium text-muted-foreground">
        {label}
      </h2>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <MobileNavigationLink
              href={item.href}
              title={item.title}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MobileNavigationLink({
  href,
  title,
  onNavigate,
}: {
  href: string;
  title: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="flex min-h-12 items-center rounded-xl px-3 text-base font-medium text-foreground transition-colors active:bg-mint hover:bg-mint"
    >
      {title}
    </Link>
  );
}
