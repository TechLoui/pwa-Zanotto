import {createHash} from 'node:crypto';

export const releaseToken = '__ZANOTTO_RELEASE__';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const excluded = new Set(['MANIFEST.json', 'INSTALACAO.md', 'app-version.json']);
const deliveredAsset = /^assets\/[A-Za-z0-9_./-]+\.(?:css|js|svg|png|webp|jpe?g|woff2?|mp3)$/i;

/** Deterministic identities contain filenames and digests, never file contents. */
export function createFrontendRelease(files) {
  const records = [], assets = [];
  let assetBytes = 0;
  const seen = new Set();
  for (const {path, bytes} of [...files].sort((a, b) => a.path.localeCompare(b.path, 'en'))) {
    if (seen.has(path) || !/^[A-Za-z0-9_./-]+$/.test(path) || /(?:^|\/)\.\.(?:\/|$)/.test(path)) throw new Error('Caminho de release inválido.');
    seen.add(path);
    if (excluded.has(path)) continue;
    const buffer = Buffer.from(bytes);
    // Recomputing a built package must not feed its own release ID back into it.
    const identity = path === 'sw.js' ? Buffer.from(buffer.toString('utf8').replace(
      /(\bconst\s+RELEASE\s*=\s*['"])(?:__ZANOTTO_RELEASE__|[a-f0-9]{64})(['"])/,
      `$1${releaseToken}$2`,
    )) : buffer;
    const digest = sha256(buffer);
    records.push([path, sha256(identity)]);
    if (deliveredAsset.test(path)) {
      assetBytes += buffer.length;
      assets.push({url: `/${path}?v=${digest.slice(0, 12)}`, sha256: digest});
    }
  }
  if (assets.length > 400 || assetBytes > 10 * 1024 * 1024) throw new Error('Assets da atualização acima do limite seguro.');
  return {schema: 1, version: sha256(JSON.stringify(records)), assets};
}
