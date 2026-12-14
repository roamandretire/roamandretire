'use client';

import React, { useState, useMemo } from 'react';
import type { Destination } from '@/types/destination';
import { getDestinationHeroImage } from '@/lib/destination-media';

interface Props {
  initialDestinations: Destination[];
}

type PassportFilter = 'all' | 'ca_90' | 'ca_180' | 'us_90' | 'us_180';
type Mode = 'retiree' | 'remote_worker';

// Slider ceiling per mode: every lease price sits under $3,500. Furnished
// monthly prices run higher, so Remote Worker mode gets a $5,000 cap
// (Nathan's choice, Dec 14, 2026 — shows 193 of 200; only the priciest few,
// e.g. Barcelona at $6,972, stay above it).
const COST_CAP: Record<Mode, number> = { retiree: 3500, remote_worker: 5000 };

// Stay values are sometimes a bare number of days ("90") and sometimes a full
// phrase ("90 (eVisa)", "Unlimited"). Only bare numbers get the "d" suffix.
const formatStay = (v: string) => (/^\d+$/.test(v.trim()) ? `${v.trim()}d` : v);

export default function InteractiveMatrix({ initialDestinations }: Props) {
  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [mode, setMode] = useState<Mode>('retiree');
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [maxMonthlyCost, setMaxMonthlyCost] = useState<number>(3500);
  const [passportFilter, setPassportFilter] = useState<PassportFilter>('all');
  // Mobile slider lock: on touch screens the slider stays covered (inert) until it is
  // deliberately tapped, so a scrolling thumb can never drag it. Desktop is unaffected.
  const [costSliderArmed, setCostSliderArmed] = useState(false);

  // Extract unique regions dynamically, with counts for the dropdown
  const regions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of initialDestinations) {
      if (d.region) counts.set(d.region, (counts.get(d.region) ?? 0) + 1);
    }
    return [
      { name: 'All', count: initialDestinations.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
  }, [initialDestinations]);

  const searching = searchQuery.trim().length > 0;

  // Core Filtering Logic (Adhering to frontend_build_notes.md)
  const filteredDestinations = useMemo(() => {
    return initialDestinations.filter((item) => {
      // 1. Search Query (matches city name, country, slug, or expat neighbourhood)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.city_name.toLowerCase().includes(q);
        const matchesCountry = item.country.toLowerCase().includes(q);
        const matchesSlug = item.slug.toLowerCase().includes(q);
        const matchesHood = [
          item.expat_neighborhood_1,
          item.expat_neighborhood_2,
          item.expat_neighborhood_3,
        ].some((n) => n && n.toLowerCase().includes(q));
        if (!matchesName && !matchesCountry && !matchesSlug && !matchesHood) return false;
      }

      // 2. Region Filter (a search always looks across every region)
      if (!searchQuery.trim() && selectedRegion !== 'All' && item.region !== selectedRegion) {
        return false;
      }

      // 3. Monthly Cost Ceiling — follows the selected mode's price.
      // Retiree mode uses the long-term lease price; Remote Worker mode uses the
      // furnished monthly price (a city with no monthly price passes only when
      // the slider is at its maximum, i.e. no limit).
      if (mode === 'retiree') {
        if (item.monthly_cost_usd > maxMonthlyCost) return false;
      } else {
        if (item.monthly_stay_cost_usd === null) {
          if (maxMonthlyCost < COST_CAP.remote_worker) return false;
        } else if (item.monthly_stay_cost_usd > maxMonthlyCost) {
          return false;
        }
      }

      // 4. Passport & Tourist Stay Days (Rule #1: Guam NULL stay_days_us_num passes any US filter)
      if (passportFilter === 'ca_90') {
        if (!item.stay_days_ca_num || item.stay_days_ca_num < 90) return false;
      } else if (passportFilter === 'ca_180') {
        if (!item.stay_days_ca_num || item.stay_days_ca_num < 180) return false;
      } else if (passportFilter === 'us_90') {
        // NULL for Guam = Unlimited -> passes unconditionally
        if (item.slug !== 'guam-usa-territory') {
          if (!item.stay_days_us_num || item.stay_days_us_num < 90) return false;
        }
      } else if (passportFilter === 'us_180') {
        // NULL for Guam = Unlimited -> passes unconditionally
        if (item.slug !== 'guam-usa-territory') {
          if (!item.stay_days_us_num || item.stay_days_us_num < 180) return false;
        }
      }

      return true;
    }).sort((a, b) => {
      // The grid is ordered by the selected mode's ranking
      if (mode === 'retiree') return a.rank - b.rank;
      const rankA = a.remote_worker_rank ?? Infinity;
      const rankB = b.remote_worker_rank ?? Infinity;
      return rankA - rankB;
    });
  }, [
    initialDestinations,
    searchQuery,
    mode,
    selectedRegion,
    maxMonthlyCost,
    passportFilter,
  ]);

  // Switching mode: if the slider was at the old mode's cap (no limit), move it
  // to the new mode's cap so the default still shows every city; a custom
  // limit the visitor set carries over, clamped to the new cap.
  const switchMode = (next: Mode) => {
    if (maxMonthlyCost >= COST_CAP[mode] || maxMonthlyCost > COST_CAP[next]) {
      setMaxMonthlyCost(COST_CAP[next]);
    }
    setMode(next);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setMode('retiree');
    setSelectedRegion('All');
    setMaxMonthlyCost(3500);
    setPassportFilter('all');
  };

  return (
    <div className="space-y-8">
      {/* Search & Top Controls - sticky, so search and the mode selector stay reachable while scrolling */}
      <div className="sticky top-16 z-20 bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="w-full md:w-96 relative">
            <input
              type="text"
              placeholder="Search by city, country or neighbourhood..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-4 py-2 pr-8 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-sm font-bold text-slate-400 hover:text-slate-700"
              >
                &times;
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase">I am a:</span>
              <select
                value={mode}
                onChange={(e) => switchMode(e.target.value as Mode)}
                className="text-sm bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="retiree">Retiree</option>
                <option value="remote_worker">Remote Worker</option>
              </select>
            </div>

            <button
              onClick={resetFilters}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 underline px-2 py-1"
            >
              Reset Filters
            </button>
          </div>
        </div>
        {searching && (
          <p className="text-xs text-slate-500">
            Searching all {initialDestinations.length} destinations — clear the search to use the
            region filter.
          </p>
        )}
      </div>

      {/* Cost Slider, Region & Passport Filters */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Max Cost Slider — filters on the selected mode's price */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-medium text-slate-700">
              <span>Max Monthly Cost</span>
              <span className="font-bold text-teal-700">${maxMonthlyCost.toLocaleString()} / mo</span>
            </div>
            <div className="relative py-2.5 -my-1.5">
              <input
              type="range"
              min="500"
              max={COST_CAP[mode]}
              step="50"
              value={maxMonthlyCost}
              onChange={(e) => setMaxMonthlyCost(Number(e.target.value))}
              className="w-full accent-teal-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
            />
              {!costSliderArmed && (
                <button
                  type="button"
                  aria-label="Tap to adjust max monthly cost"
                  onClick={() => setCostSliderArmed(true)}
                  className="absolute inset-0 h-full w-full md:hidden"
                />
              )}
            </div>
            {costSliderArmed && (
              <button
                type="button"
                onClick={() => setCostSliderArmed(false)}
                className="text-[10px] font-semibold text-teal-700 underline md:hidden"
              >
                Done — lock this slider
              </button>
            )}
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>$500</span>
              <span>${COST_CAP[mode].toLocaleString()}+</span>
            </div>
            <p className="text-[10px] text-slate-400">
              {mode === 'retiree'
                ? 'Filters on the long-term lease price'
                : 'Filters on the furnished monthly price'}
            </p>
          </div>

          {/* Region Dropdown */}
          <div className={`space-y-2 ${searching ? 'pointer-events-none opacity-50' : ''}`}>
            <div className="text-xs font-medium text-slate-700">Region</div>
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {regions.map((r) => (
                <option key={r.name} value={r.name}>
                  {r.name === 'All' ? `Worldwide (${r.count})` : `${r.name} (${r.count})`}
                </option>
              ))}
            </select>
          </div>

          {/* Passport Stay Days Dropdown */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700">Passport Tourist Stay</div>
            <select
              value={passportFilter}
              onChange={(e) => setPassportFilter(e.target.value as PassportFilter)}
              className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="all">Any Stay Length</option>
              <option value="ca_90">Canada: 90+ Days Visa-Free/e-Visa</option>
              <option value="ca_180">Canada: 180 Days Visa-Free</option>
              <option value="us_90">USA: 90+ Days (incl. Guam)</option>
              <option value="us_180">USA: 180 Days (incl. Guam)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results Header */}
      <div className="flex justify-between items-center px-1">
        <h2 className="text-sm font-semibold text-slate-600">
          Showing <span className="text-slate-900 font-bold">{filteredDestinations.length}</span> destinations
          {searching && <> for &ldquo;{searchQuery.trim()}&rdquo;</>}
        </h2>
      </div>

      {/* Responsive Destination Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredDestinations.map((dest) => {
          const hasRW = dest.remote_worker_rank !== null && dest.monthly_stay_cost_usd !== null;
          // Remote Worker mode leads with the Remote Worker bubble
          const rwFirst = mode === 'remote_worker' && hasRW;

          const retireeBubble = (
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#dbe4ee] bg-[#edf2f7] px-3.5 py-2.5 h-[84px]">
              <div className="flex items-center gap-2 flex-none">
                <span className="text-xl font-extrabold text-slate-900">#{dest.rank}</span>
                <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">Retiree</span>
              </div>
              <div className="text-right max-w-[54%]">
                <div className="text-lg font-extrabold text-slate-900">${dest.monthly_cost_usd.toLocaleString()}</div>
                <div className="text-[9px] font-semibold uppercase tracking-[0.06em] text-slate-400 leading-relaxed">USD / Month · Long-Term Lease</div>
              </div>
            </div>
          );

          const remoteWorkerBubble = hasRW ? (
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#dbe4ee] bg-[#edf2f7] px-3.5 py-2.5 h-[84px]">
              <div className="flex items-center gap-2 flex-none">
                <span className="text-xl font-extrabold text-slate-900">#{dest.remote_worker_rank}</span>
                <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">Remote Worker</span>
              </div>
              <div className="text-right max-w-[54%]">
                <div className="text-lg font-extrabold text-slate-900">${dest.monthly_stay_cost_usd!.toLocaleString()}</div>
                <div className="text-[9px] font-semibold uppercase tracking-[0.06em] text-slate-400 leading-relaxed">USD / Month · Furnished Monthly Rental</div>
              </div>
            </div>
          ) : null;

          return (
            <div
              key={dest.slug}
              className="group relative bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <img
                src={getDestinationHeroImage(dest.slug, dest.region).src}
                alt={`${dest.city_name}, ${dest.country}`}
                loading="lazy"
                className="w-full aspect-video object-cover"
              />
              <div className="p-5 space-y-4">
                {/* Lead bubble: whichever mode is selected */}
                {rwFirst ? remoteWorkerBubble : retireeBubble}

                {/* City Line */}
                <div className="flex items-baseline justify-center gap-1.5 px-0.5">
                  <h3 className="font-serif text-xl font-bold text-slate-900 group-hover:text-teal-800 group-hover:underline"><a href={`/city/${dest.slug}`} className="after:absolute after:inset-0">{dest.city_name}</a></h3>
                  <span className="text-[13px] text-slate-300">•</span>
                  <span className="text-xs font-medium text-slate-500">{dest.region}</span>
                </div>

                {/* Second bubble */}
                {rwFirst ? retireeBubble : remoteWorkerBubble}

                {/* Pitch */}
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                  {dest.why_retirees_pick_it}
                </p>

                {/* 4 Score Highlights */}
                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center">
                  <div className="bg-slate-50 p-1.5 rounded">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Health</div>
                    <div className="text-xs font-bold text-slate-800">{dest.healthcare_score}</div>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Safety</div>
                    <div className="text-xs font-bold text-slate-800">{dest.safety_score}</div>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Visa</div>
                    <div className="text-xs font-bold text-slate-800">{dest.visa_friendliness_score}</div>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">English</div>
                    <div className="text-xs font-bold text-slate-800">{dest.english_proficiency}</div>
                  </div>
                </div>

                {/* Expat Neighborhoods (Rule #2: Only render populated slots) */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Expat Areas
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {dest.expat_neighborhood_1 && (
                      <span className="text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded border border-teal-100">
                        {dest.expat_neighborhood_1}
                      </span>
                    )}
                    {dest.expat_neighborhood_2 && (
                      <span className="text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded border border-teal-100">
                        {dest.expat_neighborhood_2}
                      </span>
                    )}
                    {dest.expat_neighborhood_3 && (
                      <span className="text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded border border-teal-100">
                        {dest.expat_neighborhood_3}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Card Footer: Visa & Stay Badges */}
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700">Stay:</span>
                  <span className="text-[11px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                    CA: {formatStay(dest.tourist_stay_days_ca)}
                  </span>
                  <span className="text-[11px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                    US: {formatStay(dest.tourist_stay_days_us)}
                  </span>
                </div>

                {/* ASCII slug routing key */}
                <a
                  href={`/city/${dest.slug}`}
                  className="font-bold text-teal-700 hover:text-teal-900 text-xs"
                >
                  View Dossier &rarr;
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {filteredDestinations.length === 0 && (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-slate-300">
          <p className="text-slate-500 text-sm">
            {searching ? (
              <>No destinations match &ldquo;{searchQuery.trim()}&rdquo;.</>
            ) : (
              'No destinations match your exact criteria.'
            )}
          </p>
          {searching ? (
            <button
              onClick={() => setSearchQuery('')}
              className="mt-3 text-xs font-semibold text-teal-700 hover:underline"
            >
              Clear search
            </button>
          ) : (
            <button
              onClick={resetFilters}
              className="mt-3 text-xs font-semibold text-teal-700 hover:underline"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}