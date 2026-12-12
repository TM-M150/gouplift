"use client";

import * as React from "react";
import Image from "next/image";

/**
 * The organization's own banner, a video or a photo, filling the frame the
 * page gives it. It is only shown when the organization uploaded one: there is
 * no stock picture to stand in for it.
 *
 * Both are decoration (the name is written right beside them), so neither is
 * announced.
 */
export function HeroMedia({
  videoUrl,
  imageUrl,
  imageUnoptimized = false,
}: {
  videoUrl?: string | null;
  imageUrl?: string | null;
  /** The photo is from a host the image optimizer can't fetch from. */
  imageUnoptimized?: boolean;
}) {
  const video = React.useRef<HTMLVideoElement>(null);

  // A person who asked their device for less motion gets the first frame, not
  // a video that keeps moving.
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.current?.pause();
    }
  }, [videoUrl]);

  if (videoUrl) {
    return (
      <video
        ref={video}
        aria-hidden
        autoPlay
        muted
        loop
        playsInline
        className="size-full object-cover"
        src={videoUrl}
        onLoadedMetadata={(event) => {
          event.currentTarget.playbackRate = 0.5;
        }}
      />
    );
  }

  if (!imageUrl) return null;

  return (
    <Image
      src={imageUrl}
      alt=""
      fill
      unoptimized={imageUnoptimized}
      // It is the first big thing on the page.
      loading="eager"
      fetchPriority="high"
      sizes="(min-width: 1152px) 1152px, 100vw"
      className="object-cover"
    />
  );
}
