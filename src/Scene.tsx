import { Component, Suspense, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Grid, Line, OrbitControls, PerspectiveCamera, GizmoHelper, GizmoViewport } from '@react-three/drei';
import * as THREE from 'three';
import { RotateCw } from 'lucide-react';
import { add, buildRoute, roofSlopes, scale, sub, wallDirectionToWorld, wallFrame, wallToWorld, WALL_LABELS, type MountingWall, type Project, type RoutePart, type Vec3 } from './model';
import { withHeight, type Calculation } from './physics';
import type { Accessory } from './installation';
import type { RoofBrace, TopSupport } from './supports';
import { dw50BracketWidthM, dw50Fitting, isDw50Size, VILPRA, type dw50Cowl } from './vilpra';

interface Props {
  project: Project;
  calculation: Calculation;
  selectedId: string | null;
  onSelect: (id: string) => void;
  cutaway: boolean;
  thermal: boolean;
  dimensions: boolean;
  previewLength: number | null;
  view: 'perspective' | 'side';
  resetKey: number;
  accessories: Accessory[];
  topSupport?: TopSupport;
  straightJoints: ReadonlyMap<string, number[]>;
  cowl?: ReturnType<typeof dw50Cowl>;
  pivotId?: string;
  onPivotPreview: (id: string, angle: number) => void;
  onPivotCommit: (id: string, angle: number) => void;
  onPivotCancel: () => void;
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="scene-fallback"><strong>3D-vaate käivitamine ei õnnestunud</strong><p>Kontrolli brauseri riistvarakiirendust. Mõõtude muutmine ja arvutused töötavad edasi.</p></div> : this.props.children;
  }
}

function DirectionRing({ point, direction, radius, color, width = 0.014 }: { point: Vec3; direction: Vec3; radius: number; color: string; width?: number }) {
  const rotation = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...direction).normalize()), [direction]);
  return <mesh position={point} quaternion={rotation}><torusGeometry args={[radius, width, 8, 32]} /><meshStandardMaterial color={color} metalness={0.6} roughness={0.3} /></mesh>;
}

function Clamp({ point, direction, radius, width = 0.035, color }: { point: Vec3; direction: Vec3; radius: number; width?: number; color: string }) {
  const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...direction).normalize());
  return <group position={point} quaternion={orientation}>
    <mesh><cylinderGeometry args={[radius + 0.004, radius + 0.004, width, 32, 1, true]} /><meshStandardMaterial color={color} metalness={0.6} roughness={0.32} side={THREE.DoubleSide} /></mesh>
    <mesh position={[radius + 0.007, 0, 0]}><boxGeometry args={[0.022, width * 0.65, 0.024]} /><meshStandardMaterial color={color} metalness={0.5} /></mesh>
  </group>;
}

function LockingBand({ point, direction, radius, color }: { point: Vec3; direction: Vec3; radius: number; color: string }) {
  const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...direction).normalize());
  return <mesh position={point} quaternion={orientation}>
    <cylinderGeometry args={[radius + 0.003, radius + 0.003, 0.028, 32, 1, true]} />
    <meshStandardMaterial color={color} metalness={0.65} roughness={0.34} />
  </mesh>;
}

