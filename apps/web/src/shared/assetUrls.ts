const ASSET_ROOT = `${import.meta.env.BASE_URL}assets/`;

/** URL of an approved third-party asset, relative to `public/assets/external/`. */
export function externalAssetUrl(path: string): string {
  return `${ASSET_ROOT}external/${path}`;
}
