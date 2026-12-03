// Node module-resolution hook: `sdk` and `sdk/db` resolve to the local shim, so tgcloud/ modules run unmodified under Node.
const here = new URL('.', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'sdk') return { url: here + 'sdk.mjs', shortCircuit: true };
  if (specifier === 'sdk/db') return { url: here + 'sdk-db.mjs', shortCircuit: true };
  return next(specifier, context);
}
