'use client';

import React, { useState } from 'react';

export interface LiteDestination {
  slug: string;
  city_name: string;
  country: string;
}

// "Compare & customize" panel for city pages: deep-links into the Build Your
// Retirement planner with this city preselected (and a rival city loaded into
// the comparison when one is picked). The compare picker is type-to-search —
// a plain <select> with 199 options is unusable on a phone.
export default function CityPlannerCta({
  currentSlug,
  cityName,
  destinations,
}: {
  currentSlug: string;
  cityName: string;
  destinations: LiteDestination[];
}) {
  const others = destinations.filter((d) => d.slug !== currentSlug);
  const [other, setOther] = useState<string>(others[0]?.slug ?? '');
  const [text, setText] = useState<string | null>(null); // null = not editing
  const [open, setOpen] = useState(false);

  const selected = others.find((d) => d.slug === other) ?? null;
  const shown = text ?? (selected ? `${selected.city_name}, ${selected.country}` : '');
  const q = (text ?? '').trim().toLowerCase();
  const matches = !open
    ? []
    : q
      ? others.filter((d) =>
          `${d.city_name}, ${d.country}`.toLowerCase().includes(q)
        )
      : others;

  return (
    <section className="rounded-xl bg-teal-700 p-6 shadow-sm sm:p-8">
      <h2 className="text-xl font-bold text-white">
        What Would <span className="underline decoration-amber-400 decoration-4 underline-offset-4">Your</span> Life in {cityName} Cost?
      </h2>
      <p className="mt-1 text-sm text-teal-50">
        The numbers on this page are a typical retiree&apos;s month. Price your own version — your
        neighbourhood, your habits — or see this city side by side with another.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg bg-teal-800/60 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-amber-300">
            Customize your lifestyle
          </h3>
          <p className="mt-1 text-sm text-teal-50">
            Pick your neighbourhood, eating out, transport and more — the planner rebuilds the
            month around you.
          </p>
          <a
            href={`/planner?city=${currentSlug}`}
            className="mt-3 inline-block rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-teal-900 transition hover:bg-amber-300"
          >
            Build my {cityName} lifestyle &rarr;
          </a>
        </div>

        <div className="rounded-lg bg-teal-800/60 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-amber-300">
            Compare {cityName} with…
          </h3>
          <label className="sr-only" htmlFor="cta-compare-search">
            Search for a city to compare with {cityName}
          </label>
          <div className="relative mt-2">
            <input
              id="cta-compare-search"
              type="text"
              value={shown}
              placeholder="Search cities…"
              onFocus={() => {
                setText('');
                setOpen(true);
              }}
              onChange={(e) => {
                setText(e.target.value);
                setOpen(true);
              }}
              onBlur={() => {
                setTimeout(() => {
                  setOpen(false);
                  setText(null);
                }, 150);
              }}
              className="w-full rounded-lg border border-teal-600 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {open && (
              <div className="absolute z-30 mt-1 w-full max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
                {matches.map((d) => (
                  <button
                    key={d.slug}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOther(d.slug);
                      setText(null);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 text-sm transition-colors ${
                      d.slug === other
                        ? 'bg-teal-50 font-bold text-teal-900'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {d.city_name}, {d.country}
                  </button>
                ))}
                {matches.length === 0 && (
                  <p className="px-3 py-3 text-sm text-slate-500">No matches for that search.</p>
                )}
              </div>
            )}
          </div>
          <a
            href={`/planner?city=${currentSlug}&compare=${other}`}
            className="mt-3 inline-block rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-teal-900 transition hover:bg-amber-300"
          >
            Compare side by side &rarr;
          </a>
        </div>
      </div>
    </section>
  );
}
