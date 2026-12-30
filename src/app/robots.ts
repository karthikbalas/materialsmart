import type { MetadataRoute } from 'next';
import { env, isDemo } from '@/lib/env';

export default function robots(): MetadataRoute.Robots {
  return { rules: isDemo ? { userAgent: '*', disallow: '/' } : { userAgent: '*', allow: '/', disallow: ['/admin', '/supplier', '/contractor', '/account', '/checkout', '/cart', '/api'] }, sitemap: `${env.siteUrl}/sitemap.xml` };
}
