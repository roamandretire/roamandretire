'use client';

import React, { useState } from 'react';

export interface LiteDestination {
  slug: string;
  city_name: string;
  country: string;
}

// "Compare & customize" panel for city pages: deep-links into the Build Your
// Retirement planner with this city preselected (and a rival city loaded into
// the comparison when one is picked).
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
          <label className="sr-only" htmlFor="cta-compare-select">
            Pick a city to compare with {cityName}
          </label>
          <select
            id="cta-compare-select"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            className="mt-2 w-full rounded-lg border border-teal-600 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            {others.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.city_name}, {d.country}
              </option>
            ))}
          </select>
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
