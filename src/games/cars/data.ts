// Logos come from Simple Icons (CC0, https://simpleicons.org). Trademarks belong to their owners
// and are shown only to identify each brand for learning.
import {
  siAcura,
  siAstonmartin,
  siAudi,
  siBentley,
  siBmw,
  siBugatti,
  siCadillac,
  siChevrolet,
  siChrysler,
  siCitroen,
  siDacia,
  siDaf,
  siDsautomobiles,
  siDucati,
  siFerrari,
  siFiat,
  siFord,
  siHonda,
  siHyundai,
  siInfiniti,
  siIveco,
  siJeep,
  siKia,
  siKoenigsegg,
  siKtm,
  siLada,
  siLamborghini,
  siMahindra,
  siMan,
  siMaserati,
  siMazda,
  siMclaren,
  siMg,
  siMini,
  siMitsubishi,
  siNissan,
  siOpel,
  siPeugeot,
  siPolestar,
  siPorsche,
  siRam,
  siRenault,
  siRimacautomobili,
  siRollsroyce,
  siScania,
  siSeat,
  siSkoda,
  siSmart,
  siSubaru,
  siSuzuki,
  siTata,
  siTesla,
  siToyota,
  siVauxhall,
  siVespa,
  siVolkswagen,
  siVolvo,
  siYamahamotorcorporation,
} from 'simple-icons';

export interface CarBrand {
  id: string;
  name: string;
  country: string;
  founded: string;
  parent?: string;
  kind: 'Car' | 'Truck' | 'Motorcycle';
  level: 1 | 2 | 3 | 4; // 4 = Trucks & Bikes pack
  path: string; // 24x24 SVG path
  hex: string;
  aliases?: readonly string[];
}

type Icon = { path: string; hex: string };

function brand(
  id: string,
  name: string,
  icon: Icon,
  country: string,
  founded: string,
  level: CarBrand['level'],
  extra: Partial<Pick<CarBrand, 'parent' | 'kind' | 'aliases'>> = {},
): CarBrand {
  return {
    id,
    name,
    country,
    founded,
    level,
    kind: extra.kind ?? 'Car',
    path: icon.path,
    hex: `#${icon.hex}`,
    ...(extra.parent ? { parent: extra.parent } : {}),
    ...(extra.aliases ? { aliases: extra.aliases } : {}),
  };
}

const VW = 'Volkswagen Group';
const STELLANTIS = 'Stellantis';
const GM = 'General Motors';

