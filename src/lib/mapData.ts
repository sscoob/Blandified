import { geoMercator, geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPoint } from 'geojson';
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
    // Skip Antarctica so world & southern maps stay crisp and well-proportioned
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

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 520;

interface RegionFitSpec {
  type: 'natural' | 'mercator';
  rotate?: [number, number];
  padding: [number, number];
  boundsPoints: [number, number][];
}

/**
 * Tight `fitExtent` anchor bounds computed strictly against each region's playable
 * mainland footprint — excludes overseas territories (e.g. French Guiana, Svalbard,
 * eastern Siberia in Europe) so every region fills the iPhone screen cleanly.
 */
const REGION_FIT_SPECS: Record<MapRegion, RegionFitSpec> = {
  World: {
    type: 'natural',
    padding: [10, 14],
    boundsPoints: [
      [-175, -55],
      [178, 72],
      [0, -55],
      [0, 72],
    ],
  },
  Europe: {
    type: 'mercator',
    padding: [18, 16],
    boundsPoints: [
      [-24.5, 66.6], // Iceland
      [-9.6, 36.0],  // Iberia
      [14.5, 35.6],  // Malta
      [43.5, 41.0],  // Eastern Black Sea / European Russia
      [41.0, 70.5],  // Northern Scandinavia
    ],
  },
  Asia: {
    type: 'mercator',
    padding: [16, 16],
    boundsPoints: [
      [25.5, 42.0],  // Western Turkiye
      [34.5, 12.5],  // Yemen / Red Sea
      [146.0, 46.0], // Japan
      [141.0, -10.5], // Indonesia / Timor-Leste
      [75.0, 55.5],  // Northern Kazakhstan
    ],
  },
  'North America': {
    type: 'mercator',
    padding: [16, 16],
    boundsPoints: [
      [-141.0, 69.5], // Alaska / Yukon
      [-52.5, 47.0],  // Newfoundland
      [-118.0, 22.0], // Baja / West Mexico
      [-59.0, 7.2],   // Panama / Lesser Antilles
    ],
  },
  'South America': {
    type: 'mercator',
    padding: [22, 16],
    boundsPoints: [
      [-81.5, 12.6],  // Colombia / Venezuela
      [-34.7, -5.8],  // Eastern Brazil
      [-74.0, -55.5], // Southern Chile
      [-53.0, -35.0], // Uruguay
    ],
  },
  Africa: {
    type: 'mercator',
    padding: [18, 16],
    boundsPoints: [
      [-25.5, 17.2], // Cabo Verde
      [58.0, -20.5], // Mauritius / Seychelles
      [10.0, 37.5],  // Tunisia
      [20.0, -35.0], // South Africa
    ],
  },
  Oceania: {
    type: 'mercator',
    rotate: [-165, 0],
    padding: [18, 18],
    boundsPoints: [
      [112.5, -10.0], // Western Australia
      [179.9, 15.0],  // Marshall / Northern Pacific
      [-148.0, -18.0], // French Polynesia / Cook / Samoa
      [174.0, -47.5], // Southern New Zealand
      [134.0, 8.5],   // Palau
    ],
  },
};

export function createRegionProjection(
  region: MapRegion,
  width = MAP_WIDTH,
  height = MAP_HEIGHT,
): GeoProjection {
  const spec = REGION_FIT_SPECS[region];
  const proj = spec.type === 'natural' ? geoNaturalEarth1() : geoMercator();
  if (spec.rotate) proj.rotate(spec.rotate);

  const scaleX = width / MAP_WIDTH;
  const scaleY = height / MAP_HEIGHT;
  const padX = spec.padding[0] * scaleX;
  const padY = spec.padding[1] * scaleY;

  const anchor: MultiPoint = {
    type: 'MultiPoint',
    coordinates: spec.boundsPoints,
  };

  proj.fitExtent(
    [
      [padX, padY],
      [Math.max(padX + 1, width - padX), Math.max(padY + 1, height - padY)],
    ],
    anchor,
  );
  return proj;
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
  const proj = createRegionProjection(continent, 120, 78);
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
