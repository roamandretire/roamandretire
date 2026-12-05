import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import type { Destination } from '@/types/destination';
import { getDestinationHeroImage } from '@/lib/destination-media';
import CityCostBreakdown from '@/components/CityCostBreakdown';
import CityPlannerCta from '@/components/CityPlannerCta';
import type { LiteDestination } from '@/components/CityPlannerCta';

interface PageProps {
  params: Promise<{ slug: string }>;
}

interface DestinationAirbnbRow {
  destination_slug: string;
  neighbourhood: string;
  season: 'peak' | 'shoulder' | 'off' | string;
  median_usd: number | null;
  sample_n: number;
  searched_on: string | null;
}

const MONTH_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function parseDateUtcMs(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || !month || !day) return null;
  return Date.UTC(year, month - 1, day);
}

function formatSearchedOnDate(dateStr: string | null | undefined): string {
  const ms = parseDateUtcMs(dateStr);
  if (ms === null) return '';
  return MONTH_FORMATTER.format(new Date(ms));
}

function getLatestSearchedOn(rows: DestinationAirbnbRow[]): string {
  let bestMs: number | null = null;
  let bestRaw = '';

  for (const row of rows) {
    if (!row.searched_on) continue;
    const ms = parseDateUtcMs(row.searched_on);
    if (ms !== null) {
      if (bestMs === null || ms > bestMs) {
        bestMs = ms;
        bestRaw = row.searched_on;
      }
    } else if (!bestRaw) {
      bestRaw = row.searched_on;
    }
  }

  return bestMs !== null ? MONTH_FORMATTER.format(new Date(bestMs)) : bestRaw;
}

async function getDestination(slug: string): Promise<Destination | null> {
  'use cache';
  const { data, error } = await supabase
    .from('destinations')
    .select('*')
    .eq('slug', slug)
    .single();

  if (error || !data) {
    return null;
  }

  return data as Destination;
}

async function getDestinationVideos(slug: string): Promise<string[]> {
  'use cache';
  const { data } = await supabase
    .from('destination_videos')
    .select('youtube_video_id')
    .eq('destination_slug', slug)
    .order('sort_order', { ascending: true });

  return ((data ?? []) as { youtube_video_id: string }[]).map((v) => v.youtube_video_id);
}

async function getDestinationAirbnb(slug: string): Promise<DestinationAirbnbRow[]> {
  'use cache';
  const { data, error } = await supabase
    .from('destination_airbnb')
    .select('*')
    .eq('destination_slug', slug);

  if (error || !data) {
    return [];
  }

  return data as DestinationAirbnbRow[];
}

async function getAllDestinationsLite(): Promise<LiteDestination[]> {
  'use cache';
  const { data } = await supabase
    .from('destinations')
    .select('slug, city_name, country')
    .order('rank', { ascending: true });

  return (data ?? []) as LiteDestination[];
}

async function getRelatedDestinations(
  country: string,
  region: string,
  slug: string
): Promise<Destination[]> {
  'use cache';
  const picked: Destination[] = [];

  const { data: sameCountry } = await supabase
    .from('destinations')
    .select('*')
    .eq('country', country)
    .neq('slug', slug)
    .order('rank', { ascending: true })
    .limit(6);

  picked.push(...(((sameCountry ?? []) as Destination[])));

  if (picked.length < 6) {
    const { data: sameRegion } = await supabase
      .from('destinations')
      .select('*')
      .eq('region', region)
      .neq('country', country)
      .neq('slug', slug)
      .order('rank', { ascending: true })
      .limit(6 - picked.length);

    picked.push(...(((sameRegion ?? []) as Destination[])));
  }

  return picked.slice(0, 6);
}

async function getRegionCostContext(region: string): Promise<{ average: number; count: number }> {
  'use cache';
  const { data } = await supabase
    .from('destinations')
    .select('monthly_cost_usd')
    .eq('region', region);

  const costs = ((data ?? []) as { monthly_cost_usd: number }[]).map((r) => r.monthly_cost_usd);
  const average = costs.length
    ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length)
    : 0;

  return { average, count: costs.length };
}

