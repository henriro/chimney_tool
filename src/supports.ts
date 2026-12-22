import { DEFAULT_INSTALLATION, norm, ROOF_THICKNESS_M, roofHeightAt, roofSlopes, sub, wallFrame, wallToWorld, worldToWall, type Project, type RoutePart, type Vec3 } from './model';
import { dw50RoofBrace, isDw50Size, VILPRA } from './vilpra';

export const outsideDiameterMm = ({ component }: RoutePart) => component.diameterMm + 2 * component.insulationMm;
export const matchesDw50 = ({ component }: RoutePart) => isDw50Size(component.diameterMm, component.insulationMm);

interface Mount {
  kind: 'base' | 'support';
  part: RoutePart;
  point: Vec3;
  wallPoint: Vec3;
  alongM: number;
  added?: boolean;
}

interface RoofBraceLeg {
  hinge: Vec3;
  foot: Vec3;
  lengthM: number;
}

export interface RoofBrace {
  product: NonNullable<ReturnType<typeof dw50RoofBrace>>;
  collar: Vec3;
  legs: [RoofBraceLeg, RoofBraceLeg];
  freeM: number;
}

export interface TopSupport {
  limitM: number;
  freeM?: number;
  added: Vec3[];
  requiredPoint?: Vec3;
  requiredHeightM?: number;
  aboveWall?: boolean;
  roofBrace?: RoofBrace;
  enough: boolean;
  enabled: boolean;
}

