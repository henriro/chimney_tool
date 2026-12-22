import { buildRoute, generatedPart, insideBuilding, linkedRoute, roofHeightAt, worldToWall, type Project, type RoutePart } from './model';
import { checkOutletHeight } from './outletHeight';
import { planMounting, type TopSupport } from './supports';
import { exactDw50StraightLengths, isDw50Size, type Dw50Straight } from './vilpra';

const GRAVITY = 9.80665;
const GAS_CONSTANT = 287.05;

export interface PartResult {
  id: string;
  label: string;
  lengthM: number;
  riseM: number;
  inletC: number;
  outletC: number;
  buoyancyPa: number;
  frictionPa: number;
  localPa: number;
  velocityMs: number;
  reynolds: number;
}

export interface Calculation {
  valid: boolean;
  warnings: string[];
  parts: PartResult[];
  buoyancyPa: number;
  frictionPa: number;
  localPa: number;
  availablePa: number;
  marginPa: number;
  lengthM: number;
  heightM: number;
  outletC: number;
  terminalHeightM: number;
}

export function density(temperatureC: number, pressurePa = 101325): number {
  return pressurePa / (GAS_CONSTANT * (temperatureC + 273.15));
}

export function viscosity(temperatureC: number): number {
  const kelvin = temperatureC + 273.15;
  return 1.716e-5 * (kelvin / 273.15) ** 1.5 * (273.15 + 111) / (kelvin + 111);
}

export function frictionFactor(reynolds: number, relativeRoughness: number): number {
  if (reynolds <= 0) return 0;
  const turbulent = (re: number) => (-1.8 * Math.log10((relativeRoughness / 3.7) ** 1.11 + 6.9 / re)) ** -2;
  if (reynolds <= 2300) return 64 / reynolds;
  if (reynolds >= 4000) return turbulent(reynolds);
  const proportion = (reynolds - 2300) / 1700;
  return (64 / 2300) * (1 - proportion) + turbulent(4000) * proportion;
}

function calculatePart(project: Project, part: RoutePart, inletC: number): PartResult {
  const c = part.component;
  const env = project.environment;
  const mass = project.appliance.massFlowGs / 1000;
  const diameter = c.diameterMm / 1000;
  const area = Math.PI * diameter ** 2 / 4;
  const ambient = c.exposure === 'inside' ? env.insideC : env.outsideC;
  const outsideDensity = density(env.outsideC, env.pressurePa);
  let temperature = inletC;
  let buoyancyPa = 0;
  let frictionPa = 0;
  // Integrate temperature and density over <= 5 cm steps, retaining the exact arc length.
  for (let j = 1; j < part.points.length; j++) {
    // Use the declared path length so rigid placement cannot change integration steps.
    const spanLength = part.spanLengthsM?.[j - 1] ?? part.lengthM / (part.points.length - 1);
    const rise = part.points[j][1] - part.points[j - 1][1];
    const count = Math.max(1, Math.ceil(spanLength / 0.05));
    const step = spanLength / count;
    for (let i = 0; i < count; i++) {
      const nextTemperature = ambient + (temperature - ambient) * Math.exp(-c.heatLossWmK * step / (mass * env.heatCapacity));
      const meanTemperature = (temperature + nextTemperature) / 2;
      const rho = density(meanTemperature, env.pressurePa);
      const velocity = mass / (rho * area);
      const re = rho * velocity * diameter / viscosity(meanTemperature);
      const factor = frictionFactor(re, env.roughnessMm / c.diameterMm);
      buoyancyPa += GRAVITY * (outsideDensity - rho) * rise / count;
      frictionPa += factor * step / diameter * rho * velocity ** 2 / 2;
      temperature = nextTemperature;
    }
  }
  const rho = density(temperature, env.pressurePa);
  const velocity = mass / (rho * area);
  return {
    id: c.id, label: c.label, lengthM: part.lengthM,
    riseM: part.end[1] - part.start[1], inletC, outletC: temperature,
    buoyancyPa, frictionPa, localPa: c.lossK * rho * velocity ** 2 / 2,
    velocityMs: velocity, reynolds: rho * velocity * diameter / viscosity(temperature),
  };
}

