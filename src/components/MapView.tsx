import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { geoPath } from 'd3-geo';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { shouldSuppressMapTap } from '../lib/gestures';
import {
  createRegionProjection,
  getAtlasFeatures,
  MAP_HEIGHT,
  MAP_WIDTH,
  type MapRegion,
} from '../lib/mapData';
import type { Country } from '../types';

interface MapViewProps {
  region: MapRegion;
  mode: 'identify' | 'locate' | 'preview';
  activeCountries: readonly Country[];
  highlightCode?: string | null;
  highlightTone?: 'accent' | 'success' | 'error';
  wrongCode?: string | null;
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

function clampTransform(t: Transform): Transform {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, t.k));
  const maxOffsetX = (MAP_WIDTH * (k - 1)) / 2 + 80 * (k - 1);
  const maxOffsetY = (MAP_HEIGHT * (k - 1)) / 2 + 60 * (k - 1);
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
  resetKey,
  interactive = false,
  onSelectCountry,
  className = '',
}: MapViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });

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

  // Reset pan/zoom and gesture state synchronously before next question paints
  useLayoutEffect(() => {
    setTransform({ x: 0, y: 0, k: 1 });
    pointersRef.current.clear();
    gestureRef.current = null;
    suppressTapRef.current = false;
  }, [region, resetKey]);

  const projection = useMemo(() => createRegionProjection(region, MAP_WIDTH, MAP_HEIGHT), [region]);

  const renderedFeatures = useMemo(() => {
    const pathGen = geoPath(projection);
    const atlas = getAtlasFeatures();
    const out: Array<{ key: string; code: string | null; d: string }> = [];
    for (const item of atlas) {
      const d = pathGen(item.feature);
      if (!d || /NaN|Infinity/.test(d)) continue;
      out.push({ key: item.key, code: item.countryCode, d });
    }
    return out;
  }, [projection]);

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

  // Microstate markers:
  // - Map Identify & Preview: ONLY render a marker when the target itself IS a microstate (zero clutter!)
  // - Locate on Map: render sleek low-profile markers strictly for playable microstates in the region
  const microstatePins = useMemo(() => {
    const pins: Array<{ country: Country; x: number; y: number }> = [];
    for (const c of activeCountries) {
      if (!c.isMicrostate) continue;
      const inRegion = region === 'World' || c.continent === region;
      if (!inRegion) continue;

      const shouldShow =
        mode === 'locate' ? true : c.code === highlightCode || c.code === wrongCode;
      if (!shouldShow) continue;

      const pt = projection([c.lng, c.lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (pt[0] < -20 || pt[0] > MAP_WIDTH + 20 || pt[1] < -20 || pt[1] > MAP_HEIGHT + 20) {
        continue;
      }
      pins.push({ country: c, x: pt[0], y: pt[1] });
    }
    return pins;
  }, [activeCountries, highlightCode, wrongCode, mode, projection, region]);

  const screenToSvgDelta = (dx: number, dy: number): { dx: number; dy: number } => {
    const el = svgRef.current;
    if (!el) return { dx, dy };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { dx, dy };
    const uniform = Math.max(MAP_WIDTH / rect.width, MAP_HEIGHT / rect.height);
    return { dx: dx * uniform, dy: dy * uniform };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = [...pointersRef.current.values()];
    if (pts.length === 1) {
      suppressTapRef.current = false;
      const p0 = pts[0]!;
      gestureRef.current = {
        startDist: 0,
        startCenter: { x: p0.x, y: p0.y },
        startTransform: transform,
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
        startTransform: transform,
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
      // Allow 1-finger panning whenever zoomed in
      if (g.startTransform.k <= 1.01) return;
      const { dx, dy } = screenToSvgDelta(rawDx, rawDy);
      setTransform(
        clampTransform({
          x: g.startTransform.x + dx,
          y: g.startTransform.y + dy,
          k: g.startTransform.k,
        }),
      );
    } else if (pts.length >= 2) {
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const center = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const ratio = g.startDist > 10 ? dist / g.startDist : 1;
      const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.startTransform.k * ratio));
      const { dx, dy } = screenToSvgDelta(
        center.x - g.startCenter.x,
        center.y - g.startCenter.y,
      );
      g.hadMultiTouch = true;
      suppressTapRef.current = true;
      setTransform(
        clampTransform({
          x: g.startTransform.x * (nextK / g.startTransform.k) + dx,
          y: g.startTransform.y * (nextK / g.startTransform.k) + dy,
          k: nextK,
        }),
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !pointersRef.current.has(e.pointerId)) return;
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
        startTransform: transform,
        maxTravel: 999,
        hadMultiTouch: true,
        captured: true,
      };
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    setTransform((prev) =>
      clampTransform({
        x: prev.x * (factor > 1 ? 1.1 : 0.9),
        y: prev.y * (factor > 1 ? 1.1 : 0.9),
        k: prev.k * factor,
      }),
    );
  };

  const handleTap = (code: string | null) => {
    if (mode !== 'locate' || !onSelectCountry || !code) return;
    if (suppressTapRef.current) return;
    onSelectCountry(code);
  };

  const zoomBy = (factor: number) => {
    setTransform((prev) => {
      const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.k * factor));
      const scaleRatio = nextK / prev.k;
      return clampTransform({
        x: prev.x * scaleRatio,
        y: prev.y * scaleRatio,
        k: nextK,
      });
    });
  };

  const highlightColor =
    highlightTone === 'success'
      ? 'var(--success)'
      : highlightTone === 'error'
        ? 'var(--error)'
        : 'var(--accent)';

  // Scale microstate radius by 1 / sqrt(zoom) so markers stay restrained and never bloat over neighbors
  const pinScale = 1 / Math.sqrt(transform.k);
  const cx = MAP_WIDTH / 2;
  const cy = MAP_HEIGHT / 2;
  const groupTransform = `translate(${cx + transform.x}, ${cy + transform.y}) scale(${transform.k}) translate(${-cx}, ${-cy})`;

  // Render non-playable dimmed land first, playable countries above, and highlighted/wrong on top
  const sortedFeatures = useMemo(() => {
    const dim: typeof renderedFeatures = [];
    const playable: typeof renderedFeatures = [];
    const active: typeof renderedFeatures = [];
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

  const showMicrostateLegend = mode === 'locate' && microstatePins.length > 0;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-[var(--map-ocean)] ${className}`}
      style={{ border: '1px solid var(--border-card)' }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="h-full w-full select-none"
        style={{ touchAction: interactive ? 'none' : 'manipulation' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onWheel={handleWheel}
        role="img"
        aria-label={`${region} vector map`}
      >
        <g transform={groupTransform} data-map-transform={groupTransform}>
          {/* Layer 1: Out-of-region / non-playable land (clearly dimmed, non-interactive) */}
          {sortedFeatures.dim.map((f) => (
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

          {/* Layer 2: Playable countries with crisp non-scaling internal borders */}
          {sortedFeatures.playable.map((f) => {
            const canTap = mode === 'locate' && f.code !== null;
            return (
              <path
                key={f.key}
                d={f.d}
                fill="var(--map-land-playable)"
                stroke="var(--map-border-playable)"
                strokeWidth={1.1}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                onClick={canTap ? () => handleTap(f.code) : undefined}
                className={canTap ? 'cursor-pointer transition-colors duration-150' : undefined}
                data-country-code={f.code ?? undefined}
              />
            );
          })}

          {/* Layer 3: Highlighted & wrong countries rendered on top with crisp contrasting stroke */}
          {sortedFeatures.active.map((f) => {
            const isHighlighted = f.code !== null && f.code === highlightCode;
            const isWrong = f.code !== null && f.code === wrongCode;
            const fill = isHighlighted ? highlightColor : isWrong ? 'var(--error)' : 'var(--map-land-playable)';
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

          {/* Layer 4: Sleek, low-profile microstate markers */}
          {microstatePins.map(({ country, x, y }) => {
            const isHighlighted = country.code === highlightCode;
            const isWrong = country.code === wrongCode;
            const isLocateTarget = mode === 'locate';
            const activeColor = isHighlighted ? highlightColor : 'var(--error)';
            const baseR = (isHighlighted || isWrong ? 5.2 : 3.6) * pinScale;
            // Compact proportional touch target: never steals center taps from Italy/France/Germany
            const hitR = Math.max(6.5, 9.5 * pinScale);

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
                    r={11.5 * pinScale}
                    fill="none"
                    stroke={highlightColor}
                    strokeWidth={1.8}
                    vectorEffect="non-scaling-stroke"
                    className="microstate-pulse"
                  />
                )}

                {/* Sleek low-profile circular marker */}
                <circle
                  r={baseR}
                  fill={isHighlighted || isWrong ? activeColor : 'var(--microstate-fill)'}
                  stroke={isHighlighted || isWrong ? 'var(--map-highlight-stroke)' : 'var(--microstate-stroke)'}
                  strokeWidth={isHighlighted || isWrong ? 1.5 : 1}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Crisp label callout when a microstate is revealed after answer in Locate on Map */}
                {isLocateTarget && isHighlighted && (
                  <g transform={`translate(0, ${-11 * pinScale})`} style={{ pointerEvents: 'none' }}>
                    <text
                      textAnchor="middle"
                      fontSize={10 * pinScale}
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

                {/* Proportional invisible touch target */}
                {isLocateTarget && <circle r={hitR} fill="transparent" />}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Subtle microstate legend pill so small pins are self-explanatory */}
      {showMicrostateLegend && (
        <div
          className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-[var(--surface)]/85 px-2.5 py-1 text-[10px] font-medium text-[var(--text-muted)] backdrop-blur-sm"
          style={{ border: '1px solid var(--border)' }}
        >
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{
              backgroundColor: 'var(--microstate-fill)',
              border: '1px solid var(--microstate-stroke)',
            }}
          />
          <span>Microstate</span>
        </div>
      )}

      {/* Clean minimalist floating zoom controls */}
      {interactive && (
        <div className="pointer-events-auto absolute right-2.5 bottom-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => zoomBy(1.55)}
            aria-label="Zoom in"
            className="btn-press flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface)]/92 text-[var(--text)] backdrop-blur-sm"
            style={{ border: '1px solid var(--border-strong)' }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1 / 1.55)}
            aria-label="Zoom out"
            className="btn-press flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface)]/92 text-[var(--text)] backdrop-blur-sm"
            style={{ border: '1px solid var(--border-strong)' }}
          >
            <Minus className="h-4 w-4" strokeWidth={1.9} />
          </button>
          {transform.k > 1.05 && (
            <button
              type="button"
              onClick={() => setTransform({ x: 0, y: 0, k: 1 })}
              aria-label="Reset zoom"
              className="btn-press flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface)]/92 text-[var(--text-muted)] backdrop-blur-sm"
              style={{ border: '1px solid var(--border-strong)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
