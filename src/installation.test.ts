import { describe, expect, it } from 'vitest';
import { applyModuleLengths, materialCsv, planInstallation } from './installation';
import { buildRoute, chimneyPivots, createProject, DEFAULT_INSTALLATION, geometryIssues, linkedRoute, newComponent, parseProject, proposePenetration, roofSurfaceClearancesM, withElbowRoll, worldToWall, type RoutePart, type Vec3 } from './model';
import { calculate, findDw50Height, findHeight } from './physics';
import { suggestDw50Straights } from './vilpra';

describe('linked wall penetration', () => {
  it('moves the crossing on the gable without moving the stove or breaking pipe joins', () => {
    const project = createProject();
    project.building.mountingWall = 'gable-left';
    const original = buildRoute(project);
    project.penetration = { ...proposePenetration(project)!, heightM: 1.65, offsetM: 0.45 };
    const route = buildRoute(project);
    expect(route[0].start).toEqual(original[0].start);
    const crossing = route.find(part => part.component.id === 'linked:wall')!;
    const [x, y, z] = worldToWall(project, crossing.end);
    expect(x).toBeCloseTo(0.45, 9);
    expect(y).toBeCloseTo(1.65, 9);
    expect(z).toBeCloseTo(0.05, 9);
    for (let i = 1; i < route.length; i++) expect(route[i].start).toEqual(route[i - 1].end);
    expect(route.find(part => part.component.id === 'upper')!.direction[1]).toBeCloseTo(1, 9);
    expect(calculate(project).valid).toBe(true);
    expect(calculate(project).parts.some(part => part.id === 'linked:diagonal')).toBe(true);
    expect(findHeight(project).status).toBe('found');
    expect(parseProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
  });

  it('stops computing when the wall and elbows leave insufficient space', () => {
    const project = createProject();
    project.penetration = { ...proposePenetration(project)!, heightM: 2 };
    project.building.stoveDistanceM = 0.3;
    expect(calculate(project).warnings[0]).toContain('ei mahu');
    expect(calculate(project).valid).toBe(false);
  });

  it('raises the crossing with two fixed 90-degree elbows and moves the vertical pipe without shifting the wall module', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    project.building.mountingWall = 'gable-right';
    project.penetration = { ...proposePenetration(project)!, heightM: 1.65, connectorBendDeg: 90, connectorBendPlacement: 'stove' };
    project.components.find(part => part.id === 'tee')!.bendDeg = 85;

    const route = buildRoute(project);
    const findPart = (id: string, parts = route) => parts.find(part => part.component.id === `linked:${id}`)!;
    expect(findPart('bend-a').component.bendDeg).toBe(90);
    expect(findPart('bend-b').component.bendDeg).toBe(-90);
    const upright = findPart('diagonal');
    expect(upright.direction[1]).toBeCloseTo(1, 8);
    expect(upright.lengthM).toBeGreaterThan(0.65);
    const [x, y, z] = worldToWall(project, findPart('wall').end);
    expect(x).toBeCloseTo(0, 8);
    expect(y).toBeCloseTo(1.65, 8);
    expect(z).toBeCloseTo(0.05, 8);
    expect(route.find(part => part.component.id === 'tee')!.direction[1]).toBeCloseTo(1, 8);
    expect(calculate(project).valid).toBe(true);
    expect(calculate(project).parts.filter(part => /^linked:bend/.test(part.id) && part.localPa > 0)).toHaveLength(2);
    expect(planInstallation(project, route).rows).toContainEqual(expect.objectContaining({ name: 'Sisemise suitsutoru põlv', quantity: 2, detail: expect.stringContaining('90°') }));
    expect(parseProject(JSON.parse(JSON.stringify(project)))).toEqual(project);

    const moved = { ...project, penetration: { ...project.penetration, connectorBendPlacement: 'wall' as const } };
    const movedRoute = buildRoute(moved);
    expect(worldToWall(moved, findPart('diagonal', movedRoute).start)[2]).toBeGreaterThan(worldToWall(project, upright.start)[2]);
    findPart('wall', movedRoute).end.forEach((value, i) => expect(value).toBeCloseTo(findPart('wall').end[i], 8));

    const shortRun = { ...project, penetration: { ...project.penetration, connectorBendDeg: 45 as const } };
    expect(linkedRoute(shortRun).error).toContain('ei mahu');
    const aboveWall = { ...project, penetration: { ...project.penetration, heightM: 8 } };
    expect(linkedRoute(aboveWall).error).toContain('ülaservast');
  });

  it('keeps the fixed diagonal angle while joining the chosen crossing height and sideways offset', () => {
    const project = createProject();
    project.penetration = { ...proposePenetration(project)!, heightM: 0.85, offsetM: 0.08, connectorBendDeg: 45 };
    const route = buildRoute(project);
    const bends = route.filter(part => part.component.id.startsWith('linked:bend-'));
    expect(bends.map(part => part.component.bendDeg)).toEqual([45, -45]);
    const [x, y] = worldToWall(project, route.find(part => part.component.id === 'linked:wall')!.end);
    expect(x).toBeCloseTo(0.08, 8);
    expect(y).toBeCloseTo(0.85, 8);
  });
});

