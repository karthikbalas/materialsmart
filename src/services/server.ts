import { cache } from 'react';
import type { Snapshot } from '@shared/types';
import { env } from '@/lib/env';
import { EMPTY_DB } from './index';
import { buildSeed } from './mock/seed';
import { scopeSnapshot } from './mock';
import { EMPTY_PRO, type ProSnapshot } from '@shared/professionals';
import { buildProSeed, scopePro } from './mock/professionals';

let proSeed: ProSnapshot | null = null;

/** Published contractors, projects and reviews only. Never contains private records. */
export const getPublicProfessionals = cache(async (): Promise<ProSnapshot> => {
  if (env.apiMode === 'mock') return (proSeed ??= scopePro(buildProSeed(), null));
  try {
    const r = await fetch(`${(process.env.API_INTERNAL_URL || env.apiUrl).replace(/\/$/, '')}/professionals`, { next: { revalidate: 60 } });
    return r.ok ? { ...EMPTY_PRO, ...(await r.json()) } : EMPTY_PRO;
  } catch { return EMPTY_PRO; }
});

let seed: Snapshot | null = null;

/** Public catalogue for server rendering and SEO. */
export const getPublicSnapshot = cache(async (): Promise<Snapshot> => {
  if (env.apiMode === 'mock') return (seed ??= scopeSnapshot(buildSeed(), null));
  try {
    const r = await fetch(`${(process.env.API_INTERNAL_URL || env.apiUrl).replace(/\/$/, '')}/snapshot`, { next: { revalidate: 60 } });
    return r.ok ? { ...EMPTY_DB, ...(await r.json()) } : EMPTY_DB;
  } catch { return EMPTY_DB; }
});
