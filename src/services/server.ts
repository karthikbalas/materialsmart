import { cache } from 'react';
import type { Snapshot } from '@shared/types';
import { env } from '@/lib/env';
import { EMPTY_DB } from './index';
import { buildSeed } from './mock/seed';
import { scopeSnapshot } from './mock';

let seed: Snapshot | null = null;

/** Public catalogue for server rendering and SEO. */
export const getPublicSnapshot = cache(async (): Promise<Snapshot> => {
  if (env.apiMode === 'mock') return (seed ??= scopeSnapshot(buildSeed(), null));
  try {
    const r = await fetch(`${(process.env.API_INTERNAL_URL || env.apiUrl).replace(/\/$/, '')}/snapshot`, { next: { revalidate: 60 } });
    return r.ok ? { ...EMPTY_DB, ...(await r.json()) } : EMPTY_DB;
  } catch { return EMPTY_DB; }
});
