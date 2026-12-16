// Starts Sentry on the server, once, when it starts (see instrumentation.ts).
// The settings are shared with the browser and are in lib/sentry.ts.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { sentryOptions, withoutVisitReporting } from "./lib/sentry";

// serveTunnelIntegration() lets this server pass on the errors the browser
// sends to it (`tunnel: true` in instrumentation-client.ts). It forwards only
// the error report, for our own Sentry project, and none of the visitor's
// headers such as cookies.
Sentry.init({
  ...sentryOptions,
  integrations: (defaults) => [
    ...withoutVisitReporting(defaults),
    Sentry.serveTunnelIntegration(),
  ],
});
