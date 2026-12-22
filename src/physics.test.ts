import { describe, it, expect } from 'vitest';
import { buildRoute, createProject, DEFAULT_INSTALLATION, geometryIssues, newComponent, parseProject, wallToWorld, WALL_LABELS, type MountingWall, type Project } from './model';
import { calculate, density, findDw50Height, findHeight, frictionFactor, withHeight } from './physics';
import { planInstallation } from './installation';
import { checkOutletHeight } from './outletHeight';

function idealProject(): Project {
  const p = createProject();
  p.appliance.outletMm = 150;
  p.environment.roughnessMm = 0;
  const turn = { ...newComponent('elbow'), id: 'turn', radiusM: 0.1, bendDeg: 90, lossK: 0, heatLossWmK: 0 };
  p.building.stoveDistanceM = 0.05;
  p.components = [turn, { ...newComponent('straight'), id: 'top', lengthM: 4, lossK: 0, heatLossWmK: 0 }, { ...newComponent('terminal'), id: 'end', lossK: 0, heatLossWmK: 0 }];
  p.adjustableId = 'top';
  return p;
}

describe('physical reference checks', () => {
  it('matches ideal-gas hydrostatic buoyancy for an isothermal column', () => {
    const p = idealProject();
    const r = calculate(p);
    const expected = 9.80665 * 4.1 * (density(p.environment.outsideC) - density(p.appliance.gasTemperatureC));
    expect(r.buoyancyPa).toBeCloseTo(expected, 9);
    expect(r.availablePa).toBeCloseTo(expected - r.frictionPa, 9);
  });
  it('a horizontal run creates no buoyancy and still incurs friction', () => {
    const p = idealProject();
    p.components = [{ ...newComponent('straight'), id: 'horizontal', lengthM: 4, heatLossWmK: 0 }];
    const r = calculate(p);
    expect(r.buoyancyPa).toBe(0);
    expect(r.frictionPa).toBeGreaterThan(0);
    expect(r.heightM).toBe(0);
    expect(r.valid).toBe(false);
  });
  it('matches exponential cooling for a uniform horizontal pipe', () => {
    const p = idealProject();
    p.components = [{ ...newComponent('straight'), id: 'cooling', lengthM: 3, heatLossWmK: 0.5, exposure: 'outside' }];
    const expected = p.environment.outsideC + (p.appliance.gasTemperatureC - p.environment.outsideC) * Math.exp(-0.5 * 3 / (p.appliance.massFlowGs / 1000 * p.environment.heatCapacity));
    expect(calculate(p).outletC).toBeCloseTo(expected, 9);
  });
  it('subtracts room depression once and local losses at the outlet velocity', () => {
    const p = idealProject();
    const baseline = calculate(p);
    p.environment.roomDepressionPa = 5;
    p.components.at(-1)!.lossK = 1;
    const r = calculate(p);
    const rho = density(p.appliance.gasTemperatureC);
    const velocity = (p.appliance.massFlowGs / 1000) / (rho * Math.PI * 0.15 ** 2 / 4);
    expect(baseline.availablePa - r.availablePa).toBeCloseTo(5 + rho * velocity ** 2 / 2, 9);
  });
  it('uses laminar Darcy friction and a continuous transitional range', () => {
    expect(frictionFactor(1000, 0)).toBeCloseTo(0.064, 10);
    expect(frictionFactor(2300.001, 0)).toBeCloseTo(frictionFactor(2300, 0), 6);
    expect(frictionFactor(3999.999, 0)).toBeCloseTo(frictionFactor(4000, 0), 6);
  });
});