function RainCowl({ part, cowl, onSelect }: { part: RoutePart; cowl: NonNullable<Props['cowl']>; onSelect: () => void }) {
  const direction = new THREE.Vector3(...part.direction).normalize();
  const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const radius = cowl.widthMm / 2000, bore = part.component.diameterMm / 2000;
  const height = cowl.heightMm / 1000, tip = radius * 0.25;
  const steel = { color: '#b3c2ce', metalness: 0.58, roughness: 0.34 };
  return <group position={part.end} quaternion={orientation} onClick={event => { event.stopPropagation(); onSelect(); }}>
    <mesh position={[0, 0.008, 0]}><cylinderGeometry args={[bore + 0.002, bore + 0.002, 0.018, 32, 1, true]} /><meshStandardMaterial {...steel} side={THREE.DoubleSide} /></mesh>
    <mesh position={[0, height + tip / 2, 0]}><coneGeometry args={[radius, tip, 40, 1, true]} /><meshStandardMaterial {...steel} side={THREE.DoubleSide} /></mesh>
    {[0, 2 * Math.PI / 3, 4 * Math.PI / 3].map(angle => {
      const start = new THREE.Vector3(bore, 0.015, 0);
      const end = new THREE.Vector3(radius * 0.8, height, 0);
      const strut = end.clone().sub(start);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), strut.clone().normalize());
      return <group key={angle} rotation={[0, angle, 0]}>
        <mesh position={start.lerp(end, 0.5)} quaternion={rotation}><boxGeometry args={[0.003, strut.length(), 0.012]} /><meshStandardMaterial {...steel} /></mesh>
      </group>;
    })}
  </group>;
}

function straightPath(a: Vec3, b: Vec3) {
  return new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b));
}

function Pipe({ part, color, selected, onSelect, ghost = false, vilpra = false, straightJoints }: { part: RoutePart; color: string; selected: boolean; onSelect: () => void; ghost?: boolean; vilpra?: boolean; straightJoints?: number[] }) {
  const radius = (part.component.diameterMm / 2 + part.component.insulationMm) / 1000;
  const nominal = vilpra && isDw50Size(part.component.diameterMm, part.component.insulationMm);
  const fitting = nominal ? dw50Fitting(part.component.kind, part.component.diameterMm, part.component.insulationMm, part.component.bendDeg) : undefined;
  const pipeColor = selected ? '#f3b66c' : color;
  const clampColor = selected ? '#ed8b36' : '#8497a8';
  const material = <meshStandardMaterial color={pipeColor} metalness={ghost ? 0 : 0.55} roughness={0.36} transparent={ghost} opacity={ghost ? 0.35 : 1} side={THREE.DoubleSide} />;
  const path = useMemo(() => {
    const points = part.points.map(p => new THREE.Vector3(...p));
    return points.length > 2 ? new THREE.CatmullRomCurve3(points) : new THREE.LineCurve3(points[0], points[1]);
  }, [part.points]);
  if (nominal && part.component.kind === 'terminal') {
    const bore = part.component.diameterMm / 2000;
    const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...part.direction).normalize());
    const profile = [[radius, 0], [radius, VILPRA.terminalSkirtM], [bore + 0.003, part.lengthM - VILPRA.terminalSpigotM], [bore + 0.003, part.lengthM], [bore, part.lengthM], [bore, 0], [radius, 0]];
    return <group onClick={event => { event.stopPropagation(); onSelect(); }}>
      <mesh position={part.start} quaternion={orientation}><latheGeometry args={[profile.map(([x, y]) => new THREE.Vector2(x, y)), 40]} />{material}</mesh>
    </group>;
  }
  if (part.teeBase) {
    const junction = part.points[1];
    return <group onClick={event => { event.stopPropagation(); onSelect(); }}>
      <mesh><tubeGeometry args={[straightPath(part.teeBase, part.end), 2, radius, 32, false]} />{material}</mesh>
      <mesh><tubeGeometry args={[straightPath(part.start, junction), 2, radius, 32, false]} />{<meshStandardMaterial color={pipeColor} metalness={0.55} roughness={0.36} side={THREE.DoubleSide} />}</mesh>
    </group>;
  }
  if (part.lengthM < 0.001) {
    return <DirectionRing point={part.end} direction={part.direction} radius={radius} color={ghost ? '#fb923c' : color} />;
  }
  return <group>
    <mesh onClick={e => { e.stopPropagation(); onSelect(); }} castShadow>
      <tubeGeometry args={[path, Math.max(2, part.points.length * 2), radius, 20, false]} />
      {material}
    </mesh>
    {straightJoints?.map(seam => <LockingBand key={seam} point={add(part.start, scale(part.direction, seam))} direction={part.direction} radius={radius} color={selected ? clampColor : '#9daebd'} />)}
    {fitting?.kind === 'elbow' && (Math.abs(part.component.bendDeg) === 30 ? [0.5] : [0.34, 0.66]).map(seam => {
      const pointsAlongArc = part.points.slice(1, -1);
      const index = Math.round(seam * (pointsAlongArc.length - 1));
      return <DirectionRing key={seam} point={pointsAlongArc[index]} direction={sub(pointsAlongArc[index + 1], pointsAlongArc[index - 1])} radius={radius} color={pipeColor} width={0.002} />;
    })}
  </group>;
}

