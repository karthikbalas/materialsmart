import { env } from '@/lib/env';
export const GET = () => Response.json({ status: 'ok', mode: env.apiMode });
