import Image from "next/image";
import { canOptimizeImage } from "@/lib/share";
import { getInitials } from "@gouplift/shared/text";
import { cn } from "@/lib/utils";

/**
 * An organization's logo, or its first letters when it has none. It fills the
 * tile the caller gives it, which must be `relative` and clip its corners.
 *
 * A logo from a host the image optimizer isn't set up for is shown as it is
 * (`unoptimized`) rather than failing the whole page.
 */
export function OrganizationLogo({
  name,
  logoUrl,
  sizes,
  className,
  fallbackClassName,
}: {
  name: string;
  logoUrl: string | null;
  sizes: string;
  /** For the picture: its padding inside the tile, say. */
  className?: string;
  /** For the letters: the tile's colours and the size of the type. */
  fallbackClassName?: string;
}) {
  if (!logoUrl) {
    return (
      <span
        aria-hidden
        className={cn(
          "flex size-full items-center justify-center font-bold",
          fallbackClassName,
        )}
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <Image
      src={logoUrl}
      alt={`${name} logo`}
      fill
      sizes={sizes}
      unoptimized={!canOptimizeImage(logoUrl)}
      className={cn("object-contain", className)}
    />
  );
}
