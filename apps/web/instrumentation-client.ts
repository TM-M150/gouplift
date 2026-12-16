// Starts Sentry in the browser, whenever someone loads a page. The settings are
// shared with the server and are in lib/sentry.ts.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry";

// `tunnel: true` sends the errors to our own server, which passes them on to
// Sentry, so an ad-blocker that blocks requests to Sentry can't drop them. The
// server's half is serveTunnelIntegration() in sentry.server.config.ts. Only the
// browser has a tunnel, so it is set here and not in the shared settings.
Sentry.init({ ...sentryOptions, tunnel: true });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
