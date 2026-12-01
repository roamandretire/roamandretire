import type { MetadataRoute } from 'next';
import { supabase } from '@/lib/supabase';

const BASE = 'https://www.roamandretire.com';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { data } = await supabase.from('destinations').select('slug');
  const rows = (data ?? []) as unknown as { slug: string }[];
  const slugs = rows.map((d) => d.slug).filter(Boolean);

  const staticPages: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${BASE}/planner`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE}/about`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${BASE}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE}/disclosure`, changeFrequency: 'yearly', priority: 0.2 },
  ];

  const cityPages: MetadataRoute.Sitemap = slugs.map((slug) => ({
    url: `${BASE}/city/${slug}`,
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  return [...staticPages, ...cityPages];
}