export function calculate(project: Project): Calculation {
  const route = buildRoute(project);
  const warnings: string[] = [];
  const linkedError = linkedRoute(project).error;
  if (linkedError) warnings.push(linkedError);
  const components = route.map(part => part.component);
  const hasTerminal = components.at(-1)?.kind === 'terminal';
  if (!hasTerminal) warnings.push('Lisa torutee lõppu lõpetus, et arvestada väljavoolukadu.');
  if (!route.length) warnings.push('Torutee on tühi. Lisa torulõigud kütteseadmest korstna suudmeni.');
  if (route.at(-1) && insideBuilding(project, route.at(-1)!.end)) warnings.push('Torutee lõpp on hoone sees. Vii korsten väliskeskkonda.');
  if (components.some((c, i) => c.kind === 'terminal' && i !== components.length - 1)) warnings.push('Lõpetus saab paikneda ainult torutee lõpus.');
  if (components[0] && components[0].diameterMm !== project.appliance.outletMm && components[0].kind !== 'adapter') warnings.push('Esimene toru ja seadme väljund on eri läbimõõduga. Lisa üleminek.');
  components.forEach((c, i) => {
    const previous = components[i - 1];
    if (previous && c.diameterMm !== previous.diameterMm && c.kind !== 'adapter') warnings.push(`${c.label}: läbimõõt muutub ilma üleminekuta.`);
  });
  let temperature = project.appliance.gasTemperatureC;
  const parts = route.map(part => {
    const result = calculatePart(project, part, temperature);
    temperature = result.outletC;
    return result;
  });
  const sum = (field: 'buoyancyPa' | 'frictionPa' | 'localPa' | 'lengthM') => parts.reduce((s, part) => s + part[field], 0);
  const buoyancyPa = sum('buoyancyPa');
  const frictionPa = sum('frictionPa');
  const localPa = sum('localPa');
  const availablePa = buoyancyPa - frictionPa - localPa - project.environment.roomDepressionPa;
  const terminalHeightM = route.at(-1)?.end[1] ?? project.building.outletHeightM;
  const heightM = terminalHeightM - project.building.outletHeightM;
  return {
    valid: route.length > 0 && hasTerminal && !warnings.length,
    warnings, parts, buoyancyPa, frictionPa, localPa, availablePa,
    marginPa: availablePa - project.appliance.targetPa,
    lengthM: sum('lengthM'), heightM, outletC: temperature, terminalHeightM,
  };
}

export function withHeight(project: Project, lengthM: number): Project {
  return { ...project, components: project.components.map(c => c.id === project.adjustableId ? { ...c, lengthM } : c) };
}

export type HeightSolution =
  | { status: 'found'; lengthM: number; heightM: number; terminalHeightM: number; availablePa: number;
      dw50?: { project: Project; diameterMm: number; pieces: Dw50Straight[]; roof: ReturnType<typeof checkOutletHeight>; roofDeterminesHeight: boolean; support?: TopSupport } }
  | { status: 'unavailable' | 'unreachable'; reason: string };

export function adjustableError(project: Project): string | undefined {
  const route = buildRoute(project);
  const index = route.findIndex(p => p.component.id === project.adjustableId && p.component.kind === 'straight');
  if (index < 0) return 'Vali torustiku paneelis sirge lõik, mille pikkust otsing muudab.';
  if (route[index].direction[1] < 0.999) return 'Kõrguse otsing vajab vertikaalselt üles suunatud sirget lõiku.';
  if (route.slice(index + 1).some(p => p.component.kind !== 'terminal')) return 'Vali ülemine sirge lõik: selle järel võib olla ainult lõpetus.';
  if (!calculate(project).valid) return 'Lõpeta torutee ja lahenda arvutuspaneelis näidatud ühendusvead.';
}

export function findHeight(project: Project): HeightSolution {
  const error = adjustableError(project);
  if (error) return { status: 'unavailable', reason: error };
  // Scan first: cooling means available draught need not increase monotonically forever.
  // Then bisect only the first bracket that reaches the target. Search resolution: 10 cm.
  let previous = 0.05;
  let result = calculate(withHeight(project, previous));
  if (result.marginPa >= 0) return { status: 'found', lengthM: previous, heightM: result.heightM, terminalHeightM: result.terminalHeightM, availablePa: result.availablePa };
  for (let step = 1; step <= 200; step++) {
    const length = step / 10;
    result = calculate(withHeight(project, length));
    if (result.marginPa >= 0) {
      let lower = previous, upper = length;
      for (let i = 0; i < 18; i++) {
        const middle = (lower + upper) / 2;
        if (calculate(withHeight(project, middle)).marginPa >= 0) upper = middle;
        else lower = middle;
      }
      const rounded = Math.ceil(upper * 100) / 100;
      const final = calculate(withHeight(project, rounded));
      return { status: 'found', lengthM: rounded, heightM: final.heightM, terminalHeightM: final.terminalHeightM, availablePa: final.availablePa };
    }
    previous = length;
  }
  return { status: 'unreachable', reason: 'Sihttõmmet ei saavutatud ülemise lõigu pikkustel 0,05–20 m. Vaata läbi torutee, läbimõõdud ja soojuskaod.' };
}

