'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Destination } from '@/types/destination';
import { getDestinationHeroImage } from '@/lib/destination-media';
import { HOME_CITIES } from '@/lib/home-cities';
import type { HomeCity } from '@/lib/home-cities';

const WEEKS_PER_MONTH = 52 / 12;

function fmt(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

function price(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

interface NbhdOption {
  name: string;
  rent: number;
}

function neighbourhoodOptions(d: Destination): NbhdOption[] {
  const raw: Array<{ name: string | null; low: number | null; high: number | null }> = [
    { name: d.expat_neighborhood_1, low: d.nbhd_1_rent_low_usd, high: d.nbhd_1_rent_high_usd },
    { name: d.expat_neighborhood_2, low: d.nbhd_2_rent_low_usd, high: d.nbhd_2_rent_high_usd },
    { name: d.expat_neighborhood_3, low: d.nbhd_3_rent_low_usd, high: d.nbhd_3_rent_high_usd },
  ];
  const out: NbhdOption[] = [];
  for (const r of raw) {
    if (!r.name) continue;
    const lo = price(r.low);
    const hi = price(r.high);
    const rent = lo !== null && hi !== null ? (lo + hi) / 2 : lo ?? hi;
    if (rent !== null) out.push({ name: r.name, rent });
  }
  return out;
}

interface ControlDefaults {
  housingChoice: string; // 'citywide' or 'nbhd-<index>'
  rentSlider: number;
  mealsOut: number;
  dinners: number;
  cappuccinos: number;
  beers: number;
  transportMode: 'pass' | 'rides';
  rides: number;
  gym: boolean;
  cinemaVisits: number;
}

function defaultsFor(d: Destination): ControlDefaults {
  const nbhds = neighbourhoodOptions(d);
  const items = d.cost_items_json ?? {};
  return {
    housingChoice: nbhds.length > 0 ? 'nbhd-0' : 'citywide',
    rentSlider: Math.round(d.monthly_cost_usd * 0.4),
    mealsOut: 3,
    dinners: 2,
    cappuccinos: 3,
    beers: 2,
    transportMode: price(items.transport_pass) !== null ? 'pass' : 'rides',
    rides: 10,
    gym: true,
    cinemaVisits: 1,
  };
}

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  inputMax?: number;
  disabled?: boolean;
  disabledNote?: string;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commitDraft = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft));
    if (Number.isFinite(n)) {
      props.onChange(Math.max(0, Math.min(props.inputMax ?? 999, n)));
    }
    setDraft(null);
  };
  return (
    <div className={props.disabled ? 'opacity-50' : ''}>
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-semibold text-slate-800">{props.label}</label>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <input
            type="number"
            min={0}
            max={props.inputMax ?? 999}
            value={draft ?? String(props.value)}
            disabled={props.disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:cursor-not-allowed"
          />
          <span className="text-sm font-semibold text-slate-500">{props.unit}</span>
        </span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="w-full accent-teal-600 mt-1.5 disabled:cursor-not-allowed"
      />
      {props.disabled && props.disabledNote && (
        <p className="text-xs text-slate-500 mt-1">{props.disabledNote}</p>
      )}
    </div>
  );
}

function buildFor(
  d: Destination,
  c: ControlDefaults,
  isBase: boolean
): { lines: Array<{ label: string; amount: number }>; total: number } {
  const items = d.cost_items_json ?? {};
  const nbhds = neighbourhoodOptions(d);
  const citywideRent = Math.round(d.monthly_cost_usd * 0.4);

  let housing: number;
  if (nbhds.length > 0 && c.housingChoice.startsWith('nbhd-')) {
    const idx = Number(c.housingChoice.split('-')[1]);
    housing = nbhds[idx]?.rent ?? citywideRent;
  } else if (nbhds.length > 0 || !isBase) {
    housing = citywideRent;
  } else {
    housing = c.rentSlider;
  }

  const pMeal = price(items.inexpensive_meal);
  const pDinner = price(items.meal_for_two_midrange);
  const eatingOut =
    (pMeal !== null ? c.mealsOut * pMeal * WEEKS_PER_MONTH : 0) +
    (pDinner !== null ? c.dinners * pDinner : 0);

  const pCapp = price(items.cappuccino);
  const pBeer = price(items.local_beer);
  const coffeeDrinks =
    (pCapp !== null ? c.cappuccinos * pCapp * WEEKS_PER_MONTH : 0) +
    (pBeer !== null ? c.beers * pBeer * WEEKS_PER_MONTH : 0);

  const pPass = price(items.transport_pass);
  const pRide = price(items.local_ride);
  const gettingAround =
    c.transportMode === 'pass' && pPass !== null
      ? pPass
      : pRide !== null
        ? c.rides * pRide
        : 0;

  const homeBasics =
    (price(items.utilities_85m2) ?? 0) +
    (price(items.internet) ?? 0) +
    (price(items.mobile_plan) ?? 0);

  const groceries = d.monthly_cost_usd * 0.3;

  const pGym = price(items.fitness_club);
  const pCinema = price(items.cinema);
  const healthLeisure =
    (c.gym && pGym !== null ? pGym : 0) +
    (pCinema !== null ? c.cinemaVisits * pCinema : 0);

  const lines = [
    { label: 'Housing', amount: housing },
    { label: 'Eating out', amount: eatingOut },
    { label: 'Coffee & drinks', amount: coffeeDrinks },
    { label: 'Getting around', amount: gettingAround },
    { label: 'Utilities, internet & phone', amount: homeBasics },
    { label: 'Groceries & essentials', amount: groceries },
    { label: 'Health & leisure', amount: healthLeisure },
  ];
  return { lines, total: lines.reduce((sum, l) => sum + l.amount, 0) };
}

