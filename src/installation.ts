import { DEFAULT_INSTALLATION, generatedPart, KIND_LABELS, roofHeightAt, roofSurfaceClearancesM, wallFrame, wallToWorld, worldToWall, type Project, type RoutePart, type Vec3 } from './model';
import { checkOutletHeight } from './outletHeight';
import { matchesDw50, outsideDiameterMm as outerDiameter, planMounting } from './supports';
import { dw50Code, dw50Cowl, dw50FittingDimensions, dw50MountCode, suggestDw50Straights, VILPRA } from './vilpra';

export const INSTALLATION_SOURCES = {
  law: 'https://www.riigiteataja.ee/akt/TuOS#para8',
  standard: 'https://www.evs.ee/et/evs-812-3-2018',
  example: 'https://www.schiedel.com/downloads/et-EE/Paigaldusjuhendid/schiedel-paigaldusjuhend-ics.pdf#page=6',
};

export interface Accessory {
  kind: 'support' | 'base' | 'collector';
  wallPoint: Vec3;
  point: Vec3;
  diameterMm: number;
  radiusM: number;
  dw50Compatible?: boolean;
  dw50Shape?: boolean;
  added?: boolean;
  stemM?: number;
}

export interface Check { state: 'issue' | 'pending' | 'checked'; text: string; }
export interface MaterialRow { name: string; detail: string; quantity: number; code?: string; note?: string; }

const outerRadius = (part: RoutePart) => outerDiameter(part) / 2000;
const format = (n: number) => n.toLocaleString('et-EE', { maximumFractionDigits: 2 });

