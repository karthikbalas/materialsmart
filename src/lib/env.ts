export const env = {
  apiMode: process.env.NEXT_PUBLIC_API_MODE === 'live' ? 'live' as const : 'mock' as const,
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1',
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || 'https://materialscart.com').replace(/\/$/, ''),
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'support@materialscart.com',
  contactPhone: process.env.NEXT_PUBLIC_CONTACT_PHONE || '',
  social: {
    facebook: process.env.NEXT_PUBLIC_FACEBOOK_URL || '',
    instagram: process.env.NEXT_PUBLIC_INSTAGRAM_URL || '',
    linkedin: process.env.NEXT_PUBLIC_LINKEDIN_URL || '',
    youtube: process.env.NEXT_PUBLIC_YOUTUBE_URL || '',
  },
};
export const isDemo = env.apiMode === 'mock';
