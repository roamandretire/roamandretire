'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { GlobeDestinationItem } from './GlobeExplorer';

const GlobeExplorer = dynamic(() => import('./GlobeExplorer'), { ssr: false });

interface Props {
  destinations: GlobeDestinationItem[];
}

export default function GlobeHeroSection({ destinations }: Props) {
  const [rotating, setRotating] = useState(true);

  return (
    <section className="relative overflow-hidden border-b border-slate-800 bg-slate-950">
      <GlobeExplorer
        destinations={destinations}
        autoRotateEnabled={rotating}
        onAutoRotateChange={setRotating}
      />

      {/* Headline overlay — pointer events pass through to the globe
          everywhere except on the two buttons */}
      <div className="pointer-events-none absolute inset-0 flex items-start">
        <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 text-center space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/30 text-white text-xs font-semibold">
            <span>200 Verified Global Hubs</span>
            <span className="text-teal-300">•</span>
            <span>Data as of Nov 2026</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white max-w-3xl mx-auto leading-tight">
            The Data-Driven Index for Slow Travel &amp; Global Living
          </h1>

          <p className="text-base sm:text-lg text-slate-200 max-w-2xl mx-auto font-normal">
            Filter 200 international retirement and extended-stay destinations by monthly budget,
            healthcare quality, safety scores, and verified passport stay limits.
          </p>

          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRotating((r) => !r)}
              className="bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
            >
              {rotating ? 'Pause the Globe' : 'Spin the Globe'}
            </button>
            <Link
              href="/planner"
              className="bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
            >
              Build Your Retirement →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
