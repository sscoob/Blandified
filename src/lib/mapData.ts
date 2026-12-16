import { geoGraticule10, geoMercator, geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiLineString, MultiPoint } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-50m.json';
import { ALL_COUNTRIES } from '../data/countries';
import type { Continent, Country } from '../types';

export type MapRegion = Continent | 'World';

export interface AtlasFeature {
  key: string;
  numericId: string | null;
  atlasName: string;
  countryCode: string | null;
  feature: Feature<Geometry>;
}

interface WorldAtlasTopology extends Topology {
  objects: {
    countries: GeometryCollection<{ name?: string }>;
  };
}

const countryByNumeric = new Map<string, Country>();
const countryByFeatureName = new Map<string, Country>();

for (const c of ALL_COUNTRIES) {
  countryByNumeric.set(c.numericCode, c);
  if (c.mapFeatureName) {
    countryByFeatureName.set(c.mapFeatureName, c);
  }
}

/**
 * Natural Earth 50m splits a couple of UN-recognized territories into separate
 * id=null geometries. Map them cleanly so clicking Cyprus or Somalia has zero dead zones.
 */
const ATLAS_NAME_ALIAS_TO_CODE: Readonly<Record<string, string>> = {
  'N. Cyprus': 'cy',
  Somaliland: 'so',
};

let cachedFeatures: AtlasFeature[] | null = null;

export function getAtlasFeatures(): readonly AtlasFeature[] {
  if (cachedFeatures) return cachedFeatures;

  const topo = worldAtlasRaw as unknown as WorldAtlasTopology;
  const fc = feature(topo, topo.objects.countries) as FeatureCollection<
    Geometry,
    { name?: string }
  >;

  const result: AtlasFeature[] = [];
  fc.features.forEach((f, idx) => {
    const idStr = f.id != null ? String(f.id).padStart(3, '0') : null;
    const atlasName = f.properties?.name ?? '';
    if (idStr === '010' || atlasName === 'Antarctica') return;

    let matchedCode: string | null = null;
    if (idStr) matchedCode = countryByNumeric.get(idStr)?.code ?? null;
    if (!matchedCode && atlasName) {
      matchedCode =
        countryByFeatureName.get(atlasName)?.code ??
        ATLAS_NAME_ALIAS_TO_CODE[atlasName] ??
        null;
    }

    result.push({
      key: `${idStr ?? atlasName ?? 'f'}-${idx}`,
      numericId: idStr,
      atlasName,
      countryCode: matchedCode,
      feature: f,
    });
  });

  cachedFeatures = result;
  return cachedFeatures;
}

let cachedGraticule: MultiLineString | null = null;

export function getWorldGraticule(): MultiLineString {
  if (!cachedGraticule) {
    cachedGraticule = geoGraticule10();
  }
  return cachedGraticule;
}

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 520;

interface RegionFitSpec {
  type: 'natural' | 'mercator';
  rotate?: [number, number];
  padding: [number, number];
  boundsPoints: [number, number][];
}

/**
 * Full, zero-clipping regional anchor bounds fitted dynamically to whatever
 * portrait or landscape container dimensions MapView measures via ResizeObserver.
 */
const REGION_FIT_SPECS: Record<MapRegion, RegionFitSpec> = {
  World: {
    type: 'natural',
    padding: [3, 6],
    boundsPoints: [
      [-172, 0],
      [179, 0],
      [-172, -56],
      [179, -56],
      [-172, 73],
      [179, 73],
      [0, -56],
      [0, 73],
    ],
  },
  Europe: {
    type: 'mercator',
    padding: [6, 10],
    boundsPoints: [
      [-24.2, 66.4], // Iceland
      [-9.6, 36.0],  // Portugal / Iberia
      [14.5, 35.4],  // Malta
      [41.5, 41.0],  // Eastern Black Sea / European Russia
      [31.0, 71.1],  // Northern mainland Norway / Finland
      [20.3, 81.0],  // Northern Svalbard
    ],
  },
  Asia: {
    type: 'mercator',
    padding: [12, 14],
    boundsPoints: [
      [25.5, 42.0],  // Western Turkiye
      [34.5, 12.2],  // Yemen / Red Sea
      [146.5, 46.0], // Hokkaido / Eastern Japan
      [141.5, -11.0], // Eastern Indonesia / Timor-Leste
      [75.0, 55.8],  // Northern Kazakhstan
    ],
  },
  'North America': {
    type: 'mercator',
    padding: [12, 14],
    boundsPoints: [
      [-168.0, 66.0], // Western Alaska
      [-141.0, 70.5], // Northern Yukon/Alaska
      [-52.0, 47.0],  // Newfoundland
      [-118.0, 22.0], // Baja
      [-58.5, 7.0],   // Panama / Barbados
    ],
  },
  'South America': {
    type: 'mercator',
    padding: [14, 14],
    boundsPoints: [
      [-81.8, 12.8],  // Colombia / Venezuela
      [-34.5, -6.0],  // Eastern Brazil
      [-74.5, -56.0], // Tierra del Fuego
      [-53.0, -35.0], // Uruguay
    ],
  },
  Africa: {
    type: 'mercator',
    padding: [12, 14],
    boundsPoints: [
      [-25.8, 17.4], // Cabo Verde
      [58.5, -20.8], // Mauritius / Seychelles
      [10.0, 37.6],  // Tunisia
      [20.0, -35.2], // South Africa
    ],
  },
  Oceania: {
    type: 'mercator',
    rotate: [-165, 0],
    padding: [14, 14],
    boundsPoints: [
      [112.0, -10.0], // Western Australia
      [179.9, 15.5],  // Northern Pacific
      [-147.0, -18.5], // French Polynesia / Cook / Samoa
      [174.0, -47.8], // Southern New Zealand
      [133.5, 8.8],   // Palau
    ],
  },
};

