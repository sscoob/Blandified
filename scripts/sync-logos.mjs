import { mkdir, writeFile } from 'node:fs/promises';
import * as icons from 'simple-icons';
import { CAR_BRANDS, needsDarkTile } from '../src/games/cars/data.ts';

// Keep the path data out of the JS bundle and preserve each brand's contrast tile.
const directory = new URL('../public/logos/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const brand of CAR_BRANDS) {
  const { hex, path } = icons[brand.icon];
  const tile = needsDarkTile('#' + hex) ? '#18181b' : '#fff';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 34 34"><rect x="-5" y="-5" width="34" height="34" fill="${tile}"/><path fill="#${hex}" d="${path}"/></svg>`;
  await writeFile(new URL(brand.id + '.svg', directory), svg);
}
console.log(`Synced ${CAR_BRANDS.length} local brand logos`);
