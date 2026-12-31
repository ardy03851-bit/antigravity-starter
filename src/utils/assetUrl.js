/**
 * Resolves public asset paths cleanly under both local dev (/) and
 * GitHub Pages subpaths (./).
 */
export function assetUrl(path) {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}