export function createRegionProjection(
  region: MapRegion,
  width = MAP_WIDTH,
  height = MAP_HEIGHT,
): GeoProjection {
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);
  const spec = REGION_FIT_SPECS[region];
  const proj = spec.type === 'natural' ? geoNaturalEarth1() : geoMercator();
  if (spec.rotate) proj.rotate(spec.rotate);

  const padX = Math.min(spec.padding[0], safeW * 0.06);
  const padY = Math.min(spec.padding[1], safeH * 0.06);

  const anchor: MultiPoint = {
    type: 'MultiPoint',
    coordinates: spec.boundsPoints,
  };

  proj.fitExtent(
    [
      [padX, padY],
      [Math.max(padX + 1, safeW - padX), Math.max(padY + 1, safeH - padY)],
    ],
    anchor,
  );
  return proj;
}

export interface ProjectedFeature {
  key: string;
  code: string | null;
  d: string;
}

interface ProjectedRegionCacheEntry {
  features: readonly ProjectedFeature[];
  graticule: string | null;
}

const MAX_PROJECTED_CACHE = 24;
const projectedRegionCache = new Map<string, ProjectedRegionCacheEntry>();

/**
 * Bounded LRU cache for projected SVG path strings keyed by (region, width, height).
 * Avoids re-projecting all 241 50m world-atlas polygons when flipping flashcards,
 * paging Reference Atlas details, or advancing map questions.
 */
export function getProjectedRegionData(
  region: MapRegion,
  width: number,
  height: number,
): ProjectedRegionCacheEntry {
  const safeW = Math.max(120, Math.round(width));
  const safeH = Math.max(120, Math.round(height));
  const key = `${region}:${safeW}x${safeH}`;
  const hit = projectedRegionCache.get(key);
  if (hit) {
    // Refresh LRU order
    projectedRegionCache.delete(key);
    projectedRegionCache.set(key, hit);
    return hit;
  }

  const projection = createRegionProjection(region, safeW, safeH);
  const pathGen = geoPath(projection);
  const rawGraticule = pathGen(getWorldGraticule());
  const graticule = rawGraticule && !/NaN|Infinity/.test(rawGraticule) ? rawGraticule : null;

  const atlas = getAtlasFeatures();
  const features: ProjectedFeature[] = [];
  for (const item of atlas) {
    const d = pathGen(item.feature);
    if (!d || /NaN|Infinity/.test(d)) continue;
    features.push({ key: item.key, code: item.countryCode, d });
  }

  const entry: ProjectedRegionCacheEntry = { features, graticule };
  if (projectedRegionCache.size >= MAX_PROJECTED_CACHE) {
    const oldest = projectedRegionCache.keys().next().value;
    if (oldest !== undefined) projectedRegionCache.delete(oldest);
  }
  projectedRegionCache.set(key, entry);
  return entry;
}

export interface PinPoint {
  country: Country;
  x: number;
  y: number;
}

/**
 * Deterministic screen-space micro-separation so closely clustered microstates
 * (e.g. Hong Kong/Macau, Jersey/Guernsey, Vatican/San Marino) never merge into
 * an unreadable overlapping blob.
 */
export function separateOverlappingPins(pins: PinPoint[], minDist: number): PinPoint[] {
  if (pins.length <= 1 || minDist <= 0) return pins;
  const pts = pins.map((p) => ({ ...p }));
  for (let iter = 0; iter < 5; iter++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]!;
        const b = pts[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const push = (minDist - dist) / 2 + 0.25;
          const angle = dist > 0.001 ? Math.atan2(dy, dx) : (i * 1.1 + 0.4);
          const ox = Math.cos(angle) * push;
          const oy = Math.sin(angle) * push;
          a.x -= ox;
          a.y -= oy;
          b.x += ox;
          b.y += oy;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return pts;
}

const silhouetteCache = new Map<Continent, string[]>();

/**
 * Generates crisp, real-geometry SVG silhouettes for the 6 Home Screen region cards.
 */
export function getContinentSilhouettePaths(continent: Continent): readonly string[] {
  const cached = silhouetteCache.get(continent);
  if (cached) return cached;

  const features = getAtlasFeatures();
  const continentCodes = new Set(
    ALL_COUNTRIES.filter((c) => c.continent === continent && !c.isTerritory).map((c) => c.code),
  );
  // Use tight mainland bounds for Oceania silhouette so Australia/NZ/PNG fill the Home card boldly
  const proj =
    continent === 'Oceania'
      ? geoMercator()
          .rotate([-155, 0])
          .fitExtent(
            [
              [6, 6],
              [114, 72],
            ],
            {
              type: 'MultiPoint',
              coordinates: [
                [112.5, -10.0],
                [154.0, -5.0],
                [179.0, -47.5],
                [114.0, -35.0],
              ],
            },
          )
      : createRegionProjection(continent, 120, 78);
  const pathGen = geoPath(proj);

  const paths: string[] = [];
  for (const item of features) {
    if (!item.countryCode || !continentCodes.has(item.countryCode)) continue;
    const d = pathGen(item.feature);
    if (d && !/NaN|Infinity/.test(d)) paths.push(d);
  }

  silhouetteCache.set(continent, paths);
  return paths;
}