function buildForHome(
  h: HomeCity,
  c: ControlDefaults
): { lines: Array<{ label: string; amount: number }>; total: number } | null {
  const rent = price(h.rent_1br_usd);
  const items = h.cost_items;
  if (rent === null || Object.values(items).every((v) => price(v) === null)) return null;

  const pMeal = price(items.inexpensive_meal);
  const pDinner = price(items.meal_for_two_midrange);
  const eatingOut =
    (pMeal !== null ? c.mealsOut * pMeal * WEEKS_PER_MONTH : 0) +
    (pDinner !== null ? c.dinners * pDinner : 0);

  const pCapp = price(items.cappuccino);
  const pBeer = price(items.local_beer);
  const coffeeDrinks =
    (pCapp !== null ? c.cappuccinos * pCapp * WEEKS_PER_MONTH : 0) +
    (pBeer !== null ? c.beers * pBeer * WEEKS_PER_MONTH : 0);

  const pPass = price(items.transport_pass);
  const pRide = price(items.local_ride);
  const gettingAround =
    c.transportMode === 'pass' && pPass !== null
      ? pPass
      : pRide !== null
        ? c.rides * pRide
        : 0;

  const homeBasics =
    (price(items.utilities_85m2) ?? 0) +
    (price(items.internet) ?? 0) +
    (price(items.mobile_plan) ?? 0);

  const pGym = price(items.fitness_club);
  const pCinema = price(items.cinema);
  const healthLeisure =
    (c.gym && pGym !== null ? pGym : 0) +
    (pCinema !== null ? c.cinemaVisits * pCinema : 0);

  const nonGrocery = rent + eatingOut + coffeeDrinks + gettingAround + homeBasics + healthLeisure;
  const monthly = price(h.monthly_cost_usd);
  // Where Numbeo publishes no monthly total for the home city, set the
  // groceries allowance at 30% of the resulting build total instead of
  // 30% of the (unknown) monthly index figure.
  const groceries = monthly !== null ? monthly * 0.3 : (nonGrocery * 0.3) / 0.7;

  const lines = [
    { label: 'Housing', amount: rent },
    { label: 'Eating out', amount: eatingOut },
    { label: 'Coffee & drinks', amount: coffeeDrinks },
    { label: 'Getting around', amount: gettingAround },
    { label: 'Utilities, internet & phone', amount: homeBasics },
    { label: 'Groceries & essentials', amount: groceries },
    { label: 'Health & leisure', amount: healthLeisure },
  ];
  return { lines, total: lines.reduce((sum, l) => sum + l.amount, 0) };
}

const NO_DATA_NOTE = 'No local price data — included in the base allowance instead';

interface SearchOption {
  value: string;
  label: string;
  hint?: string;
}

