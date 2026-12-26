import * as Sentry from '@sentry/react';

export const HEIMDAL_WEB_SENTRY_DSN =
  (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim() ||
  'https://d81fb8bdd051bc2fd3e880cf73a96f54@o4512635055964160.ingest.de.sentry.io/4512670104223824';

function buildTracePropagationTargets(): (string | RegExp)[] {
  const targets: (string | RegExp)[] = [/^\//];
  const apiBase = (import.meta.env.VITE_AGENT_API_BASE as string | undefined)?.trim();
  if (apiBase) {
    try {
      const origin = new URL(apiBase).origin;
      targets.push(origin);
    } catch {
      // Ignore invalid optional API base URL
    }
  }
  return targets;
}

if (typeof window !== 'undefined' && HEIMDAL_WEB_SENTRY_DSN) {
  Sentry.init({
    dsn: HEIMDAL_WEB_SENTRY_DSN,
    environment: import.meta.env.DEV ? 'development' : 'production',
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: true,
        maskAllInputs: true,
        blockAllMedia: true,
      }),
      Sentry.feedbackIntegration({
        autoInject: false,
        colorScheme: 'dark',
        showName: false,
        showEmail: false,
        isNameRequired: false,
        isEmailRequired: false,
        formTitle: 'Report a Bug',
        submitButtonLabel: 'Send Report',
        messagePlaceholder: 'Describe what happened or what felt broken (no sensitive data needed).',
      }),
      Sentry.consoleLoggingIntegration({ levels: ['info', 'warn', 'error'] }),
    ],
    // Full trace capture in dev for verification, 10% in production
    tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
    tracePropagationTargets: buildTracePropagationTargets(),
    // Session Replay with strict privacy masking
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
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

export async function openSentryFeedbackForm(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const feedback = Sentry.getFeedback();
    if (!feedback) return false;
    const form = await feedback.createForm();
    form.appendToDom();
    form.open();
    return true;
  } catch {
    return false;
  }
}
