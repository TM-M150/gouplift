"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

import { cn } from "@/lib/utils";

// Long enough to read a slide: the title, the total and the progress.
const SLIDE_MS = 7000;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function usePrefersReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(REDUCED_MOTION);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

// Over the photo, on a dark pill, so they read on any picture.
const ROUND_BUTTON =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white";

// Whether focus got here by keyboard. A click leaves focus on the button it
// pressed, and that must not hold the slideshow still for a mouse or finger.
function isKeyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    // A browser without :focus-visible: assume the careful case.
    return true;
  }
}

/**
 * A row of slides that a phone can swipe through, with Previous and Next
 * buttons and a dot for each slide, laid over the bottom of the photo. It
 * moves on by itself until the visitor touches it, points at it, tabs into it
 * or presses Pause, and never moves by itself for someone who has asked their
 * device for less motion.
 *
 * The slides are laid out by the server and scrolled with CSS scroll-snap, so
 * swiping works before any script has run. Only the slide in view can be
 * tabbed to or read out, as the others are off to the side.
 */
export function SpotlightCarousel({
  children,
  label,
  cardClassName,
}: {
  children: React.ReactNode;
  /** What the slides are, for a screen reader. */
  label: string;
  /** The card the slides and the buttons sit in. The photo at the top of each slide must be 16:10, as the buttons are placed over its foot. */
  cardClassName?: string;
}) {
  const slides = React.Children.toArray(children);
  const count = slides.length;
  const trackRef = React.useRef<HTMLDivElement>(null);
  const indexRef = React.useRef(0);
  const [index, setIndex] = React.useState(0);

  const reducedMotion = usePrefersReducedMotion();
  // The visitor took over, by touching it or pressing a button, so it stays
  // where they put it.
  const [stopped, setStopped] = React.useState(false);
  const [pointerOver, setPointerOver] = React.useState(false);
  const [focusInside, setFocusInside] = React.useState(false);
  const autoplays = !reducedMotion && !stopped;
  const running = autoplays && !pointerOver && !focusInside;

  const goTo = React.useCallback(
    (next: number) => {
      const track = trackRef.current;
      if (!track) return;
      track.scrollTo({
        left: next * track.clientWidth,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    },
    [reducedMotion],
  );

  // Moves on by itself. A tab in the background is skipped, not caught up.
  React.useEffect(() => {
    if (!running || count < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) goTo((indexRef.current + 1) % count);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [running, count, goTo]);

  // Which slide is in view, for the dots and for who can tab to what. Read from
  // the scroll position so a swipe, a button and the timer all agree.
  function handleScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const next = Math.min(
      count - 1,
      Math.max(0, Math.round(track.scrollLeft / track.clientWidth)),
    );
    if (next !== indexRef.current) {
      indexRef.current = next;
      setIndex(next);
    }
  }

  function chooseSlide(next: number) {
    setStopped(true);
    goTo(next);
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      // The hero is a grid. Without this its column grows to fit all five
      // slides side by side and the whole page scrolls sideways on a phone.
      className="min-w-0"
      // A mouse only: a phone fakes "hovering" after a tap and never ends it
      // until the next tap elsewhere, which would hold the slideshow still.
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setPointerOver(true);
      }}
      onPointerLeave={() => setPointerOver(false)}
      onFocus={(event) => {
        if (isKeyboardFocus(event.target)) setFocusInside(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocusInside(false);
        }
      }}
    >
      <div className={cn("relative", cardClassName)}>
        <div
          ref={trackRef}
          onScroll={handleScroll}
          // A finger or trackpad on the slides means the visitor is driving.
          onPointerDown={() => setStopped(true)}
          onWheel={(event) => {
            if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
              setStopped(true);
            }
          }}
          // Read out each new slide, but only when the visitor moved it: a
          // slide that changes by itself is not announced.
          aria-live={running ? "off" : "polite"}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((slide, i) => (
            <div
              key={i}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              inert={i !== index}
              className="shrink-0 grow-0 basis-full snap-center snap-always"
            >
              {slide}
            </div>
          ))}
        </div>
        {/* The same 16:10 box as each slide's photo, so the buttons sit on its
            foot at any width. Only the buttons take clicks, the rest lets a
            swipe through to the slides. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-16/10 items-end justify-center pb-3">
          <div className="pointer-events-auto flex items-center rounded-full bg-black/55 p-1 text-white backdrop-blur-sm">
            <button
              type="button"
              onClick={() => chooseSlide((index - 1 + count) % count)}
              aria-label="Previous fundraiser"
              className={ROUND_BUTTON}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>

            <div className="flex items-center">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => chooseSlide(i)}
                  aria-label={`Show fundraiser ${i + 1} of ${count}`}
                  aria-current={i === index ? "true" : undefined}
                  className="flex size-7 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
                >
                  <span
                    className={cn(
                      "h-2 rounded-full bg-white motion-safe:transition-all",
                      i === index ? "w-5" : "w-2 opacity-50",
                    )}
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => chooseSlide((index + 1) % count)}
              aria-label="Next fundraiser"
              className={ROUND_BUTTON}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>

            {!reducedMotion && (
              <button
                type="button"
                onClick={() => setStopped((value) => !value)}
                aria-label={stopped ? "Play slideshow" : "Pause slideshow"}
                className={ROUND_BUTTON}
              >
                {stopped ? (
                  <Play className="size-4" aria-hidden />
                ) : (
                  <Pause className="size-4" aria-hidden />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
