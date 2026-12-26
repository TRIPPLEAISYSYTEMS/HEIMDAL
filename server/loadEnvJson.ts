/**
 * Optional single-secret hydration for AWS Secrets Manager / ECS Fargate.
 * Reads JSON key/value pairs from process.env.HEIMDAL_ENV_JSON and populates
 * unset process.env keys before Sentry and provider modules initialize.
 */
if (process.env.HEIMDAL_ENV_JSON) {
  try {
    const parsed = JSON.parse(process.env.HEIMDAL_ENV_JSON) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (
          /^[A-Z][A-Z0-9_]*$/.test(key) &&
          typeof value === 'string' &&
          value.trim() &&
          !process.env[key]
        ) {
          process.env[key] = value.trim();
        }
      }
    }
  } catch {
    console.warn('[heimdal] Ignoring invalid HEIMDAL_ENV_JSON secret payload.');
  }
}
