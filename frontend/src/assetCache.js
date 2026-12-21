// Asset files need the auth header, so they're fetched once and exposed as same-origin blob URLs.
// This also keeps the export canvas untainted.
import { useEffect, useState } from 'react';
import { api } from './api.js';

const cache = new Map();

export function loadAsset(id) {
  if (!cache.has(id)) {
    const promise = api.assetBlob(id).then(async (blob) => {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      return { url, image, blob };
    });
    promise.catch(() => cache.delete(id));
    cache.set(id, promise);
  }
  return cache.get(id);
}

export function evictAsset(id) {
  const entry = cache.get(id);
  if (!entry) return;
  cache.delete(id);
  entry.then((a) => URL.revokeObjectURL(a.url), () => {});
}

export function clearAssetCache() {
  for (const promise of cache.values()) promise.then((a) => URL.revokeObjectURL(a.url), () => {});
  cache.clear();
}

export function useAssetUrl(id) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true;
    loadAsset(id).then((a) => live && setUrl(a.url), () => {});
    return () => { live = false; };
  }, [id]);
  return url;
}

export async function downloadAsset(asset) {
  const { blob } = await loadAsset(asset.id);
  downloadBlob(blob, `${asset.kind}-${asset.id}.${asset.mimeType.split('/')[1]}`);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