// Type-to-search single-select used for the long lists on this page (compare
// cities, home country). A plain <select> with ~200 options is unusable on a
// phone; this mirrors the main city picker's search behaviour in a compact
// control: focus it, type to filter, tap a result.
function SearchSelect({
  options,
  value,
  onChange,
  placeholder,
  clearable = false,
}: {
  options: SearchOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  clearable?: boolean;
}) {
  const [text, setText] = useState<string | null>(null); // null = not editing
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) ?? null;
  const shown = text ?? selected?.label ?? '';
  const q = (text ?? '').trim().toLowerCase();
  const matches = !open
    ? []
    : q
      ? options.filter((o) => o.label.toLowerCase().includes(q))
      : options;

  return (
    <div className="relative">
      <input
        type="text"
        value={shown}
        placeholder={placeholder}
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
        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
      />
      {clearable && value && (
        <button
          type="button"
          aria-label="Clear selection"
          onMouseDown={(e) => {
            e.preventDefault();
            onChange('');
            setText(null);
            setOpen(false);
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-1.5 text-base leading-none text-slate-400 hover:text-slate-700"
        >
          &times;
        </button>
      )}
      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
          {matches.map((o) => (
            <button
              key={o.value}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(o.value);
                setText(null);
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 text-sm flex items-baseline justify-between gap-2 transition-colors ${
                o.value === value
                  ? 'bg-teal-50 font-bold text-teal-900'
                  : 'hover:bg-slate-50 text-slate-700'
              }`}
            >
              <span>{o.label}</span>
              {o.hint && (
                <span className="text-xs text-slate-500 whitespace-nowrap">{o.hint}</span>
              )}
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-3 py-3 text-sm text-slate-500">No matches for that search.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function RetirementPlanner({
  destinations,
  initialCitySlug,
  initialCompareSlug,
}: {
  destinations: Destination[];
  initialCitySlug?: string;
  initialCompareSlug?: string;
}) {
  const defaultCity = useMemo(
    () =>
      destinations.find((d) => d.slug === initialCitySlug) ??
      destinations.find((d) => d.slug === 'chiang-mai-thailand') ??
      destinations[0],
    [destinations, initialCitySlug]
  );

  const [slug, setSlug] = useState<string>(defaultCity?.slug ?? '');
  const [query, setQuery] = useState('');
  const [controls, setControls] = useState<ControlDefaults>(() =>
    defaultCity ? defaultsFor(defaultCity) : {
      housingChoice: 'citywide', rentSlider: 0, mealsOut: 3, dinners: 2,
      cappuccinos: 3, beers: 2, transportMode: 'rides', rides: 10, gym: true, cinemaVisits: 1,
    }
  );

  const [compareSlugs, setCompareSlugs] = useState<string[]>(() => {
    const c = initialCompareSlug;
    return c && c !== defaultCity?.slug && destinations.some((d) => d.slug === c) ? [c] : [];
  });
  const [homeCountry, setHomeCountry] = useState<string>('Canada');

  const city = useMemo(
    () => destinations.find((d) => d.slug === slug) ?? defaultCity,
    [destinations, slug, defaultCity]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return destinations;
    return destinations.filter(
      (d) =>
        d.city_name.toLowerCase().includes(q) || d.country.toLowerCase().includes(q)
    );
  }, [destinations, query]);

  if (!city) {
    return (
      <p className="text-slate-600">
        Destination data is unavailable right now — please check back shortly.
      </p>
    );
  }

  const items = city.cost_items_json ?? {};
  const nbhds = neighbourhoodOptions(city);
  const citywideRent = Math.round(city.monthly_cost_usd * 0.4);

  const selectCity = (d: Destination) => {
    setSlug(d.slug);
    setControls(defaultsFor(d));
    setQuery('');
  };

  const set = <K extends keyof ControlDefaults>(key: K, value: ControlDefaults[K]) =>
    setControls((c) => ({ ...c, [key]: value }));

  // ---- Prices for control captions / disabled states --------------------
  const pMeal = price(items.inexpensive_meal);
  const pDinner = price(items.meal_for_two_midrange);
  const pCapp = price(items.cappuccino);
  const pBeer = price(items.local_beer);
  const pPass = price(items.transport_pass);
  const pRide = price(items.local_ride);
  const pUtil = price(items.utilities_85m2);
  const pNet = price(items.internet);
  const pMobile = price(items.mobile_plan);
  const homeBasics = (pUtil ?? 0) + (pNet ?? 0) + (pMobile ?? 0);
  const homeBasicsParts: string[] = [];
  if (pUtil !== null) homeBasicsParts.push(`Utilities ${fmt(pUtil)}`);
  if (pNet !== null) homeBasicsParts.push(`Internet ${fmt(pNet)}`);
  if (pMobile !== null) homeBasicsParts.push(`Phone ${fmt(pMobile)}`);
  const pGym = price(items.fitness_club);
  const pCinema = price(items.cinema);

  const { lines, total } = buildFor(city, controls, true);

  const effectiveCompareSlugs = compareSlugs.filter((cs) => cs !== city.slug);
  const compareBuilds = effectiveCompareSlugs
    .map((cs) => destinations.find((d) => d.slug === cs))
    .filter((d): d is Destination => Boolean(d))
    .map((d) => ({ dest: d, build: buildFor(d, controls, false) }));

  const homeCity = useMemo(
    () => HOME_CITIES.find((h) => h.country === homeCountry) ?? null,
    [homeCountry]
  );
  const homeBuild = homeCity ? buildForHome(homeCity, controls) : null;

  const safetyWingUrl = `https://safetywing.com/nomad-insurance?referenceID=26642525&campaign=website-link&utm_campaign=website-link&utm_source=26642525&utm_medium=Ambassador&subid=${city.slug}-planner`;

  // The site's 10 scorecard categories, in the same order as the city guide pages.
  // Home cities carry the same scores except Visa Friendliness, which does not
  // apply to a visitor's own country (null renders as an em dash).
  const scoreRows: {
    label: string;
    get: (d: Destination) => number;
    home: (h: HomeCity) => number | null;
  }[] = [
    { label: 'Cost of Living', get: (d) => d.cost_of_living_score, home: (h) => h.scores.cost_of_living },
    { label: 'Healthcare Quality', get: (d) => d.healthcare_score, home: (h) => h.scores.healthcare },
    { label: 'Safety & Security', get: (d) => d.safety_score, home: (h) => h.scores.safety },
    { label: 'Climate & Weather', get: (d) => d.climate_score, home: (h) => h.scores.climate },
    { label: 'Visa Friendliness', get: (d) => d.visa_friendliness_score, home: () => null },
    { label: 'Expat Community', get: (d) => d.expat_community_score, home: (h) => h.scores.expat_community },
    { label: 'Infrastructure', get: (d) => d.infrastructure_score, home: (h) => h.scores.infrastructure },
    { label: 'English Proficiency', get: (d) => d.english_proficiency, home: (h) => h.scores.english },
    { label: 'Entertainment & Nightlife', get: (d) => d.entertainment_nightlife_score, home: (h) => h.scores.entertainment_nightlife },
    { label: 'Dating Score', get: (d) => d.dating_score, home: (h) => h.scores.dating },
  ];

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(
      new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    );
  }, []);

  const heroImage = getDestinationHeroImage(city.slug, city.region).src;

  return (
    <div>
      {/* Mobile sticky total bar */}
      <div className="lg:hidden sticky top-16 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-white/95 backdrop-blur border-b border-slate-200 flex items-baseline justify-between">
        <span className="text-sm font-semibold text-slate-700 truncate">
          {city.city_name}, {city.country}
        </span>
        <span className="text-lg font-black text-slate-900 whitespace-nowrap">
          {fmt(total)}<span className="text-xs font-semibold text-slate-500"> /mo</span>
        </span>
      </div>

      {/* Home country baseline */}
      <section className="mb-8 bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900">Start here: Where do you live now?</h2>
        <p className="mt-1 text-sm text-slate-600">
          Pick your home country and we&apos;ll price the lifestyle you build below in its biggest
          city too — so you can see what the same life costs at home.
        </p>
        <div className="mt-3">
          <SearchSelect
            placeholder="Search your home country…"
            value={homeCountry}
            options={HOME_CITIES.map((h) => ({
              value: h.country,
              label: `${h.country} — ${h.city_name}`,
            }))}
            onChange={(v) => {
              if (v) setHomeCountry(v);
            }}
          />
        </div>
        {homeCity && homeBuild ? (
          <p className="mt-3 rounded-lg bg-teal-50 border border-teal-100 px-3 py-2.5 text-sm text-slate-700">
            Your lifestyle in <span className="font-bold text-slate-900">{homeCity.city_name}</span>{' '}
            costs about <span className="font-bold text-slate-900">{fmt(homeBuild.total)}/mo</span>.
            The same build in {city.city_name} is {fmt(total)}/mo —{' '}
            {homeBuild.total - total > 0 ? (
              <span className="font-bold text-teal-700">
                {fmt(homeBuild.total - total)} less every month ({fmt((homeBuild.total - total) * 12)} a
                year)
              </span>
            ) : homeBuild.total - total < 0 ? (
              <span className="font-bold text-red-600">
                {fmt(total - homeBuild.total)} more every month
              </span>
            ) : (
              <span className="font-bold text-slate-900">about the same</span>
            )}
            . It updates as you build below.
          </p>
        ) : homeCity ? (
          <p className="mt-3 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 text-sm text-slate-600">
            We don&apos;t have reliable price data for {homeCity.city_name}, {homeCity.country} yet,
            so there&apos;s no home comparison for this one — the rest of the planner works as usual.
          </p>
        ) : null}
      </section>

          {/* City picker */}
          <section id="city-picker" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900">1. Pick your city</h2>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 200 destinations…"
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <div className="mt-2 max-h-60 overflow-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {filtered.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => selectCity(d)}
                  className={`w-full text-left px-3 py-2.5 text-sm flex items-baseline justify-between gap-2 transition-colors ${
                    d.slug === city.slug
                      ? 'bg-teal-50 font-bold text-teal-900'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>
                    {d.city_name}, {d.country}
                  </span>
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {fmt(d.monthly_cost_usd)}/mo typical
                  </span>
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="px-3 py-3 text-sm text-slate-500">No destinations match that search.</p>
              )}
            </div>
          </section>

      {/* ------------------------------ Compare ------------------------------ */}
      <section className="mb-8 bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900">Compare this build in other cities</h2>
        <p className="mt-1 text-sm text-slate-600">
          Same lifestyle, different city — the build you create below, priced with each city&apos;s own
          local data. Housing follows the same tier you picked: a neighbourhood choice uses the
          same-position neighbourhood there, and citywide uses the citywide estimate.
        </p>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[0, 1].map((i) => (
            <SearchSelect
              key={i}
              clearable
              placeholder={i === 0 ? 'Compare with… search cities' : 'Add another city… search'}
              value={effectiveCompareSlugs[i] ?? ''}
              options={destinations
                .filter((d) => d.slug !== city.slug && d.slug !== effectiveCompareSlugs[1 - i])
                .map((d) => ({
                  value: d.slug,
                  label: `${d.city_name}, ${d.country}`,
                  hint: `${fmt(d.monthly_cost_usd)}/mo typical`,
                }))}
              onChange={(v) => {
                setCompareSlugs((prev) => {
                  const base = prev.filter((cs) => cs !== city.slug);
                  const next = [...base];
                  if (v) next[i] = v;
                  else next.splice(i, 1);
                  return [...new Set(next.filter(Boolean))];
                });
              }}
            />
          ))}
        </div>

        {(compareBuilds.length > 0 || homeBuild) && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 text-left align-top">
                  <th className="py-2 pr-3 font-semibold text-slate-500">Your build</th>
                  <th className="py-2 px-3 font-bold text-slate-900">
                    {city.city_name}
                    <span className="block text-xs font-semibold text-slate-500">{city.country}</span>
                  </th>
                  {homeBuild && homeCity && (
                    <th className="py-2 px-3 font-bold text-slate-900">
                      {homeCity.city_name}
                      <span className="block text-xs font-semibold text-teal-700">
                        Your home base
                      </span>
                    </th>
                  )}
                  {compareBuilds.map(({ dest }) => (
                    <th key={dest.slug} className="py-2 px-3 font-bold text-slate-900">
                      {dest.city_name}
                      <span className="block text-xs font-semibold text-slate-500">{dest.country}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, li) => (
                  <tr key={l.label} className="border-b border-slate-100">
                    <td className="py-2 pr-3 text-slate-600">{l.label}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900">{fmt(l.amount)}</td>
                    {homeBuild && (
                      <td className="py-2 px-3 text-slate-700">
                        {fmt(homeBuild.lines[li]?.amount ?? 0)}
                      </td>
                    )}
                    {compareBuilds.map(({ dest, build }) => (
                      <td key={dest.slug} className="py-2 px-3 text-slate-700">
                        {fmt(build.lines[li]?.amount ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-slate-900">Total / month</td>
                  <td className="py-2.5 px-3 font-black text-slate-900">{fmt(total)}</td>
                  {homeBuild && (
                    <td className="py-2.5 px-3 align-top">
                      <span className="font-black text-slate-900">{fmt(homeBuild.total)}</span>
                      <span
                        className={`block text-xs font-semibold ${
                          homeBuild.total - total > 0
                            ? 'text-red-600'
                            : homeBuild.total - total < 0
                              ? 'text-teal-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {homeBuild.total - total === 0
                          ? 'same as ' + city.city_name
                          : homeBuild.total - total > 0
                            ? fmt(homeBuild.total - total) + ' more'
                            : fmt(total - homeBuild.total) + ' less'}
                      </span>
                    </td>
                  )}
                  {compareBuilds.map(({ dest, build }) => {
                    const delta = build.total - total;
                    return (
                      <td key={dest.slug} className="py-2.5 px-3 align-top">
                        <span className="font-black text-slate-900">{fmt(build.total)}</span>
                        <span
                          className={`block text-xs font-semibold ${
                            delta > 0 ? 'text-red-600' : delta < 0 ? 'text-teal-600' : 'text-slate-500'
                          }`}
                        >
                          {delta === 0
                            ? 'same as ' + city.city_name
                            : delta > 0
                              ? fmt(delta) + ' more'
                              : fmt(-delta) + ' less'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap gap-4">
              {compareBuilds.map(({ dest }) => (
                <a
                  key={dest.slug}
                  href={`/city/${dest.slug}`}
                  className="text-sm font-semibold text-teal-700 hover:text-teal-800"
                >
                  See the full {dest.city_name} guide →
                </a>
              ))}
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-teal-600 hover:bg-teal-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
              >
                Save as PDF report
              </button>
              <p className="mt-1.5 text-xs text-slate-500">
                Opens your browser&apos;s print dialog — choose &quot;Save as PDF&quot;. The report
                covers every city in this table, including your home comparison.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-amber-400 px-4 py-3">
                <p className="text-sm font-bold text-slate-900">
                  Health insurance isn&apos;t included in any of these figures.
                </p>
                <a
                  href={safetyWingUrl}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="inline-block rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-slate-700"
                >
                  Get an expat health insurance quote →
                </a>
              </div>
            </div>
          </div>
        )}

        {(compareBuilds.length > 0 || homeBuild) && (
          <div className="mt-8">
            <h3 className="text-base font-bold text-slate-900">10-category scorecard</h3>
            <p className="mt-1 text-sm text-slate-500">
              The same scores from each city&apos;s guide page, side by side — higher is better,
              best in each row in bold. Home cities are scored on the same scale in 9 of the 10
              categories; Visa Friendliness doesn&apos;t apply to your own country.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left align-top">
                    <th className="py-2 pr-3 font-semibold text-slate-500">Category</th>
                    <th className="py-2 px-3 font-bold text-slate-900">
                      {city.city_name}
                      <span className="block text-xs font-semibold text-slate-500">
                        {city.country}
                      </span>
                    </th>
                    {homeCity && (
                      <th className="py-2 px-3 font-bold text-slate-900">
                        {homeCity.city_name}
                        <span className="block text-xs font-semibold text-teal-700">
                          Your home base
                        </span>
                      </th>
                    )}
                    {compareBuilds.map(({ dest }) => (
                      <th key={dest.slug} className="py-2 px-3 font-bold text-slate-900">
                        {dest.city_name}
                        <span className="block text-xs font-semibold text-slate-500">
                          {dest.country}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scoreRows.map((row) => {
                    const cells: (number | null)[] = [
                      row.get(city),
                      ...(homeCity ? [row.home(homeCity)] : []),
                      ...compareBuilds.map(({ dest }) => row.get(dest)),
                    ];
                    const nums = cells.filter((v): v is number => v != null);
                    const best = nums.length ? Math.max(...nums) : null;
                    return (
                      <tr key={row.label} className="border-t border-slate-100">
                        <td className="py-2 pr-3 text-slate-600">{row.label}</td>
                        {cells.map((v, i) => (
                          <td
                            key={i}
                            className={`py-2 px-3 ${
                              v == null
                                ? 'text-slate-400'
                                : cells.length > 1 && v === best
                                  ? 'font-black text-teal-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {v == null ? '—' : v}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {(compareBuilds.length > 0 || homeBuild) && (
          <div className="mt-6">
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-teal-500"
            >
              Save as PDF report
            </button>
            <span className="ml-3 text-xs text-slate-500">
              Includes the costs, the scorecard and the savings — pick &ldquo;Save as
              PDF&rdquo; in the print dialog.
            </span>
          </div>
        )}
      </section>

      {/* Print-only PDF report: off-screen on screen, the only thing that prints */}
      <style>{`
        #planner-report, #planner-report * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        @media print {
          body * { visibility: hidden !important; }
          #planner-report, #planner-report * { visibility: visible !important; }
          #planner-report { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; }
        }
      `}</style>
      <div
        id="planner-report"
        aria-hidden="true"
        className="absolute left-[-9999px] top-0 w-[760px] bg-white text-slate-900"
      >
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center gap-3 bg-teal-700 px-5 py-4">
            <img
              src="/images/logo.png"
              alt="Roam and Retire"
              className="h-11 w-auto rounded-md bg-white p-1"
            />
            <div>
              <p className="text-xl font-black leading-tight text-white">
                Retirement Cost Comparison
              </p>
              <p className="text-xs text-teal-100">
                Roam and Retire · roamandretire.com/planner{today ? ` · ${today}` : ''}
              </p>
            </div>
          </div>
          <img src={heroImage} alt={city.city_name} className="h-44 w-full object-cover" />
          <p className="bg-slate-900 px-5 py-2 text-sm font-semibold text-white">
            {city.city_name}, {city.country}
            {city.monthly_cost_low_usd != null && city.monthly_cost_high_usd != null
              ? ` — typical single retiree ${fmt(city.monthly_cost_low_usd)}–${fmt(city.monthly_cost_high_usd)}/mo on our index`
              : ''}
          </p>
        </div>

        <p className="mt-4 text-sm text-slate-700">
          Lifestyle priced: {controls.mealsOut} inexpensive local meals/week · {controls.dinners}{' '}
          mid-range dinners for two/month · {controls.cappuccinos} cappuccinos/week ·{' '}
          {controls.beers} local beers/week ·{' '}
          {controls.transportMode === 'pass' ? 'monthly transit pass' : `${controls.rides} rides/month`}{' '}
          · gym {controls.gym ? 'included' : 'not included'} · {controls.cinemaVisits} cinema
          visit{controls.cinemaVisits === 1 ? '' : 's'}/month.
        </p>

        {homeCity && homeBuild && homeBuild.total - total > 0 && (
          <div className="mt-4 rounded-xl bg-teal-700 px-5 py-4 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-teal-200">
              Your savings vs {homeCity.city_name}
            </p>
            <p className="mt-1 text-3xl font-black text-white">
              You&apos;d keep {fmt(homeBuild.total - total)} more every month
            </p>
            <p className="mt-0.5 text-sm text-teal-100">
              That&apos;s {fmt((homeBuild.total - total) * 12)} a year — the same lifestyle in{' '}
              {city.city_name} for less than in {homeCity.city_name} ({fmt(homeBuild.total)}/mo at
              home vs {fmt(total)}/mo here).
            </p>
          </div>
        )}

        {homeCity && homeBuild && homeBuild.total - total <= 0 && (
          <p className="mt-3 rounded-lg bg-teal-50 border border-teal-100 px-3 py-2.5 text-sm text-slate-700">
            Your lifestyle in <span className="font-bold text-slate-900">{homeCity.city_name}</span>{' '}
            ({homeCity.country}) costs about{' '}
            <span className="font-bold text-slate-900">{fmt(homeBuild.total)}/mo</span>. The same
            build in {city.city_name} is {fmt(total)}/mo
            {homeBuild.total - total > 0 && (
              <>
                {' '}
                — <span className="font-bold text-teal-700">
                  {fmt(homeBuild.total - total)} less every month (
                  {fmt((homeBuild.total - total) * 12)} a year)
                </span>
              </>
            )}
            {homeBuild.total - total < 0 && (
              <> — {fmt(total - homeBuild.total)} more every month</>
            )}
            .
          </p>
        )}

        <div className="mt-4 rounded-lg bg-amber-400 px-4 py-3.5 text-slate-900">
          <p className="text-base font-black uppercase tracking-wide">
            Health insurance is not included in these figures
          </p>
          <p className="mt-1 text-sm">
            Every total in this report excludes expat health cover — budget for it separately. Most
            expats arrange cover before they move.
          </p>
          <a
            href={safetyWingUrl}
            className="mt-2.5 inline-block rounded-full bg-slate-900 px-4 py-2 text-sm font-bold text-white"
          >
            Get an expat health insurance quote (SafetyWing) →
          </a>
        </div>

        <table className="mt-5 w-full text-sm">
          <thead>
            <tr className="bg-teal-700 text-left align-top text-white">
              <th className="py-2.5 pl-3 pr-3 font-semibold text-teal-100">Your build</th>
              <th className="py-2.5 px-3 font-bold text-white">
                {city.city_name}
                <span className="block text-xs font-semibold text-teal-100">{city.country}</span>
              </th>
              {homeBuild && homeCity && (
                <th className="py-2.5 px-3 font-bold text-white">
                  {homeCity.city_name}
                  <span className="block text-xs font-semibold text-teal-100">Your home base</span>
                </th>
              )}
              {compareBuilds.map(({ dest }) => (
                <th key={dest.slug} className="py-2.5 px-3 font-bold text-white">
                  {dest.city_name}
                  <span className="block text-xs font-semibold text-teal-100">{dest.country}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, li) => (
              <tr
                key={l.label}
                className={`border-b border-slate-200 ${li % 2 ? 'bg-slate-50' : 'bg-white'}`}
              >
                <td className="py-2 pl-3 pr-3 text-slate-600">{l.label}</td>
                <td className="py-2 px-3 font-semibold text-slate-900">{fmt(l.amount)}</td>
                {homeBuild && (
                  <td className="py-2 px-3 text-slate-700">
                    {fmt(homeBuild.lines[li]?.amount ?? 0)}
                  </td>
                )}
                {compareBuilds.map(({ dest, build }) => (
                  <td key={dest.slug} className="py-2 px-3 text-slate-700">
                    {fmt(build.lines[li]?.amount ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-teal-50">
              <td className="py-2.5 pl-3 pr-3 font-bold text-slate-900">Total / month</td>
              <td className="py-2.5 px-3 font-black text-slate-900">{fmt(total)}</td>
              {homeBuild && (
                <td className="py-2.5 px-3 font-black text-slate-900">{fmt(homeBuild.total)}</td>
              )}
              {compareBuilds.map(({ dest, build }) => (
                <td key={dest.slug} className="py-2.5 px-3 font-black text-slate-900">
                  {fmt(build.total)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1 pl-3 pr-3 text-xs text-slate-500">Total / year</td>
              <td className="py-1 px-3 text-xs text-slate-500">{fmt(total * 12)}</td>
              {homeBuild && (
                <td className="py-1 px-3 text-xs text-slate-500">{fmt(homeBuild.total * 12)}</td>
              )}
              {compareBuilds.map(({ dest, build }) => (
                <td key={dest.slug} className="py-1 px-3 text-xs text-slate-500">
                  {fmt(build.total * 12)}
                </td>
              ))}
            </tr>
            <tr className="border-t-2 border-amber-200 bg-amber-50">
              <td className="py-2 pl-3 pr-3 text-xs font-semibold text-slate-500">
                Difference vs {city.city_name}
              </td>
              <td className="py-2 px-3 text-xs text-slate-400">—</td>
              {homeBuild && (
                <td className="py-2 px-3 text-xs font-semibold">
                  {homeBuild.total - total === 0 ? (
                    <span className="text-slate-500">same cost</span>
                  ) : homeBuild.total - total > 0 ? (
                    <span className="text-red-600">
                      {fmt(homeBuild.total - total)} more /mo ({fmt((homeBuild.total - total) * 12)}
                      /yr)
                    </span>
                  ) : (
                    <span className="text-teal-700">
                      {fmt(total - homeBuild.total)} less /mo ({fmt((total - homeBuild.total) * 12)}
                      /yr)
                    </span>
                  )}
                </td>
              )}
              {compareBuilds.map(({ dest, build }) => {
                const d = build.total - total;
                return (
                  <td key={dest.slug} className="py-2 px-3 text-xs font-semibold">
                    {d === 0 ? (
                      <span className="text-slate-500">same cost</span>
                    ) : d > 0 ? (
                      <span className="text-red-600">
                        {fmt(d)} more /mo ({fmt(d * 12)}/yr)
                      </span>
                    ) : (
                      <span className="text-teal-700">
                        {fmt(-d)} less /mo ({fmt(-d * 12)}/yr)
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>

        <h2 className="mt-6 text-base font-black text-slate-900">10-category scorecard</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          The same scores as each city&apos;s guide page — higher is better. Home cities are
          scored on the same scale in 9 of the 10 categories; Visa Friendliness doesn&apos;t apply
          to your own country.
        </p>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="bg-slate-900 text-left align-top text-white">
              <th className="py-2 pl-3 pr-3 font-semibold text-slate-300">Category</th>
              <th className="py-2 px-3 font-bold text-white">{city.city_name}</th>
              {homeCity && (
                <th className="py-2 px-3 font-bold text-white">
                  {homeCity.city_name}
                  <span className="block text-xs font-semibold text-slate-300">Your home base</span>
                </th>
              )}
              {compareBuilds.map(({ dest }) => (
                <th key={dest.slug} className="py-2 px-3 font-bold text-white">
                  {dest.city_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scoreRows.map((row, ri) => {
              const cells: (number | null)[] = [
                row.get(city),
                ...(homeCity ? [row.home(homeCity)] : []),
                ...compareBuilds.map(({ dest }) => row.get(dest)),
              ];
              const nums = cells.filter((v): v is number => v != null);
              const best = nums.length ? Math.max(...nums) : null;
              return (
                <tr
                  key={row.label}
                  className={`border-b border-slate-200 ${ri % 2 ? 'bg-slate-50' : 'bg-white'}`}
                >
                  <td className="py-1.5 pl-3 pr-3 text-slate-600">{row.label}</td>
                  {cells.map((v, i) => (
                    <td
                      key={i}
                      className={`py-1.5 px-3 ${
                        v == null
                          ? 'text-slate-400'
                          : cells.length > 1 && v === best
                            ? 'font-black text-teal-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {v == null ? '—' : v}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-4 space-y-1 text-sm">
          <p>
            Full guide: <span className="font-semibold">roamandretire.com/city/{city.slug}</span>
          </p>
          {compareBuilds.map(({ dest }) => (
            <p key={dest.slug}>
              Full guide: <span className="font-semibold">roamandretire.com/city/{dest.slug}</span>
            </p>
          ))}
        </div>

        <p className="mt-5 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-500">
          Planning estimate, not a quote. Prices are Numbeo local prices collected in November 2026;
          home baselines use the biggest city in the selected country, with rent as the average of
          centre and outside-centre 1-bedroom rents. Groceries &amp; household essentials are a flat
          allowance (30% of the city&apos;s typical monthly cost, or of the build total where Numbeo
          publishes no monthly total). Comprehensive international health insurance is not included —
          budget for it separately.
        </p>

        <div className="mt-5 flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3">
          <span className="text-sm font-bold text-white">Roam and Retire</span>
          <span className="text-xs text-slate-300">
            Compare 200 retirement destinations at roamandretire.com
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8 items-start mt-6 lg:mt-0">
        {/* ------------------------------ Controls ------------------------------ */}
        <div className="space-y-8">
          {/* Housing */}
          <section className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900">2. Where you&apos;ll live</h2>
            {nbhds.length > 0 ? (
              <div className="mt-3 space-y-2">
                {nbhds.map((n, i) => (
                  <label
                    key={n.name}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer hover:border-teal-400"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                      <input
                        type="radio"
                        name="housing"
                        checked={controls.housingChoice === `nbhd-${i}`}
                        onChange={() => set('housingChoice', `nbhd-${i}`)}
                        className="accent-teal-600"
                      />
                      {n.name}
                    </span>
                    <span className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(n.rent)}/mo</span>
                  </label>
                ))}
                <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer hover:border-teal-400">
                  <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                    <input
                      type="radio"
                      name="housing"
                      checked={controls.housingChoice === 'citywide'}
                      onChange={() => set('housingChoice', 'citywide')}
                      className="accent-teal-600"
                    />
                    Citywide average 1-bedroom
                  </span>
                  <span className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(citywideRent)}/mo</span>
                </label>
                <p className="text-xs text-slate-500">
                  Neighbourhood rents are the midpoint of our researched range for a 1-bedroom in that
                  neighbourhood. The citywide figure is an estimate at 40% of the city&apos;s typical
                  monthly cost.
                </p>
              </div>
            ) : (
              <div className="mt-3">
                <Slider
                  label="Typical 1-bedroom rent"
                  value={controls.rentSlider}
                  min={Math.max(50, Math.round(city.monthly_cost_usd * 0.2))}
                  max={Math.round(city.monthly_cost_usd * 0.8)}
                  step={10}
                  unit="/mo"
                  inputMax={20000}
                  onChange={(v) => set('rentSlider', v)}
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  We don&apos;t have researched neighbourhood rents for {city.city_name} yet, so this
                  starts at 40% of the typical monthly cost — slide it to match a real listing.
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1">{fmt(controls.rentSlider)}/mo</p>
              </div>
            )}
          </section>

          {/* Eating out */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
            <h2 className="text-base font-bold text-slate-900">3. Eating out</h2>
            <div>
              <Slider
                label="Inexpensive local meals, per week"
                value={controls.mealsOut}
                min={0}
                max={14}
                unit="/wk"
                disabled={pMeal === null}
                disabledNote={NO_DATA_NOTE}
                onChange={(v) => set('mealsOut', v)}
              />
              {pMeal !== null && <p className="text-xs text-slate-500 mt-1">A local meal costs about {fmt(pMeal)} in {city.city_name}.</p>}
            </div>
            <div>
              <Slider
                label="Mid-range dinners for two, per month"
                value={controls.dinners}
                min={0}
                max={8}
                unit="/mo"
                disabled={pDinner === null}
                disabledNote={NO_DATA_NOTE}
                onChange={(v) => set('dinners', v)}
              />
              {pDinner !== null && <p className="text-xs text-slate-500 mt-1">Dinner for two runs about {fmt(pDinner)}.</p>}
            </div>
          </section>

          {/* Coffee & drinks */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
            <h2 className="text-base font-bold text-slate-900">4. Coffee &amp; drinks</h2>
            <div>
              <Slider
                label="Cappuccinos, per week"
                value={controls.cappuccinos}
                min={0}
                max={14}
                unit="/wk"
                disabled={pCapp === null}
                disabledNote={NO_DATA_NOTE}
                onChange={(v) => set('cappuccinos', v)}
              />
              {pCapp !== null && <p className="text-xs text-slate-500 mt-1">About {fmt(pCapp)} a cup.</p>}
            </div>
            <div>
              <Slider
                label="Local beers, per week"
                value={controls.beers}
                min={0}
                max={14}
                unit="/wk"
                disabled={pBeer === null}
                disabledNote={NO_DATA_NOTE}
                onChange={(v) => set('beers', v)}
              />
              {pBeer !== null && <p className="text-xs text-slate-500 mt-1">About {fmt(pBeer)} a beer.</p>}
            </div>
          </section>

          {/* Getting around */}
          <section className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900">5. Getting around</h2>
            <div className="mt-3 space-y-2">
              <label
                className={`flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 ${
                  pPass === null ? 'opacity-50' : 'cursor-pointer hover:border-teal-400'
                }`}
              >
                <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                  <input
                    type="radio"
                    name="transport"
                    checked={controls.transportMode === 'pass'}
                    disabled={pPass === null}
                    onChange={() => set('transportMode', 'pass')}
                    className="accent-teal-600"
                  />
                  Monthly transit pass
                </span>
                {pPass !== null && (
                  <span className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(pPass)}/mo</span>
                )}
              </label>
              {pPass === null && <p className="text-xs text-slate-500">{NO_DATA_NOTE}</p>}
              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer hover:border-teal-400">
                <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                  <input
                    type="radio"
                    name="transport"
                    checked={controls.transportMode === 'rides'}
                    onChange={() => set('transportMode', 'rides')}
                    className="accent-teal-600"
                  />
                  Rides as needed
                </span>
                {pRide !== null && (
                  <span className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(pRide)} a ride</span>
                )}
              </label>
            </div>
            {controls.transportMode === 'rides' && (
              <div className="mt-4">
                <Slider
                  label="Rides per month"
                  value={controls.rides}
                  min={0}
                  max={40}
                  unit="/mo"
                  disabled={pRide === null}
                  disabledNote={NO_DATA_NOTE}
                  onChange={(v) => set('rides', v)}
                />
              </div>
            )}
          </section>

          {/* Home basics */}
          <section className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900">6. Utilities, internet &amp; phone</h2>
            {homeBasicsParts.length > 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                {homeBasicsParts.join(' + ')} ={' '}
                <span className="font-bold text-slate-900">{fmt(homeBasics)}/mo</span>, priced from
                local data for {city.city_name}. Fixed in this estimate.
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-600">{NO_DATA_NOTE}.</p>
            )}
          </section>

          {/* Health & leisure */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
            <h2 className="text-base font-bold text-slate-900">7. Health &amp; leisure</h2>
            <label className={`flex items-center justify-between gap-3 ${pGym === null ? 'opacity-50' : 'cursor-pointer'}`}>
              <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={controls.gym}
                  disabled={pGym === null}
                  onChange={(e) => set('gym', e.target.checked)}
                  className="accent-teal-600 h-4 w-4"
                />
                Gym membership
              </span>
              {pGym !== null && (
                <span className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(pGym)}/mo</span>
              )}
            </label>
            {pGym === null && <p className="text-xs text-slate-500">{NO_DATA_NOTE}</p>}
            <Slider
              label="Cinema visits, per month"
              value={controls.cinemaVisits}
              min={0}
              max={8}
              unit="/mo"
              disabled={pCinema === null}
              disabledNote={NO_DATA_NOTE}
              onChange={(v) => set('cinemaVisits', v)}
            />
            {pCinema !== null && <p className="text-xs text-slate-500">About {fmt(pCinema)} a ticket.</p>}
          </section>

          <div>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-teal-500"
            >
              Save as PDF report
            </button>
            <span className="ml-3 text-xs text-slate-500">
              Save this build as a PDF — costs, scorecard and savings included.
            </span>
          </div>
        </div>

        {/* ------------------------------ Summary ------------------------------ */}
        <aside className="lg:sticky lg:top-24 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <img src={heroImage} alt={city.city_name} className="w-full h-40 object-cover" />
          <div className="p-5">
            <p className="text-sm font-semibold text-slate-500">
              {city.city_name}, {city.country}
            </p>
            <p className="mt-1 text-4xl font-black text-slate-900">
              {fmt(total)}
              <span className="text-base font-semibold text-slate-500"> / month</span>
            </p>
            <p className="text-sm text-slate-500">{fmt(total * 12)} / year</p>

            {homeCity && homeBuild && (
              <p className="mt-3 rounded-lg bg-teal-50 border border-teal-100 px-3 py-2.5 text-xs text-slate-700">
                Same lifestyle in {homeCity.city_name} ({homeCity.country}):{' '}
                <span className="font-bold text-slate-900">{fmt(homeBuild.total)}/mo</span>
                {homeBuild.total - total > 0 && (
                  <>
                    {' '}
                    — you&apos;d keep{' '}
                    <span className="font-bold text-teal-700">
                      {fmt(homeBuild.total - total)}/mo
                    </span>{' '}
                    more here.
                  </>
                )}
                {homeBuild.total - total < 0 && (
                  <> — {fmt(total - homeBuild.total)}/mo more than at home.</>
                )}
              </p>
            )}

            <div className="mt-5 space-y-3">
              {lines.map((l) => (
                <div key={l.label}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-600">{l.label}</span>
                    <span className="font-bold text-slate-900">{fmt(l.amount)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-500 transition-all duration-300"
                      style={{ width: total > 0 ? `${Math.max(0, Math.min(100, (l.amount / total) * 100))}%` : '0%' }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {city.monthly_cost_low_usd !== null && city.monthly_cost_high_usd !== null && (
              <p className="mt-5 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-600">
                Typical single retiree in {city.city_name}:{' '}
                <span className="font-bold text-slate-900">
                  {fmt(city.monthly_cost_low_usd)}–{fmt(city.monthly_cost_high_usd)}/mo
                </span>{' '}
                on our index.
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <a
                href={`/city/${city.slug}`}
                className="rounded-lg bg-teal-600 hover:bg-teal-500 px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors"
              >
                See the full {city.city_name} guide →
              </a>
              <a
                href="#city-picker"
                className="rounded-lg bg-white border border-slate-300 hover:border-teal-400 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 transition-colors"
              >
                Try another city
              </a>
            </div>

            <details className="mt-5 group">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700 hover:text-slate-900">
                How this estimate works
              </summary>
              <div className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600">
                <p>
                  This is a planning estimate, not a quote. Housing uses our researched
                  neighbourhood rent ranges where we have them; otherwise it starts at 40% of the
                  city&apos;s typical monthly cost. Eating out, coffee, drinks, rides and cinema are
                  priced from the city&apos;s real local price list.
                </p>
                <p>
                  Groceries &amp; household essentials are a flat allowance of 30% of the city&apos;s
                  typical monthly cost — we don&apos;t itemize a grocery basket. Where a city has no
                  local price for an item, that item adds $0 here and is treated as covered by the
                  allowance instead.
                </p>
                <p>
                  The home comparison prices the same build in the biggest city of the country you
                  picked, from the same Numbeo price set (rent is the average of centre and
                  outside-centre 1-bedroom rents there). Where Numbeo doesn&apos;t publish a monthly
                  total for that city, the groceries allowance is set at 30% of the build total
                  instead.
                </p>
                <p>
                  Comprehensive international health insurance is not included — budget for it
                  separately, the way we do across this site.
                </p>
              </div>
            </details>

            <div className="mt-4 rounded-xl bg-amber-400 p-4">
              <p className="text-sm font-black uppercase tracking-wide text-slate-900">
                Health insurance isn&apos;t in this estimate
              </p>
              <p className="mt-1 text-sm text-slate-800">
                Expat health cover is a separate budget line — most retirees abroad arrange it
                before they move.
              </p>
              <a
                href={safetyWingUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="mt-3 inline-block rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-slate-700"
              >
                Get an expat health insurance quote →
              </a>
            </div>
          </div>
        </aside>
      </div>

    </div>
  );
}