describe('installation and inventory', () => {
  it('rotates the connected stack toward the low side of the gable and recalculates the Vilpra height', () => {
    const project = createProject();
    project.building = { ...project.building, mountingWall: 'gable-left', wallOffsetM: 0.35, eaveM: 0.12 };
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    const before = buildRoute(project);
    const [pivot] = chimneyPivots(project, before);
    expect(pivot.component.id).toBe('offset-a');

    const rotated = withElbowRoll(project, pivot.component.id, 60);
    const after = buildRoute(rotated);
    const index = before.indexOf(pivot);
    expect(after.slice(0, index)).toEqual(before.slice(0, index));
    expect(after[index].start).toEqual(pivot.start);
    for (let i = index; i < after.length; i++) {
      expect(after[i].start).toEqual(after[i - 1].end);
      expect(after[i].lengthM).toBeCloseTo(before[i].lengthM, 8);
    }
    expect(after.at(-1)!.direction[1]).toBeCloseTo(1, 8);
    expect(after.at(-1)!.end[1]).toBeCloseTo(before.at(-1)!.end[1], 8);
    expect(after.at(-1)!.end[2]).toBeGreaterThan(before.at(-1)!.end[2] + 0.3);
    expect(geometryIssues(rotated, after)).toEqual([]);
    const oldHeight = findDw50Height(project), newHeight = findDw50Height(rotated);
    expect(oldHeight.status).toBe('found');
    expect(newHeight.status).toBe('found');
    if (oldHeight.status !== 'found' || newHeight.status !== 'found') throw new Error('Vilpra height not found');
    expect(newHeight.dw50!.roof.minimumOutletHeightM).toBeLessThan(oldHeight.dw50!.roof.minimumOutletHeightM);
    expect(newHeight.lengthM).toBeLessThan(oldHeight.lengthM);
    expect(parseProject(JSON.parse(JSON.stringify(rotated)))).toEqual(rotated);

    const inward = withElbowRoll(project, pivot.component.id, 180);
    expect(geometryIssues(inward, buildRoute(inward)).some(issue => issue.message.includes('hoone kontuuri sisse'))).toBe(true);
  });

  it('adds an upper wall bracket when the normal layout leaves more than one metre free', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', layoutSpacingM: 2.5 };
    const start: Vec3 = [0, 0.5, 0.225];
    const joint: Vec3 = [0, 1.55, 0.225];
    const end: Vec3 = [0, 1.71, 0.225];
    const make = (kind: 'straight' | 'terminal', a: Vec3, b: Vec3): RoutePart => ({
      component: newComponent(kind), points: [a, b], start: a, end: b, direction: [0, 1, 0], lengthM: b[1] - a[1],
    });
    const plan = planInstallation(project, [make('straight', start, joint), make('terminal', joint, end)]);
    expect(plan.topSupport?.enough).toBe(true);
    expect(plan.topSupport?.freeM).toBeCloseTo(0.24, 8);
    expect(plan.accessories.find(item => item.added)?.point[1]).toBeCloseTo(1.47, 8);
    expect(plan.rows.some(row => row.code === '9N-4023-0250-100-151-V')).toBe(true);
  });

  it('marks a required support above the wall without adding a wall bracket there', () => {
    const project = createProject();
    project.building.roofPitchDeg = 0;
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    const straight: RoutePart = { component: newComponent('straight'), start: [0, 0.5, 0.225], end: [0, 4.4, 0.225], points: [[0, 0.5, 0.225], [0, 4.4, 0.225]], direction: [0, 1, 0], lengthM: 3.9 };
    const terminal: RoutePart = { component: newComponent('terminal'), start: straight.end, end: [0, 4.56, 0.225], points: [straight.end, [0, 4.56, 0.225]], direction: [0, 1, 0], lengthM: 0.16 };
    const plan = planInstallation(project, [straight, terminal]);
    expect(plan.topSupport?.enough).toBe(false);
    expect(plan.topSupport?.requiredPoint?.[1]).toBeCloseTo(3.56, 8);
    expect(plan.topSupport?.freeM).toBeGreaterThan(1);
    expect(plan.accessories.some(item => item.added || item.point[1] >= 3.2)).toBe(false);
  });

  it('projects both Vilpra brace feet onto the roof and exports one outside-diameter kit', () => {
    const project = createProject();
    project.building.eaveM = 0.3;
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    const route = buildRoute(project);
    const terminal = route.at(-1)!;
    const plan = planInstallation(project, route);
    const brace = plan.topSupport?.roofBrace;
    expect(brace).toBeDefined();
    expect(plan.topSupport?.enough).toBe(false);
    expect(plan.topSupport?.freeM).toBeGreaterThan(1);
    expect(brace!.freeM).toBeCloseTo(terminal.end[1] - brace!.collar[1], 6);
    expect(brace!.freeM).toBeLessThanOrEqual(1);
    expect(brace!.legs[0].foot[0]).toBeLessThan(brace!.legs[1].foot[0]);
    for (const { foot, lengthM } of brace!.legs) {
      expect(foot[2]).toBeLessThan(0);
      expect(foot[2]).toBeGreaterThan(-project.building.depthM);
      expect(lengthM).toBeGreaterThanOrEqual(1.6);
      expect(lengthM).toBeLessThanOrEqual(2.9);
    }
    const row = plan.rows.find(item => item.code === '98-0257-0250-290-04G-V');
    expect(row?.quantity).toBe(1);
    expect(row?.detail).toContain('1 klamber ja 2 tugivarrast');
    expect(materialCsv(plan.rows)).toContain(row!.code);

    project.building.depthM = 0.2;
    const shallow = planInstallation(project, route);
    expect(shallow.topSupport?.requiredPoint).toBeDefined();
    expect(shallow.topSupport?.roofBrace).toBeUndefined();
    expect(shallow.rows.some(item => item.code === row!.code)).toBe(false);
  });

  it('measures at the outer edge even when a pipe misses the roof and applies the selected combustible roof limit', () => {
    const project = createProject();
    const z = project.building.eaveM + 0.125 + 0.04;
    const part: RoutePart = { component: newComponent('straight', 150), start: [0, 0.5, z], end: [0, 5, z], points: [[0, 0.5, z], [0, 5, z]], direction: [0, 1, 0], lengthM: 4.5 };
    project.building.roofPitchDeg = 0;
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', roofMaterial: 'combustible', vilpraClearance: 'g50' };
    expect(roofSurfaceClearancesM(project, [part])[0]).toBeCloseTo(0.04, 8);
    expect(geometryIssues(project, [part])).toEqual([]);
    expect(planInstallation(project, [part]).checks.some(check => check.state === 'issue' && check.text.includes('40 mm') && check.text.includes('50 mm'))).toBe(true);

    part.start[2] += 0.04;
    part.end[2] += 0.04;
    part.points = [part.start, part.end];
    expect(planInstallation(project, [part]).checks.some(check => check.state === 'checked' && check.text.includes('80 mm') && check.text.includes('G50'))).toBe(true);
    project.installation.vilpraClearance = 'g100';
    expect(planInstallation(project, [part]).checks.some(check => check.state === 'issue' && check.text.includes('80 mm') && check.text.includes('G100'))).toBe(true);

    part.start = [project.building.widthM / 2 + project.building.eaveM + 0.165, 0.5, -0.5];
    part.end = [part.start[0], 5, -0.5];
    part.points = [part.start, part.end];
    project.building.roofPitchDeg = 28;
    expect(roofSurfaceClearancesM(project, [part])[0]).toBeCloseTo(0.04, 8);
  });

  it('orders a rain cowl separately from the top cover and requires a terminal', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', vilpraCowl: true };
    const installed = planInstallation(project, buildRoute(project));
    expect(installed.cowl?.code).toBe('9N-3011-0150-000-111-V');
    expect(materialCsv(installed.rows)).toContain('9N-3011-0150-000-111-V');
    expect(materialCsv(installed.rows)).toContain('D1-3001-0150-000-011-V');
    project.components.pop();
    const openPipe = planInstallation(project, buildRoute(project));
    expect(openPipe.cowl).toBeUndefined();
    expect(openPipe.checks.some(check => check.text.includes('puudub ülaotsik'))).toBe(true);
  });

  it('shares the DW50 tee joint planes, grade and upper end between the route and installation plan', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    project.building.mountingWall = 'gable-left';
    project.penetration = { ...proposePenetration(project)!, heightM: 0.72, offsetM: 0.04 };
    project.components.find(part => part.id === 'tee')!.bendDeg = 85;

    const route = buildRoute(project);
    const wall = route.find(part => part.component.id === 'linked:wall')!;
    const [x, y, z] = worldToWall(project, wall.end);
    expect(x).toBeCloseTo(0.04, 8);
    expect(y).toBeCloseTo(0.72, 8);
    expect(z).toBeCloseTo(0.05, 8);
    expect(wall.direction[1]).toBeCloseTo(Math.sin(5 * Math.PI / 180), 8);
    const tee = route.find(part => part.component.id === 'tee')!;
    expect(tee.direction[1]).toBeCloseTo(1, 8);
    expect(tee.spanLengthsM).toEqual([0.207, 0.234]);
    expect(tee.end[1] - tee.teeBase![1]).toBeCloseTo(0.47, 8);
    for (let i = 1; i < route.length; i++) expect(route[i].start).toEqual(route[i - 1].end);

    const plan = planInstallation(project, route);
    expect(plan.accessories.find(item => item.kind === 'collector')?.point[1]).toBeCloseTo(tee.teeBase![1] - 0.1, 8);
    expect(plan.checks.some(check => check.text.includes('vähemalt 5°'))).toBe(false);
    const terminal = route.at(-1)!;
    expect(terminal.lengthM).toBe(0.16);
    expect(calculate(project).terminalHeightM).toBe(terminal.end[1]);
  });

  it('exports actual DW50 codes and distinguishes model sizes from purchasable sizes', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    project.components.find(part => part.id === 'upper')!.lengthM = 1.9;
    const { rows, straightJoints } = planInstallation(project, buildRoute(project));
    expect(straightJoints.get('upper')).toEqual([0.95]);
    expect(straightJoints.has('offset')).toBe(true);
    expect(rows.find(row => row.code === 'D1-1001-0150-100-011-V' && !row.note)).toMatchObject({ quantity: 3, detail: expect.stringContaining('paigalduses 950 mm') });
    expect(rows.find(row => row.code === 'D1-2001-0150-085-011-V')?.note).toContain('90°');
    expect(rows.some(row => row.code === 'D1-1001-0125-050-011-V')).toBe(false);
    expect(materialCsv(rows)).toContain('D1-3005-0150-000-011-V');
  });

  it('suggests a single pipe through the wall and exact combinations elsewhere', () => {
    expect(suggestDw50Straights(400, false)?.pieces.map(piece => piece.installedMm)).toEqual([200, 200]);
    expect(suggestDw50Straights(400, true)?.pieces.map(piece => piece.installedMm)).toEqual([450]);
    expect(suggestDw50Straights(1000, true)).toBeUndefined();
  });

  it('treats a 1000 mm straight as one standard module without extra rings', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50' };
    project.components.find(part => part.id === 'lower')!.lengthM = 1;

    const plan = planInstallation(project, buildRoute(project));
    expect(plan.straightJoints.has('lower')).toBe(false);
    const row = plan.rows.find(item => item.note?.includes('Alumine korstnaosa'));
    expect(row).toMatchObject({ code: 'D1-1001-0150-100-011-V', quantity: 1 });
    expect(row?.note).toContain('Kavand 1000 mm, moodulid kokku 950 mm');

    expect([...plan.metreModuleLengths]).toEqual([['lower', 0.95]]);
    const updated = applyModuleLengths(project, plan.metreModuleLengths);
    const updatedRoute = buildRoute(updated);
    expect(updatedRoute.find(part => part.component.id === 'lower')?.lengthM).toBe(0.95);
    expect(calculate(updated).parts.find(part => part.id === 'lower')?.lengthM).toBe(0.95);
    expect(calculate(project).lengthM - calculate(updated).lengthM).toBeCloseTo(0.05, 8);
    expect(planInstallation(updated, updatedRoute).metreModuleLengths.size).toBe(0);

    updated.components = updated.components.map(part => part.id === 'penetration' ? { ...part, lengthM: 1 } : part);
    expect(planInstallation(updated, buildRoute(updated)).metreModuleLengths.has('penetration')).toBe(false);
  });

  it('uses the selected Vilpra combustible-wall profile and fixed support limits', () => {
    const project = createProject();
    project.components.find(part => part.id === 'connection')!.lengthM = 0.44;
    project.installation = { ...DEFAULT_INSTALLATION, productSystem: 'vilpra-dw50', vilpraClearance: 'g50', openingMm: 330, wallMaterial: 'combustible', penetrationClearanceMm: 20 };
    const checked = planInstallation(project, buildRoute(project)).checks;
    expect(checked.some(check => check.state === 'issue' && check.text.includes('200 mm'))).toBe(true);
    expect(checked.some(check => check.state === 'issue' && check.text.includes('võrdluspiir 50 mm'))).toBe(true);
    expect(checked.some(check => check.state === 'issue' && check.text.includes('vähemalt 5°'))).toBe(true);
    expect(checked.some(check => check.text.includes('piir 2,5 m'))).toBe(true);
    project.installation.vilpraClearance = undefined;
    expect(planInstallation(project, buildRoute(project)).checks.some(check => check.state === 'pending' && check.text.includes('G50 või G100'))).toBe(true);
    expect(parseProject(JSON.parse(JSON.stringify(project))).installation?.productSystem).toBe('vilpra-dw50');
  });
  it('uses the same collector and mounting brackets for the drawing and CSV', () => {
    const project = createProject();
    const plan = planInstallation(project, buildRoute(project));
    expect(plan.accessories.map(item => item.kind)).toEqual(expect.arrayContaining(['collector', 'base', 'support']));
    expect(plan.rows.filter(row => row.name === 'Seinakinnitus').reduce((sum, row) => sum + row.quantity, 0)).toEqual(plan.accessories.filter(item => item.kind === 'support').length);
    expect(materialCsv(plan.rows)).toContain('Kondensaadikoguja');
    project.installation = { ...DEFAULT_INSTALLATION, collector: false, showSupports: false };
    expect(planInstallation(project, buildRoute(project)).accessories).toEqual([]);
  });

  it('reports an undersized opening and excessive unsupported height against entered limits', () => {
    const project = createProject();
    project.installation = { ...DEFAULT_INSTALLATION, openingMm: 280, penetrationClearanceMm: 50, unsupportedLimitM: 0.1 };
    const issues = planInstallation(project, buildRoute(project)).checks.filter(check => check.state === 'issue');
    expect(issues.some(issue => issue.text.includes('15 mm'))).toBe(true);
    expect(issues.some(issue => issue.text.includes('Ülemise kinnituse'))).toBe(true);
  });
});
