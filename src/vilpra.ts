export const VILPRA = {
  name: 'Vilpra DW50',
  catalog: 'https://chimneys.lt/wp-content/uploads/2024/02/Vilpros_pramone_catalogue_2024.pdf#page=32',
  product: 'https://vilpraindustries.com/en/product-cat/d-chimneys-dw50/',
  cowl: 'https://vilpraindustries.com/en/product/cowl-2/',
  roofBraceCatalog: 'https://chimneys.lt/wp-content/uploads/2024/02/Vilpros_pramone_catalogue_2024.pdf#page=161',
  dealer: 'https://kaminakoda.ee/kasulikku-lugemist/vilpra-moodulkorstnad-metallkorsten/',
  guide: 'https://www.korstnadjakaminad.ee/wp-content/uploads/2017/01/Vilpra_DW-50_DW-50M_Paigaldusjuhend_v2016-10_EE_v1.pdf',
  diameters: [130, 150, 180, 200],
  insulationMm: 50,
  terminalM: 0.16,
  terminalSkirtM: 0.065,
  terminalSpigotM: 0.05,
  collectorM: 0.10,
  supportLimitM: 2.5,
  unsupportedLimitM: 1,
  connectingRiseDeg: 5,
  temperatureClassC: 600,
} as const;

export const DW50_STRAIGHTS = [
  { nominalMm: 1000, installedMm: 950, codeLength: '100' },
  { nominalMm: 500, installedMm: 450, codeLength: '050' },
  { nominalMm: 250, installedMm: 200, codeLength: '025' },
] as const;

export type Dw50Straight = (typeof DW50_STRAIGHTS)[number];

export function isDw50Size(diameterMm: number, insulationMm: number = VILPRA.insulationMm): boolean {
  return insulationMm === VILPRA.insulationMm && VILPRA.diameters.some(diameter => diameter === diameterMm);
}

const codeNumber = (n: number) => String(n).padStart(4, '0');

const COWL_DIMS: Record<number, readonly [number, number]> = { 130: [255, 100], 150: [295, 100], 180: [350, 130], 200: [390, 130] };

export function dw50Cowl(diameterMm: number, insulationMm: number) {
  if (!isDw50Size(diameterMm, insulationMm)) return undefined;
  const [widthMm, heightMm] = COWL_DIMS[diameterMm];
  return { widthMm, heightMm, code: `9N-3011-${codeNumber(diameterMm)}-000-111-V` };
}

export function dw50RoofBrace(diameterMm: number, insulationMm: number) {
  if (!isDw50Size(diameterMm, insulationMm)) return undefined;
  const outerMm = diameterMm + 2 * insulationMm;
  return { outerMm, minM: 1.6, maxM: 2.9, code: `98-0257-${codeNumber(outerMm)}-290-04G-V` };
}

// These catalog families share suffix 011-V in the four diameters exposed here.
export const dw50Code = (family: string, diameterMm: number, variant = '000') =>
  `D1-${family}-${codeNumber(diameterMm)}-${variant}-011-V`;

export const dw50MountCode = (family: '4023' | '4030', outerMm: number) =>
  `9N-${family}-${codeNumber(outerMm)}-${family === '4023' ? '100' : '000'}-151-V`;

// Position dimensions, in catalogue drawing order. They are not bend radii.
const ELBOW_DIMS: Record<number, Record<number, readonly [number, number]>> = {
  30: { 130: [71, 121], 150: [74, 124], 180: [78, 128], 200: [80, 130] },
  45: { 130: [231, 116], 150: [238, 119], 180: [249, 124], 200: [256, 127] },
  85: { 130: [234, 260], 150: [244, 269], 180: [259, 282], 200: [269, 292] },
};
const TEE_DIMS: Record<number, Record<number, readonly [number, number, number]>> = {
  45: { 130: [542, 426, 167], 150: [570, 450, 171], 180: [612, 486, 177], 200: [640, 510, 181] },
  85: { 130: [450, 196, 225], 150: [470, 207, 234], 180: [500, 223, 248], 200: [520, 234, 257] },
};

