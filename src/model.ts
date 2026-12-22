import { dw50Fitting, isDw50Size, VILPRA } from './vilpra';

export type Vec3 = [number, number, number];
export type ComponentKind = 'straight' | 'elbow' | 'tee' | 'adapter' | 'terminal';
export type Exposure = 'inside' | 'outside';
export type MountingWall = 'eaves-front' | 'eaves-back' | 'gable-left' | 'gable-right';

export const WALL_LABELS: Record<MountingWall, string> = {
  'eaves-front': 'Räästasein · ees',
  'eaves-back': 'Räästasein · taga',
  'gable-left': 'Viilusein · vasakul',
  'gable-right': 'Viilusein · paremal',
};

export interface PipeComponent {
  id: string;
  kind: ComponentKind;
  label: string;
  lengthM: number;
  diameterMm: number;
  insulationMm: number;
  bendDeg: number;
  rollDeg: number;
  radiusM: number;
  lossK: number;
  heatLossWmK: number;
  exposure: Exposure;
}

export interface Project {
  schemaVersion: 1;
  name: string;
  appliance: {
    preset: string;
    name: string;
    outputKw: number;
    outletMm: number;
    gasTemperatureC: number;
    massFlowGs: number;
    targetPa: number;
  };
  building: {
    wallHeightM: number;
    widthM: number;
    depthM: number;
    wallThicknessM: number;
    roofPitchDeg: number;
    eaveM: number;
    stoveDistanceM: number;
    outletHeightM: number;
    mountingWall: MountingWall;
    wallOffsetM: number;
  };
  environment: {
    outsideC: number;
    insideC: number;
    pressurePa: number;
    roomDepressionPa: number;
    roughnessMm: number;
    heatCapacity: number;
  };
  components: PipeComponent[];
  adjustableId: string;
  penetration?: WallPenetration;
  installation?: InstallationSettings;
}

export interface WallPenetration {
  teeId: string;
  heightM: number;
  offsetM: number;
  teeDistanceM: number;
  connectorMm: number;
  connectorBendDeg?: (typeof CONNECTOR_BEND_ANGLES)[number];
  connectorBendPlacement?: 'stove' | 'wall';
}

export const CONNECTOR_BEND_ANGLES = [30, 45, 90] as const;

export interface InstallationSettings {
  productSystem?: 'vilpra-dw50';
  vilpraClearance?: 'g50' | 'g100';
  vilpraCowl?: boolean;
  roofMaterial?: InstallationSettings['wallMaterial'];
  roofCover?: 'standard' | 'combustible';
  roofClearanceMm?: number;
  showSupports: boolean;
  collector: boolean;
  layoutSpacingM: number;
  wallMaterial: 'unknown' | 'combustible' | 'noncombustible';
  openingMm: number;
  penetrationClearanceMm: number;
  connectorClearanceMm: number;
  supportLimitM: number;
  unsupportedLimitM: number;
  outletAboveRoofM?: number;
  instructions: string;
}

export const DEFAULT_INSTALLATION: InstallationSettings = {
  showSupports: true, collector: true, layoutSpacingM: 1.5, wallMaterial: 'unknown',
  openingMm: 0, penetrationClearanceMm: 0, connectorClearanceMm: 0,
  supportLimitM: 0, unsupportedLimitM: 0, instructions: '',
};

export const PRESETS = {
  'dovre-v2': {
    name: 'Dovre 40CBS/V2', outputKw: 6, outletMm: 125,
    gasTemperatureC: 270, massFlowGs: 7.3, targetPa: 15,
  },
  'dovre-original': {
    name: 'Dovre 40CBS · varasem', outputKw: 6, outletMm: 125,
    gasTemperatureC: 384, massFlowGs: 6.4, targetPa: 15,
  },
};

export const KIND_LABELS: Record<ComponentKind, string> = {
  straight: 'Sirge toru', elbow: 'Põlv', tee: 'Kolmik', adapter: 'Üleminek', terminal: 'Lõpetus',
};

export const uid = () => crypto.randomUUID();