export function findDw50Height(project: Project): HeightSolution {
  const route = buildRoute(project);
  const terminal = route.at(-1);
  if (!terminal || terminal.component.kind !== 'terminal' || !calculate(project).valid) {
    return { status: 'unavailable', reason: 'Lõpeta torutee ja lahenda arvutuspaneelis näidatud ühendusvead.' };
  }
  const { diameterMm, insulationMm } = terminal.component;
  if (!isDw50Size(diameterMm, insulationMm) || terminal.direction[1] < 0.999 || worldToWall(project, terminal.start)[2] <= 0) {
    return { status: 'unavailable', reason: 'Vilpra kõrguse otsing vajab õues püstist DW50 ülaotsikut. Kontrolli selle läbimõõtu, isolatsiooni ja suunda.' };
  }

  const terminalIndex = project.components.findIndex(part => part.id === terminal.component.id);
  let startIndex = terminalIndex;
  const top = route.at(-2)?.component;
  const template = top?.kind === 'straight' && top.exposure === 'outside' && isDw50Size(top.diameterMm, top.insulationMm)
    ? top : { ...terminal.component, kind: 'straight' as const, exposure: 'outside' as const, lossK: 0, heatLossWmK: 0.35 };
  // Replace only the matching straight stack immediately below the terminal.
  for (const part of route.slice(0, -1).reverse()) {
    const c = part.component;
    if (c.kind !== 'straight' || generatedPart(c.id) || c.exposure !== 'outside' || c.diameterMm !== diameterMm || c.insulationMm !== insulationMm ||
      c.heatLossWmK !== template.heatLossWmK || c.lossK !== template.lossK || part.direction[1] < 0.999 || worldToWall(project, part.start)[2] <= 0) break;
    startIndex--;
  }

  const before = project.components.slice(0, startIndex);
  const after = project.components.slice(terminalIndex);
  const allIds = new Set(project.components.map(part => part.id));
  const moduleIds = project.components.slice(startIndex, terminalIndex).map(part => part.id);
  const spaceForModules = 100 - before.length - after.length;
  let idIndex = 0;
  while (moduleIds.length < spaceForModules) {
    const id = `dw50-height-${++idIndex}`;
    if (!allIds.has(id)) moduleIds.push(id);
  }

  // Cooling may make draught non-monotonic. Test each realizable length in order.
  let roofDeterminesHeight = false;
  let needsSupport: Extract<HeightSolution, { status: 'found' }> | undefined;
  const wallRidgeY = roofHeightAt(project, -project.building.depthM / 2);
  for (const { pieces, totalMm } of exactDw50StraightLengths(20_000)) {
    if (pieces.length > spaceForModules) continue;
    const modules = pieces.map((piece, i) => ({
      ...template, id: moduleIds[i], label: `Vilpra DW50 · ${piece.nominalMm} mm`, lengthM: piece.installedMm / 1000,
    }));
    const candidate: Project = { ...project, components: [...before, ...modules, ...after], adjustableId: modules.at(-1)?.id ?? '' };
    const result = calculate(candidate);
    if (result.valid && result.marginPa >= 0) {
      const candidateRoute = buildRoute(candidate);
      const roof = checkOutletHeight(candidate, candidateRoute.at(-1)!);
      if (!roof.meetsRequirement) {
        roofDeterminesHeight = true;
        continue;
      }
      const { top: support } = planMounting(candidate, candidateRoute);
      const solution: Extract<HeightSolution, { status: 'found' }> = {
        status: 'found', lengthM: totalMm / 1000, heightM: result.heightM, terminalHeightM: result.terminalHeightM, availablePa: result.availablePa,
        dw50: { project: candidate, diameterMm, pieces, roof, roofDeterminesHeight, support },
      };
      if (support?.enough || support?.roofBrace) return solution;
      needsSupport ??= solution;
      // Raising the stack cannot put an already above-roof support point back on the wall.
      if (support?.enabled === false || (support?.requiredPoint && support.requiredPoint[1] > wallRidgeY)) break;
    }
  }
  if (needsSupport) return needsSupport;
  return { status: 'unreachable', reason: 'Kuni 20 m pikkuses ülemises lõigus ei leitud Vilpra moodulite kombinatsiooni, mis saavutaks korraga sihttõmbe ja nõutava suudmekõrguse.' };
}

export function heightCurve(project: Project): { height: number; draught: number }[] {
  if (adjustableError(project)) return [];
  return Array.from({ length: 31 }, (_, i) => {
    const result = calculate(withHeight(project, 0.05 + i * 0.4));
    return { height: result.heightM, draught: result.availablePa };
  });
}
