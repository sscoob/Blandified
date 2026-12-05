import { geoMercator, geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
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
    // Skip Antarctica so world & southern maps stay crisp and well-proportioned
    if (idStr === '010' || atlasName === 'Antarctica') return;

    let matched: Country | undefined;
    if (idStr) matched = countryByNumeric.get(idStr);
    if (!matched && atlasName) matched = countryByFeatureName.get(atlasName);

    result.push({
      key: `${idStr ?? atlasName ?? 'f'}-${idx}`,
      numericId: idStr,
      atlasName,
      countryCode: matched?.code ?? null,
      feature: f,
    });
  });

  cachedFeatures = result;
  return cachedFeatures;
}

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 520;

interface RegionProjectionSpec {
  type: 'natural' | 'mercator';
  center?: [number, number];
  rotate?: [number, number];
  scale: number;
  translate: [number, number];
}

const REGION_SPECS: Record<MapRegion, RegionProjectionSpec> = {
  World: {
    type: 'natural',
    scale: 152,
    translate: [400, 282],
  },
  Europe: {
    type: 'mercator',
    center: [15, 53.5],
    scale: 650,
    translate: [400, 265],
  },
  Asia: {
    type: 'mercator',
    center: [88, 28],
    scale: 300,
    translate: [410, 265],
  },
  'North America': {
    type: 'mercator',
    center: [-92, 34],
    scale: 315,
    translate: [400, 268],
  },
  'South America': {
    type: 'mercator',
    center: [-61, -22],
    scale: 390,
    translate: [400, 265],
  },
  Africa: {
    type: 'mercator',
    center: [19, 1],
    scale: 365,
    translate: [400, 262],
  },
  Oceania: {
    type: 'mercator',
    rotate: [-160, 0],
    center: [0, -18],
    scale: 375,
    translate: [400, 268],
  },
};

export function createRegionProjection(
  region: MapRegion,
  width = MAP_WIDTH,
  height = MAP_HEIGHT,
): GeoProjection {
  const spec = REGION_SPECS[region];
  const scaleFactor = Math.min(width / MAP_WIDTH, height / MAP_HEIGHT);
  const proj = spec.type === 'natural' ? geoNaturalEarth1() : geoMercator();
  if (spec.rotate) proj.rotate(spec.rotate);
  if (spec.center) proj.center(spec.center);
  proj.scale(spec.scale * scaleFactor);
  proj.translate([
    (spec.translate[0] / MAP_WIDTH) * width,
    (spec.translate[1] / MAP_HEIGHT) * height,
  ]);
  return proj;
}

const silhouetteCache = new Map<Continent, string[]>();

/**
 * Generates minimal, real-geometry SVG paths for the 6 Home Screen region cards.
 */
export function getContinentSilhouettePaths(continent: Continent): readonly string[] {
  const cached = silhouetteCache.get(continent);
  if (cached) return cached;

  const features = getAtlasFeatures();
  const continentCodes = new Set(
    ALL_COUNTRIES.filter((c) => c.continent === continent && !c.isTerritory).map((c) => c.code),
  );
  // Include Greenland visually on North America silhouette? Keep clean sovereign set so silhouettes stay sharp
  const proj = createRegionProjection(continent, 120, 78);
  const pathGen = geoPath(proj);

  const paths: string[] = [];
  for (const item of features) {
    if (!item.countryCode || !continentCodes.has(item.countryCode)) continue;
    // Clip Russia in Europe silhouette nicely by projection bounds (viewBox clips naturally)
    const d = pathGen(item.feature);
    if (d) paths.push(d);
  }

  silhouetteCache.set(continent, paths);
  return paths;
}