export function newComponent(kind: ComponentKind, diameterMm = 150): PipeComponent {
  return {
    id: uid(), kind, label: KIND_LABELS[kind],
    lengthM: kind === 'adapter' ? 0.15 : kind === 'terminal' ? 0 : 1,
    diameterMm, insulationMm: 50,
    bendDeg: kind === 'tee' ? 90 : kind === 'elbow' ? 30 : 0,
    rollDeg: 0, radiusM: 0.15,
    lossK: kind === 'tee' ? 1.5 : kind === 'elbow' ? 0.3 : kind === 'adapter' ? 0.15 : kind === 'terminal' ? 1 : 0,
    heatLossWmK: 0.35, exposure: 'outside',
  };
}

export function createProject(): Project {
  const part = (kind: ComponentKind, id: string, values: Partial<PipeComponent>): PipeComponent => ({
    ...newComponent(kind), id, ...values,
  });
  return {
    schemaVersion: 1,
    name: 'Minu väliskorsten',
    appliance: { preset: 'dovre-v2', ...PRESETS['dovre-v2'] },
    building: {
      wallHeightM: 3.2, widthM: 5.5, depthM: 4, wallThicknessM: 0.25,
      roofPitchDeg: 28, eaveM: 0.55, stoveDistanceM: 0.8, outletHeightM: 0.65,
      mountingWall: 'eaves-front', wallOffsetM: 0,
    },
    environment: {
      outsideC: 10, insideC: 20, pressurePa: 101325,
      roomDepressionPa: 0, roughnessMm: 0.05, heatCapacity: 1080,
    },
    components: [
      part('straight', 'connection', { label: 'Suitsutoru toas', lengthM: 0.55, diameterMm: 125, insulationMm: 0, heatLossWmK: 1.8, exposure: 'inside' }),
      part('adapter', 'adapter', { label: 'Läbimõõdu üleminek', lengthM: 0.1, exposure: 'inside' }),
      part('straight', 'penetration', { label: 'Seina läbiv toru', lengthM: 0.45 }),
      part('tee', 'tee', { label: 'Puhastuskolmik 90°' }),
      part('straight', 'lower', { label: 'Alumine korstnaosa', lengthM: 1.4 }),
      part('elbow', 'offset-a', { label: 'Räästast möödumine', bendDeg: -30 }),
      part('straight', 'offset', { label: 'Kaldosa räästa juures', lengthM: 0.65 }),
      part('elbow', 'offset-b', { label: 'Tagasipööre üles', bendDeg: 30 }),
      part('straight', 'upper', { label: 'Ülemine korstnaosa', lengthM: 2 }),
      part('terminal', 'terminal', { label: 'Vaba väljavool', lossK: 1 }),
    ],
    adjustableId: 'upper',
  };
}

