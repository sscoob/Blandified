import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { shouldSuppressMapTap } from '../lib/gestures';
import {
  createRegionProjection,
  getProjectedRegionData,
  separateOverlappingPins,
  type MapRegion,
  type PinPoint,
  type ProjectedFeature,
} from '../lib/mapData';
import type { Country } from '../types';

const MapStaticLayers = memo(function MapStaticLayers({
  graticulePath,
  dim,
  playable,
  canTapPlayable,
  onTapCountry,
}: {
  graticulePath: string | null;
  dim: readonly ProjectedFeature[];
  playable: readonly ProjectedFeature[];
  canTapPlayable: boolean;
  onTapCountry: (code: string | null) => void;
}) {
  return (
    <>
      {graticulePath && (
        <path
          d={graticulePath}
          fill="none"
          stroke="var(--map-graticule)"
          strokeWidth={0.6}
          vectorEffect="non-scaling-stroke"
          style={{ pointerEvents: 'none' }}
        />
      )}

      {dim.map((f) => (
        <path
          key={f.key}
          d={f.d}
          fill="var(--map-land-dim)"
          stroke="var(--map-land-dim-stroke)"
          strokeWidth={0.75}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          style={{ pointerEvents: 'none' }}
        />
      ))}

      {playable.map((f) => {
        const canTap = canTapPlayable && f.code !== null;
        return (
          <path
            key={f.key}
            d={f.d}
            fill="var(--map-land-playable)"
            stroke="var(--map-border-playable)"
            strokeWidth={0.85}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            onClick={canTap ? () => onTapCountry(f.code) : undefined}
            className={canTap ? 'map-country-playable cursor-pointer' : undefined}
            data-country-code={f.code ?? undefined}
          />
        );
      })}
    </>
  );
});

interface MapViewProps {
  region: MapRegion;
  mode: 'identify' | 'locate' | 'preview';
  activeCountries: readonly Country[];
  highlightCode?: string | null;
  highlightTone?: 'accent' | 'success' | 'error';
  wrongCode?: string | null;
  targetIsMicrostate?: boolean;
  resetKey?: string | number;
  interactive?: boolean;
  onSelectCountry?: (code: string) => void;
  className?: string;
}

interface Transform {
  x: number;
  y: number;
  k: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 7;
const WORLD_PIN_REVEAL_ZOOM = 1.75;

function clampTransform(t: Transform, width: number, height: number): Transform {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, t.k));
  const maxOffsetX = (width * (k - 1)) / 2 + 48 * (k - 1);
  const maxOffsetY = (height * (k - 1)) / 2 + 40 * (k - 1);
  const x = Math.min(maxOffsetX, Math.max(-maxOffsetX, t.x));
  const y = Math.min(maxOffsetY, Math.max(-maxOffsetY, t.y));
  return { x, y, k };
}

