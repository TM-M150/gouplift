"use client";

import * as React from "react";
import * as Sentry from "@sentry/nextjs";

/**
 * Keeps a failure inside one part of a page from taking the whole page down:
 * if what is inside throws while rendering, `fallback` is shown instead
 * (nothing, by default). The error is still reported.
 *
 * For parts that are extra to the page, like a prompt on a dashboard. It is how
 * a page that ships before the backend function it reads is deployed shows
 * nothing, instead of an error page, for the few minutes in between.
 */
export class QuietBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    Sentry.captureException(error);
  }

  render() {
    return this.state.failed
      ? (this.props.fallback ?? null)
      : this.props.children;
  }
}