export interface RoutePart {
  component: PipeComponent;
  points: Vec3[];
  lengthM: number;
  start: Vec3;
  end: Vec3;
  direction: Vec3;
  spanLengthsM?: number[];
  teeBase?: Vec3;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const sub = (a: Vec3, b: Vec3): Vec3 => add(a, scale(b, -1));
export const norm = (a: Vec3) => Math.hypot(...a);
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function wallFrame(building: Project['building']): { origin: Vec3; yaw: number; spanM: number; gable: boolean } {
  switch (building.mountingWall) {
    case 'eaves-back': return { origin: [0, 0, -building.depthM], yaw: Math.PI, spanM: building.widthM, gable: false };
    case 'gable-left': return { origin: [-building.widthM / 2, 0, -building.depthM / 2], yaw: -Math.PI / 2, spanM: building.depthM, gable: true };
    case 'gable-right': return { origin: [building.widthM / 2, 0, -building.depthM / 2], yaw: Math.PI / 2, spanM: building.depthM, gable: true };
    default: return { origin: [0, 0, 0], yaw: 0, spanM: building.widthM, gable: false };
  }
}

export function wallOffsetLimit(building: Project['building']): number {
  return Math.max(0, wallFrame(building).spanM / 2 - 0.3);
}

export function wallDirectionToWorld(project: Project, [x, y, z]: Vec3): Vec3 {
  const { yaw } = wallFrame(project.building);
  return [Math.cos(yaw) * x + Math.sin(yaw) * z, y, -Math.sin(yaw) * x + Math.cos(yaw) * z];
}

export function wallToWorld(project: Project, point: Vec3): Vec3 {
  return add(wallFrame(project.building).origin, wallDirectionToWorld(project, point));
}

export function worldToWall(project: Project, point: Vec3): Vec3 {
  const { origin, yaw } = wallFrame(project.building);
  const [x, y, z] = sub(point, origin);
  return [Math.cos(yaw) * x - Math.sin(yaw) * z, y, Math.sin(yaw) * x + Math.cos(yaw) * z];
}

export function roofHeightAt(project: Project, z: number): number {
  const b = project.building;
  return b.wallHeightM + Math.tan(b.roofPitchDeg * Math.PI / 180) * (b.depthM / 2 - Math.abs(z + b.depthM / 2));
}

export const ROOF_THICKNESS_M = 0.08;

export function roofSlopes({ building: b }: Project) {
  const pitch = b.roofPitchDeg * Math.PI / 180;
  const size: Vec3 = [b.widthM + 2 * b.eaveM, ROOF_THICKNESS_M, (b.depthM / 2 + b.eaveM) / Math.cos(pitch)];
  const y = b.wallHeightM + Math.tan(pitch) * (b.depthM / 4 - b.eaveM / 2);
  return [1, -1].map(side => ({
    size, pitch: side * pitch,
    center: [0, y, -b.depthM / 2 + side * (b.depthM / 4 + b.eaveM / 2)] as Vec3,
  }));
}

export function insideBuilding(project: Project, [x, y, z]: Vec3): boolean {
  const b = project.building;
  const tolerance = 1e-6;
  return x > -b.widthM / 2 + tolerance && x < b.widthM / 2 - tolerance &&
    z > -b.depthM + tolerance && z < -tolerance && y >= 0 && y < roofHeightAt(project, z) - tolerance;
}

function assembleRoute(project: Project, components: PipeComponent[]): RoutePart[] {
  // Assemble in wall-local coordinates; rigidly rotate/translate the whole connected route.
  let position: Vec3 = [project.building.wallOffsetM, project.building.outletHeightM, -project.building.stoveDistanceM];
  let direction: Vec3 = [0, 0, 1];
  let up: Vec3 = [0, 1, 0];
  const vilpra = project.installation?.productSystem === 'vilpra-dw50';
  return components.map(component => {
    const start = [...position] as Vec3;
    let points: Vec3[] = [start];
    let lengthM = component.lengthM;
    let spanLengthsM: number[] | undefined;
    let teeBase: Vec3 | undefined;
    if (component.kind === 'elbow' || component.kind === 'tee') {
      const roll = component.rollDeg * Math.PI / 180;
      const normal = add(scale(up, Math.cos(roll)), scale(cross(direction, up), Math.sin(roll)));
      const angle = component.bendDeg * Math.PI / 180;
      const sign = Math.sign(angle) || 1;
      const fitting = vilpra ? dw50Fitting(component.kind, component.diameterMm, component.insulationMm, component.bendDeg) : undefined;
      const count = Math.max(4, Math.ceil(Math.abs(component.bendDeg) / 5));
      const nextDirection = add(scale(direction, Math.cos(angle)), scale(normal, Math.sin(angle)));
      if (fitting?.kind === 'tee') {
        const junction = add(start, scale(direction, fitting.inletM));
        position = add(junction, scale(nextDirection, fitting.outletM));
        teeBase = add(junction, scale(nextDirection, -fitting.belowM));
        points = [start, junction, position];
        spanLengthsM = [fitting.inletM, fitting.outletM];
        lengthM = fitting.inletM + fitting.outletM;
      } else {
        const tangent = fitting ? Math.min(fitting.inletM, fitting.outletM) * 0.8 : 0;
        const radius = fitting ? tangent / Math.tan(Math.abs(angle) / 2) : component.radiusM;
        const before = fitting ? fitting.inletM - tangent : 0;
        const after = fitting ? fitting.outletM - tangent : 0;
        const arcStart = add(start, scale(direction, before));
        points = Array.from({ length: count + 1 }, (_, i) => {
          const theta = angle * i / count;
          return add(arcStart, add(scale(direction, radius * Math.sin(theta) * sign), scale(normal, radius * (1 - Math.cos(theta)) * sign)));
        });
        lengthM = radius * Math.abs(angle);
        if (fitting) {
          points.unshift(start);
          points.push(add(points.at(-1)!, scale(nextDirection, after)));
          spanLengthsM = [before, ...Array<number>(count).fill(lengthM / count), after];
          lengthM += before + after;
        }
        position = points.at(-1)!;
      }
      up = add(scale(direction, -Math.sin(angle)), scale(normal, Math.cos(angle)));
      direction = nextDirection;
    } else {
      if (vilpra && component.kind === 'terminal' && isDw50Size(component.diameterMm, component.insulationMm)) lengthM = VILPRA.terminalM;
      position = add(position, scale(direction, lengthM));
      points.push(position);
    }
    return {
      component, points: points.map(point => wallToWorld(project, point)), lengthM,
      start: wallToWorld(project, start), end: wallToWorld(project, position),
      direction: wallDirectionToWorld(project, direction),
      spanLengthsM, teeBase: teeBase ? wallToWorld(project, teeBase) : undefined,
    };
  });
}

export function proposePenetration(project: Project): WallPenetration | undefined {
  const route = assembleRoute(project, project.components);
  const tee = route.find((part, i) => {
    const previous = route[i - 1];
    if (part.component.kind !== 'tee' || part.direction[1] < 0.999 || !previous) return false;
    const [x, y, z] = worldToWall(project, part.start);
    const normal = wallDirectionToWorld(project, [0, 0, 1]);
    return norm(sub(previous.direction, normal)) < 1e-6 && z >= 0.1 && z <= 5 &&
      y >= 0.2 && y <= 12 && Math.abs(x) <= wallFrame(project.building).spanM / 2;
  });
  if (!tee) return undefined;
  const [x, y, z] = worldToWall(project, tee.start);
  return {
    teeId: tee.component.id, heightM: Math.round(y * 1000) / 1000,
    offsetM: Math.round((x - project.building.wallOffsetM) * 1000) / 1000,
    teeDistanceM: Math.round(z * 1000) / 1000,
    connectorMm: project.components.find(c => c.kind === 'straight' && c.exposure === 'inside')?.diameterMm ?? project.appliance.outletMm,
  };
}

export const generatedPart = (id: string) => id.startsWith('linked:');

function crossingGeometry(wallThicknessM: number, tee: PipeComponent, connectorMm: number) {
  const grade = tee.bendDeg === 85 && tee.rollDeg === 0 ? VILPRA.connectingRiseDeg * Math.PI / 180 : 0;
  const riseRadiusM = Math.max(0.1, connectorMm / 1000);
  const adapterLength = connectorMm === tee.diameterMm ? 0 : 0.1;
  // Keep the crossing as one continuous module, with joints outside both wall faces.
  const crossingLength = (wallThicknessM + 0.1) / Math.cos(grade);
  const riseM = (adapterLength + crossingLength) * Math.sin(grade) + riseRadiusM * (1 - Math.cos(grade));
  return { grade, riseRadiusM, adapterLength, crossingLength, riseM };
}

export function straightPenetrationHeight(project: Project, tee: PipeComponent, connectorMm: number) {
  return project.building.outletHeightM + crossingGeometry(project.building.wallThicknessM, tee, connectorMm).riseM;
}

export function linkedRoute(project: Project): { components: PipeComponent[]; error?: string } {
  const { penetration: p, building: b, appliance } = project;
  if (!p) return { components: project.components };
  const teeIndex = project.components.findIndex(c => c.id === p.teeId && c.kind === 'tee');
  const fail = (error: string) => ({ components: [], error });
  if (teeIndex < 0) return fail('Seotud läbiviik vajab väliskorstna kolmikut. Taasta kolmik või lülita automaatne ühendus välja.');
  const tee = project.components[teeIndex];
  const frame = wallFrame(b);
  const crossingRadius = (tee.diameterMm / 2 + tee.insulationMm) / 1000;
  const wallX = b.wallOffsetM + p.offsetM;
  if (Math.abs(wallX) + crossingRadius > frame.spanM / 2) return fail('Läbiviik ulatub valitud seina külgservast üle. Muuda külgnihet.');
  const wallTop = Math.min(...[-crossingRadius, crossingRadius].map(dx => roofHeightAt(project, wallToWorld(project, [wallX + dx, 0, 0])[2])));
  if (p.heightM + crossingRadius > wallTop) return fail('Läbiviik ulatub valitud seina ülaservast üle. Vähenda läbiviigu kõrgust.');
  const pipe = (id: string, label: string, values: Partial<PipeComponent> = {}): PipeComponent => ({
    ...tee, id: `linked:${id}`, label, kind: 'straight', diameterMm: p.connectorMm, insulationMm: 0,
    exposure: 'inside', lengthM: 0, bendDeg: 0, rollDeg: 0, radiusM: 0.15, lossK: 0, heatLossWmK: 1.8, ...values,
  });
  const parts: PipeComponent[] = [];
  if (appliance.outletMm !== p.connectorMm) parts.push(pipe('stove-adapter', 'Kütteseadme üleminek', { kind: 'adapter', lengthM: 0.1, lossK: 0.15 }));
  const { grade, riseRadiusM, adapterLength, crossingLength, riseM } = crossingGeometry(b.wallThicknessM, tee, p.connectorMm);
  const rise = p.heightM - (b.outletHeightM + riseM);
  const displacement = Math.hypot(p.offsetM, rise);
  const run = b.stoveDistanceM + 0.05 - (adapterLength + crossingLength) * Math.cos(grade) - riseRadiusM * Math.sin(grade) - (parts[0]?.lengthM ?? 0);
  let teeRoll = tee.rollDeg;
  if (run < 0.02) return fail('Kamina ja seina vahele ei mahu ühendustoru ning läbiviigu liited. Suurenda väljundi kaugust seinast.');
  if (displacement < 1e-8) {
    parts.push(pipe('inside', 'Sisemine suitsutoru', { lengthM: run }));
  } else {
    const radiusM = Math.max(0.1, p.connectorMm / 1000);
    const diagonalRun = Math.max(run * 0.15, (run - 2 * radiusM) * 0.6);
    const angle = p.connectorBendDeg === undefined ? Math.atan2(displacement, diagonalRun) : p.connectorBendDeg * Math.PI / 180;
    const bendDeg = p.connectorBendDeg ?? angle * 180 / Math.PI;
    const betweenBends = (displacement - 2 * radiusM * (1 - Math.cos(angle))) / Math.sin(angle);
    const straightRun = run - 2 * radiusM * Math.sin(angle) - betweenBends * Math.cos(angle);
    const fraction = p.connectorBendPlacement === 'stove' ? 0.2 : p.connectorBendPlacement === 'wall' ? 0.8 : 0.5;
    const startRun = straightRun * fraction;
    const endRun = straightRun - startRun;
    if (betweenBends < 0.005) return fail('Valitud põlvepaar vajab suuremat nihet. Tõsta läbiviiku, muuda külgnihet või vali väiksem nurk.');
    if (Math.min(startRun, endRun) < 0.005) return fail('Valitud põlvepaar ei mahu ahju ja seina vahele. Proovi järsemat nurka või suurenda ahju kaugust seinast.');
    const rollDeg = Math.atan2(-p.offsetM, rise) * 180 / Math.PI;
    parts.push(pipe('start', 'Sirge ahju juures', { lengthM: startRun }),
      pipe('bend-a', 'Sisemine põlv ahju pool', { kind: 'elbow', bendDeg, rollDeg, radiusM, lossK: 0.3 }),
      pipe('diagonal', p.connectorBendDeg === 90 && Math.abs(p.offsetM) < 1e-8 ? 'Püstine suitsutoru' : 'Sisemine kaldtoru', { lengthM: betweenBends }),
      pipe('bend-b', 'Sisemine põlv seina pool', { kind: 'elbow', bendDeg: -bendDeg, radiusM, lossK: 0.3 }),
      pipe('end', 'Sisemine sirge seina juures', { lengthM: endRun }));
    // The pair of bends uses a rotated cross-section frame. Restore the original bend plane at the tee.
    teeRoll -= rollDeg;
  }
  if (grade) {
    parts.push(pipe('rise', 'Ühendustoru 5° tõus', { kind: 'elbow', bendDeg: VILPRA.connectingRiseDeg, rollDeg: teeRoll, radiusM: riseRadiusM, lossK: 0.05 }));
    teeRoll = 0;
  }
  if (adapterLength) parts.push(pipe('adapter', 'Üleminek moodulkorstnale', { kind: 'adapter', diameterMm: tee.diameterMm, lengthM: adapterLength, lossK: 0.15 }));
  parts.push(pipe('wall', 'Seina läbiv moodul', { diameterMm: tee.diameterMm, insulationMm: tee.insulationMm, lengthM: crossingLength, heatLossWmK: tee.heatLossWmK }));
  parts.push(pipe('outside', 'Välisühendus kolmikuni', { diameterMm: tee.diameterMm, insulationMm: tee.insulationMm, lengthM: (p.teeDistanceM - 0.05) / Math.cos(grade), exposure: 'outside', heatLossWmK: tee.heatLossWmK }));
  return { components: [...parts, { ...tee, rollDeg: teeRoll }, ...project.components.slice(teeIndex + 1)] };
}

export function buildRoute(project: Project): RoutePart[] {
  return assembleRoute(project, linkedRoute(project).components);
}

export function chimneyPivots(project: Project, route: RoutePart[]) {
  return route.filter(({ component, start }, index) => {
    const radiusM = (component.diameterMm / 2 + component.insulationMm) / 1000;
    return component.kind === 'elbow' && component.exposure === 'outside' && component.bendDeg !== 0 && !generatedPart(component.id) &&
      (route[index - 1]?.direction[1] ?? 0) > 1 - 1e-8 && worldToWall(project, start)[2] > radiusM;
  });
}

export function withElbowRoll(project: Project, id: string, angleDeg: number): Project {
  const index = project.components.findIndex(part => part.id === id && part.kind === 'elbow');
  if (index < 0 || !Number.isFinite(angleDeg)) return project;
  const rollDeg = angleDeg >= -180 && angleDeg <= 180 ? angleDeg : ((angleDeg + 180) % 360 + 360) % 360 - 180;
  const elbow = project.components[index];
  if (elbow.rollDeg === rollDeg) return project;
  const components = [...project.components];
  // The downstream fittings inherit the turned frame, so the return elbow keeps
  // the upper pipe vertical and every connection moves together.
  components[index] = { ...elbow, rollDeg };
  return { ...project, components };
}

export interface GeometryIssue { id: string; message: string; }

export function roofSurfaceClearancesM(project: Project, route: RoutePart[]): number[] {
  const slabs = roofSlopes(project).map(slope => ({ ...slope, cos: Math.cos(slope.pitch), sin: Math.sin(slope.pitch) }));
  return route.map(part => {
    const radius = (part.component.diameterMm / 2 + part.component.insulationMm) / 1000;
    const points = part.teeBase ? [...part.points, part.teeBase] : part.points;
    let nearest = Infinity;
    for (const { center, size, sin, cos } of slabs) {
      const local = points.map(point => {
        const [x, y, z] = sub(point, center);
        return [x, y * cos + z * sin, -y * sin + z * cos] as Vec3;
      });
      for (let i = 1; i < local.length; i++) {
        const [x, y, z] = local[i - 1];
        const [dx, dy, dz] = sub(local[i], local[i - 1]);
        const distanceSquared = (t: number) => Math.max(0, Math.abs(x + t * dx) - size[0] / 2) ** 2
          + Math.max(0, Math.abs(y + t * dy) - size[1] / 2) ** 2
          + Math.max(0, Math.abs(z + t * dz) - size[2] / 2) ** 2;
        // The squared distance to a box is convex along a segment. Include both
        // endpoints and search the interior, where the minimum may be at an edge.
        let low = 0, high = 1;
        for (let step = 0; step < 32; step++) {
          const first = (2 * low + high) / 3, second = (low + 2 * high) / 3;
          if (distanceSquared(first) < distanceSquared(second)) high = second;
          else low = first;
        }
        nearest = Math.min(nearest, distanceSquared(0), distanceSquared(1), distanceSquared((low + high) / 2));
      }
    }
    return Math.sqrt(nearest) - radius;
  });
}

export function geometryIssues(project: Project, route: RoutePart[], roofGaps = roofSurfaceClearancesM(project, route)): GeometryIssue[] {
  const issues: GeometryIssue[] = [];
  const firstPivot = chimneyPivots(project, route)[0];
  const pivotIndex = firstPivot ? route.indexOf(firstPivot) : route.length;
  for (const [i, part] of route.entries()) {
    const radius = (part.component.diameterMm / 2 + part.component.insulationMm) / 1000;
    if (roofGaps[i] <= 1e-6) issues.push({ id: part.component.id, message: `${part.component.label}: toru ulatub mudelis katuse või räästani. Kontrolli geomeetriat ja võimaliku katuseläbiviigu lahendust.` });
    if (i >= pivotIndex && part.points.slice(1).some((point, index) => exteriorPipeOverlapsBuilding(project, part.points[index], point, radius))) {
      issues.push({ id: part.component.id, message: `${part.component.label}: väliskorstna lõik ulatub mudelis hoone kontuuri sisse.` });
    }
    if (part.points.some(point => point[1] < radius) || (part.teeBase && part.teeBase[1] < 0)) issues.push({ id: part.component.id, message: `${part.component.label}: toru ulatub põrandasse.` });
  }
  const end = route.at(-1);
  if (end && insideBuilding(project, end.end)) issues.push({ id: end.component.id, message: 'Torutee lõpp paikneb hoone sees. Väliskorstna lahendus on lõpetamata.' });
  return issues;
}

function exteriorPipeOverlapsBuilding({ building: b }: Project, start: Vec3, end: Vec3, radius: number) {
  const slope = Math.tan(b.roofPitchDeg * Math.PI / 180);
  const roofRadius = Math.hypot(1, slope) * radius;
  // Clip the segment against the house faces expanded by the pipe's outer radius.
  const distances = ([x, y, z]: Vec3) => [
    x - b.widthM / 2 - radius, -x - b.widthM / 2 - radius, z - radius, -z - b.depthM - radius, -y - radius,
    y + slope * z - b.wallHeightM - roofRadius, y - slope * (z + b.depthM) - b.wallHeightM - roofRadius,
  ];
  const from = distances(start), to = distances(end);
  let enter = 0, exit = 1;
  for (const [i, a] of from.entries()) {
    const b = to[i];
    if (a > 0 && b > 0) return false;
    if (a > 0) enter = Math.max(enter, a / (a - b));
    if (b > 0) exit = Math.min(exit, a / (a - b));
    if (enter > exit) return false;
  }
  return true;
}

function finiteRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function parseProject(input: unknown): Project {
  if (!input || typeof input !== 'object') throw new Error('Projektifail peab sisaldama projekti objekti.');
  const p = input as Project;
  if (p.schemaVersion !== 1) throw new Error('Projektifaili versioon ei ole toetatud.');
  const stringOk = (v: unknown) => typeof v === 'string' && v.length <= 200;
  if (!stringOk(p.name) || !p.appliance || !p.building || !p.environment || !Array.isArray(p.components) || p.components.length > 100) throw new Error('Projektifaili ülesehitus on vigane.');
  const a = p.appliance, e = p.environment;
  // Migrate existing v1 files and browser saves without changing their geometry.
  const b = {
    ...p.building,
    mountingWall: p.building.mountingWall === undefined ? 'eaves-front' as const : p.building.mountingWall,
    wallOffsetM: p.building.wallOffsetM === undefined ? 0 : p.building.wallOffsetM,
  };
  const valid = stringOk(a.name) && stringOk(a.preset) &&
    finiteRange(a.outputKw, 0.1, 100) && finiteRange(a.outletMm, 60, 500) &&
    finiteRange(a.gasTemperatureC, 1, 1000) && finiteRange(a.massFlowGs, 0.1, 200) && finiteRange(a.targetPa, 1, 100) &&
    finiteRange(b.wallHeightM, 1, 20) && finiteRange(b.widthM, 2, 30) && finiteRange(b.depthM, 2, 30) &&
    finiteRange(b.wallThicknessM, 0.05, 1) && finiteRange(b.roofPitchDeg, 0, 65) && finiteRange(b.eaveM, 0, 3) &&
    finiteRange(b.stoveDistanceM, 0.1, 5) && finiteRange(b.outletHeightM, 0.2, 3) &&
    Object.hasOwn(WALL_LABELS, b.mountingWall) && finiteRange(b.wallOffsetM, -wallOffsetLimit(b), wallOffsetLimit(b)) &&
    finiteRange(e.outsideC, -40, 40) && finiteRange(e.insideC, 0, 40) && finiteRange(e.pressurePa, 70000, 110000) &&
    finiteRange(e.roomDepressionPa, 0, 50) && finiteRange(e.roughnessMm, 0, 5) && finiteRange(e.heatCapacity, 800, 1500) &&
    stringOk(p.adjustableId) && p.components.every(c =>
      c && Object.hasOwn(KIND_LABELS, c.kind) && stringOk(c.id) && c.id.length > 0 && stringOk(c.label) &&
      finiteRange(c.lengthM, 0, 20) && finiteRange(c.diameterMm, 60, 500) && finiteRange(c.insulationMm, 0, 150) &&
      finiteRange(c.bendDeg, -90, 90) && finiteRange(c.rollDeg, -180, 180) && finiteRange(c.radiusM, 0.05, 1) &&
      finiteRange(c.lossK, 0, 20) && finiteRange(c.heatLossWmK, 0, 10) && ['inside', 'outside'].includes(c.exposure));
  if (!valid || new Set(p.components.map(c => c.id)).size !== p.components.length) throw new Error('Projektifail sisaldab vigaseid või lubatud vahemikust väljas väärtusi.');
  if (p.adjustableId && !p.components.some(c => c.id === p.adjustableId && c.kind === 'straight')) throw new Error('Kõrguse otsingu torulõik puudub projektist.');
  const penetration = p.penetration;
  if (penetration !== undefined && (!penetration || !stringOk(penetration.teeId) ||
    !finiteRange(penetration.heightM, 0.2, 12) || !finiteRange(penetration.offsetM, -15, 15) ||
    !finiteRange(penetration.teeDistanceM, 0.1, 5) || !finiteRange(penetration.connectorMm, 60, 500) ||
    (penetration.connectorBendDeg !== undefined && !CONNECTOR_BEND_ANGLES.includes(penetration.connectorBendDeg)) ||
    (penetration.connectorBendPlacement !== undefined && !['stove', 'wall'].includes(penetration.connectorBendPlacement)))) throw new Error('Läbiviigu seaded on vigased.');
  const installation = p.installation;
  if (installation !== undefined && (!installation || typeof installation.showSupports !== 'boolean' ||
    typeof installation.collector !== 'boolean' || !['unknown', 'combustible', 'noncombustible'].includes(installation.wallMaterial) ||
    !finiteRange(installation.openingMm, 0, 4000) || !finiteRange(installation.penetrationClearanceMm, 0, 2000) ||
    !finiteRange(installation.connectorClearanceMm, 0, 2000) || !finiteRange(installation.layoutSpacingM, 0.3, 5) ||
    !finiteRange(installation.supportLimitM, 0, 10) || !finiteRange(installation.unsupportedLimitM, 0, 10) ||
    (installation.outletAboveRoofM !== undefined && !finiteRange(installation.outletAboveRoofM, 0, 10)) ||
    (installation.productSystem !== undefined && installation.productSystem !== 'vilpra-dw50') ||
    (installation.vilpraClearance !== undefined && !['g50', 'g100'].includes(installation.vilpraClearance)) ||
    (installation.vilpraCowl !== undefined && typeof installation.vilpraCowl !== 'boolean') ||
    (installation.roofMaterial !== undefined && !['unknown', 'combustible', 'noncombustible'].includes(installation.roofMaterial)) ||
    (installation.roofCover !== undefined && !['standard', 'combustible'].includes(installation.roofCover)) ||
    (installation.roofClearanceMm !== undefined && !finiteRange(installation.roofClearanceMm, 0, 2000)) ||
    !stringOk(installation.instructions))) throw new Error('Paigalduse seaded on vigased.');
  // Copy only schema fields so uploaded objects cannot add unexpected persisted properties.
  return structuredClone({ schemaVersion: 1, name: p.name, appliance: a, building: b, environment: e, components: p.components, adjustableId: p.adjustableId,
    ...(penetration ? { penetration } : {}), ...(installation ? { installation } : {}) });
}