export function MapView({
  region,
  mode,
  activeCountries,
  highlightCode = null,
  highlightTone = 'accent',
  wrongCode = null,
  targetIsMicrostate = false,
  resetKey,
  interactive = false,
  onSelectCountry,
  className = '',
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 360, h: 480 });
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [animateTransform, setAnimateTransform] = useState(false);
  const transformRef = useRef<Transform>(transform);
  transformRef.current = transform;

  // Measure real container aspect ratio (portrait on iPhone, landscape on desktop)
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w >= 80 && h >= 80) {
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track active pointers for smooth pinch-to-zoom and pan with strict tap-vs-pan suppression
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    startDist: number;
    startCenter: { x: number; y: number };
    startTransform: Transform;
    maxTravel: number;
    hadMultiTouch: boolean;
    captured: boolean;
  } | null>(null);
  const suppressTapRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingTransformRef = useRef<Transform | null>(null);

  const scheduleTransform = useCallback((next: Transform) => {
    pendingTransformRef.current = next;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      if (pendingTransformRef.current) {
        setTransform(pendingTransformRef.current);
        pendingTransformRef.current = null;
      }
    });
  }, []);

  const cancelScheduledTransform = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingTransformRef.current = null;
  }, []);

  useEffect(() => cancelScheduledTransform, [cancelScheduledTransform]);

  // Gestures must start from the newest transform, including a frame-coalesced one not yet rendered.
  const liveTransform = () => pendingTransformRef.current ?? transformRef.current;

  // Reset pan/zoom and gesture state synchronously before next question paints
  useLayoutEffect(() => {
    cancelScheduledTransform();
    setAnimateTransform(false);
    setTransform({ x: 0, y: 0, k: 1 });
    pointersRef.current.clear();
    gestureRef.current = null;
    suppressTapRef.current = false;
  }, [region, resetKey, cancelScheduledTransform]);

  // If user guessed wrong while zoomed in during Locate on Map, smoothly zoom back to 1x ONCE
  // so they immediately see where the highlighted emerald country sits without fighting manual zoom.
  useEffect(() => {
    if (mode === 'locate' && wrongCode && transformRef.current.k > 1.2) {
      setAnimateTransform(true);
      setTransform({ x: 0, y: 0, k: 1 });
    }
  }, [mode, wrongCode]);

  // Prevent mouse-wheel zoom on interactive maps from scrolling parent modals/pages
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !interactive) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setAnimateTransform(false);
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      setTransform((prev) => {
        const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.k * factor));
        const scaleRatio = nextK / prev.k;
        return clampTransform(
          {
            x: prev.x * scaleRatio,
            y: prev.y * scaleRatio,
            k: nextK,
          },
          size.w,
          size.h,
        );
      });
    };
    svg.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onNativeWheel);
  }, [interactive, size.w, size.h]);

  const projection = useMemo(
    () => createRegionProjection(region, size.w, size.h),
    [region, size.w, size.h],
  );

  const { features: renderedFeatures, graticule: graticulePath } = useMemo(
    () => getProjectedRegionData(region, size.w, size.h),
    [region, size.w, size.h],
  );

  // Playable countries strictly scoped to the active region when viewing a continent
  const playableSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of activeCountries) {
      if (region === 'World' || c.continent === region) {
        set.add(c.code);
      }
    }
    return set;
  }, [activeCountries, region]);

  // World view hides idle microstate dot clutter at < 1.75x zoom so continents stay crystal clear.
  // Highlighted/wrong microstate pins ALWAYS render so answer reveals are unmistakable.
  const showWorldIdlePins = region !== 'World' || transform.k >= WORLD_PIN_REVEAL_ZOOM;

  const microstatePins = useMemo(() => {
    const raw: PinPoint[] = [];
    for (const c of activeCountries) {
      if (!c.isMicrostate) continue;
      const inRegion = region === 'World' || c.continent === region;
      if (!inRegion) continue;

      const isRevealed = c.code === highlightCode || c.code === wrongCode;
      const shouldShow =
        mode === 'locate'
          ? isRevealed || showWorldIdlePins
          : isRevealed;

      if (!shouldShow) continue;

      const pt = projection([c.lng, c.lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (pt[0] < -16 || pt[0] > size.w + 16 || pt[1] < -16 || pt[1] > size.h + 16) {
        continue;
      }
      raw.push({ country: c, x: pt[0], y: pt[1] });
    }
    // Keep closely clustered pins cleanly separated in screen space (zero ugly "oo" overlap)
    const separationDist = Math.max(4, 10 / transform.k);
    return separateOverlappingPins(raw, separationDist);
  }, [
    activeCountries,
    highlightCode,
    wrongCode,
    mode,
    projection,
    region,
    showWorldIdlePins,
    size.w,
    size.h,
    transform.k,
  ]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    setAnimateTransform(false);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = [...pointersRef.current.values()];
    if (pts.length === 1) {
      suppressTapRef.current = false;
      const p0 = pts[0]!;
      gestureRef.current = {
        startDist: 0,
        startCenter: { x: p0.x, y: p0.y },
        startTransform: liveTransform(),
        maxTravel: 0,
        hadMultiTouch: false,
        captured: false,
      };
    } else if (pts.length === 2) {
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      gestureRef.current = {
        startDist: Math.hypot(p1.x - p0.x, p1.y - p0.y),
        startCenter: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 },
        startTransform: liveTransform(),
        maxTravel: 999,
        hadMultiTouch: true,
        captured: true,
      };
      suppressTapRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in tests may not allow capture
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;
    if (!g) return;

    const pts = [...pointersRef.current.values()];
    if (pts.length === 1) {
      const p0 = pts[0]!;
      const rawDx = p0.x - g.startCenter.x;
      const rawDy = p0.y - g.startCenter.y;
      const travel = Math.hypot(rawDx, rawDy);
      if (travel > g.maxTravel) g.maxTravel = travel;
      if (!shouldSuppressMapTap(g.maxTravel, g.hadMultiTouch)) return;

      suppressTapRef.current = true;
      if (!g.captured) {
        g.captured = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic events
        }
      }
      if (g.startTransform.k <= 1.01) return;
      scheduleTransform(
        clampTransform(
          {
            x: g.startTransform.x + rawDx,
            y: g.startTransform.y + rawDy,
            k: g.startTransform.k,
          },
          size.w,
          size.h,
        ),
      );
    } else if (pts.length >= 2) {
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const center = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const ratio = g.startDist > 10 ? dist / g.startDist : 1;
      const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.startTransform.k * ratio));
      const dx = center.x - g.startCenter.x;
      const dy = center.y - g.startCenter.y;
      g.hadMultiTouch = true;
      suppressTapRef.current = true;
      scheduleTransform(
        clampTransform(
          {
            x: g.startTransform.x * (nextK / g.startTransform.k) + dx,
            y: g.startTransform.y * (nextK / g.startTransform.k) + dy,
            k: nextK,
          },
          size.w,
          size.h,
        ),
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !pointersRef.current.has(e.pointerId)) return;
    if (pendingTransformRef.current) {
      const finalTransform = pendingTransformRef.current;
      cancelScheduledTransform();
      transformRef.current = finalTransform;
      setTransform(finalTransform);
    }
    const g = gestureRef.current;
    const suppress = g ? shouldSuppressMapTap(g.maxTravel, g.hadMultiTouch) : false;
    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size === 0) {
      suppressTapRef.current = suppress;
      gestureRef.current = null;
      if (suppress) {
        window.setTimeout(() => {
          suppressTapRef.current = false;
        }, 80);
      }
    } else if (pointersRef.current.size === 1) {
      const p0 = [...pointersRef.current.values()][0]!;
      gestureRef.current = {
        startDist: 0,
        startCenter: { x: p0.x, y: p0.y },
        startTransform: liveTransform(),
        maxTravel: 999,
        hadMultiTouch: true,
        captured: true,
      };
    }
  };

  const onSelectCountryRef = useRef(onSelectCountry);
  onSelectCountryRef.current = onSelectCountry;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const handleTap = useCallback((code: string | null) => {
    if (modeRef.current !== 'locate' || !onSelectCountryRef.current || !code) return;
    if (suppressTapRef.current) return;
    onSelectCountryRef.current(code);
  }, []);

  const zoomBy = (factor: number) => {
    setAnimateTransform(true);
    setTransform((prev) => {
      const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.k * factor));
      const scaleRatio = nextK / prev.k;
      return clampTransform(
        {
          x: prev.x * scaleRatio,
          y: prev.y * scaleRatio,
          k: nextK,
        },
        size.w,
        size.h,
      );
    });
  };

  const resetZoom = () => {
    setAnimateTransform(true);
    setTransform({ x: 0, y: 0, k: 1 });
  };

  const highlightColor =
    highlightTone === 'success'
      ? 'var(--success)'
      : highlightTone === 'error'
        ? 'var(--error)'
        : 'var(--accent)';

  const pinScale = 1 / Math.sqrt(transform.k);
  const cx = size.w / 2;
  const cy = size.h / 2;
  const groupTransform = `translate(${cx + transform.x}, ${cy + transform.y}) scale(${transform.k}) translate(${-cx}, ${-cy})`;

  const sortedFeatures = useMemo(() => {
    const dim: ProjectedFeature[] = [];
    const playable: ProjectedFeature[] = [];
    const active: ProjectedFeature[] = [];
    for (const f of renderedFeatures) {
      const isHighlighted = f.code !== null && f.code === highlightCode;
      const isWrong = f.code !== null && f.code === wrongCode;
      if (isHighlighted || isWrong) {
        active.push(f);
      } else if (f.code !== null && playableSet.has(f.code)) {
        playable.push(f);
      } else {
        dim.push(f);
      }
    }
    return { dim, playable, active };
  }, [renderedFeatures, playableSet, highlightCode, wrongCode]);

  const showWorldZoomHint =
    mode === 'locate' &&
    region === 'World' &&
    transform.k < WORLD_PIN_REVEAL_ZOOM &&
    targetIsMicrostate &&
    !highlightCode;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-2xl bg-[var(--map-ocean)] ${className}`}
      style={{ border: '1px solid var(--border-card)' }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${size.w} ${size.h}`}
        className="absolute inset-0 block h-full w-full select-none"
        style={{ touchAction: interactive ? 'none' : 'manipulation' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        role="img"
        aria-label={`${region} vector map`}
      >
        <g
          transform={groupTransform}
          data-map-transform={groupTransform}
          style={{
            transition: animateTransform
              ? 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
          }}
        >
          {/* Static Layers 1-2 + Graticule (memoized so pan/pinch never re-reconciles 226+ paths) */}
          <MapStaticLayers
            graticulePath={graticulePath}
            dim={sortedFeatures.dim}
            playable={sortedFeatures.playable}
            canTapPlayable={mode === 'locate'}
            onTapCountry={handleTap}
          />

          {/* Layer 3: Highlighted & wrong countries rendered on top with crisp contrasting stroke */}
          {sortedFeatures.active.map((f) => {
            const isHighlighted = f.code !== null && f.code === highlightCode;
            const isWrong = f.code !== null && f.code === wrongCode;
            const fill = isHighlighted
              ? highlightColor
              : isWrong
                ? 'var(--error)'
                : 'var(--map-land-playable)';
            const canTap = mode === 'locate' && f.code !== null && playableSet.has(f.code);
            return (
              <path
                key={f.key}
                d={f.d}
                fill={fill}
                stroke="var(--map-highlight-stroke)"
                strokeWidth={1.55}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                onClick={canTap ? () => handleTap(f.code) : undefined}
                className={canTap ? 'cursor-pointer transition-colors duration-150' : undefined}
                data-country-code={f.code ?? undefined}
              />
            );
          })}

          {/* Layer 4: Understated cartographic microstate points (zero bright bullseyes, zero overlaps) */}
          {microstatePins.map(({ country, x, y }) => {
            const isHighlighted = country.code === highlightCode;
            const isWrong = country.code === wrongCode;
            const isLocateTarget = mode === 'locate';
            const activeColor = isHighlighted ? highlightColor : 'var(--error)';
            const baseR = (isHighlighted || isWrong ? 4.4 : 2.35) * pinScale;
            const hitR = Math.max(5.5, 8 * pinScale);

            return (
              <g
                key={`pin-${country.code}`}
                transform={`translate(${x}, ${y})`}
                onClick={isLocateTarget ? () => handleTap(country.code) : undefined}
                className={isLocateTarget ? 'cursor-pointer' : undefined}
                data-microstate-pin={country.code}
              >
                {/* Expanding attention ring ONLY when highlighted */}
                {isHighlighted && (
                  <circle
                    r={10 * pinScale}
                    fill="none"
                    stroke={highlightColor}
                    strokeWidth={1.7}
                    vectorEffect="non-scaling-stroke"
                    className="microstate-pulse"
                  />
                )}

                {/* Understated solid cartographic dot (blends cleanly with land palette) */}
                <circle
                  r={baseR}
                  fill={isHighlighted || isWrong ? activeColor : 'var(--microstate-fill)'}
                  fillOpacity={isHighlighted || isWrong ? 1 : 0.85}
                  stroke={
                    isHighlighted || isWrong
                      ? 'var(--map-highlight-stroke)'
                      : 'var(--microstate-stroke)'
                  }
                  strokeWidth={isHighlighted || isWrong ? 1.4 : 0.85}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Clean floating label when a microstate is revealed after answer in Locate on Map */}
                {isLocateTarget && isHighlighted && (
                  <g transform={`translate(0, ${-9 * pinScale})`} style={{ pointerEvents: 'none' }}>
                    <text
                      textAnchor="middle"
                      fontSize={9.5 * pinScale}
                      fontWeight={600}
                      fill="var(--text)"
                      stroke="var(--map-ocean)"
                      strokeWidth={3 * pinScale}
                      paintOrder="stroke"
                    >
                      {country.name}
                    </text>
                  </g>
                )}

                {/* Compact proportional invisible touch target */}
                {isLocateTarget && <circle r={hitR} fill="transparent" />}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Contextual microstate hint ONLY in zoomed-out World view when target is a microstate */}
      {showWorldZoomHint && (
        <div
          className="animate-pill-in pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-[var(--surface)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] backdrop-blur-md"
          style={{ border: '1px solid var(--border-strong)' }}
        >
          <span>Microstate · zoom in or tap Region</span>
        </div>
      )}

      {/* Clean minimalist floating zoom controls */}
      {interactive && (
        <div className="pointer-events-auto absolute right-2.5 bottom-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            disabled={transform.k >= MAX_ZOOM - 0.05}
            onClick={() => zoomBy(1.6)}
            aria-label="Zoom in"
            className="btn-press flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface)]/92 text-[var(--text)] backdrop-blur-md disabled:opacity-35"
            style={{ border: '1px solid var(--border-strong)' }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            disabled={transform.k <= MIN_ZOOM + 0.05}
            onClick={() => zoomBy(1 / 1.6)}
            aria-label="Zoom out"
            className="btn-press flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface)]/92 text-[var(--text)] backdrop-blur-md disabled:opacity-35"
            style={{ border: '1px solid var(--border-strong)' }}
          >
            <Minus className="h-4 w-4" strokeWidth={1.9} />
          </button>
          {transform.k > 1.05 && (
            <button
              type="button"
              onClick={resetZoom}
              aria-label="Reset zoom"
              className="animate-pill-in btn-press flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface)]/92 text-[var(--text-muted)] backdrop-blur-md"
              style={{ border: '1px solid var(--border-strong)' }}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