export function planMounting(project: Project, route: RoutePart[]) {
  const settings = project.installation ?? DEFAULT_INSTALLATION;
  const frame = wallFrame(project.building);
  let lengthM = 0;
  const spans = route.map(part => {
    const startM = lengthM;
    lengthM += part.lengthM;
    return { part, startM, endM: lengthM, start: worldToWall(project, part.start), end: worldToWall(project, part.end) };
  });
  const tee = spans.find(span => span.part.component.kind === 'tee' && span.start[2] > 0 && span.end[2] > 0 && span.part.direction[1] > 0.999);
  const vertical = spans.filter(({ part, start }) => part.component.kind === 'straight' && part.direction[1] > 0.999 && start[2] > outsideDiameterMm(part) / 2000);
  const base = tee ?? vertical[0];
  const dw50 = settings.productSystem === 'vilpra-dw50' && !!base && matchesDw50(base.part) && vertical.length > 0 && vertical.every(({ part }) => matchesDw50(part));
  const spacingLimitM = dw50 ? Math.min(VILPRA.supportLimitM, settings.supportLimitM || Infinity) : settings.supportLimitM;
  const unsupportedLimitM = dw50 ? Math.min(VILPRA.unsupportedLimitM, settings.unsupportedLimitM || Infinity) : settings.unsupportedLimitM;
  const layoutSpacing = dw50 ? Math.min(settings.layoutSpacingM, spacingLimitM) : settings.layoutSpacingM;
  const mounts: Mount[] = [];
  const wallTopAt = (x: number) => roofHeightAt(project, wallToWorld(project, [x, 0, 0])[2]) - 0.1;
  const onWall = (x: number, y: number) => Math.abs(x) < frame.spanM / 2 && y >= 0.1 && y <= wallTopAt(x) + 1e-8;
  const mountOnStraight = (span: (typeof spans)[number], height: number, added = false): Mount => {
    const fraction = (height - span.start[1]) / (span.end[1] - span.start[1]);
    const [x, , z] = span.start.map((value, i) => value + (span.end[i] - value) * fraction);
    return { kind: 'support', part: span.part, point: wallToWorld(project, [x, height, z]), wallPoint: wallToWorld(project, [x, height, 0]), alongM: span.startM + span.part.lengthM * fraction, added };
  };

  let baseMissesWall = false;
  if (base && settings.showSupports) {
    const [x, y, z] = base.end;
    const baseY = tee?.part.teeBase ? tee.part.teeBase[1] - (settings.collector ? VILPRA.collectorM : 0) : tee ? tee.start[1] - 0.08 : base.start[1];
    if (onWall(x, baseY)) {
      const point = wallToWorld(project, [x, baseY, z]);
      mounts.push({ kind: 'base', part: base.part, point, wallPoint: wallToWorld(project, [x, baseY, 0]), alongM: base.endM - norm(sub(base.part.end, point)) });
    } else baseMissesWall = true;

    let lastY = baseMissesWall ? y : baseY;
    for (const span of vertical) {
      const [axisX, startY] = span.start;
      const endY = Math.min(span.end[1] - 0.08, wallTopAt(axisX));
      const firstY = Math.max(startY + 0.08, lastY + layoutSpacing);
      for (let height = firstY; height <= endY; height += layoutSpacing) {
        const mount = mountOnStraight(span, height);
        if (onWall(axisX, height) && (!dw50 || !armIntersectsRoof(project, mount))) {
          mounts.push(mount);
          lastY = height;
        }
      }
      if (endY >= startY + 0.08 && endY - lastY > Math.min(layoutSpacing / 2, unsupportedLimitM || Infinity) && onWall(axisX, endY)) {
        const mount = mountOnStraight(span, endY);
        if (!dw50 || !armIntersectsRoof(project, mount)) {
          mounts.push(mount);
          lastY = endY;
        }
      }
    }
  }

  const top: TopSupport | undefined = dw50 ? { limitM: unsupportedLimitM, added: [], enough: false, enabled: settings.showSupports } : undefined;
  const last = mounts.at(-1);
  if (top && last) {
    top.freeM = Math.max(0, lengthM - last.alongM);
    if (top.freeM > top.limitM + 1e-8) {
      const minimumM = lengthM - top.limitM;
      const added: Mount[] = [];
      let previous = last;
      // Take the furthest reachable position each time. This also allows an
      // intermediate bracket when the desired top bracket is beyond spacing A.
      while (previous.alongM < minimumM - 1e-8) {
        let next: Mount | undefined;
        for (const span of vertical) {
          const dy = span.end[1] - span.start[1];
          const reachableY = span.start[1] + (previous.alongM + spacingLimitM - span.startM) / span.part.lengthM * dy;
          const low = Math.max(span.start[1] + 0.08, previous.point[1] + 0.08);
          const high = Math.min(span.end[1] - 0.08, wallTopAt(span.start[0]), reachableY);
          for (let height = high; height >= low - 1e-8; height -= 0.02) {
            const mount = mountOnStraight(span, height, true);
            const [x, y] = worldToWall(project, mount.point);
            if (mount.alongM > (next?.alongM ?? previous.alongM) && onWall(x, y) && !armIntersectsRoof(project, mount)) {
              next = mount;
              break;
            }
          }
        }
        if (!next) break;
        added.push(next);
        previous = next;
      }
      if (previous.alongM >= minimumM - 1e-8) {
        mounts.push(...added);
        top.added = added.map(mount => mount.point);
        top.freeM = Math.max(0, lengthM - previous.alongM);
      } else top.requiredPoint = pointAlongRoute(route, minimumM);
    }
  } else if (top?.enabled && lengthM > top.limitM) top.requiredPoint = pointAlongRoute(route, lengthM - top.limitM);
  if (top?.requiredPoint) {
    const [x, y] = worldToWall(project, top.requiredPoint);
    top.requiredHeightM = Math.ceil((y - 1e-8) * 100) / 100;
    top.aboveWall = y > wallTopAt(x) + 0.1;
  }
  const maxSpacingM = Math.max(0, ...mounts.slice(1).map((mount, i) => dw50 ? mount.alongM - mounts[i].alongM : mount.point[1] - mounts[i].point[1]));
  const outlet = route.at(-1);
  if (top?.requiredPoint && last && !baseMissesWall && maxSpacingM <= spacingLimitM + 1e-8 && outlet?.component.kind === 'terminal' && outlet.direction[1] > 0.999) {
    top.roofBrace = planRoofBrace(project, vertical, lengthM, top.limitM, last.alongM + spacingLimitM, outlet);
  }
  if (top && !baseMissesWall && top.freeM !== undefined) top.enough = top.freeM <= top.limitM + 1e-8 && maxSpacingM <= spacingLimitM + 1e-8;
  const freeM = top?.freeM ?? (last ? Math.max(0, (route.at(-1)?.end[1] ?? 0) - last.point[1]) : undefined);
  return { mounts, dw50, baseMissesWall, needsBase: !!base && !mounts.length, spacingLimitM, unsupportedLimitM, maxSpacingM, freeM, top };
}

