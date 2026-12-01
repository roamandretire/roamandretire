import { Suspense } from 'react';
import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import type { Destination } from '@/types/destination';
import RetirementPlanner from '@/components/RetirementPlanner';

const PLANNER_TITLE = 'Compare Destinations & Plan Your Life Abroad — Roam and Retire';
const PLANNER_DESCRIPTION =
  'Pick a city, tune the lifestyle, and see what your month actually costs — built from real local price data for 200 destinations worldwide.';

export const metadata: Metadata = {
  title: PLANNER_TITLE,
  description: PLANNER_DESCRIPTION,
  alternates: {
    canonical: 'https://www.roamandretire.com/planner',
  },
  openGraph: {
    title: PLANNER_TITLE,
    description: PLANNER_DESCRIPTION,
    type: 'website',
    url: 'https://www.roamandretire.com/planner',
    siteName: 'Roam and Retire',
    images: [
      {
        url: '/og-default.jpg',
        width: 1200,
        height: 630,
        alt: 'Roam and Retire — Compare Destinations & Plan Your Life Abroad planner',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PLANNER_TITLE,
    description: PLANNER_DESCRIPTION,
    images: ['/og-default.jpg'],
  },
};

// Next.js Cache Components helper: caches database response
async function getDestinations(): Promise<Destination[]> {
  'use cache';
  const { data, error } = await supabase
    .from('destinations')
    .select('*')
    .order('rank', { ascending: true });

  if (error) {
    console.error('Supabase query error:', error);
    return [];
  }

  return (data ?? []) as Destination[];
}

function PlannerSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-44 bg-slate-100 rounded-xl border border-slate-200" />
      <div className="h-44 bg-slate-100 rounded-xl border border-slate-200" />
      <div className="h-44 bg-slate-100 rounded-xl border border-slate-200" />
    </div>
  );
}

async function PlannerContainer({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; compare?: string }>;
}) {
  const sp = await searchParams;
  const destinations = await getDestinations();
  return (
    <RetirementPlanner
      destinations={destinations}
      initialCitySlug={sp.city}
      initialCompareSlug={sp.compare}
    />
  );
}

export default function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; compare?: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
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
              href="https://youtube.com/@RoamRetireTV"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg transition-colors"
            >
              YouTube
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
          Compare Destinations & Plan Your Life Abroad
        </h1>
        <p className="mt-2 text-base text-slate-600 max-w-2xl">
          Pick a city, tune the lifestyle, and see what your month actually costs — built from our
          real local price data for 200 destinations.
        </p>

        <Suspense fallback={<PlannerSkeleton />}>
          <PlannerContainer searchParams={searchParams} />
        </Suspense>
      </main>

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