describe('height search and geometry', () => {
  it('finds the shortest purchasable DW50 stack and uses those exact pieces in the project', () => {
    const p = idealProject();
    p.building.stoveDistanceM = 0.1;
    p.components[0].radiusM = 0.15;
    p.building.wallHeightM = 1;
    p.building.roofPitchDeg = 0;
    p.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', roofCover: 'standard' };
    p.appliance.targetPa = calculate(withHeight(p, 2.32)).availablePa;
    p.adjustableId = '';

    const solution = findDw50Height(p);
    if (solution.status !== 'found' || !solution.dw50) throw new Error('Expected an exact catalog solution');
    const { project: candidate, pieces } = solution.dw50;
    expect(solution.lengthM).toBe(2.35);
    expect(pieces.map(piece => piece.installedMm).sort()).toEqual([450, 950, 950]);
    expect(p.components[1].lengthM).toBe(4);
    expect(candidate.components[0]).toEqual(p.components[0]);
    expect(candidate.components.at(-1)).toEqual(p.components.at(-1));
    expect(calculate(candidate).availablePa).toBe(solution.availablePa);
    expect(solution.availablePa).toBeGreaterThanOrEqual(p.appliance.targetPa);
    const materials = planInstallation(candidate, buildRoute(candidate)).rows;
    expect(materials.find(row => row.code === 'D1-1001-0150-100-011-V')).toMatchObject({ quantity: 2, note: undefined });
    expect(materials.find(row => row.code === 'D1-1001-0150-050-011-V')).toMatchObject({ quantity: 1, note: undefined });
    expect(parseProject(JSON.parse(JSON.stringify(candidate)))).toEqual(candidate);
  });
  it('reports zero extra straight modules when the outlet already reaches the target without them', () => {
    const p = idealProject();
    p.building.outletHeightM = 3;
    p.building.wallHeightM = 1;
    p.building.roofPitchDeg = 0;
    p.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    p.appliance.targetPa = 0.5;
    const solution = findDw50Height(p);
    if (solution.status !== 'found' || !solution.dw50) throw new Error('Expected an empty DW50 stack');
    expect(solution.dw50.pieces).toEqual([]);
    expect(solution.dw50.project.components.map(part => part.id)).toEqual(['turn', 'end']);
    expect(findDw50Height(solution.dw50.project)).toMatchObject({ status: 'found', lengthM: 0 });
  });
  it('skips catalog stacks that reach 15 Pa but are too low for the roof', () => {
    const p = idealProject();
    p.building.roofPitchDeg = 0;
    p.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', roofCover: 'standard' };
    const shorter = withHeight(p, 3.3);
    expect(calculate(shorter).availablePa).toBeGreaterThan(15);
    expect(checkOutletHeight(shorter, buildRoute(shorter).at(-1)!).meetsRequirement).toBe(false);

    const solution = findDw50Height(p);
    if (solution.status !== 'found' || !solution.dw50) throw new Error('Expected both limits to be met');
    expect(solution.lengthM).toBe(3.35);
    expect(solution.availablePa).toBeGreaterThanOrEqual(15);
    expect(solution.dw50.roof.minimumOutletHeightM).toBeCloseTo(4.24);
    expect(solution.dw50.roofDeterminesHeight).toBe(true);
    const plan = planInstallation(solution.dw50.project, buildRoute(solution.dw50.project));
    expect(plan.checks.some(check => check.state === 'checked' && check.text.includes('Katuse suhtes arvutatud miinimum'))).toBe(true);

    p.installation.outletAboveRoofM = 1.4;
    const stricter = findDw50Height(p);
    expect(stricter.status === 'found' && stricter.lengthM).toBeGreaterThan(solution.lengthM);
  });
  it('uses the ridge-facing side and the steep-roof perpendicular measurement', () => {
    const p = idealProject();
    p.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', roofCover: 'standard' };
    const terminal = buildRoute(p).at(-1)!;
    p.building.roofPitchDeg = 30;
    expect(checkOutletHeight(p, terminal)).toMatchObject({ perpendicular: false, guideDistanceM: 0.8 });
    p.building.roofPitchDeg = 35;
    const roof = checkOutletHeight(p, terminal);
    expect(roof.guideDistanceM).toBe(1);
    expect(roof.requiredHeightAboveRoofM).toBeCloseTo(1 / Math.cos(35 * Math.PI / 180), 8);
    const closerToRidge = checkOutletHeight(p, { ...terminal, end: [0, terminal.end[1], -p.building.depthM / 2] });
    expect(closerToRidge.minimumOutletHeightM).toBeGreaterThan(roof.minimumOutletHeightM);
    p.installation.roofCover = undefined;
    expect(checkOutletHeight(p, terminal)).toMatchObject({ coverUnknown: true, guideDistanceM: 1.5 });
  });
  it('finds the height predicted by a linear isothermal reference', () => {
    const p = idealProject();
    const atOne = calculate(withHeight(p, 1));
    const atTwo = calculate(withHeight(p, 2));
    const slope = atTwo.availablePa - atOne.availablePa;
    const expectedLength = 1 + (p.appliance.targetPa - atOne.availablePa) / slope;
    const solution = findHeight(p);
    expect(solution.status).toBe('found');
    if (solution.status === 'found') {
      expect(solution.lengthM).toBeGreaterThanOrEqual(expectedLength);
      expect(solution.lengthM - expectedLength).toBeLessThan(0.011);
      expect(calculate(withHeight(p, solution.lengthM)).marginPa).toBeGreaterThanOrEqual(0);
    }
  });
  it('reports an unreachable target instead of claiming a solution', () => {
    const p = idealProject();
    p.appliance.gasTemperatureC = p.environment.outsideC;
    expect(findHeight(p).status).toBe('unreachable');
  });
  it('rejects changing a horizontal or non-final straight section', () => {
    const p = createProject();
    p.adjustableId = 'connection';
    expect(findHeight(p).status).toBe('unavailable');
  });
  it('keeps connected 3D bends and supports rolling a bend', () => {
    const p = idealProject();
    p.components[0].rollDeg = 90;
    const route = buildRoute(p);
    expect(route[0].end[0]).toBeCloseTo(-0.1, 10);
    expect(route[0].end[1]).toBeCloseTo(p.building.outletHeightM, 10);
    expect(route[1].start).toEqual(route[0].end);
    expect(route[0].lengthM).toBeCloseTo(Math.PI * 0.1 / 2, 10);
  });
  it('detects roof crossings between the endpoints of a long pipe', () => {
    const p = createProject();
    p.building.eaveM = 1.5;
    expect(geometryIssues(p, buildRoute(p)).length).toBeGreaterThan(0);
  });
  it('the default route passes around the initial eave without intersecting the roof', () => {
    const p = createProject();
    expect(geometryIssues(p, buildRoute(p))).toEqual([]);
    expect(calculate(p).valid).toBe(true);
  });
});

