import 'dotenv/config';
import * as Sentry from '@sentry/node';

export const HEIMDAL_API_SENTRY_DSN =
  process.env.SENTRY_DSN?.trim() ||
  'https://c0f7bbce0324351a189298df11754ee0@o4512635055964160.ingest.de.sentry.io/4512670104223825';

if (!process.env.VITEST && HEIMDAL_API_SENTRY_DSN) {
  Sentry.init({
    dsn: HEIMDAL_API_SENTRY_DSN,
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    integrations: [
      Sentry.googleGenAIIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ['info', 'warn', 'error'] }),
    ],
    // MCP server calls & Express routes are auto-instrumented when tracing is enabled in v11
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    // Strict no-data / zero-PII collection policy
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
  });
}