function Building({ project, cutaway }: { project: Project; cutaway: boolean }) {
  const b = project.building;
  const angle = b.roofPitchDeg * Math.PI / 180;
  const gableShape = useMemo(() => new THREE.Shape()
    .moveTo(-b.depthM / 2, b.wallHeightM)
    .lineTo(0, b.wallHeightM + Math.tan(b.roofPitchDeg * Math.PI / 180) * b.depthM / 2)
    .lineTo(b.depthM / 2, b.wallHeightM)
    .closePath(), [b.depthM, b.wallHeightM, b.roofPitchDeg]);
  const selectedFrame = wallFrame(b);
  const roofEdgeY = b.wallHeightM - Math.tan(angle) * b.eaveM;
  const edgePoints: Vec3[] = selectedFrame.gable ? [
    [-selectedFrame.spanM / 2 - b.eaveM, roofEdgeY, b.eaveM],
    [0, b.wallHeightM + Math.tan(angle) * b.depthM / 2, b.eaveM],
    [selectedFrame.spanM / 2 + b.eaveM, roofEdgeY, b.eaveM],
  ] : [[-selectedFrame.spanM / 2 - b.eaveM, roofEdgeY, b.eaveM], [selectedFrame.spanM / 2 + b.eaveM, roofEdgeY, b.eaveM]];
  return <group>
    <mesh position={[0, -0.065, -b.depthM / 2]} receiveShadow><boxGeometry args={[b.widthM + 0.5, 0.12, b.depthM + 0.5]} /><meshStandardMaterial color="#b7c3ce" roughness={0.95} /></mesh>
    {(Object.keys(WALL_LABELS) as MountingWall[]).map(wall => {
      const frame = wallFrame({ ...b, mountingWall: wall });
      const active = wall === b.mountingWall;
      const outline: Vec3[] = [[-frame.spanM / 2, 0, 0], [-frame.spanM / 2, b.wallHeightM, 0]];
      if (frame.gable) outline.push([0, b.wallHeightM + Math.tan(angle) * b.depthM / 2, 0]);
      outline.push([frame.spanM / 2, b.wallHeightM, 0], [frame.spanM / 2, 0, 0]);
      const wallMaterial = <meshStandardMaterial color={active ? '#afc4d4' : '#cbd7e1'} transparent opacity={cutaway ? active ? 0.22 : 0.08 : 0.9} depthWrite={!cutaway} side={THREE.DoubleSide} />;
      return <group key={wall} position={frame.origin} rotation={[0, frame.yaw, 0]}>
        <mesh position={[0, b.wallHeightM / 2, -b.wallThicknessM / 2]}><boxGeometry args={[frame.spanM, b.wallHeightM, b.wallThicknessM]} />{wallMaterial}</mesh>
        {frame.gable && <mesh position={[0, 0, -b.wallThicknessM / 2]}><shapeGeometry args={[gableShape]} />{wallMaterial}</mesh>}
        <Line points={outline} color={active ? '#8fa9bc' : '#bfced9'} lineWidth={active ? 1.2 : 0.5} />
      </group>;
    })}
    {roofSlopes(project).map(({ center, size, pitch }) => <mesh key={center[2]} position={center} rotation={[pitch, 0, 0]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#4f687d" roughness={0.75} transparent opacity={cutaway ? 0.48 : 1} side={THREE.DoubleSide} />
    </mesh>)}
    <Line points={edgePoints.map(point => wallToWorld(project, point))} color="#f29a4a" lineWidth={2} />
  </group>;
}

function Stove({ project }: { project: Project }) {
  const { stoveDistanceM, outletHeightM, wallOffsetM } = project.building;
  const height = Math.max(0.45, outletHeightM + 0.06);
  const z = -stoveDistanceM - 0.27;
  return <group position={wallToWorld(project, [wallOffsetM, 0, z])} rotation={[0, wallFrame(project.building).yaw, 0]}>
    <mesh position={[0, height / 2 + 0.04, 0]} castShadow><boxGeometry args={[0.38, height - 0.12, 0.56]} /><meshStandardMaterial color="#24313b" roughness={0.8} metalness={0.3} /></mesh>
    <mesh position={[0, height / 2, -0.286]}><boxGeometry args={[0.29, height * 0.5, 0.016]} /><meshStandardMaterial color="#1c1716" emissive="#ab4317" emissiveIntensity={0.55} roughness={0.4} /></mesh>
    <mesh position={[0, height + 0.005, 0]}><boxGeometry args={[0.42, 0.055, 0.6]} /><meshStandardMaterial color="#33414b" metalness={0.4} roughness={0.55} /></mesh>
    {[-1, 1].flatMap(x => [-1, 1].map(zSide => <mesh key={`${x}-${zSide}`} position={[x * 0.135, 0.07, zSide * 0.2]}><boxGeometry args={[0.04, 0.14, 0.04]} /><meshStandardMaterial color="#26333f" /></mesh>))}
  </group>;
}

function Dimension({ a, b }: { a: Vec3; b: Vec3 }) {
  return <Line points={[a, b]} color="#587084" dashed dashSize={0.08} gapSize={0.05} lineWidth={1} />;
}

function InstallationDetail({ item }: { item: Accessory }) {
  const { point, wallPoint, radiusM, kind } = item;
  const color = item.added ? '#d78237' : kind === 'collector' ? '#3d7486' : '#567487';
  const distance = Math.hypot(point[0] - wallPoint[0], point[2] - wallPoint[2]);
  const yaw = Math.atan2(point[0] - wallPoint[0], point[2] - wallPoint[2]);
  const stemM = item.stemM ?? 0.2;
  if (item.dw50Shape && kind === 'collector') return <group position={point} rotation={[0, yaw, 0]}>
    <mesh position={[0, stemM / 2, 0]}><cylinderGeometry args={[radiusM, radiusM, stemM, 32]} /><meshStandardMaterial color="#9eabb3" metalness={0.55} roughness={0.35} /></mesh>
    <mesh position={[0, stemM * 0.4, radiusM + 0.015]} rotation={[Math.PI / 2 + Math.PI / 36, 0, 0]}><cylinderGeometry args={[0.013, 0.013, 0.035, 16]} /><meshStandardMaterial color={color} metalness={0.55} /></mesh>
  </group>;
  if (kind === 'collector') return <group position={point}>
    <mesh position={[0, stemM / 2, 0]}><cylinderGeometry args={[radiusM, radiusM, stemM, 20]} /><meshStandardMaterial color="#8ca6b7" metalness={0.45} roughness={0.4} /></mesh>
    <mesh><cylinderGeometry args={[radiusM * 1.12, radiusM * 0.9, 0.065, 20]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, -0.07, 0]}><cylinderGeometry args={[0.022, 0.022, 0.09, 12]} /><meshStandardMaterial color={color} /></mesh>
  </group>;
  if (item.dw50Shape && kind === 'support') {
    const width = dw50BracketWidthM(item.diameterMm);
    const reach = Math.max(0.015, distance - radiusM * 0.52);
    return <group position={wallPoint} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0, 0.006]}><boxGeometry args={[width, 0.04, 0.012]} /><meshStandardMaterial color={color} metalness={0.45} /></mesh>
      {[-1, 1].map(side => <mesh key={side} position={[side * radiusM * 0.85, 0, reach / 2]}><boxGeometry args={[0.012, 0.04, reach]} /><meshStandardMaterial color={color} metalness={0.45} /></mesh>)}
      <Clamp point={[0, 0, distance]} direction={[0, 1, 0]} radius={radiusM} width={0.04} color={color} />
    </group>;
  }
  if (item.dw50Shape && kind === 'base') {
    const plateDepth = distance + radiusM;
    return <group position={wallPoint} rotation={[0, yaw, 0]}>
      <mesh position={[0, -0.015, plateDepth / 2]}><boxGeometry args={[item.diameterMm / 1000 + 0.1, 0.025, plateDepth]} /><meshStandardMaterial color={color} metalness={0.45} /></mesh>
      {[-1, 1].map(side => <group key={side} position={[side * radiusM, 0, 0]}>
        <mesh position={[0, -0.12, 0.009]}><boxGeometry args={[0.04, 0.23, 0.018]} /><meshStandardMaterial color={color} metalness={0.45} /></mesh>
        <mesh position={[0, -0.12, distance * 0.4]} rotation={[-Math.atan2(0.2, distance * 0.8), 0, 0]}><boxGeometry args={[0.025, 0.035, Math.hypot(0.2, distance * 0.8)]} /><meshStandardMaterial color={color} metalness={0.45} /></mesh>
      </group>)}
    </group>;
  }
  return <group position={wallPoint} rotation={[0, yaw, 0]}>
    <mesh position={[0, 0, 0.015]}><boxGeometry args={[0.18, kind === 'base' ? 0.18 : 0.12, 0.03]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 0, distance / 2]}><boxGeometry args={[kind === 'base' ? radiusM * 1.8 : 0.06, 0.04, distance]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 0, distance]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[radiusM + 0.007, 0.018, 8, 24]} /><meshStandardMaterial color={color} /></mesh>
  </group>;
}

