/** Runs once when the server starts. Stops the start-up if a required setting is missing. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { checkEnv } = await import('@/lib/env-check');
  const { errors, warnings } = checkEnv(process.env);
  for (const warning of warnings) console.warn(`[config] ${warning}`);
  if (errors.length) {
    for (const error of errors) console.error(`[config] ${error}`);
    throw new Error(`Server settings are incomplete (${errors.length} problem${errors.length === 1 ? '' : 's'}); see the [config] lines above.`);
  }
}
