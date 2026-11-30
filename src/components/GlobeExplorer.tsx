'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import * as maplibregl from 'maplibre-gl';
import type {
  Map as MapLibreMap,
  MapLayerMouseEvent,
  Popup as MapLibrePopup,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globe-popup.css';

// Turbopack cannot resolve MapLibre's bundled worker URL, so the worker
// script is served from /public instead (copied from node_modules).
if (typeof window !== 'undefined') {
  const ml = maplibregl as unknown as {
    setWorkerUrl?: (url: string) => void;
  };
  ml.setWorkerUrl?.('/maplibre-gl-csp-worker.js');
}

export interface GlobeDestinationItem {
  slug: string;
  city_name: string;
  country: string;
  region: string;
  monthly_cost_usd: number;
  healthcare_score: number;
  safety_score: number;
  lat: number | null;
  lng: number | null;
}

export interface GlobeExplorerProps {
  destinations: GlobeDestinationItem[];
  autoRotateEnabled?: boolean;
  onAutoRotateChange?: (enabled: boolean) => void;
}

export interface GlobeExplorerHandle {
  toggleAutoRotate: () => void;
  setAutoRotate: (enabled: boolean) => void;
}

interface SelectedDestination {
  slug: string;
  city_name: string;
  country: string;
  region: string;
  monthly_cost_usd: number;
  healthcare_score: number;
  safety_score: number;
  lng: number;
  lat: number;
}

const CARTO_DARK_STYLE =
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const HERO_FALLBACK_IMAGE = '/images/hero-beach.webp';
const SOURCE_ID = 'roam-destinations-source';
const DOTS_LAYER_ID = 'roam-destinations-dots';
const HOVER_LAYER_ID = 'roam-destinations-hover';
const HIT_LAYER_ID = 'roam-destinations-hit';

function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function getCostBand(cost: number): 'low' | 'mid' | 'high' {
  if (cost < 1200) return 'low';
  if (cost <= 1800) return 'mid';
  return 'high';
}

const GlobeExplorer = forwardRef<GlobeExplorerHandle, GlobeExplorerProps>(
  function GlobeExplorer(
    { destinations, autoRotateEnabled, onAutoRotateChange },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<MapLibreMap | null>(null);
    const popupRef = useRef<MapLibrePopup | null>(null);
    const animFrameRef = useRef<number | null>(null);
    const lastTimestampRef = useRef<number | null>(null);
    const userInteractedRef = useRef<boolean>(false);
    const prefersReducedMotionRef = useRef<boolean>(false);
    const autoRotateActiveRef = useRef<boolean>(false);

    const [mapReady, setMapReady] = useState(false);
    const [webglFailed, setWebglFailed] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const [selectedDestination, setSelectedDestination] =
      useState<SelectedDestination | null>(null);

    const validPoints = useMemo(() => {
      return destinations.filter(
        (d): d is GlobeDestinationItem & { lat: number; lng: number } =>
          typeof d.lat === 'number' &&
          typeof d.lng === 'number' &&
          Number.isFinite(d.lat) &&
          Number.isFinite(d.lng)
      );
    }, [destinations]);

    const geojsonData = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
      return {
        type: 'FeatureCollection',
        features: validPoints.map((item) => ({
          type: 'Feature',
          id: item.slug,
          geometry: {
            type: 'Point',
            coordinates: [item.lng, item.lat],
          },
          properties: {
            slug: item.slug,
            city_name: item.city_name,
            country: item.country,
            region: item.region,
            monthly_cost_usd: Number(item.monthly_cost_usd) || 0,
            healthcare_score: Number(item.healthcare_score) || 0,
            safety_score: Number(item.safety_score) || 0,
            cost_band: getCostBand(Number(item.monthly_cost_usd) || 0),
          },
        })),
      };
    }, [validPoints]);

    useEffect(() => {
      if (typeof window === 'undefined') return;
      const mqMobile = window.matchMedia('(max-width: 639px)');
      const updateMobile = () => setIsMobile(mqMobile.matches);
      updateMobile();
      mqMobile.addEventListener('change', updateMobile);

      const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      prefersReducedMotionRef.current = mqMotion.matches;
      const updateMotion = () => {
        prefersReducedMotionRef.current = mqMotion.matches;
        if (mqMotion.matches) {
          autoRotateActiveRef.current = false;
          onAutoRotateChange?.(false);
        }
      };
      mqMotion.addEventListener('change', updateMotion);

      return () => {
        mqMobile.removeEventListener('change', updateMobile);
        mqMotion.removeEventListener('change', updateMotion);
      };
    }, [onAutoRotateChange]);

    const stopRotationLoop = useCallback(() => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      lastTimestampRef.current = null;
    }, []);

    const startRotationLoop = useCallback(() => {
      stopRotationLoop();
      if (prefersReducedMotionRef.current) return;
      const map = mapRef.current;
      if (!map || !autoRotateActiveRef.current) return;

      // ~5 degrees of longitude every 3 seconds (~1.67 deg/sec), smoothly eased
      const baseDegreesPerSec = 5 / 3;

      const step = (timestamp: number) => {
        if (!autoRotateActiveRef.current || prefersReducedMotionRef.current) {
          stopRotationLoop();
          return;
        }
        const currentMap = mapRef.current;
        if (!currentMap) return;

        if (lastTimestampRef.current !== null) {
          const dtSec = Math.min((timestamp - lastTimestampRef.current) / 1000, 0.1);
          // Subtle sinusoidal easing wave around base rotation speed
          const easeFactor = 0.85 + 0.15 * Math.sin(timestamp * 0.0012);
          const deltaLng = baseDegreesPerSec * easeFactor * dtSec;
          const center = currentMap.getCenter();
          let nextLng = center.lng + deltaLng;
          if (nextLng > 180) nextLng -= 360;
          currentMap.jumpTo({
            center: [nextLng, center.lat],
          });
        }
        lastTimestampRef.current = timestamp;
        animFrameRef.current = requestAnimationFrame(step);
      };

      animFrameRef.current = requestAnimationFrame(step);
    }, [stopRotationLoop]);

    const pauseAutoRotationPermanently = useCallback(() => {
      userInteractedRef.current = true;
      autoRotateActiveRef.current = false;
      stopRotationLoop();
      onAutoRotateChange?.(false);
    }, [onAutoRotateChange, stopRotationLoop]);

    const resumeAutoRotation = useCallback(() => {
      if (prefersReducedMotionRef.current || webglFailed) return;
      autoRotateActiveRef.current = true;
      startRotationLoop();
      onAutoRotateChange?.(true);
    }, [onAutoRotateChange, startRotationLoop, webglFailed]);

    useImperativeHandle(
      ref,
      () => ({
        toggleAutoRotate: () => {
          if (prefersReducedMotionRef.current || webglFailed) return;
          if (autoRotateActiveRef.current) {
            autoRotateActiveRef.current = false;
            stopRotationLoop();
            onAutoRotateChange?.(false);
          } else {
            resumeAutoRotation();
          }
        },
        setAutoRotate: (enabled: boolean) => {
          if (enabled) {
            resumeAutoRotation();
          } else {
            autoRotateActiveRef.current = false;
            stopRotationLoop();
            onAutoRotateChange?.(false);
          }
        },
      }),
      [onAutoRotateChange, resumeAutoRotation, stopRotationLoop, webglFailed]
    );

    useEffect(() => {
      if (typeof autoRotateEnabled !== 'boolean' || !mapReady) return;
      if (autoRotateEnabled && !prefersReducedMotionRef.current) {
        autoRotateActiveRef.current = true;
        startRotationLoop();
      } else if (!autoRotateEnabled) {
        autoRotateActiveRef.current = false;
        stopRotationLoop();
      }
    }, [autoRotateEnabled, mapReady, startRotationLoop, stopRotationLoop]);

    const closePopup = useCallback(() => {
      setSelectedDestination(null);
      if (popupRef.current) {
        popupRef.current.remove();
        popupRef.current = null;
      }
    }, []);

    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const cancelPendingClose = useCallback(() => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    }, []);

    const scheduleClose = useCallback(() => {
      cancelPendingClose();
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        setSelectedDestination(null);
        if (popupRef.current) {
          popupRef.current.remove();
          popupRef.current = null;
        }
      }, 450);
    }, [cancelPendingClose]);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      if (!isWebGLAvailable()) {
        setWebglFailed(true);
        return;
      }

      let map: MapLibreMap | null = null;
      let loadTimer: ReturnType<typeof setTimeout> | null = null;

      try {
        map = new maplibregl.Map({
          container,
          style: CARTO_DARK_STYLE,
          center: [100, 24],
          zoom: 2.0,
          minZoom: 0.8,
          maxZoom: 6.5,
          attributionControl: false,
          renderWorldCopies: false,
          cooperativeGestures: true,
        });

        map.addControl(
          new maplibregl.AttributionControl({ compact: true }),
          'bottom-right'
        );

        mapRef.current = map;

        const handleFirstInteraction = () => {
          if (!userInteractedRef.current) {
            pauseAutoRotationPermanently();
          }
        };

        map.on('dragstart', handleFirstInteraction);
        map.on('wheel', handleFirstInteraction);
        map.on('touchstart', handleFirstInteraction);
        map.on('mousedown', handleFirstInteraction);

        map.on('error', () => {
          if (!mapReady) {
            setWebglFailed(true);
          }
        });

        map.on('load', () => {
          if (!map) return;
          try {
            map.setProjection({ type: 'globe' });
          } catch {
            // Fallback gracefully if projection call is unsupported
          }
          // Shift the sphere down so its centre clears the headline overlay
          try {
            map.setPadding({ top: 180, bottom: 0, left: 0, right: 0 });
          } catch {
            // Padding is a visual nicety only; ignore if unsupported
          }
          // Golden atmosphere rim around the sphere
          try {
            map.setSky({
              'sky-color': '#10131f',
              'horizon-color': '#f6b73c',
              'fog-color': '#14100a',
              'atmosphere-blend': 1,
            });
          } catch {
            // Atmosphere is decorative only; ignore if unsupported
          }
          try {
            map.setLight({
              anchor: 'viewport',
              position: [1.15, 0, 0],
              color: '#ffd98a',
              intensity: 0.6,
            });
          } catch {
            // Lighting is decorative only; ignore if unsupported
          }

          if (!map.getSource(SOURCE_ID)) {
            map.addSource(SOURCE_ID, {
              type: 'geojson',
              data: geojsonData,
            });
          }

          if (!map.getLayer(DOTS_LAYER_ID)) {
            map.addLayer({
              id: DOTS_LAYER_ID,
              type: 'circle',
              source: SOURCE_ID,
              paint: {
                'circle-radius': [
                  'match',
                  ['get', 'cost_band'],
                  'low',
                  4.25,
                  'mid',
                  5.5,
                  'high',
                  7,
                  5.25,
                ],
                'circle-color': [
                  'match',
                  ['get', 'cost_band'],
                  'low',
                  '#2dd4bf',
                  'mid',
                  '#14b8a6',
                  'high',
                  '#0d9488',
                  '#14b8a6',
                ],
                'circle-opacity': 0.9,
                'circle-stroke-width': 1,
                'circle-stroke-color': '#ccfbf1',
              },
            });
          }

          if (!map.getLayer(HIT_LAYER_ID)) {
            map.addLayer({
              id: HIT_LAYER_ID,
              type: 'circle',
              source: SOURCE_ID,
              paint: {
                'circle-radius': 14,
                'circle-color': '#000000',
                'circle-opacity': 0,
                'circle-stroke-width': 0,
                'circle-stroke-opacity': 0,
              },
            });
          }

          if (!map.getLayer(HOVER_LAYER_ID)) {
            map.addLayer({
              id: HOVER_LAYER_ID,
              type: 'circle',
              source: SOURCE_ID,
              paint: {
                'circle-radius': [
                  'match',
                  ['get', 'cost_band'],
                  'low',
                  7,
                  'mid',
                  8.5,
                  'high',
                  10.5,
                  8,
                ],
                'circle-color': '#5eead4',
                'circle-opacity': 0.35,
                'circle-stroke-width': 2,
                'circle-stroke-color': '#f0fdfa',
              },
              filter: ['==', ['get', 'slug'], ''],
            });
          }

          map.on('mouseenter', HIT_LAYER_ID, (e: MapLayerMouseEvent) => {
            if (!map) return;
            stopRotationLoop();
            cancelPendingClose();
            map.getCanvas().style.cursor = 'pointer';
            const hovered = e.features?.[0];
            if (hovered && hovered.geometry.type === 'Point') {
              const hc = hovered.geometry.coordinates;
              const hp = hovered.properties || {};
              setSelectedDestination({
                slug: String(hp.slug ?? ''),
                city_name: String(hp.city_name ?? ''),
                country: String(hp.country ?? ''),
                region: String(hp.region ?? ''),
                monthly_cost_usd: Number(hp.monthly_cost_usd ?? 0),
                healthcare_score: Number(hp.healthcare_score ?? 0),
                safety_score: Number(hp.safety_score ?? 0),
                lng: Number(hc[0]),
                lat: Number(hc[1]),
              });
            }
            const feature = e.features?.[0];
            const slugVal = feature?.properties?.slug;
            if (typeof slugVal === 'string' && map.getLayer(HOVER_LAYER_ID)) {
              map.setFilter(HOVER_LAYER_ID, ['==', ['get', 'slug'], slugVal]);
            }
          });

          map.on('mouseleave', HIT_LAYER_ID, () => {
            if (!map) return;
            map.getCanvas().style.cursor = '';
            if (map.getLayer(HOVER_LAYER_ID)) {
              map.setFilter(HOVER_LAYER_ID, ['==', ['get', 'slug'], '']);
            }
            scheduleClose();
            // Resume the spin if it was on and the user has not taken over
            if (autoRotateActiveRef.current && !userInteractedRef.current) {
              startRotationLoop();
            }
          });

          map.on('click', HIT_LAYER_ID, (e: MapLayerMouseEvent) => {
            cancelPendingClose();
            pauseAutoRotationPermanently();
            if (map) {
              const c = e.features?.[0];
              if (c && c.geometry.type === 'Point') {
                map.easeTo({
                  center: [Number(c.geometry.coordinates[0]), Number(c.geometry.coordinates[1])],
                  offset: [0, 100],
                  duration: 500,
                });
              }
            }
            const feature = e.features?.[0];
            if (!feature || feature.geometry.type !== 'Point') return;
            const coords = feature.geometry.coordinates;
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            const props = feature.properties || {};

            setSelectedDestination({
              slug: String(props.slug ?? ''),
              city_name: String(props.city_name ?? ''),
              country: String(props.country ?? ''),
              region: String(props.region ?? ''),
              monthly_cost_usd: Number(props.monthly_cost_usd ?? 0),
              healthcare_score: Number(props.healthcare_score ?? 0),
              safety_score: Number(props.safety_score ?? 0),
              lng,
              lat,
            });
          });

          loadTimer = setTimeout(() => {
            setMapReady(true);
            if (
              !prefersReducedMotionRef.current &&
              !userInteractedRef.current
            ) {
              autoRotateActiveRef.current = true;
              startRotationLoop();
            }
          }, 180);
        });
      } catch {
        setWebglFailed(true);
      }

      return () => {
        if (loadTimer) clearTimeout(loadTimer);
        stopRotationLoop();
        if (popupRef.current) {
          popupRef.current.remove();
          popupRef.current = null;
        }
        if (map) {
          map.remove();
          mapRef.current = null;
        }
      };
    }, [geojsonData, pauseAutoRotationPermanently, startRotationLoop, stopRotationLoop]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !mapReady) return;
      const src = map.getSource(SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (src) {
        src.setData(geojsonData);
      }
    }, [geojsonData, mapReady]);

    // Anchor MapLibre popup on desktop; mobile uses fixed bottom card inside hero
    useEffect(() => {
      const map = mapRef.current;
      if (popupRef.current) {
        popupRef.current.remove();
        popupRef.current = null;
      }

      if (!map || !mapReady || !selectedDestination || isMobile) {
        return;
      }

      const containerEl = document.createElement('div');
      containerEl.className = 'roam-globe-popup-inner';

      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        maxWidth: '280px',
      })
        .setLngLat([selectedDestination.lng, selectedDestination.lat])
        .setDOMContent(containerEl)
        .addTo(map);

      popupRef.current = popup;

      const cardRoot = document.createElement('div');
      cardRoot.className =
        'rounded-xl bg-slate-900/95 text-white border border-teal-500/40 shadow-2xl p-3.5 min-w-[220px] backdrop-blur-md';

      cardRoot.innerHTML = `
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-sm font-bold leading-snug text-white">${escapeHtml(selectedDestination.city_name)}</div>
            <div class="text-xs text-slate-300">${escapeHtml(selectedDestination.country)}</div>
          </div>
          <button
            type="button"
            aria-label="Close destination card"
            class="roam-popup-close rounded-md px-1.5 py-0.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >✕</button>
        </div>
        <div class="mt-2 text-base font-extrabold text-teal-300">
          $${Math.round(selectedDestination.monthly_cost_usd).toLocaleString('en-US')} <span class="text-xs font-normal text-slate-300">/ month</span>
        </div>
        <div class="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2 text-xs">
          <div>
            <span class="text-slate-400 block">Healthcare</span>
            <span class="font-semibold text-white">${Math.round(selectedDestination.healthcare_score)}/100</span>
          </div>
          <div>
            <span class="text-slate-400 block">Safety</span>
            <span class="font-semibold text-white">${Math.round(selectedDestination.safety_score)}/100</span>
          </div>
        </div>
        <a
          href="/city/${encodeURIComponent(selectedDestination.slug)}"
          class="mt-3 flex items-center justify-between rounded-lg bg-teal-600 hover:bg-teal-500 px-3 py-2 text-xs font-semibold text-white transition-colors"
        >
          <span>Explore ${escapeHtml(selectedDestination.city_name)} →</span>
        </a>
      `;

      containerEl.appendChild(cardRoot);
      const popupEl = popup.getElement();
      popupEl.addEventListener('mouseenter', cancelPendingClose);
      popupEl.addEventListener('mouseleave', scheduleClose);

      const closeBtn = cardRoot.querySelector('.roam-popup-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closePopup();
        });
      }

      return () => {
        popupEl.removeEventListener('mouseenter', cancelPendingClose);
        popupEl.removeEventListener('mouseleave', scheduleClose);
        if (popupRef.current === popup) {
          popup.remove();
          popupRef.current = null;
        }
      };
    }, [cancelPendingClose, closePopup, isMobile, mapReady, scheduleClose, selectedDestination]);

    const showPhotoBackground = webglFailed || !mapReady;

    return (
      <div
        className="relative w-full min-h-[640px] sm:min-h-[720px] h-full overflow-hidden bg-slate-950 select-none"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(13, 148, 136, 0.16) 0%, rgba(15, 23, 42, 0.72) 48%, rgba(2, 6, 23, 1) 100%)',
        }}
      >
        {/* Golden corona behind the sphere — the sun-behind-the-globe glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 h-[1500px] w-[1500px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            top: 'calc(50% + 90px)',
            background:
              'radial-gradient(circle, rgba(246,183,60,0) 300px, rgba(246,183,60,0.55) 348px, rgba(246,140,40,0.22) 425px, rgba(246,140,40,0) 560px)',
            filter: 'blur(22px)',
          }}
        />

        {/* MapLibre Globe Canvas Container */}
        {!webglFailed && (
          <div
            ref={containerRef}
            aria-label="Interactive 3D globe of 200 global retirement destinations"
            className="absolute inset-0 w-full h-full min-h-[640px] sm:min-h-[720px]"
          />
        )}

        {/* Hero Photo Fallback / Loading Layer */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-700 ${
            showPhotoBackground ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            backgroundImage: `url(${HERO_FALLBACK_IMAGE})`,
          }}
        >
          <div className="absolute inset-0 bg-slate-950/55" />
        </div>

        {/* Mobile Bottom-Fixed Destination Card */}
        {isMobile && selectedDestination && (
          <div
            role="dialog"
            aria-label={`${selectedDestination.city_name} summary`}
            className="pointer-events-auto fixed bottom-3 left-3 right-3 z-30 rounded-xl bg-slate-900/95 text-white border border-teal-500/40 shadow-2xl p-3.5 backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-white">
                  {selectedDestination.city_name}
                </div>
                <div className="text-xs text-slate-300">
                  {selectedDestination.country}
                </div>
              </div>
              <button
                type="button"
                onClick={closePopup}
                aria-label="Close destination card"
                className="rounded-md px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="text-base font-extrabold text-teal-300">
                ${Math.round(selectedDestination.monthly_cost_usd).toLocaleString('en-US')}{' '}
                <span className="text-xs font-normal text-slate-300">/ month</span>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-200">
                <span>
                  <strong className="text-slate-400 font-normal">Health:</strong>{' '}
                  {Math.round(selectedDestination.healthcare_score)}
                </span>
                <span>
                  <strong className="text-slate-400 font-normal">Safety:</strong>{' '}
                  {Math.round(selectedDestination.safety_score)}
                </span>
              </div>
            </div>
            <Link
              href={`/city/${selectedDestination.slug}`}
              className="mt-2.5 flex w-full items-center justify-center rounded-lg bg-teal-600 hover:bg-teal-500 px-3 py-2 text-xs font-semibold text-white transition-colors"
            >
              Explore {selectedDestination.city_name} →
            </Link>
          </div>
        )}
      </div>
    );
  }
);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default GlobeExplorer;