export async function generateStaticParams() {
  const { data: destinations } = await supabase
    .from('destinations')
    .select('slug');

  return ((destinations ?? []) as { slug: string }[]).map((d) => ({
    slug: d.slug,
  }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const dest = await getDestination(slug);

  if (!dest) {
    return { title: 'Destination Not Found — Roam and Retire' };
  }

  const neighborhoods = [
    dest.expat_neighborhood_1,
    dest.expat_neighborhood_2,
    dest.expat_neighborhood_3,
  ]
    .filter(Boolean)
    .join(', ');

  const title = `${dest.city_name}, ${dest.country} Cost of Living & Expat Guide | Roam and Retire`;
  const description = `Retire or slow-travel in ${dest.city_name}, ${dest.country} for $${dest.monthly_cost_usd}/mo. Healthcare score: ${dest.healthcare_score}/100, safety: ${dest.safety_score}/100. Top expat areas: ${neighborhoods}.`;
  const canonical = `https://www.roamandretire.com/city/${dest.slug}`;
  const hero = getDestinationHeroImage(dest.slug, dest.region);

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      title,
      description,
      type: 'article',
      url: canonical,
      siteName: 'Roam and Retire',
      images: [
        {
          url: hero.src,
          alt: `${dest.city_name}, ${dest.country} — retirement cost of living guide`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [hero.src],
    },
  };
}

export default async function CityPage({ params }: PageProps) {
  const { slug } = await params;
  const dest = await getDestination(slug);

  if (!dest) {
    notFound();
  }

  const videos = await getDestinationVideos(dest.slug);
  const videoList = videos.length
    ? videos
    : dest.youtube_video_id
      ? [dest.youtube_video_id]
      : [];

  const airbnbRows = await getDestinationAirbnb(dest.slug);
  const allDestinations = await getAllDestinationsLite();
  const related = await getRelatedDestinations(dest.country, dest.region, dest.slug);

  const heroImage = getDestinationHeroImage(dest.slug, dest.region);

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Retirement Destinations',
        item: 'https://www.roamandretire.com/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: `${dest.city_name}, ${dest.country}`,
        item: `https://www.roamandretire.com/city/${dest.slug}`,
      },
    ],
  };

  // 10 Metric / Score Axes mapped to display labels
  const scores = [
    { label: 'Cost of Living', score: dest.cost_of_living_score, category: 'Budget' },
    { label: 'Healthcare Quality', score: dest.healthcare_score, category: 'Services' },
    { label: 'Safety & Security', score: dest.safety_score, category: 'Livability' },
    { label: 'Climate & Weather', score: dest.climate_score, category: 'Environment' },
    { label: 'Visa Friendliness', score: dest.visa_friendliness_score, category: 'Residency' },
    { label: 'Expat Community', score: dest.expat_community_score, category: 'Social' },
    { label: 'Infrastructure', score: dest.infrastructure_score, category: 'Services' },
    { label: 'English Proficiency', score: dest.english_proficiency, category: 'Communication' },
    { label: 'Entertainment & Nightlife', score: dest.entertainment_nightlife_score, category: 'Lifestyle' },
    { label: 'Dating Score', score: dest.dating_score, category: 'Social' },
  ];

  // Sparse slot rule: only mount cards for populated neighborhood columns
  const neighborhoods = [
    { name: dest.expat_neighborhood_1, desc: dest.nbhd_1_desc, rentLow: dest.nbhd_1_rent_low_usd, rentHigh: dest.nbhd_1_rent_high_usd },
    { name: dest.expat_neighborhood_2, desc: dest.nbhd_2_desc, rentLow: dest.nbhd_2_rent_low_usd, rentHigh: dest.nbhd_2_rent_high_usd },
    { name: dest.expat_neighborhood_3, desc: dest.nbhd_3_desc, rentLow: dest.nbhd_3_rent_low_usd, rentHigh: dest.nbhd_3_rent_high_usd },
  ].filter((n): n is { name: string; desc: string | null; rentLow: number | null; rentHigh: number | null } => Boolean(n.name));

  const seasonOrder: { key: 'off' | 'shoulder' | 'peak'; label: string }[] = [
    { key: 'off', label: 'Off season' },
    { key: 'shoulder', label: 'Shoulder season' },
    { key: 'peak', label: 'Peak season' },
  ];

  const regionCtx = await getRegionCostContext(dest.region);

  const scoreWord = (s: number): string =>
    s >= 80 ? 'excellent' : s >= 70 ? 'strong' : s >= 55 ? 'moderate' : s >= 40 ? 'below average' : 'limited';

  const sortedScores = [...scores].sort((a, b) => b.score - a.score);
  const topScores = sortedScores.slice(0, 2);
  const bottomScore = sortedScores[sortedScores.length - 1];

  const costDiffPct = regionCtx.average
    ? Math.round(((dest.monthly_cost_usd - regionCtx.average) / regionCtx.average) * 100)
    : 0;
  const costComparison = !regionCtx.average
    ? `one of ${regionCtx.count} ${dest.region} destinations in the index`
    : costDiffPct <= -8
      ? `about ${Math.abs(costDiffPct)}% below the ${dest.region} average of $${regionCtx.average.toLocaleString()}`
      : costDiffPct >= 8
        ? `about ${costDiffPct}% above the ${dest.region} average of $${regionCtx.average.toLocaleString()}`
        : `right around the ${dest.region} average of $${regionCtx.average.toLocaleString()}`;

  const rangeSentence =
    dest.monthly_cost_low_usd != null && dest.monthly_cost_high_usd != null
      ? ` Researched budgets run from $${dest.monthly_cost_low_usd.toLocaleString()} to $${dest.monthly_cost_high_usd.toLocaleString()}+ a month depending on neighbourhood and lifestyle.`
      : '';

  const overviewP1 = `${dest.city_name} ranks #${dest.rank} of the 200 destinations in our retirement index. A typical single-retiree month here runs about $${dest.monthly_cost_usd.toLocaleString()} — ${costComparison}.${rangeSentence}`;
  const overviewP2 = `On the 10-category scorecard, ${dest.city_name}'s strongest marks are ${topScores[0].label} (${topScores[0].score}/100) and ${topScores[1].label} (${topScores[1].score}/100); its weakest is ${bottomScore.label} (${bottomScore.score}/100). The main local language is ${dest.national_language}, and peak season runs ${dest.peak_season}.`;

  const nbhdAnswerParts = neighborhoods.map((n) =>
    n.rentLow != null && n.rentHigh != null
      ? `${n.name} (one-bedroom rents about $${n.rentLow.toLocaleString()}-$${n.rentHigh.toLocaleString()}/mo)`
      : n.name
  );

  const faqs: { q: string; a: string }[] = [
    {
      q: `How much does it cost to retire in ${dest.city_name}?`,
      a: `A typical single-retiree month in ${dest.city_name} runs about $${dest.monthly_cost_usd.toLocaleString()}.${rangeSentence} The figure is built on a citywide average one-bedroom rent plus everyday living costs, and it does not include international health insurance, which should be budgeted separately.`,
    },
    {
      q: `How long can Canadians and Americans stay in ${dest.country}?`,
      a: `On a standard tourist entry, Canadian passport holders get ${dest.tourist_stay_days_ca} days without extension and US passport holders get ${dest.tourist_stay_days_us} days. ${dest.visa_ease}`,
    },
    {
      q: `Is ${dest.city_name} safe for retirees?`,
      a: `${dest.city_name} scores ${dest.safety_score}/100 for safety and security in our index — a ${scoreWord(dest.safety_score)} mark. That is a citywide average; as anywhere, specific neighbourhoods vary, and the expat areas profiled on this page are the established residential hubs.`,
    },
    {
      q: `How good is healthcare in ${dest.city_name}?`,
      a: `Healthcare quality scores ${dest.healthcare_score}/100 in our index — a ${scoreWord(dest.healthcare_score)} mark. Our monthly cost figures exclude international health insurance, so plan on separate cover for hospital care and medical evacuation.`,
    },
    {
      q: `What are the best neighbourhoods for expats in ${dest.city_name}?`,
      a: `The established expat areas are ${nbhdAnswerParts.join(', ')}. Each is profiled in the neighbourhoods section above with what it is like to live there.`,
    },
    {
      q: `When is the best time of year to live in ${dest.city_name}?`,
      a: `Peak season in ${dest.city_name} runs ${dest.peak_season}, with shoulder season ${dest.shoulder_season} and off season ${dest.off_season}. Climate scores ${dest.climate_score}/100 in our index — a ${scoreWord(dest.climate_score)} mark.`,
    },
  ];

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {/* Top Navigation */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2">
            <img src="/images/logo.png" alt="Roam and Retire" className="h-12 w-auto" />
          </a>

          <div className="flex items-center gap-4 text-xs font-semibold">
            <a href="/" className="text-slate-600 hover:text-slate-900">
              &larr; Back to 200 Index
            </a>
            <a
              href={`mailto:hello@roamandretire.com?subject=Report%20Outdated%20Info:%20${dest.slug}`}
              className="text-slate-500 hover:text-amber-700 bg-slate-100 px-2.5 py-1 rounded border border-slate-200"
            >
              Report Outdated Info
            </a>
          </div>
        </div>
      </header>

      {/* Hero Header with Photography & Gradient Scrim */}
      <section className="relative bg-slate-900 text-white py-14 sm:py-20 overflow-hidden">
        <img
          src={heroImage.src}
          alt={`${dest.city_name}, ${dest.country}`}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-slate-900/10"
        />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-300">
            <span className="bg-teal-500 text-slate-950 px-2 py-0.5 rounded font-black">
              INDEX RANK #{dest.rank}
            </span>
            <span>{dest.region}</span>
            <span>&bull;</span>
            <span>{dest.country}</span>
            <span>&bull;</span>
            <span className="text-slate-300 font-normal">Audited: {dest.as_of_date}</span>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
                {dest.city_name}
              </h1>
              <p className="text-lg text-slate-200 mt-2 max-w-2xl leading-relaxed">
                {dest.why_retirees_pick_it}
              </p>
            </div>

            <div className="bg-slate-900/85 backdrop-blur-sm border border-slate-700/80 rounded-xl p-5 text-right min-w-[220px]">
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Single Retiree / Mo
              </div>
              {dest.monthly_cost_low_usd != null && dest.monthly_cost_high_usd != null ? (
                <>
                  <div className="text-2xl sm:text-3xl font-black text-teal-400 mt-1 whitespace-nowrap">
                    ${dest.monthly_cost_low_usd.toLocaleString()} &ndash; ${dest.monthly_cost_high_usd.toLocaleString()}+
                  </div>
                  <div className="text-[11px] text-slate-300 mt-1">
                    USD / Month &bull; Typical: ${dest.monthly_cost_usd.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Range from researched neighbourhood rents &bull; Basis: {dest.cost_basis}
                    {dest.numbeo_contributors ? ` (${dest.numbeo_contributors} contributors)` : ''}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-3xl sm:text-4xl font-black text-teal-400 mt-1">
                    ${dest.monthly_cost_usd.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-1">
                    USD / Month &bull; Basis: {dest.cost_basis}
                    {dest.numbeo_contributors ? ` (${dest.numbeo_contributors} contributors)` : ''}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Layout */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        {/* Data Notes Callout (if present) */}
        {dest.data_notes && (
          <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-lg text-xs text-amber-900">
            <span className="font-bold">Important Audit Note:</span> {dest.data_notes}
          </div>
        )}

        {/* 10-Score Metric Scorecard */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4 flex justify-between items-center">
            <div>
              <h2 className="text-xl font-bold text-slate-900">10-Category Livability Scorecard</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluated against the Roam and Retire 200-City Relocation Index (0 to 100 benchmark).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {scores.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-700">{item.label}</span>
                  <span className="font-mono font-bold text-slate-900">{item.score} / 100</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-teal-600 h-2 rounded-full transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, item.score))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Affiliate Trigger: IPMI Placement under Healthcare */}
          <div className="pt-4 border-t border-amber-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs bg-amber-50 p-3 rounded-lg">
            <span className="font-medium text-slate-700">
              Planning long-term healthcare in {dest.city_name}? Compare global expat medical policies:
            </span>
            <a
              href={`https://safetywing.com/nomad-insurance?referenceID=26642525&campaign=website-link&utm_campaign=website-link&utm_source=26642525&utm_medium=Ambassador&subid=${dest.slug}-ipmi`}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-amber-300 whitespace-nowrap"
            >
              Check Expat Health Cover &rarr;
            </a>
          </div>
        </section>

        {/* Overview — prose summary built from this city's own index data */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-3">
          <h2 className="text-xl font-bold text-slate-900">
            Retiring in {dest.city_name}: The Short Version
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">{overviewP1}</p>
          <p className="text-sm text-slate-600 leading-relaxed">{overviewP2}</p>
        </section>

        {/* YouTube Video Embed — high placement, right after the scorecard (renders only when videos exist) */}
        {videoList.length > 0 ? (
          <section className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Video Walkthrough &amp; On-the-Ground Dossier</h2>
            {videoList.length === 1 ? (
              <div className="aspect-video w-full rounded-lg overflow-hidden border border-slate-200">
                <iframe
                  src={`https://www.youtube.com/embed/${videoList[0]}?autoplay=1&mute=1&playsinline=1`}
                  title={`${dest.city_name} Relocation Breakdown`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {videoList.map((videoId, index) => (
                  <div
                    key={`${videoId}-${index}`}
                    className="aspect-video w-full rounded-lg overflow-hidden border border-slate-200"
                  >
                    <iframe
                      src={
                        index === 0
                          ? `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1`
                          : `https://www.youtube.com/embed/${videoId}`
                      }
                      title={`${dest.city_name} Relocation Breakdown`}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* Top Expat Neighborhood Enclaves */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-xl font-bold text-slate-900">Top Expat Neighborhoods</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified long-stay residential hubs with reliable internet, walkability, and amenities.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {neighborhoods.map((nbhd, idx) => {
              const matchingRows = airbnbRows.filter((r) => r.neighbourhood === nbhd.name);
              const publishableBySeason = new Map<string, DestinationAirbnbRow>();

              for (const row of matchingRows) {
                if (row.sample_n >= 8 && row.median_usd !== null && Number.isFinite(Number(row.median_usd))) {
                  publishableBySeason.set(row.season.toLowerCase(), row);
                }
              }

              const publishableLines = seasonOrder
                .map(({ key, label }) => {
                  const row = publishableBySeason.get(key);
                  if (!row || row.median_usd === null) return null;
                  const roundedPrice = Math.round(Number(row.median_usd)).toLocaleString('en-US');
                  return {
                    key,
                    text: `${label} — $${roundedPrice}/mo (${row.sample_n} listings)`,
                  };
                })
                .filter((item): item is { key: 'off' | 'shoulder' | 'peak'; text: string } => Boolean(item));

              const latestDateFormatted = getLatestSearchedOn(
                matchingRows.filter(
                  (r) => r.sample_n >= 8 && r.median_usd !== null && Number.isFinite(Number(r.median_usd))
                )
              ) || formatSearchedOnDate(matchingRows[0]?.searched_on);

              return (
                <div key={nbhd.name} className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-2">
                  <div className="text-[10px] font-bold text-teal-700 uppercase tracking-wider">
                    Enclave #{idx + 1}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{nbhd.name}</h3>
                  {nbhd.desc && (
                    <p className="text-xs text-slate-600 leading-relaxed">{nbhd.desc}</p>
                  )}
                  <div className="pt-2">
                    <a
                      href={`https://www.flatio.com/search?q=${encodeURIComponent(`${nbhd.name}, ${dest.city_name}`)}&subid=${dest.slug}-nbhd-${idx + 1}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Check Monthly Rentals &rarr;
                    </a>
                  </div>

                  {matchingRows.length > 0 && publishableLines.length > 0 ? (
                    <div className="mt-3 pt-3 border-t border-slate-200 space-y-1.5">
                      <h4 className="text-xs font-bold text-slate-900">
                        For slow travelers — Airbnb furnished studio/1BR
                      </h4>
                      <div className="space-y-0.5 text-xs text-slate-700">
                        {publishableLines.map((line) => (
                          <div key={line.key}>{line.text}</div>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                        How these are calculated: median monthly rate of entire-home studio/1-bedroom Airbnb listings in this neighbourhood, for a 28-night stay with monthly-stay discounts included. Average prices as of {latestDateFormatted}.
                      </p>
                    </div>
                  ) : matchingRows.length > 0 ? (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        For slow travelers — monthly-stay supply on Airbnb is very limited here.
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Researched Cost Breakdown (renders only when populated) */}
        <CityCostBreakdown dest={dest} />

        {/* Health insurance - budget separately (SafetyWing affiliate) */}
        <section className="rounded-xl bg-amber-400 p-6 sm:p-8 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-amber-400">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
              </svg>
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-black uppercase tracking-wide text-slate-900">Health Insurance Is NOT in These Numbers</h2>
              <p className="text-sm font-medium leading-relaxed text-slate-800">
                Our monthly costs exclude international health insurance — budget for it separately. SafetyWing&apos;s Nomad Insurance is built for long stays abroad.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <a href={`https://safetywing.com/nomad-insurance?referenceID=26642525&campaign=website-link&utm_campaign=website-link&utm_source=26642525&utm_medium=Ambassador&subid=${dest.slug}-card`} target="_blank" rel="noopener noreferrer sponsored" className="flex-1 rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-bold text-white hover:bg-slate-800">
              Nomad Insurance — Travel Medical &rarr;
            </a>
            <a href={`https://explore.safetywing.com/nomad-insurance-complete?selectedPlan=NOMAD_INSURANCE_COMPLETE&referenceID=26642525&campaign=website-link&utm_campaign=website-link&utm_source=26642525&utm_medium=Ambassador&subid=${dest.slug}-complete`} target="_blank" rel="noopener noreferrer sponsored" className="flex-1 rounded-lg bg-white px-4 py-3 text-center text-sm font-bold text-slate-900 hover:bg-amber-50">
              Nomad Insurance Complete — Full Health Cover &rarr;
            </a>
          </div>
          <p className="text-xs font-medium text-slate-700">
            We may earn a commission if you buy through these links, at no extra cost to you. See our <a href="/disclosure" className="underline hover:text-slate-900">affiliate disclosure</a>.
          </p>
        </section>

        {/* Compare & customize in the planner */}
        <CityPlannerCta
          currentSlug={dest.slug}
          cityName={dest.city_name}
          destinations={allDestinations}
        />

        {/* Visa & Stay Limits + Seasonality Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Visa & Stay Overview */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">Visa &amp; Tourist Stay Limits</h2>
              <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100">
                {dest.visa_ease}
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="border border-slate-200 p-3 rounded-lg text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Canadian Passport</div>
                  <div className="text-base font-black text-slate-900 mt-0.5">
                    {dest.tourist_stay_days_ca}
                  </div>
                  <div className="text-[10px] text-slate-500">days without extension</div>
                </div>

                <div className="border border-slate-200 p-3 rounded-lg text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">US Passport</div>
                  <div className="text-base font-black text-slate-900 mt-0.5">
                    {dest.tourist_stay_days_us}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {dest.slug === 'guam-usa-territory' ? 'US soil' : 'days without extension'}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-500">
              National Language: <span className="font-semibold text-slate-800">{dest.national_language}</span>
              {dest.english_proficiency < 65 && (
                <span className="block mt-1">
                  English is less common here.{' '}
                  <a
                    href={`https://www.babbel.com?subid=${dest.slug}-lang`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-teal-700 hover:underline"
                  >
                    Learn basic {dest.national_language} &rarr;
                  </a>
                </span>
              )}
            </div>
          </section>

          {/* Seasonality Strip */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">Seasonal Climate Windows</h2>
              <div className="space-y-2 text-xs">
                <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-lg">
                  <span className="font-bold text-emerald-900 uppercase text-[10px] block">
                    Peak Season (Best Weather / High Demand)
                  </span>
                  <span className="text-emerald-800 font-semibold">{dest.peak_season}</span>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg">
                  <span className="font-bold text-amber-900 uppercase text-[10px] block">
                    Shoulder Season (Value &amp; Fewer Crowds)
                  </span>
                  <span className="text-amber-800 font-semibold">{dest.shoulder_season}</span>
                </div>

                <div className="p-3 bg-slate-100 border border-slate-200 rounded-lg">
                  <span className="font-bold text-slate-700 uppercase text-[10px] block">
                    Off Season (Monsoon, Heat, or Winter)
                  </span>
                  <span className="text-slate-800 font-semibold">{dest.off_season}</span>
                </div>
              </div>
            </div>

          </section>
        </div>

        {/* FAQ — answers built from this city's own index data */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            {dest.city_name} Retirement FAQ
          </h2>
          <div className="space-y-4">
            {faqs.map((f) => (
              <div key={f.q} className="border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                <h3 className="text-sm font-bold text-slate-900">{f.q}</h3>
                <p className="text-sm text-slate-600 leading-relaxed mt-1">{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Related destinations — internal links to sibling cities */}
        {related.length > 0 ? (
          <section className="mt-12">
            <h2 className="text-xl font-bold text-slate-900">
              More Destinations Like {dest.city_name}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Other retirement destinations in {dest.country}
              {related.some((r) => r.country !== dest.country) ? ` and the wider ${dest.region} region` : ''}, ranked by our index.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
              {related.map((r) => {
                const img = getDestinationHeroImage(r.slug, r.region);
                return (
                  <a
                    key={r.slug}
                    href={`/city/${r.slug}`}
                    className="block bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-teal-600 hover:shadow-md transition"
                  >
                    <img
                      src={img.src}
                      alt={`${r.city_name}, ${r.country} — retirement destination`}
                      className="h-32 w-full object-cover"
                      loading="lazy"
                    />
                    <div className="p-4">
                      <div className="font-bold text-slate-900">
                        {r.city_name}, {r.country}
                      </div>
                      <div className="text-teal-700 font-semibold text-sm mt-0.5">
                        ${r.monthly_cost_usd.toLocaleString()}/mo typical cost
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Rank #{r.rank} of 200 · Healthcare {r.healthcare_score}/100 · Safety {r.safety_score}/100
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Video Dossier placeholder (bottom slot — only shown when this city has no video yet) */}
        {videoList.length === 0 ? (
          <section className="bg-slate-100 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
            <h3 className="text-sm font-bold text-slate-700">Video Dossier Coming Soon</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Our full on-the-ground cost and living analysis for {dest.city_name} is in production for{' '}
              <a
                href="https://youtube.com/@RoamRetireTV"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-teal-700 hover:underline"
              >
                @RoamRetireTV
              </a>
              .
            </p>
          </section>
        ) : null}
      </main>

      {/* Global Minimal Footer */}
      <footer className="border-t border-slate-200 bg-white mt-16 py-8 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            &copy; 2026 Roam and Retire. Verified relocation data.
          </div>
          <div className="flex items-center gap-4">
            <a href="/about" className="hover:text-slate-800">Scoring Methodology</a>
            <a href="/privacy" className="hover:text-slate-800">Privacy Policy</a>
            <a href="/terms" className="hover:text-slate-800">Terms of Use</a>
            <a href="/disclosure" className="hover:text-slate-800">FTC Disclosure</a>
          </div>
        </div>
      </footer>
    </div>
  );
}