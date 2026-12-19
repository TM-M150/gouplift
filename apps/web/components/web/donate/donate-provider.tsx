"use client";

import * as React from "react";
import type { Id } from "@gouplift/backend/dataModel";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  createDonateHandle,
  DonateDialog,
  type DonateHandle,
} from "./donate-dialog";

interface DonateContextValue {
  handle: DonateHandle;
  /** Whether the donate button up by the title is on screen. */
  topButtonInView: boolean;
  setTopButtonInView: (inView: boolean) => void;
}

const DonateContext = React.createContext<DonateContextValue | null>(null);

/**
 * Draws the donate dialog once for a fundraiser page. The buttons that open it
 * can sit anywhere inside, so the page can offer Donate in the card, up by the
 * title and in a bar that follows a phone down the page, and they all open the
 * same form.
 */
export function DonateProvider({
  fundraiserId,
  source,
  openOnArrival = false,
  children,
}: {
  fundraiserId: Id<"fundraisers">;
  source?: "WEB" | "EMBED";
  /** Open the form as soon as the page is up: the visitor pressed Donate elsewhere. */
  openOnArrival?: boolean;
  children: React.ReactNode;
}) {
  const [handle] = React.useState(createDonateHandle);

  // Here, not in a child: a parent's effect runs after the dialog beside it
  // has attached to the handle, and a call before that is ignored.
  React.useEffect(() => {
    if (!openOnArrival) return;
    handle.open(null);
    // Drop the flag from the address, so a refresh or Back doesn't open the
    // form again once it has been closed.
    const url = new URL(window.location.href);
    if (url.searchParams.has("donate")) {
      url.searchParams.delete("donate");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [handle, openOnArrival]);
  // True until the page says otherwise, so the bar that follows a phone down
  // the page is not drawn for a moment and taken away again.
  const [topButtonInView, setTopButtonInView] = React.useState(true);

  const value = React.useMemo(
    () => ({ handle, topButtonInView, setTopButtonInView }),
    [handle, topButtonInView],
  );

  return (
    <DonateContext value={value}>
      {children}
      <DonateDialog
        fundraiserId={fundraiserId}
        handle={handle}
        source={source}
      />
    </DonateContext>
  );
}

export function useDonate(): DonateContextValue {
  const context = React.useContext(DonateContext);
  if (!context) {
    throw new Error("useDonate must be used inside a DonateProvider.");
  }
  return context;
}

/** A button that opens the page's donate dialog. */
export function DonateTrigger({
  disabled,
  className,
}: {
  disabled?: boolean;
  className?: string;
}) {
  const { handle } = useDonate();
  return (
    <DialogTrigger
      handle={handle}
      render={
        <Button
          className={cn("w-full", className)}
          size="lg"
          disabled={disabled}
        />
      }
    >
      {disabled ? "Donations closed" : "Donate now"}
    </DialogTrigger>
  );
}
