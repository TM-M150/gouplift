"use client";

import Link from "next/link";
import { Link2, Share2 } from "lucide-react";
import {
  IconBrandFacebookFilled,
  IconBrandWhatsapp,
  IconBrandX,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  copyText,
  useCanShareNatively,
} from "@/components/web/fundraiser/share-fundraiser";
import { cn } from "@/lib/utils";
import {
  facebookShareUrl,
  shareMessage,
  whatsappShareUrl,
  xShareUrl,
} from "@gouplift/shared/share-links";

const BUTTON = "h-11 flex-1 rounded-full px-5 text-sm font-medium";

/**
 * Share, for a slide of the hero slideshow. A phone has a share sheet of its
 * own with the person's apps in it, so the button opens that. Elsewhere it
 * opens a short menu: WhatsApp, copy the link, Facebook and X.
 */
function ShareButton({ title, url }: { title: string; url: string }) {
  const canShareNatively = useCanShareNatively();

  const className = cn(
    buttonVariants({ variant: "outline" }),
    BUTTON,
    "gap-2 border-primary/25 text-primary hover:bg-mint hover:text-primary",
  );
  const label = (
    <>
      <Share2 className="size-4" aria-hidden />
      Share
    </>
  );

  async function shareNatively() {
    try {
      await navigator.share({ title, text: shareMessage(title), url });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Couldn't open sharing. Try again in a moment.");
    }
  }

  async function copy() {
    if (await copyText(url)) toast.success("Link copied");
    else {
      toast.error(
        "Couldn't copy the link. Open the fundraiser and copy its address.",
      );
    }
  }

  if (canShareNatively) {
    return (
      <button
        type="button"
        onClick={shareNatively}
        aria-label={`Share ${title}`}
        className={className}
      >
        {label}
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Share ${title}`} className={className}>
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem
          render={
            <a
              href={whatsappShareUrl(title, url)}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <IconBrandWhatsapp aria-hidden />
          Share on WhatsApp
        </DropdownMenuItem>
        <DropdownMenuItem onClick={copy}>
          <Link2 aria-hidden />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          render={
            <a
              href={facebookShareUrl(url)}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <IconBrandFacebookFilled aria-hidden />
          Share on Facebook
        </DropdownMenuItem>
        <DropdownMenuItem
          render={
            <a
              href={xShareUrl(title, url)}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <IconBrandX aria-hidden />
          Share on X
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Donate and Share under a slide. Donate goes to the fundraiser page with its
 * donate form already open (`?donate=1`), so one tap from the homepage is one
 * step from giving, without the homepage carrying the whole donate form.
 */
export function SpotlightActions({
  fundraiserId,
  title,
  shareUrl,
}: {
  fundraiserId: string;
  title: string;
  shareUrl: string;
}) {
  return (
    <div className="flex gap-3">
      <Link
        href={`/fundraiser/${fundraiserId}?donate=1`}
        aria-label={`Donate to ${title}`}
        className={cn(
          buttonVariants(),
          BUTTON,
          "bg-primary text-primary-foreground hover:bg-primary/90",
        )}
      >
        Donate
      </Link>
      <ShareButton title={title} url={shareUrl} />
    </div>
  );
}