export function dw50FittingDimensions(kind: 'tee' | 'elbow', diameterMm: number, angle: number): string {
  if (kind === 'tee') {
    const dimensions = TEE_DIMS[angle]?.[diameterMm];
    return dimensions ? ` · L/Z/X ${dimensions.join('/')} mm` : '';
  }
  const dimensions = ELBOW_DIMS[angle]?.[diameterMm];
  return dimensions ? ` · A/B ${dimensions.join('/')} mm` : '';
}

export function dw50Fitting(kind: string, diameterMm: number, insulationMm: number, bendDeg: number) {
  if (!isDw50Size(diameterMm, insulationMm)) return undefined;
  const angle = Math.abs(bendDeg);
  if (kind === 'tee') {
    const dimensions = TEE_DIMS[angle]?.[diameterMm];
    if (!dimensions) return undefined;
    const [body, branch, above] = dimensions;
    return { kind, inletM: branch / 1000, outletM: above / 1000, belowM: (body - above) / 1000 } as const;
  }
  if (kind !== 'elbow') return undefined;
  const dimensions = ELBOW_DIMS[angle]?.[diameterMm];
  if (!dimensions) return undefined;
  const [a, b] = dimensions;
  const radians = angle * Math.PI / 180;
  const shellRadiusMm = diameterMm / 2 + insulationMm;
  // The three drawings use different baselines for A and B. Resolve them to
  // distances from the axis intersection to the inlet and outlet joint planes.
  const inletMm = angle === 30 ? b : (b - (angle === 85 ? shellRadiusMm * Math.cos(radians) : 0)) / Math.sin(radians);
  const outletMm = angle === 45 ? a - inletMm * Math.cos(radians) : a;
  return { kind, inletM: inletMm / 1000, outletM: outletMm / 1000 } as const;
}

const BRACKET_WIDTH_MM: Record<number, number> = { 230: 235, 250: 256, 280: 286, 300: 306 };
export const dw50BracketWidthM = (outerMm: number) => BRACKET_WIDTH_MM[outerMm] / 1000;

export function exactDw50StraightLengths(maxLengthMm: number) {
  const unitMm = 50;
  const limit = Math.floor(maxLengthMm / unitMm);
  const byLength: (Dw50Straight[] | undefined)[] = new Array(limit + 1);
  byLength[0] = [];
  // Keep the fewest pieces for each reachable length, including the empty stack.
  for (let length = 1; length <= limit; length++) {
    for (const piece of DW50_STRAIGHTS) {
      const previous = byLength[length - piece.installedMm / unitMm];
      if (previous && (!byLength[length] || previous.length + 1 < byLength[length]!.length)) {
        byLength[length] = [...previous, piece];
      }
    }
  }
  return byLength.flatMap((pieces, units) => pieces ? [{ pieces, totalMm: units * unitMm }] : []);
}

export function suggestDw50Straights(targetMm: number, onePiece: boolean) {
  if (onePiece) {
    const piece = [...DW50_STRAIGHTS].reverse().find(item => item.installedMm >= targetMm);
    return piece ? { pieces: [piece], totalMm: piece.installedMm } : undefined;
  }
  // A standard sales length denotes one module, including its socket overlap.
  const nominalPiece = DW50_STRAIGHTS.find(item => item.nominalMm === targetMm);
  if (nominalPiece) return { pieces: [nominalPiece], totalMm: nominalPiece.installedMm };

  const options = exactDw50StraightLengths(targetMm + DW50_STRAIGHTS[0].installedMm).slice(1);
  return options.reduce((best, option) => Math.abs(option.totalMm - targetMm) <= Math.abs(best.totalMm - targetMm) ? option : best);
}