function TelescopicBrace({ brace, project }: { brace: RoofBrace; project: Project }) {
  const steel = { color: '#b57232', metalness: 0.53, roughness: 0.39 };
  const pitch = project.building.roofPitchDeg * Math.PI / 180;
  return <group>
    <Clamp point={brace.collar} direction={[0, 1, 0]} radius={brace.product.outerMm / 2000} color={steel.color} />
    {brace.legs.map(({ hinge, foot, lengthM }, index) => {
      const direction = sub(foot, hinge);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...direction).normalize());
      const roofPitch = foot[2] > -project.building.depthM / 2 ? pitch : -pitch;
      return <group key={index}>
        <mesh position={hinge}><sphereGeometry args={[0.024, 12, 8]} /><meshStandardMaterial {...steel} /></mesh>
        <mesh position={add(hinge, scale(direction, 0.29))} quaternion={rotation}><boxGeometry args={[0.032, lengthM * 0.58, 0.032]} /><meshStandardMaterial {...steel} /></mesh>
        <mesh position={add(hinge, scale(direction, 0.78))} quaternion={rotation}><boxGeometry args={[0.021, lengthM * 0.44, 0.021]} /><meshStandardMaterial {...steel} /></mesh>
        <group position={foot} rotation={[roofPitch, 0, 0]}>
          <mesh position={[0, 0.01, 0]}><boxGeometry args={[0.10, 0.02, 0.11]} /><meshStandardMaterial {...steel} /></mesh>
          <DirectionRing point={[0, 0.025, 0]} direction={[0, 1, 0]} radius={0.075} color={steel.color} width={0.009} />
        </group>
      </group>;
    })}
  </group>;
}