function planRoofBrace(project: Project, vertical: { part: RoutePart; startM: number; start: Vec3; end: Vec3 }[], lengthM: number, limitM: number, maxAlongM: number, outlet: RoutePart): RoofBrace | undefined {
  const { diameterMm, insulationMm } = outlet.component;
  const product = dw50RoofBrace(diameterMm, insulationMm);
  if (!product) return undefined;
  const radiusM = product.outerMm / 2000;
  const { widthM, depthM, roofPitchDeg } = project.building;
  const ridgeZ = -depthM / 2;
  const roofTop = (z: number) => roofHeightAt(project, z) + ROOF_THICKNESS_M / (2 * Math.cos(roofPitchDeg * Math.PI / 180));
  const roofLeg = (hinge: Vec3, footBase: Vec3): RoofBraceLeg | undefined => {
    const [x, , z] = footBase;
    // Keep the footprint over the building. Eaves alone give no structural anchor.
    if (Math.abs(x) > widthM / 2 - 0.1 || z > -0.1 || z < -depthM + 0.1) return undefined;
    const foot: Vec3 = [x, roofTop(z), z];
    const legM = norm(sub(foot, hinge));
    if (legM < product.minM || legM > product.maxM || hinge[1] <= Math.max(foot[1], roofTop(hinge[2]))) return undefined;
    if ((hinge[2] - ridgeZ) * (z - ridgeZ) < 0) {
      const t = (ridgeZ - hinge[2]) / (z - hinge[2]);
      if (hinge[1] + t * (foot[1] - hinge[1]) <= roofTop(ridgeZ) + 0.02) return undefined;
    }
    return { hinge, foot, lengthM: legM };
  };

  for (const { part, startM, start, end } of vertical) {
    if (part.component.diameterMm !== diameterMm || part.component.insulationMm !== insulationMm) continue;
    const firstM = Math.max(startM + 0.08, lengthM - limitM);
    const lastM = Math.min(startM + part.lengthM - 0.08, maxAlongM);
    for (let alongM = firstM; alongM <= lastM + 1e-8; alongM += 0.02) {
      const t = (alongM - startM) / part.lengthM;
      const [x, y, z] = start.map((value, i) => value + t * (end[i] - value));
      // The catalogue shows a splayed pair. Sweep its orientation to find a roof footprint.
      for (const yaw of [0, -15, 15, -30, 30].map(deg => deg * Math.PI / 180)) {
        const leg = (side: number, reachM: number) => {
          const angle = yaw + side * Math.PI / 12;
          const hinge = wallToWorld(project, [x + side * radiusM * Math.cos(yaw), y, z + side * radiusM * Math.sin(yaw)]);
          const footBase = wallToWorld(project, [x + Math.sin(angle) * reachM, 0, z - Math.cos(angle) * reachM]);
          return roofLeg(hinge, footBase);
        };
        for (let reachM = 0.5; reachM <= product.maxM; reachM += 0.05) {
          const left = leg(-1, reachM);
          const right = leg(1, reachM);
          if (left && right) return { product, collar: wallToWorld(project, [x, y, z]), legs: [left, right], freeM: lengthM - alongM };
        }
      }
    }
  }
}

function pointAlongRoute(route: RoutePart[], distanceM: number): Vec3 | undefined {
  for (const part of route) {
    if (distanceM > part.lengthM) {
      distanceM -= part.lengthM;
      continue;
    }
    for (let i = 1; i < part.points.length; i++) {
      const spanM = part.spanLengthsM?.[i - 1] ?? part.lengthM / (part.points.length - 1);
      if (distanceM <= spanM) {
        const ratio = spanM ? distanceM / spanM : 0;
        return part.points[i - 1].map((value, axis) => value + (part.points[i][axis] - value) * ratio) as Vec3;
      }
      distanceM -= spanM;
    }
  }
  return route.at(-1)?.end;
}

function armIntersectsRoof(project: Project, mount: Mount) {
  return roofSlopes(project).some(({ center, size, pitch }) => {
    const cos = Math.cos(pitch), sin = Math.sin(pitch);
    const local = (point: Vec3): Vec3 => {
      const [x, y, z] = sub(point, center);
      return [x, y * cos + z * sin, -y * sin + z * cos];
    };
    const start = local(mount.wallPoint);
    const delta = sub(local(mount.point), start);
    let enter = 0, exit = 1;
    for (const [i, coordinate] of start.entries()) {
      const edge = size[i] / 2 + 0.02;
      if (Math.abs(delta[i]) < 1e-8) {
        if (Math.abs(coordinate) > edge) return false;
        continue;
      }
      const a = (-edge - coordinate) / delta[i], b = (edge - coordinate) / delta[i];
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) return false;
    }
    return true;
  });
}
