import { ROOF_THICKNESS_M, roofHeightAt, type Project, type RoutePart } from './model';

export const OUTLET_HEIGHT_GUIDE = 'https://www.rescue.ee/files/2018-10/ehituslike-tuleohutusn-uete-kokkuv-te.pdf#page=26';

export function checkOutletHeight(project: Project, terminal: RoutePart) {
  const { building: b, installation } = project;
  const [x, outletY, z] = terminal.end;
  const radiusM = (terminal.component.diameterMm / 2 + terminal.component.insulationMm) / 1000;
  const ridgeZ = -b.depthM / 2;
  const nearRidgeZ = ridgeZ + Math.sign(z - ridgeZ) * Math.max(0, Math.abs(z - ridgeZ) - radiusM);
  const referenceZ = Math.max(-b.depthM - b.eaveM, Math.min(b.eaveM, nearRidgeZ));
  const pitchCos = Math.cos(b.roofPitchDeg * Math.PI / 180);
  // Use the higher, ridge-facing side of the flue. Beyond the roof footprint,
  // the closest roof edge provides the reference for this planning model.
  const coverOffsetM = ROOF_THICKNESS_M / (2 * pitchCos);
  const referenceY = roofHeightAt(project, referenceZ) + coverOffsetM;
  const heightAboveRoofM = outletY - referenceY;
  const usesGuide = installation?.productSystem === 'vilpra-dw50';
  const coverUnknown = usesGuide && installation.roofCover === undefined;
  const combustibleCover = installation?.roofCover !== 'standard';
  const perpendicular = b.roofPitchDeg > 30;

  // Päästeamet § 4.5: on steep roofs the depicted clearance is measured
  // normal to the roof plane. Compare the manual input in vertical metres.
  const guideDistanceM = !usesGuide ? 0 : perpendicular ? (combustibleCover ? 1.5 : 1)
    : combustibleCover ? 1.2 : b.roofPitchDeg === 0 ? 1 : 0.8;
  const manualHeightM = installation?.outletAboveRoofM ?? 0;
  const requiredHeightAboveRoofM = Math.max(manualHeightM, perpendicular ? guideDistanceM / pitchCos : guideDistanceM);

  return {
    heightAboveRoofM, requiredHeightAboveRoofM,
    minimumOutletHeightM: referenceY + requiredHeightAboveRoofM,
    meetsRequirement: heightAboveRoofM >= requiredHeightAboveRoofM - 1e-8,
    guideDistanceM, coverUnknown, perpendicular,
    beyondRoof: Math.abs(x) > b.widthM / 2 + b.eaveM || z < -b.depthM - b.eaveM || z > b.eaveM,
    ridgeDifferenceM: outletY - roofHeightAt(project, ridgeZ) - coverOffsetM,
    ridgeDistanceM: Math.hypot(Math.max(0, Math.abs(x) - b.widthM / 2 - b.eaveM), z - ridgeZ),
  };
}