export const CAR_BRANDS: readonly CarBrand[] = [
  // Level 1: brands you see every day
  brand('audi', 'Audi', siAudi, 'Germany', '1909', 1, { parent: VW }),
  brand('bmw', 'BMW', siBmw, 'Germany', '1916', 1),
  brand('ferrari', 'Ferrari', siFerrari, 'Italy', '1947', 1),
  brand('ford', 'Ford', siFord, 'United States', '1903', 1),
  brand('honda', 'Honda', siHonda, 'Japan', '1948', 1),
  brand('hyundai', 'Hyundai', siHyundai, 'South Korea', '1967', 1),
  brand('jeep', 'Jeep', siJeep, 'United States', '1941', 1, { parent: STELLANTIS }),
  brand('kia', 'Kia', siKia, 'South Korea', '1944', 1),
  brand('lamborghini', 'Lamborghini', siLamborghini, 'Italy', '1963', 1, { parent: VW }),
  brand('mazda', 'Mazda', siMazda, 'Japan', '1920', 1),
  brand('mitsubishi', 'Mitsubishi', siMitsubishi, 'Japan', '1970', 1),
  brand('nissan', 'Nissan', siNissan, 'Japan', '1933', 1),
  brand('porsche', 'Porsche', siPorsche, 'Germany', '1931', 1),
  brand('tesla', 'Tesla', siTesla, 'United States', '2003', 1),
  brand('toyota', 'Toyota', siToyota, 'Japan', '1937', 1),
  brand('volkswagen', 'Volkswagen', siVolkswagen, 'Germany', '1937', 1, { parent: VW, aliases: ['VW'] }),
  brand('chevrolet', 'Chevrolet', siChevrolet, 'United States', '1911', 1, { parent: GM, aliases: ['Chevy'] }),
  brand('mini', 'Mini', siMini, 'United Kingdom', '1959', 1, { parent: 'BMW Group' }),
  // Level 2
  brand('acura', 'Acura', siAcura, 'Japan', '1986', 2, { parent: 'Honda' }),
  brand('cadillac', 'Cadillac', siCadillac, 'United States', '1902', 2, { parent: GM }),
  brand('citroen', 'Citroën', siCitroen, 'France', '1919', 2, { parent: STELLANTIS, aliases: ['Citroen'] }),
  brand('fiat', 'Fiat', siFiat, 'Italy', '1899', 2, { parent: STELLANTIS }),
  brand('infiniti', 'Infiniti', siInfiniti, 'Japan', '1989', 2, { parent: 'Nissan' }),
  brand('maserati', 'Maserati', siMaserati, 'Italy', '1914', 2, { parent: STELLANTIS }),
  brand('mclaren', 'McLaren', siMclaren, 'United Kingdom', '1985', 2),
  brand('mg', 'MG', siMg, 'United Kingdom', '1924', 2, { parent: 'SAIC Motor' }),
  brand('peugeot', 'Peugeot', siPeugeot, 'France', '1810', 2, { parent: STELLANTIS }),
  brand('renault', 'Renault', siRenault, 'France', '1899', 2, { parent: 'Renault Group' }),
  brand('rollsroyce', 'Rolls-Royce', siRollsroyce, 'United Kingdom', '1904', 2, { parent: 'BMW Group' }),
  brand('skoda', 'Škoda', siSkoda, 'Czech Republic', '1895', 2, { parent: VW, aliases: ['Skoda'] }),
  brand('subaru', 'Subaru', siSubaru, 'Japan', '1953', 2),
  brand('suzuki', 'Suzuki', siSuzuki, 'Japan', '1909', 2),
  brand('volvo', 'Volvo', siVolvo, 'Sweden', '1927', 2, { parent: 'Geely' }),
  brand('bentley', 'Bentley', siBentley, 'United Kingdom', '1919', 2, { parent: VW }),
  brand('bugatti', 'Bugatti', siBugatti, 'France', '1909', 2, { parent: 'Bugatti Rimac' }),
  brand('opel', 'Opel', siOpel, 'Germany', '1862', 2, { parent: STELLANTIS }),
  // Level 3
  brand('astonmartin', 'Aston Martin', siAstonmartin, 'United Kingdom', '1913', 3),
  brand('chrysler', 'Chrysler', siChrysler, 'United States', '1925', 3, { parent: STELLANTIS }),
  brand('dacia', 'Dacia', siDacia, 'Romania', '1966', 3, { parent: 'Renault Group' }),
  brand('ds', 'DS Automobiles', siDsautomobiles, 'France', '2014', 3, { parent: STELLANTIS, aliases: ['DS'] }),
  brand('koenigsegg', 'Koenigsegg', siKoenigsegg, 'Sweden', '1994', 3),
  brand('lada', 'Lada', siLada, 'Russia', '1966', 3, { parent: 'AvtoVAZ' }),
  brand('mahindra', 'Mahindra', siMahindra, 'India', '1945', 3),
  brand('polestar', 'Polestar', siPolestar, 'Sweden', '2017', 3, { parent: 'Geely' }),
  brand('ram', 'Ram', siRam, 'United States', '2010', 3, { parent: STELLANTIS }),
  brand('rimac', 'Rimac', siRimacautomobili, 'Croatia', '2009', 3),
  brand('seat', 'SEAT', siSeat, 'Spain', '1950', 3, { parent: VW }),
  brand('smart', 'Smart', siSmart, 'Germany', '1994', 3, { parent: 'Mercedes-Benz Group and Geely' }),
  brand('tata', 'Tata Motors', siTata, 'India', '1945', 3, { aliases: ['Tata'] }),
  brand('vauxhall', 'Vauxhall', siVauxhall, 'United Kingdom', '1857', 3, { parent: STELLANTIS }),
  // Trucks & Bikes
  brand('daf', 'DAF', siDaf, 'Netherlands', '1928', 4, { kind: 'Truck', parent: 'PACCAR' }),
  brand('iveco', 'IVECO', siIveco, 'Italy', '1975', 4, { kind: 'Truck' }),
  brand('man', 'MAN', siMan, 'Germany', '1758', 4, { kind: 'Truck', parent: 'Traton (Volkswagen Group)' }),
  brand('scania', 'Scania', siScania, 'Sweden', '1891', 4, { kind: 'Truck', parent: 'Traton (Volkswagen Group)' }),
  brand('ducati', 'Ducati', siDucati, 'Italy', '1926', 4, { kind: 'Motorcycle', parent: 'Audi (Volkswagen Group)' }),
  brand('ktm', 'KTM', siKtm, 'Austria', '1934', 4, { kind: 'Motorcycle' }),
  brand('vespa', 'Vespa', siVespa, 'Italy', '1946', 4, { kind: 'Motorcycle', parent: 'Piaggio' }),
  brand('yamaha', 'Yamaha', siYamahamotorcorporation, 'Japan', '1955', 4, { kind: 'Motorcycle' }),
];

export const CAR_BY_ID = new Map(CAR_BRANDS.map((c) => [c.id, c]));

/** Very light logos (Opel yellow, Smart lime) sit on a dark tile so they stay visible. */
export function needsDarkTile(hex: string): boolean {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.72;
}
