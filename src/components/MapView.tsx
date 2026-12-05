import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { geoPath } from 'd3-geo';
import { Minus, Plus, RotateCcw } from 'lucide-react';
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
  const maxOffsetX = (MAP_WIDTH * (k - 1)) / 2 + 120 * (k - 1);
  const maxOffsetY = (MAP_HEIGHT * (k - 1)) / 2 + 90 * (k - 1);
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

  // Track active pointers for smooth pinch-to-zoom and pan with tap deadzone
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    startDist: number;
    startCenter: { x: number; y: number };
    startTransform: Transform;
    moved: boolean;
  } | null>(null);
  const dragSuppressUntilRef = useRef(0);

  // Reset pan/zoom and gesture state before the next map paints.
  useLayoutEffect(() => {
    setTransform({ x: 0, y: 0, k: 1 });
    pointersRef.current.clear();
    gestureRef.current = null;
    dragSuppressUntilRef.current = 0;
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

  const activeSet = useMemo(() => new Set(activeCountries.map((c) => c.code)), [activeCountries]);

  // Compute projected microstate markers
  const microstatePins = useMemo(() => {
    const pins: Array<{ country: Country; x: number; y: number }> = [];
    for (const c of activeCountries) {
      const shouldShow =
        mode === 'locate'
          ? c.isMicrostate && (region === 'World' || c.continent === region)
          : c.code === highlightCode || c.code === wrongCode;

      if (!shouldShow) continue;
      if (mode !== 'locate' && !c.isMicrostate) continue;

      const pt = projection([c.lng, c.lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (pt[0] < -40 || pt[0] > MAP_WIDTH + 40 || pt[1] < -40 || pt[1] > MAP_HEIGHT + 40) {
        continue;
      }
      pins.push({ country: c, x: pt[0], y: pt[1] });
    }
    return pins;
  }, [activeCountries, highlightCode, wrongCode, mode, projection, region]);

  // Also show a subtle marker on tiny highlighted non-microstates? No, only microstates need pins;
  // microstates list already includes all tiny islands/enclaves.

  const screenToSvgDelta = (dx: number, dy: number): { dx: number; dy: number } => {
    const el = svgRef.current;
    if (!el) return { dx, dy };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { dx, dy };
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    const uniform = Math.max(scaleX, scaleY);
    return { dx: dx * uniform, dy: dy * uniform };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    // Keep taps targeted at the country path or pin, even under pointer capture.
    if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = [...pointersRef.current.values()];
    if (pts.length === 1) {
      dragSuppressUntilRef.current = 0;
      const p0 = pts[0]!;
      gestureRef.current = {
        startDist: 0,
        startCenter: { x: p0.x, y: p0.y },
        startTransform: transform,
        moved: false,
      };
    } else if (pts.length === 2) {
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      gestureRef.current = {
        startDist: Math.hypot(p1.x - p0.x, p1.y - p0.y),
        startCenter: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 },
        startTransform: transform,
        moved: true,
      };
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
      if (!g.moved && Math.hypot(rawDx, rawDy) < 7) return;
      g.moved = true;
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
      g.moved = true;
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
    const wasMoved = gestureRef.current?.moved ?? false;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      if (wasMoved) {
        dragSuppressUntilRef.current = performance.now() + 60;
      }
      gestureRef.current = null;
    } else if (pointersRef.current.size === 1) {
      const p0 = [...pointersRef.current.values()][0]!;
      gestureRef.current = {
        startDist: 0,
        startCenter: { x: p0.x, y: p0.y },
        startTransform: transform,
        moved: true,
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
    if (performance.now() < dragSuppressUntilRef.current) return;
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

  const invK = 1 / transform.k;
  const cx = MAP_WIDTH / 2;
  const cy = MAP_HEIGHT / 2;
  const groupTransform = `translate(${cx + transform.x}, ${cy + transform.y}) scale(${transform.k}) translate(${-cx}, ${-cy})`;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-[var(--map-ocean)] ${className}`}
      style={{ border: '1px solid var(--border)' }}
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
        onLostPointerCapture={handlePointerUpOrCancel}
        onWheel={handleWheel}
        role="img"
        aria-label={`${region} vector map`}
      >
        <g transform={groupTransform}>
          {renderedFeatures.map((f) => {
            const isHighlighted = f.code !== null && f.code === highlightCode;
            const isWrong = f.code !== null && f.code === wrongCode;
            const isInActive = f.code !== null && activeSet.has(f.code);
            const canTap = mode === 'locate' && f.code !== null && isInActive;

            let fill = isInActive ? 'var(--map-land-pack)' : 'var(--map-land)';
            if (isWrong) fill = 'var(--error)';
            if (isHighlighted) fill = highlightColor;

            return (
              <path
                key={f.key}
                d={f.d}
                fill={fill}
                stroke={isHighlighted || isWrong ? 'rgba(255,255,255,0.45)' : 'var(--map-stroke)'}
                strokeWidth={(isHighlighted || isWrong ? 1.25 : 0.65) * invK}
                strokeLinejoin="round"
                onClick={canTap ? () => handleTap(f.code) : undefined}
                className={canTap ? 'cursor-pointer transition-colors duration-150' : undefined}
              />
            );
          })}

          {/* Microstate & small island circular touch markers */}
          {microstatePins.map(({ country, x, y }) => {
            const isHighlighted = country.code === highlightCode;
            const isWrong = country.code === wrongCode;
            const fill = isHighlighted
              ? highlightColor
              : isWrong
                ? 'var(--error)'
                : 'var(--accent-strong)';
            const isLocateTarget = mode === 'locate';

            return (
              <g
                key={`pin-${country.code}`}
                transform={`translate(${x}, ${y})`}
                onClick={isLocateTarget ? () => handleTap(country.code) : undefined}
                className={isLocateTarget ? 'cursor-pointer' : undefined}
                data-microstate-pin={country.code}
              >
                {/* Pulsing attention ring for highlighted microstates */}
                {isHighlighted && (
                  <circle
                    r={13 * invK}
                    fill="none"
                    stroke={highlightColor}
                    strokeWidth={2 * invK}
                    className="microstate-pulse"
                  />
                )}

                {/* Subtle outer collar */}
                <circle
                  r={(isHighlighted || isWrong ? 8 : 5.5) * invK}
                  fill={isHighlighted || isWrong ? fill : 'var(--bg)'}
                  fillOpacity={isHighlighted || isWrong ? 0.28 : 0.85}
                  stroke={isHighlighted || isWrong ? fill : 'var(--text-muted)'}
                  strokeWidth={(isHighlighted || isWrong ? 1.8 : 1.2) * invK}
                />

                {/* Core marker dot */}
                <circle
                  r={(isHighlighted || isWrong ? 4.2 : 2.9) * invK}
                  fill={isHighlighted || isWrong ? fill : 'var(--text)'}
                />

                {/* Generous invisible thumb tap area in Locate on Map */}
                {isLocateTarget && (
                  <circle
                    r={17 * invK}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={24}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>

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