export function planInstallation(project: Project, route: RoutePart[], roofGaps = roofSurfaceClearancesM(project, route)) {
  const b = project.building;
  const settings = project.installation ?? DEFAULT_INSTALLATION;
  const vilpra = settings.productSystem === 'vilpra-dw50';
  const frame = wallFrame(b);
  const local = route.map(part => ({ part, points: part.points.map(point => worldToWall(project, point)) }));
  const accessories: Accessory[] = [];
  const straightJoints = new Map<string, number[]>();
  const metreModuleLengths = new Map<string, number>();
  const checks: Check[] = [];
  const report = (state: Check['state'], text: string) => checks.push({ state, text });

  const tee = local.find(({ part, points }) => part.component.kind === 'tee' && points.every(point => point[2] > 0) && part.direction[1] > 0.999);
  const vertical = local.filter(({ part, points }) => part.component.kind === 'straight' && part.direction[1] > 0.999 && points[0][2] > outerRadius(part));
  const mounting = planMounting(project, route);
  const { dw50: dw50Supports, spacingLimitM: supportLimit, unsupportedLimitM: unsupportedLimit, top: topSupport } = mounting;
  const roofBrace = topSupport?.roofBrace;
  if (mounting.baseMissesWall) report('issue', 'Kandekonsooli kavand ei mahu valitud seinale. Vajalik on eraldi kandurilahendus.');
  for (const { kind, point, wallPoint, part, added } of mounting.mounts) {
    const compatible = vilpra && matchesDw50(part);
    accessories.push({ kind, point, wallPoint, diameterMm: outerDiameter(part), radiusM: outerRadius(part), dw50Compatible: compatible, dw50Shape: compatible, added });
  }
  if (settings.collector && route.length) {
    if (tee) {
      const [x, teeTop, z] = tee.points.at(-1)!;
      const height = tee.part.teeBase ? tee.part.teeBase[1] - VILPRA.collectorM : tee.points[0][1] - 0.24;
      accessories.push({ kind: 'collector', point: wallToWorld(project, [x, height, z]), wallPoint: wallToWorld(project, [x, height, 0]),
        diameterMm: tee.part.component.diameterMm, radiusM: outerRadius(tee.part), stemM: tee.part.teeBase ? VILPRA.collectorM : teeTop - height,
        dw50Compatible: vilpra && matchesDw50(tee.part), dw50Shape: !!tee.part.teeBase });
      if (height < 0.13) report('issue', 'Kondensaadikogujale jääb põranda kohal vähe ruumi. Kontrolli puhastus- ja äravooluruumi.');
    } else report('pending', 'Kondensaadikoguja paigutamiseks lisa üles suunatud väliskolmik.');
  }

  const crossing = local.filter(({ points }) => points.some((point, index) => {
    const previous = points[index - 1];
    if (!previous || Math.abs(previous[2] - point[2]) < 1e-8) return false;
    if (Math.min(previous[2], point[2]) >= -1e-8 || Math.max(previous[2], point[2]) <= -b.wallThicknessM + 1e-8) return false;
    const ratio = Math.max(0, Math.min(1, (-b.wallThicknessM / 2 - previous[2]) / (point[2] - previous[2])));
    const x = previous[0] + (point[0] - previous[0]) * ratio;
    const y = previous[1] + (point[1] - previous[1]) * ratio;
    const z = wallToWorld(project, [x, 0, 0])[2];
    return Math.abs(x) < frame.spanM / 2 && y > 0 && y < roofHeightAt(project, z);
  }));
  const reachesWall = crossing.some(({ points }) => points.some(point => point[2] >= -1e-6));
  const fireGapMm = settings.vilpraClearance === 'g50' ? 50 : settings.vilpraClearance === 'g100' ? 100 : 0;
  const dw50Crossing = vilpra && reachesWall && crossing.every(({ part }) => matchesDw50(part));
  const dw50WallGap = dw50Crossing && settings.wallMaterial === 'combustible' ? fireGapMm : 0;
  const clearanceLimit = Math.max(settings.penetrationClearanceMm, dw50WallGap);
  if (route.length && !reachesWall) report('issue', 'Torutee ei läbi valitud välisseina. Kontrolli läbiviigu asendit ja kõrgust.');
  if (vilpra && route.length) {
    report('pending', 'Vilpra DW50 juhend v. 2016-10. Kinnita tarnitava toote toimivusdeklaratsioon ning selle konkreetse seinaläbiviigu konstruktsioon, ventilatsioon ja materjalid.');
    if (project.appliance.gasTemperatureC > VILPRA.temperatureClassC) report('issue', 'Seadme sisestatud suitsugaaside temperatuur ületab DW50 valitud puukütteprofiilide temperatuuriklassi T600.');
    if (!fireGapMm && settings.wallMaterial === 'combustible') report('pending', 'Vali toote märgistuse ja paigaldusviisi järgi DW50 G50 või G100.');
    if (settings.vilpraClearance === 'g100') report('pending', 'G100 puhul võrdleb mudel vahekaugust. Küsi tootjalt valitud tootekoodide klassi ning T600 isoleeritud seinaläbiviigu kehtivat lahendust. Vana juhendi G100 tähistus erineb tabelis ja läbiviigu jaotises.');
    if (dw50Crossing && settings.wallMaterial === 'combustible' && settings.vilpraClearance === 'g50' && b.wallThicknessM > 0.2) {
      report('issue', 'Vilpra DW50 G50 juhendis kirjeldatud ventileeritava läbiviigu korral on põleva konstruktsiooni paksuse piir 200 mm. Mudeli sein on paksem.');
    }
    if (vilpra && reachesWall && !dw50Crossing) report('pending', 'Läbiviigu mõõt või isolatsioon ei vasta rakenduses olevale DW50 tootevalikule. Tootja ava piirväärtust ei rakendatud.');
    const crossingStraight = crossing.find(({ part, points }) => part.component.kind === 'straight' && matchesDw50(part) && points.at(-1)![2] > points[0][2]);
    if (crossingStraight) {
      const [x0, y0, z0] = crossingStraight.points[0];
      const [x1, y1, z1] = crossingStraight.points.at(-1)!;
      const riseDeg = Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0)) * 180 / Math.PI;
      if (riseDeg < VILPRA.connectingRiseDeg - 1e-6) report('issue', `Seina läbiva DW50 ühenduslõigu tõusunurk on ${format(riseDeg)}°. Vilpra juhend nõuab vähemalt 5° tõusu. Sobita ühendustoru ja kolmiku geomeetria.`);
    }
    if (settings.wallMaterial === 'combustible' && fireGapMm && dw50Supports) {
      const gaps = vertical.filter(({ points }) => {
        const [x, y] = points[0];
        const top = roofHeightAt(project, wallToWorld(project, [x, 0, 0])[2]);
        return Math.abs(x) < frame.spanM / 2 && y < top && points.at(-1)![1] > 0;
      }).map(({ part, points }) => (points[0][2] - outerRadius(part)) * 1000);
      if (gaps.length && Math.min(...gaps) < fireGapMm - 1e-6) report('issue', `DW50 väliskesta ja põleva seina väikseim mudeldatud vahe on ${format(Math.min(...gaps))} mm. Valitud G-klass nõuab vähemalt ${fireGapMm} mm ventileeritud vahet.`);
    }
  }
  if (reachesWall) {
    if (project.penetration && project.penetration.heightM < b.outletHeightM) report('issue', 'Läbiviik on ahju väljundist madalamal, mistõttu ühenduslõõr laskub. Kontrolli kütteseadme ja korstnasüsteemi voolutee nõudeid.');
    if (crossing.some(({ part }) => part.component.insulationMm === 0)) report('issue', 'Soojustamata toru paikneb seina läbiviigus. Kontrolli valitud isoleeritud läbiviigulahendust tootja juhendist.');
    if (local.slice(0, -1).some(({ points }) => {
      const [x, y, z] = points.at(-1)!;
      return z <= 1e-6 && z >= -b.wallThicknessM - 1e-6 && Math.abs(x) <= frame.spanM / 2 && y >= 0 &&
        y <= roofHeightAt(project, wallToWorld(project, [x, 0, 0])[2]);
    })) report('issue', 'Toruliide paikneb seina paksuse sees või seina pinnal. Kontrolli tootja lubatud liiteasukohti.');
    if (!vilpra && !settings.instructions.trim()) report('pending', 'Sisesta tootesüsteem ja kasutatud paigaldusjuhendi viide.');
    if (settings.wallMaterial === 'unknown') report('pending', 'Määra seina materjal ja kontrolli ka konstruktsiooni varjatud kihte.');
    if (settings.wallMaterial === 'combustible' && !settings.connectorClearanceMm) report('pending', 'Sisesta suitsutoru nõutav kaugus põlevast seinast.');
    if (settings.wallMaterial === 'combustible' && settings.connectorClearanceMm) {
      const gaps = local.filter(({ part }) => part.component.exposure === 'inside' && part.component.insulationMm === 0)
        .flatMap(({ part, points }) => points.map(point => (-b.wallThicknessM - point[2] - outerRadius(part)) * 1000));
      if (gaps.length > 0 && Math.min(...gaps) < settings.connectorClearanceMm) report('issue', `Sisemise suitsutoru väikseim vahe valitud seinani on ${format(Math.min(...gaps))} mm. Sisestatud nõue on ${format(settings.connectorClearanceMm)} mm.`);
    }
    if (!settings.openingMm || !clearanceLimit) report('pending', 'Kontrolli läbiviigu ava, materjale ja ohutuskuja valitud süsteemi juhendist. Sisesta ava mõõt ja nõutav kuja võrdluseks.');
    else {
      const diameter = Math.max(...crossing.map(({ part }) => outerDiameter(part)));
      const clearance = (settings.openingMm - diameter) / 2;
      report(clearance < clearanceLimit ? 'issue' : 'checked', `Tsentreeritud ava arvutuslik külgvahe on ${format(clearance)} mm. ${dw50WallGap ? 'DW50 juhendi ja sisestatud piiri järgi' : 'Sisestatud nõude järgi'} on võrdluspiir ${format(clearanceLimit)} mm.`);
      const center = project.penetration ? [b.wallOffsetM + project.penetration.offsetM, project.penetration.heightM] : undefined;
      if (center) {
        const half = settings.openingMm / 2000;
        const roofAtEdge = Math.min(...[-half, half].map(delta => roofHeightAt(project, wallToWorld(project, [center[0] + delta, 0, 0])[2])));
        if (Math.abs(center[0]) + half > frame.spanM / 2 || center[1] - half < 0 || center[1] + half > roofAtEdge) report('issue', 'Sisestatud ava ulatub seinast välja. Muuda ava või läbiviigu asukohta.');
      }
    }
  }
  if (mounting.needsBase) report('pending', 'Kandekonsooli ja seinakinnituste lahendus vajab määramist.');
  if (mounting.freeM !== undefined) {
    if (!supportLimit || !unsupportedLimit) report('pending', 'Kontrolli tootja juhendist lubatud kinnituste vahet ja toestamata kõrgust.');
    const { maxSpacingM: maxGap, freeM: freeLength } = mounting;
    const source = dw50Supports ? 'DW50 juhendi (A/B) ja sisestatud piiri järgi' : 'Sisestatud piiri järgi';
    if (supportLimit > 0 && (dw50Supports || maxGap > supportLimit + 1e-6)) report(maxGap > supportLimit + 1e-6 ? 'issue' : 'checked', `Kinnituste vahe ${dw50Supports ? 'mööda toruteed' : 'kõrguses'} on kuni ${format(maxGap)} m. ${source} on piir ${format(supportLimit)} m.`);
    if (unsupportedLimit > 0 && (dw50Supports || freeLength > unsupportedLimit + 1e-6)) report(freeLength > unsupportedLimit + 1e-6 ? 'issue' : 'checked', `Ülemise kinnituse kohale jääb ${format(freeLength)} m${dw50Supports ? ' korstnapikkust' : ''}. ${source} on piir ${format(unsupportedLimit)} m.`);
  }
  if (roofBrace) {
    report('pending', `Vilpra teleskooptoe klamber on kavandis ${format(roofBrace.collar[1])} m põrandast. Selle kohal jääb ${format(roofBrace.freeM)} m korstnapikkust. Kinnita katuse kandekonstruktsioon, tuulekoormus ja ankrud.`);
  } else if (topSupport?.requiredHeightM !== undefined) {
    report('issue', `Ülemise toe madalaim asukoht on ${format(topSupport.requiredHeightM)} m põrandast. ${topSupport.aboveWall ? 'See jääb mudelis seina ülaservast kõrgemale.' : 'Sobivat seinakinnituse kohta ei leitud.'} Vilpra teleskooptoele ei leitud mudelis sobivat asetust.`);
  }
  if (topSupport?.added.length) report('pending', `Kavandatud lisakinnitused kõrgusel ${topSupport.added.map(point => format(point[1])).join(' ja ')} m põrandast. Kinnita kronsteinide ulatus ja ankrute aluspind.`);
  const terminal = route.at(-1);
  const canFitCowl = vilpra && terminal?.component.kind === 'terminal'
    ? dw50Cowl(terminal.component.diameterMm, terminal.component.insulationMm)
    : undefined;
  const cowl = settings.vilpraCowl ? canFitCowl : undefined;
  if (terminal?.component.kind === 'terminal') {
    const roof = checkOutletHeight(project, terminal);
    report('checked', `Suudme kõrguste vahe lähima katusepinnaga on ${format(roof.heightAboveRoofM)} m ja harjaga ${format(roof.ridgeDifferenceM)} m. Kaugus harja teljest plaanis on ${format(roof.ridgeDistanceM)} m.`);
    if (roof.requiredHeightAboveRoofM) report(roof.meetsRequirement ? 'checked' : 'issue', `Mudeli suudme kõrgus põrandast on ${format(terminal.end[1])} m. Katuse suhtes arvutatud miinimum on ${format(roof.minimumOutletHeightM)} m põrandast.`);
    if (roof.coverUnknown) report('pending', 'Katusekate on määramata. Kõrguse otsing kasutab esialgu põleva katte kõrguspiiri.');
    if (vilpra && settings.roofCover === 'combustible') report('pending', 'Põleva katusekatte korral kontrolli ka sädemepüüdja sobivust.');
    if (vilpra && roof.beyondRoof) report('pending', 'Väliskorstna suudmekõrguse võrdlus kasutab mudeli lähimat katuse serva. Kinnita objekti võrdluspind ja kõrgemad takistused.');
  } else if (terminal) report('pending', 'Torutee lõpus puudub ülaotsik. Lisa see torustiku seadetes.');
  if (roofGaps.length) {
    const minGap = Math.min(...roofGaps);
    const clearanceText = (gap: number) => `${format(Math.max(0, gap) * 1000)} mm`;
    const requiredGap = settings.roofClearanceMm ?? 0;
    report(requiredGap && minGap * 1000 < requiredGap - 1e-6 ? 'issue' : 'checked', `Korstna välispinna väikseim mudeldatud vahe katuse või räästani on ${clearanceText(minGap)}${requiredGap ? `. Sisestatud vähim vahe on ${format(requiredGap)} mm` : ''}.`);
    if (!settings.roofMaterial || settings.roofMaterial === 'unknown') {
      report('pending', 'Määra katuse ja räästa materjal, sealhulgas räästakast ja varjatud põlevad kihid.');
    } else if (settings.roofMaterial === 'combustible') {
      const dw50Gaps = roofGaps.filter((_, i) => vilpra && matchesDw50(route[i]) && route[i].component.kind !== 'adapter');
      if (fireGapMm && dw50Gaps.length) {
        const clearance = Math.min(...dw50Gaps);
        report(clearance * 1000 < fireGapMm - 1e-6 ? 'issue' : 'checked', `Põlev katus või räästas: DW50 lähim mudeldatud vahe on ${clearanceText(clearance)}. Valitud G${fireGapMm} profiili vaba õhuvahe võrdluspiir on ${fireGapMm} mm.`);
      }
      if (!requiredGap && (!fireGapMm || !dw50Gaps.length || minGap < Math.min(...dw50Gaps) - 1e-6)) {
        report('pending', 'Kinnita räästa juures kõige lähemal oleva detaili ohutusvahe ja sisesta see võrdluseks.');
      }
    }
  }
  if (route.length) report('pending', 'Kontrolli suudmekõrguse nõude rakendumist, kandepinna ja ankrute sobivust ning puhastusligipääsu.');

  const rows = new Map<string, MaterialRow>();
  const count = (name: string, detail: string, code?: string, note?: string) => {
    const key = JSON.stringify([name, detail, code, note]);
    const previous = rows.get(key);
    rows.set(key, { name, detail, code, note, quantity: (previous?.quantity ?? 0) + 1 });
  };
  route.forEach((part, index) => {
    const { component: c, lengthM } = part;
    const turning = c.kind === 'tee' || c.kind === 'elbow';
    const size = c.kind === 'adapter' ? `${route[index - 1]?.component.diameterMm ?? project.appliance.outletMm} → ${c.diameterMm}` : `${c.diameterMm}`;
    const details = [`sise-Ø ${size} mm`];
    if (turning) details.push(`${format(Math.abs(c.bendDeg))}°`, `teljeraadius ${format(c.radiusM * 1000)} mm`);
    else if (lengthM > 0) details.push(`${Math.round(lengthM * 1000)} mm`);
    if (c.insulationMm > 0) details.push(`isolatsioon ${c.insulationMm} mm`);
    const detail = details.join(' · ');
    if (generatedPart(c.id) && c.exposure === 'inside' && c.insulationMm === 0) {
      const name = c.kind === 'elbow' ? 'Sisemise suitsutoru põlv' : c.kind === 'straight' ? c.label : KIND_LABELS[c.kind];
      return count(name, detail, undefined, vilpra ? 'Kavandatud ühendusdetail. Vali toode mõõtude järgi.' : undefined);
    }
    if (!vilpra) return count(KIND_LABELS[c.kind], detail);
    if (!matchesDw50(part) || c.kind === 'adapter') return count(KIND_LABELS[c.kind], detail, undefined, 'Vali sobiv detail eraldi');
    if (c.kind === 'straight' && lengthM > 0) {
      const targetMm = Math.round(lengthM * 1000);
      const inWall = crossing.some(item => item.part === part);
      const fit = suggestDw50Straights(targetMm, inWall);
      if (!fit) return count(KIND_LABELS[c.kind], detail, undefined, 'Üheosalise läbiviigu sobiv pikkus vajab erilahendust');
      const difference = fit.totalMm - targetMm;
      if (lengthM === 1 && fit.pieces.length === 1 && fit.pieces[0].nominalMm === 1000 &&
        c.exposure === 'outside' && !inWall && !generatedPart(c.id) && local[index].points.every(point => point[2] >= 0)) {
        metreModuleLengths.set(c.id, fit.totalMm / 1000);
      }
      if (Math.abs(fit.totalMm - lengthM * 1000) < 1e-6) {
        let seamM = 0;
        straightJoints.set(c.id, fit.pieces.slice(0, -1).map(piece => seamM += piece.installedMm / 1000));
      }
      const note = difference === 0 ? undefined : `Kandidaat lõigule „${c.label}”. Kavand ${targetMm} mm, moodulid kokku ${fit.totalMm} mm. Kohanda joonist.`;
      for (const piece of fit.pieces) count('Vilpra DW50 sirge moodul', `Ø ${c.diameterMm}/${outerDiameter(part)} · müügis ${piece.nominalMm} mm · paigalduses ${piece.installedMm} mm`, dw50Code('1001', c.diameterMm, piece.codeLength), note);
      return;
    }
    const angle = Math.abs(c.bendDeg);
    if (c.kind === 'elbow' && [30, 45, 85].includes(angle)) return count('Vilpra DW50 põlv', `Ø ${c.diameterMm}/${outerDiameter(part)} · ${angle}°${dw50FittingDimensions('elbow', c.diameterMm, angle)}`, dw50Code('2002', c.diameterMm, String(angle).padStart(3, '0')));
    if (c.kind === 'tee' && [45, 85, 90].includes(angle)) {
      const offeredAngle = angle === 90 ? 85 : angle;
      return count('Vilpra DW50 kolmik', `Ø ${c.diameterMm}/${outerDiameter(part)} · ${offeredAngle}°${dw50FittingDimensions('tee', c.diameterMm, offeredAngle)}`, dw50Code('2001', c.diameterMm, String(offeredAngle).padStart(3, '0')),
        angle === 90 ? 'Kandidaat: mudeli 90° liite jaoks tuleb torutee kohandada 85° kolmikule' : undefined);
    }
    if (c.kind === 'terminal') return count('Vilpra DW50 ülaotsik', `Ø ${c.diameterMm}/${outerDiameter(part)} · paigalduses ${VILPRA.terminalM * 1000} mm`, dw50Code('3001', c.diameterMm));
    count(KIND_LABELS[c.kind], detail, undefined, 'Kataloogis puudub sellele kujule vaste');
  });
  if (reachesWall) count('Seinaläbiviigu komplekt', `Sein ${Math.round(b.wallThicknessM * 1000)} mm · tootepõhine valik`);
  if (cowl && terminal) count('Vilpra vihmamüts', `DN ${terminal.component.diameterMm} · Ø ${cowl.widthMm} mm · L ${cowl.heightMm} mm`, cowl.code, 'Kinnita sobivus ülaotsiku ja kütteseadmega.');
  for (const item of accessories) {
    const name = { base: 'Kandekonsool', support: 'Seinakinnitus', collector: 'Kondensaadikoguja / äravooluga kork' }[item.kind];
    const distance = Math.hypot(item.point[0] - item.wallPoint[0], item.point[2] - item.wallPoint[2]);
    if (item.dw50Compatible) {
      const outerMm = Math.round(item.radiusM * 2000);
      const gapMm = Math.round((distance - item.radiusM) * 1000);
      if (item.kind === 'collector') {
        count('Vilpra DW50 külgäravooluga kondensaadikoguja', `Ø ${item.diameterMm}/${outerMm} · paigalduses ${VILPRA.collectorM * 1000} mm`, dw50Code('3005', item.diameterMm));
        continue;
      }
      const note = item.kind === 'base' ? 'Kanduri ulatus, kandeplaat ja ankrud tuleb kinnitada' : gapMm !== 100 ? 'L-100 on kandidaat. Vahekaugus erineb 100 mm-st; kinnita sobiv kinnitus või pikendus.' : undefined;
      count(`Vilpra DW50 ${name.toLowerCase()}`, `välis-Ø ${outerMm} mm · kavandatud vahe seinast väliskestani ${gapMm} mm`, dw50MountCode(item.kind === 'base' ? '4030' : '4023', outerMm), note);
      continue;
    }
    count(name, item.kind === 'collector' ? `sise-Ø ${item.diameterMm} mm · sobivus kolmikuga` : `välis-Ø ${item.diameterMm} mm · seinast teljeni ${Math.round(distance * 1000)} mm`);
  }
  if (roofBrace) {
    const { product, legs } = roofBrace;
    count('Vilpra teleskooptugi', `Välis-Ø ${product.outerMm} mm · 1 klamber ja 2 tugivarrast · kavandatud vardapikkused ${legs.map(leg => format(leg.lengthM)).join(' ja ')} m`, product.code, 'Kandidaat. Katuse kandekonstruktsioon ja ankrud kinnitada kohapeal.');
  }
  return { accessories, checks, rows: [...rows.values()], straightJoints, metreModuleLengths, cowl, canFitCowl: !!canFitCowl, topSupport };
}

export function applyModuleLengths(project: Project, lengths: ReadonlyMap<string, number>): Project {
  return {
    ...project,
    components: project.components.map(part => {
      const lengthM = lengths.get(part.id);
      return lengthM === undefined ? part : { ...part, lengthM };
    }),
  };
}

export function materialCsv(rows: MaterialRow[]) {
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  return '\uFEFF' + [['Komponent', 'Mõõt / kirjeldus', 'Kogus', 'Tootekood', 'Märkus'], ...rows.map(row => [row.name, row.detail, row.quantity, row.code ?? '', row.note ?? ''])]
    .map(row => row.map(cell).join(';')).join('\r\n');
}