interface LabelRefs {
  height: RefObject<HTMLDivElement | null>;
  eave: RefObject<HTMLDivElement | null>;
  selected: RefObject<HTMLDivElement | null>;
  support: RefObject<HTMLDivElement | null>;
  braceFeet: RefObject<HTMLDivElement | null>;
  pivot: RefObject<HTMLButtonElement | null>;
}

function World(props: Props & { labels: LabelRefs; route: RoutePart[]; pivot?: RoutePart }) {
  const { project, calculation, selectedId, onSelect, cutaway, thermal, dimensions, previewLength, view, route, pivot } = props;
  const vilpra = project.installation?.productSystem === 'vilpra-dw50';
  const terminal = route.at(-1);
  const roofBrace = props.topSupport?.roofBrace;
  const supportPoint = roofBrace?.collar ?? props.topSupport?.requiredPoint ?? props.topSupport?.added.at(-1);
  const isCatalogPart = ({ component: c }: RoutePart) => isDw50Size(c.diameterMm, c.insulationMm) &&
    (props.straightJoints.has(c.id) || c.kind === 'terminal' || !!dw50Fitting(c.kind, c.diameterMm, c.insulationMm, c.bendDeg));
  const wallModule = route.find(part => part.component.id === 'linked:wall')?.component;
  const ghostRoute = useMemo(() => previewLength === null ? [] : buildRoute(withHeight(project, previewLength)), [project, previewLength]);
  const top = route.at(-1)?.end[1] ?? 5;
  const focus = Math.max(1.8, top / 2);
  const b = project.building;
  const frame = wallFrame(b);
  const extent = Math.max(7, Math.min(35, top * 1.45), b.widthM * 1.1, b.depthM * 1.1);
  const camera = wallToWorld(project, view === 'side' ? [b.wallOffsetM + extent, focus, -0.5] : [b.wallOffsetM + extent * 0.78, focus + extent * 0.42, extent * 0.85]);
  const target = wallToWorld(project, [b.wallOffsetM, focus, -0.5]);
  const heightA = wallToWorld(project, [b.wallOffsetM + 0.8, b.outletHeightM, 1.2]);
  const heightB = wallToWorld(project, [b.wallOffsetM + 0.8, top, 1.2]);
  const eaveA = wallToWorld(project, [frame.spanM / 2 + 0.35, b.wallHeightM + 0.1, 0]);
  const eaveB = wallToWorld(project, [frame.spanM / 2 + 0.35, b.wallHeightM + 0.1, b.eaveM]);
  const midpoint = (a: Vec3, other: Vec3): Vec3 => a.map((v, i) => (v + other[i]) / 2) as Vec3;
  const temperatureColor = (index: number) => new THREE.Color('#6a9eae').lerp(new THREE.Color('#e79748'), Math.min(1, Math.max(0, (calculation.parts[index]?.outletC ?? 100) / 320))).getStyle();
  const projected = useMemo(() => new THREE.Vector3(), []);
  // Keep labels in the application's DOM root, avoiding imperative React roots in Canvas.
  // See pmndrs/drei#2867. Only their screen coordinates are updated by the 3D frame.
  useFrame(({ camera: activeCamera, size }) => {
    const selectedPart = route.find(part => part.component.id === selectedId);
    const anchors: { element: HTMLElement | null; point: Vec3; visible: boolean; alignment?: string }[] = [
      { element: props.labels.height.current, point: midpoint(heightA, heightB), visible: dimensions },
      { element: props.labels.eave.current, point: midpoint(eaveA, eaveB), visible: dimensions },
      { element: props.labels.selected.current, point: selectedPart?.points[Math.floor(selectedPart.points.length / 2)] ?? [0, 0, 0], visible: !!selectedPart },
      { element: props.labels.support.current, point: supportPoint ?? [0, 0, 0], visible: !!supportPoint, alignment: roofBrace ? 'translate(-100%, -50%) translateX(-16px)' : undefined },
      { element: props.labels.braceFeet.current, point: roofBrace ? midpoint(roofBrace.legs[0].foot, roofBrace.legs[1].foot) : [0, 0, 0], visible: !!roofBrace, alignment: 'translate(12px, 30px)' },
      { element: props.labels.pivot.current, point: pivot?.start ?? [0, 0, 0], visible: !!pivot, alignment: 'translate(16px, -50%)' },
    ];
    for (const anchor of anchors) {
      if (!anchor.element) continue;
      projected.set(...anchor.point).project(activeCamera);
      const visible = anchor.visible && projected.z >= -1 && projected.z <= 1;
      anchor.element.style.visibility = visible ? 'visible' : 'hidden';
      anchor.element.style.transform = `translate(${(projected.x + 1) * size.width / 2}px, ${(1 - projected.y) * size.height / 2}px) ${anchor.alignment ?? 'translate(-50%, -50%)'}`;
    }
  });
  return <>
    <color attach="background" args={['#eef3f7']} />
    <PerspectiveCamera makeDefault key={`camera-${b.mountingWall}-${view}-${props.resetKey}`} position={camera} fov={42} near={0.05} far={300} />
    <OrbitControls key={`controls-${b.mountingWall}-${view}-${props.resetKey}`} makeDefault target={target} minDistance={2} maxDistance={70} maxPolarAngle={Math.PI / 2 - 0.02} enableDamping />
    <ambientLight intensity={1.8} />
    <hemisphereLight args={['#ffffff', '#b9c9d7', 1.4]} />
    <directionalLight position={[6, 12, 8]} intensity={3} />
    <directionalLight position={[-6, 6, -4]} intensity={1.5} />
    <Grid position={[0, -0.14, 0]} args={[40, 40]} cellSize={0.5} sectionSize={2} cellColor="#d0dce5" sectionColor="#b7c9d5" cellThickness={0.6} sectionThickness={0.8} fadeDistance={35} infiniteGrid />
    <Building project={project} cutaway={cutaway} />
    <Stove project={project} />
    {props.accessories.map(item => <InstallationDetail key={`${item.kind}-${item.point.join('-')}`} item={item} />)}
    {props.topSupport?.requiredPoint && <DirectionRing point={props.topSupport.requiredPoint} direction={[0, 1, 0]}
      radius={terminal ? (terminal.component.diameterMm / 2 + terminal.component.insulationMm) / 1000 + 0.02 : 0.14} color="#c64c3c" width={0.012} />}
    {roofBrace && <TelescopicBrace brace={roofBrace} project={project} />}
    {pivot && <DirectionRing point={pivot.start} direction={[0, 1, 0]} radius={(pivot.component.diameterMm / 2 + pivot.component.insulationMm) / 1000 + 0.045} color="#e5862f" width={0.018} />}
    {project.penetration && wallModule && <DirectionRing
      point={wallToWorld(project, [b.wallOffsetM + project.penetration.offsetM, project.penetration.heightM, 0.015])}
      direction={wallDirectionToWorld(project, [0, 0, 1])}
      radius={(project.installation?.openingMm || (wallModule.diameterMm + 2 * wallModule.insulationMm + 26)) / 2000} color="#db8e48" />}
    {route.map((part, i) => <Pipe key={part.component.id} part={part} color={thermal ? temperatureColor(i) : '#c6d3de'} selected={selectedId === part.component.id} onSelect={() => onSelect(part.component.id)} vilpra={vilpra} straightJoints={props.straightJoints.get(part.component.id)} />)}
    {vilpra && route.slice(0, -1).map((part, i) => {
      const next = route[i + 1];
      const { diameterMm, insulationMm, id } = part.component;
      if (!isCatalogPart(part) || !isCatalogPart(next) || diameterMm !== next.component.diameterMm) return null;
      return <LockingBand key={id} point={part.end} direction={part.direction} radius={(diameterMm / 2 + insulationMm) / 1000} color="#9daebd" />;
    })}
    {props.cowl && terminal && <RainCowl cowl={props.cowl} part={terminal} onSelect={() => onSelect(terminal.component.id)} />}
    {ghostRoute.filter(p => p.component.id === project.adjustableId).map(part => <Pipe key={`ghost-${part.component.id}`} part={part} color="#ef8c37" selected={false} onSelect={() => {}} ghost />)}
    {dimensions && <>
      <Dimension a={heightA} b={heightB} />
      <Dimension a={eaveA} b={eaveB} />
    </>}
    <GizmoHelper alignment="bottom-right" margin={[55, 58]}><GizmoViewport axisColors={['#dd7758', '#6d9d84', '#7398bc']} labelColor="#344b60" hideNegativeAxes /></GizmoHelper>
  </>;
}