describe('project files', () => {
  it('migrates existing v1 projects to their original front wall placement', () => {
    const legacy = JSON.parse(JSON.stringify(createProject()));
    delete legacy.building.mountingWall;
    delete legacy.building.wallOffsetM;
    const restored = parseProject(legacy);
    expect(restored.building.mountingWall).toBe('eaves-front');
    expect(restored.building.wallOffsetM).toBe(0);
    expect(buildRoute(restored)).toEqual(buildRoute(createProject()));
  });
  it('round-trips gable placement and rejects an invalid wall or position', () => {
    const p = createProject();
    p.building.mountingWall = 'gable-right';
    p.building.wallOffsetM = 1.2;
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(() => parseProject({ ...p, building: { ...p.building, mountingWall: 'attic' } })).toThrow();
    expect(() => parseProject({ ...p, building: { ...p.building, wallOffsetM: 3 } })).toThrow();
  });
  it('round-trips a project and rejects malformed or nonfinite input', () => {
    const p = createProject();
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(() => parseProject({ ...p, schemaVersion: 2 })).toThrow();
    expect(() => parseProject({ ...p, building: { ...p.building, eaveM: Number.NaN } })).toThrow();
    expect(() => parseProject({ ...p, components: [p.components[0], p.components[0]] })).toThrow();
    expect(() => parseProject({ ...p, components: [{ ...p.components[0], kind: '__proto__' }] })).toThrow();
  });
});

describe('mounting wall placement', () => {
  it.each(Object.keys(WALL_LABELS) as MountingWall[])('preserves connection lengths, heights and draught on %s', wall => {
    const original = createProject();
    const moved = structuredClone(original);
    moved.building.mountingWall = wall;
    moved.building.wallOffsetM = 0.7;
    const before = buildRoute(original);
    const after = buildRoute(moved);
    expect(after[0].start).toEqual(wallToWorld(moved, [0.7, moved.building.outletHeightM, -moved.building.stoveDistanceM]));
    after.forEach((part, i) => {
      if (i > 0) expect(part.start).toEqual(after[i - 1].end);
      expect(part.lengthM).toBeCloseTo(before[i].lengthM, 10);
      expect(part.end[1]).toBeCloseTo(before[i].end[1], 10);
    });
    const result = calculate(moved);
    expect(result.valid).toBe(true);
    expect(result.availablePa).toBeCloseTo(calculate(original).availablePa, 9);
    expect(findHeight(moved).status).toBe('found');
  });
  it('places the outlet inside and the chimney beyond the correct gable wall', () => {
    const p = createProject();
    p.building.mountingWall = 'gable-right';
    let route = buildRoute(p);
    expect(route[0].start[0]).toBeCloseTo(p.building.widthM / 2 - p.building.stoveDistanceM, 9);
    expect(route.at(-1)!.end[0]).toBeGreaterThan(p.building.widthM / 2);
    p.building.mountingWall = 'gable-left';
    route = buildRoute(p);
    expect(route[0].start[0]).toBeCloseTo(-p.building.widthM / 2 + p.building.stoveDistanceM, 9);
    expect(route.at(-1)!.end[0]).toBeLessThan(-p.building.widthM / 2);
    expect(calculate(p).warnings).not.toContain('Torutee lõpp on hoone sees. Vii korsten väliskeskkonda.');
  });
  it('uses the sloping gable roof height when moving along the end wall', () => {
    const p = createProject();
    p.building.mountingWall = 'gable-left';
    p.components = [
      { ...newComponent('straight', 125), id: 'out', lengthM: 1 },
      { ...newComponent('elbow', 125), id: 'bend', bendDeg: 90, radiusM: 0.1 },
      { ...newComponent('straight', 125), id: 'vertical', lengthM: 3.1 },
      { ...newComponent('terminal', 125), id: 'end' },
    ];
    expect(geometryIssues(p, buildRoute(p))).toEqual([]);
    p.building.wallOffsetM = 1.2;
    expect(geometryIssues(p, buildRoute(p)).some(issue => issue.id === 'vertical' && issue.message.includes('katuse'))).toBe(true);
  });
});