export default function Scene(props: Props) {
  const labels: LabelRefs = { height: useRef(null), eave: useRef(null), selected: useRef(null), support: useRef(null), braceFeet: useRef(null), pivot: useRef(null) };
  const route = useMemo(() => buildRoute(props.project), [props.project]);
  const selected = route.find(part => part.component.id === props.selectedId)?.component;
  const pivot = route.find(part => part.component.id === props.pivotId);
  const drag = useRef<{ pointerId: number; startX: number; initialAngle: number; angle: number } | null>(null);
  const cancelDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    props.onPivotCancel();
  };
  const roofBrace = props.topSupport?.roofBrace;
  const supportPoint = roofBrace?.collar ?? props.topSupport?.requiredPoint ?? props.topSupport?.added.at(-1);
  return <SceneBoundary><div className="scene-root"><Canvas frameloop="demand" dpr={[1, 1.75]} gl={{ antialias: true, powerPreference: 'high-performance' }} onPointerMissed={() => props.onSelect('')}>
    <Suspense fallback={null}><World {...props} labels={labels} route={route} pivot={pivot} /></Suspense>
  </Canvas>
    <div ref={labels.height} className="dimension-label scene-overlay">H = {props.calculation.heightM.toFixed(2).replace('.', ',')} m</div>
    <div ref={labels.eave} className="dimension-label scene-overlay">Räästas {Math.round(props.project.building.eaveM * 1000)} mm</div>
    <div ref={labels.selected} className="scene-tag scene-overlay">{selected?.label}<span>{selected ? `Ø ${selected.diameterMm} mm` : ''}</span></div>
    <div ref={labels.support} className={`scene-tag scene-overlay support-tag${props.topSupport?.requiredPoint && !roofBrace ? ' support-missing' : ''}`}>
      {roofBrace ? 'Vilpra teleskooptugi' : props.topSupport?.requiredPoint ? 'Vajalik ülemine tugi' : 'Kavandatud lisakinnitus'}<span>{supportPoint ? `${(roofBrace?.collar[1] ?? props.topSupport?.requiredHeightM ?? supportPoint[1]).toFixed(2).replace('.', ',')} m põrandast` : ''}</span>
    </div>
    {roofBrace && <div ref={labels.braceFeet} className="scene-tag scene-overlay support-tag">Katuse kinnituskohad<span>Aluspind kinnitada kohapeal</span></div>}
    {pivot && <button key={pivot.component.id} ref={labels.pivot} className="scene-overlay scene-pivot-handle" type="button"
      aria-label="Korstna pööramise käepide" title="Lohista küljele või kasuta nooleklahve"
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        const angle = pivot.component.rollDeg;
        drag.current = { pointerId: event.pointerId, startX: event.clientX, initialAngle: angle, angle };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        const angle = active.initialAngle + Math.round((event.clientX - active.startX) * 0.8);
        if (angle === active.angle) return;
        active.angle = angle;
        props.onPivotPreview(pivot.component.id, angle);
      }}
      onPointerUp={event => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        drag.current = null;
        const angle = active.initialAngle + Math.round((event.clientX - active.startX) * 0.8);
        props.onPivotCommit(pivot.component.id, angle);
      }}
      onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
      onKeyDown={event => {
        if (event.key === 'Escape' && drag.current) {
          const { pointerId } = drag.current;
          cancelDrag();
          if (event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId);
          event.stopPropagation();
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return;
        event.preventDefault();
        const step = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 15 : 5);
        props.onPivotCommit(pivot.component.id, event.key === 'Home' ? 0 : pivot.component.rollDeg + step);
      }}><RotateCw size={17} aria-hidden="true" /></button>}
  </div></SceneBoundary>;
}
