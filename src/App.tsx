import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { Activity, Box, Check, ChevronDown, Copy, Download, Flame, FolderOpen, HelpCircle, Home, Layers, Maximize, Plus, Redo2, RotateCcw, RotateCw, Ruler, Save, Thermometer, Trash2, Undo2, Wind, X, AlertTriangle, Eye, Crosshair, GitCompareArrows, GripVertical, Info } from 'lucide-react';
import { buildRoute, chimneyPivots, CONNECTOR_BEND_ANGLES, createProject, DEFAULT_INSTALLATION, generatedPart, geometryIssues, KIND_LABELS, linkedRoute, newComponent, parseProject, PRESETS, proposePenetration, roofSurfaceClearancesM, straightPenetrationHeight, uid, WALL_LABELS, wallOffsetLimit, withElbowRoll, type ComponentKind, type InstallationSettings, type MountingWall, type PipeComponent, type Project, type WallPenetration } from './model';
import { applyModuleLengths, INSTALLATION_SOURCES, materialCsv, planInstallation } from './installation';
import { OUTLET_HEIGHT_GUIDE } from './outletHeight';
import { DW50_STRAIGHTS, dw50Code, dw50Fitting, dw50FittingDimensions, isDw50Size, VILPRA } from './vilpra';
import { calculate, findDw50Height, findHeight, heightCurve, withHeight, type Calculation } from './physics';

const Scene = lazy(() => import('./Scene'));
const PROJECT_KEY = 'korstnalabor.project.v1';
const VARIANTS_KEY = 'korstnalabor.variants.v1';
const fmt = (n: number, digits = 1) => n.toLocaleString('et-EE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

type Tab = 'building' | 'appliance' | 'pipes' | 'conditions';
interface Variant { id: string; project: Project; savedAt: string; }
interface History { present: Project; past: Project[]; future: Project[]; }
type Action = { type: 'change'; update: (p: Project) => Project } | { type: 'undo' } | { type: 'redo' };

function reducer(state: History, action: Action): History {
  if (action.type === 'undo') return state.past.length ? { present: state.past.at(-1)!, past: state.past.slice(0, -1), future: [state.present, ...state.future].slice(0, 40) } : state;
  if (action.type === 'redo') return state.future.length ? { present: state.future[0], past: [...state.past, state.present].slice(-40), future: state.future.slice(1) } : state;
  const next = action.update(state.present);
  if (next === state.present) return state;
  return { present: next, past: [...state.past, state.present].slice(-40), future: [] };
}

function initialProject(): Project {
  try {
    const stored = localStorage.getItem(PROJECT_KEY);
    return stored ? parseProject(JSON.parse(stored)) : createProject();
  } catch { return createProject(); }
}

function initialVariants(): Variant[] {
  try {
    const stored = JSON.parse(localStorage.getItem(VARIANTS_KEY) ?? '[]') as Variant[];
    return Array.isArray(stored) ? stored.slice(0, 8).map(v => ({ id: String(v.id), savedAt: String(v.savedAt), project: parseProject(v.project) })) : [];
  } catch { return []; }
}

function Field({ label, value, onChange, min, max, step = 0.1, unit, help }: { label: string; value: number; onChange: (n: number) => boolean | void; min: number; max: number; step?: number; unit?: string; help?: string }) {
  const [draft, setDraft] = useState(String(value));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { setDraft(String(Math.round(value * 10000) / 10000)); setInvalid(false); }, [value]);
  return <label className={`field ${invalid ? 'field-invalid' : ''}`}><span className="field-name">{label}{help && <span title={help} className="help-icon"><HelpCircle size={13} /></span>}</span><span className="input-unit"><input type="number" value={draft} min={min} max={max} step={step} aria-invalid={invalid} onChange={e => {
    setDraft(e.target.value);
    const n = e.target.value === '' ? NaN : Number(e.target.value);
    if (Number.isFinite(n) && n >= min && n <= max) setInvalid(onChange(n) === false);
    else setInvalid(true);
  }} onBlur={() => { if (invalid) { setDraft(String(value)); setInvalid(false); } }} />{unit && <span>{unit}</span>}</span></label>;
}

function Section({ title, children, description }: { title: string; children: ReactNode; description?: string }) {
  return <section className="control-section"><h3>{title}</h3>{description && <p className="section-description">{description}</p>}{children}</section>;
}

function HeightChart({ project, calculation, curve }: { project: Project; calculation: Calculation; curve: { height: number; draught: number }[] }) {
  if (!curve.length) return <div className="chart-empty">Kõrguse graafik ilmub, kui torutee on lõpetatud ja otsingulõik valitud.</div>;
  const width = 550, height = 140, left = 38, right = 20, top = 12, bottom = 25;
  const minX = Math.min(curve[0].height, calculation.heightM);
  const maxX = Math.max(curve.at(-1)!.height, calculation.heightM);
  const minY = Math.min(0, ...curve.map(p => p.draught), calculation.availablePa);
  const maxY = Math.max(project.appliance.targetPa * 1.25, ...curve.map(p => p.draught), calculation.availablePa) + 2;
  const x = (v: number) => left + (v - minX) / (maxX - minX || 1) * (width - left - right);
  const y = (v: number) => height - bottom - (v - minY) / (maxY - minY || 1) * (height - top - bottom);
  const path = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.height)},${y(p.draught)}`).join(' ');
  return <svg className="height-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Tõmme sõltuvalt vertikaalsest kõrgusest. Oranž punkt näitab praegust lahendust.">
    {[0, 1, 2, 3].map(i => {
      const v = minY + (maxY - minY) * i / 3;
      return <g key={i}><line x1={left} x2={width - right} y1={y(v)} y2={y(v)} stroke="#e7edf2" /><text x={left - 7} y={y(v) + 3} textAnchor="end">{fmt(v, 0)}</text></g>;
    })}
    <path d={`${path} L${x(curve.at(-1)!.height)},${height - bottom} L${x(curve[0].height)},${height - bottom} Z`} fill="#e8f1f4" />
    <line x1={left} x2={width - right} y1={y(project.appliance.targetPa)} y2={y(project.appliance.targetPa)} stroke="#bd8b4f" strokeDasharray="5 4" />
    <path d={path} fill="none" stroke="#527e91" strokeWidth={2.5} />
    <circle cx={x(calculation.heightM)} cy={y(calculation.availablePa)} r={5} fill="#e98635" stroke="white" strokeWidth={2} />
    {[0, 1, 2, 3, 4].map(i => { const v = minX + (maxX - minX) * i / 4; return <text key={i} x={x(v)} y={height - 7} textAnchor="middle">{fmt(v)} m</text>; })}
    <text x={9} y={11}>Pa</text>
  </svg>;
}

export default function App() {
  const [history, dispatch] = useReducer(reducer, undefined, () => ({ present: initialProject(), past: [], future: [] }));
  const [rotationDraft, setRotationDraft] = useState<{ id: string; angle: number } | null>(null);
  const project = useMemo(() => rotationDraft ? withElbowRoll(history.present, rotationDraft.id, rotationDraft.angle) : history.present, [history.present, rotationDraft]);
  const [tab, setTab] = useState<Tab>('building');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cutaway, setCutaway] = useState(true);
  const [thermal, setThermal] = useState(false);
  const [dimensions, setDimensions] = useState(true);
  const [view, setView] = useState<'perspective' | 'side'>('perspective');
  const [resetKey, setResetKey] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [rotateChimney, setRotateChimney] = useState(false);
  const [penetrationFeedback, setPenetrationFeedback] = useState<{ text: string; bends: boolean }>();
  const [showMethod, setShowMethod] = useState(false);
  const [showLosses, setShowLosses] = useState(false);
  const [showVariants, setShowVariants] = useState(false);
  const [showMaterials, setShowMaterials] = useState(false);
  const [showInstallation, setShowInstallation] = useState(false);
  const [variants, setVariants] = useState<Variant[]>(initialVariants);
  const [toast, setToast] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [addKind, setAddKind] = useState<ComponentKind>('straight');
  const fileInput = useRef<HTMLInputElement>(null);
  const calculation = useMemo(() => calculate(project), [project]);
  const route = useMemo(() => buildRoute(project), [project]);
  const pivots = useMemo(() => chimneyPivots(project, route), [project, route]);
  const pivot = pivots.find(part => part.component.id === selectedId) ?? pivots[0];
  const rotating = rotateChimney && !!pivot;
  const roofGaps = useMemo(() => roofSurfaceClearancesM(project, route), [project, route]);
  const issues = useMemo(() => geometryIssues(project, route, roofGaps), [project, route, roofGaps]);
  const installation = useMemo(() => planInstallation(project, route, roofGaps), [project, route, roofGaps]);
  const installationSettings = project.installation ?? DEFAULT_INSTALLATION;
  const isVilpra = installationSettings.productSystem === 'vilpra-dw50';
  const outsideDiameter = project.components.find(c => c.exposure === 'outside')?.diameterMm ?? 150;
  const canAddTerminal = route.length > 0 && !project.components.some(part => part.kind === 'terminal');
  const penetrationOption = project.penetration ?? proposePenetration(project);
  const canStartPenetration = !penetrationOption && project.components.length < 100 && project.components.every(c => c.exposure === 'inside' && c.kind !== 'terminal');
  const indoorConnector = route.filter(({ component }) => generatedPart(component.id) && component.exposure === 'inside' && component.insulationMm === 0);
  const insideBend = indoorConnector.find(part => part.component.id === 'linked:bend-a');
  const betweenBends = indoorConnector.find(part => part.component.id === 'linked:diagonal');
  const penetrationError = !penetrationFeedback?.bends ? (penetrationFeedback?.text ?? (project.penetration ? linkedRoute(project).error : undefined)) : undefined;
  const adjustableTee = project.components.find(c => c.id === penetrationOption?.teeId && c.bendDeg === 90 && c.rollDeg === 0 && isDw50Size(c.diameterMm, c.insulationMm));
  const generatedSelected = route.find(part => part.component.id === selectedId && generatedPart(part.component.id));
  const teeIndex = project.penetration ? project.components.findIndex(c => c.id === project.penetration?.teeId) : -1;
  const solution = useMemo(() => isVilpra ? findDw50Height(project) : findHeight(project), [project, isVilpra]);
  const moduleSolution = solution.status === 'found' ? solution.dw50 : undefined;
  const solutionSupport = moduleSolution?.support;
  const solutionModules = moduleSolution ? DW50_STRAIGHTS.map(stock => ({
    ...stock, quantity: moduleSolution.pieces.filter(piece => piece.codeLength === stock.codeLength).length,
    code: dw50Code('1001', moduleSolution.diameterMm, stock.codeLength),
  })).filter(item => item.quantity > 0) : [];
  const curve = useMemo(() => heightCurve(project), [project]);
  const selected = project.components.find(c => c.id === selectedId);
  const selectedFitting = isVilpra && selected ? dw50Fitting(selected.kind, selected.diameterMm, selected.insulationMm, selected.bendDeg) : undefined;
  const previewSolution = showPreview && solution.status === 'found' ? solution : null;
  const previewLength = previewSolution && !previewSolution.dw50 ? previewSolution.lengthM : null;
  const sceneProject = previewSolution?.dw50?.project ?? project;
  const sceneCalculation = useMemo(() => sceneProject === project ? calculation : calculate(sceneProject), [sceneProject, project, calculation]);
  const { sceneInstallation, sceneIssues } = useMemo(() => {
    if (sceneProject === project) return { sceneInstallation: installation, sceneIssues: issues };
    const previewRoute = buildRoute(sceneProject);
    const previewGaps = roofSurfaceClearancesM(sceneProject, previewRoute);
    return { sceneInstallation: planInstallation(sceneProject, previewRoute, previewGaps), sceneIssues: geometryIssues(sceneProject, previewRoute, previewGaps) };
  }, [sceneProject, project, installation, issues]);
  const rotationIssue = rotating && sceneIssues.some(issue => route.slice(route.indexOf(pivot)).some(part => part.component.id === issue.id));

  useEffect(() => {
    try { localStorage.setItem(PROJECT_KEY, JSON.stringify(history.present)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [history.present]);
  useEffect(() => {
    try { localStorage.setItem(VARIANTS_KEY, JSON.stringify(variants)); }
    catch { setStorageError(true); }
  }, [variants]);
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer); } }, [toast]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') { setShowMethod(false); setShowVariants(false); setShowPreview(false); } };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const change = (update: (p: Project) => Project, keepPreview = false) => {
    if (!keepPreview) setShowPreview(false);
    setRotationDraft(null);
    setPenetrationFeedback(undefined);
    dispatch({ type: 'change', update });
  };
  const moveHistory = (type: 'undo' | 'redo') => {
    setShowPreview(false);
    setRotationDraft(null);
    setPenetrationFeedback(undefined);
    dispatch({ type });
  };
  const commitRotation = (id: string, angle: number) => {
    setRotationDraft(null);
    dispatch({ type: 'change', update: p => withElbowRoll(p, id, angle) });
  };

  const building = <K extends keyof Project['building']>(key: K, value: Project['building'][K]) => change(p => {
    const next = { ...p.building, [key]: value };
    const limit = wallOffsetLimit(next);
    return { ...p, building: { ...next, wallOffsetM: Math.max(-limit, Math.min(limit, next.wallOffsetM)) } };
  });
  const environment = (key: keyof Project['environment'], value: number) => change(p => ({ ...p, environment: { ...p.environment, [key]: value } }));
  const setPenetration = (values: Partial<WallPenetration>) => {
    if (!penetrationOption) return false;
    const penetration = { ...penetrationOption, ...values };
    const { error } = linkedRoute({ ...project, penetration });
    if (error) {
      setPenetrationFeedback({ text: error, bends: 'connectorBendDeg' in values || 'connectorBendPlacement' in values });
      return false;
    }
    change(p => ({ ...p, penetration }), true);
    return true;
  };
  const addPenetration = () => {
    if (!canStartPenetration) return;
    const connectorMm = project.components.find(c => c.kind === 'straight' && c.exposure === 'inside')?.diameterMm ?? project.appliance.outletMm;
    const diameterMm = isVilpra && !isDw50Size(connectorMm) ? 150 : connectorMm;
    const tee = { ...newComponent('tee', diameterMm), bendDeg: isVilpra ? 85 : 90, label: isVilpra ? 'Vilpra DW50 kolmik 85°' : 'Väliskorstna kolmik 90°' };
    const penetration = { teeId: tee.id, heightM: straightPenetrationHeight(project, tee, connectorMm), offsetM: 0, teeDistanceM: 0.3, connectorMm };
    const next = { ...project, components: [...project.components, tee], penetration };
    const { error } = linkedRoute(next);
    if (error) { setPenetrationFeedback({ text: error, bends: false }); return; }
    change(() => next);
    setTab('building');
  };
  const setInstallation = (values: Partial<InstallationSettings>) => change(p => ({ ...p, installation: { ...(p.installation ?? DEFAULT_INSTALLATION), ...values } }));
  const productSystemSelector = (label: string) => <label className="field">
    <span className="field-name">{label}</span>
    <span className="select-wrap"><select value={installationSettings.productSystem ?? ''}
      onChange={event => setInstallation({ productSystem: event.target.value === 'vilpra-dw50' ? 'vilpra-dw50' : undefined })}>
      <option value="">Üldised detailid</option><option value="vilpra-dw50">Vilpra DW50</option>
    </select><ChevronDown size={15} /></span>
  </label>;
  const appliance = (key: keyof Project['appliance'], value: number | string) => change(p => ({ ...p, appliance: { ...p.appliance, preset: 'custom', [key]: value } }));
  const component = (id: string, values: Partial<PipeComponent>) => change(p => ({ ...p, components: p.components.map(c => c.id === id ? { ...c, ...values } : c) }));
  const adoptDw50Tee = () => {
    if (!penetrationOption || !adjustableTee) return;
    const tee = { ...adjustableTee, bendDeg: 85, label: 'Vilpra DW50 kolmik 85°' };
    const heightM = Math.max(penetrationOption.heightM, straightPenetrationHeight(project, tee, penetrationOption.connectorMm));
    const next = { ...project, penetration: { ...penetrationOption, heightM }, components: project.components.map(c => c.id === tee.id ? tee : c) };
    const { error } = linkedRoute(next);
    if (error) { setToast(error); return; }
    change(() => next);
    setSelectedId(adjustableTee.id);
  };
  const selectPart = (id: string) => { setSelectedId(id || null); if (id) setTab('pipes'); };
  const exportProject = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${project.name.replace(/[^\p{L}\p{N}_-]/gu, '_') || 'korsten'}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast('Projektifail on eksporditud.');
  };
  const exportMaterials = () => {
    const url = URL.createObjectURL(new Blob([materialCsv(sceneInstallation.rows)], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'korstna-komponendid.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importProject = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error('Projektifail võib olla kuni 1 MB.');
      const imported = parseProject(JSON.parse(await file.text()));
      change(() => imported); setSelectedId(null); setToast('Projekt avatud.');
    } catch (error) { setToast(error instanceof Error ? error.message : 'Projektifaili avamine ei õnnestunud.'); }
    if (fileInput.current) fileInput.current.value = '';
  };
  const saveVariant = () => {
    if (variants.length >= 8) { setShowVariants(true); setToast('Salvestatud on 8 varianti. Kustuta mõni, et teha ruumi.'); return; }
    setVariants(v => [...v, { id: uid(), project: structuredClone(project), savedAt: new Date().toISOString() }]);
    setToast('Variant salvestatud sellesse brauserisse.');
  };
  const addPart = (stock?: (typeof DW50_STRAIGHTS)[number], kind = addKind) => {
    const lastPipe = project.components.findLast(c => c.kind !== 'terminal');
    const part = stock ? {
      ...newComponent('straight', outsideDiameter),
      label: `Vilpra DW50 · ${stock.nominalMm} mm`, lengthM: stock.installedMm / 1000,
    } : newComponent(kind, lastPipe?.diameterMm ?? project.appliance.outletMm);
    if (kind === 'terminal' && isVilpra && isDw50Size(part.diameterMm, part.insulationMm)) part.label = 'Vilpra DW50 ülaotsik';
    const selectedIndex = project.components.findIndex(c => c.id === selectedId);
    change(p => {
      let insertion = selectedIndex >= 0 ? selectedIndex + 1 : p.components.length;
      if (generatedSelected && teeIndex >= 0) insertion = teeIndex + 1;
      if (part.kind === 'terminal') insertion = p.components.length;
      else if (p.components[insertion - 1]?.kind === 'terminal') insertion--;
      const components = [...p.components]; components.splice(Math.max(0, insertion), 0, part);
      return { ...p, components, adjustableId: p.adjustableId || (part.kind === 'straight' ? part.id : '') };
    });
    setSelectedId(part.id);
  };

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark"><Flame size={23} /></div><div><strong>Korstnalabor<span> / </span></strong><span className="brand-subtitle">3D planeerija</span></div><span className="version-pill">EELVAADE 0.1</span></div>
      <div className="top-actions"><span className="local-status"><span />{storageError ? 'Salvestusruum täis' : 'Lokaalselt salvestatud'}</span><button className="button quiet" onClick={() => fileInput.current?.click()}><FolderOpen size={16} /><span>Ava projekt</span></button><button className="button dark" onClick={exportProject}><Download size={16} /><span>Ekspordi</span></button></div>
      <input ref={fileInput} hidden type="file" accept=".json,application/json" onChange={e => { void importProject(e.target.files?.[0]); }} />
    </header>

    <main className="workspace">
      <div className="workspace-heading"><div><p className="eyebrow">METALLKORSTNA KATSETUSKESKKOND</p><input className="project-name" aria-label="Projekti nimi" maxLength={100} value={project.name} onChange={e => change(p => ({ ...p, name: e.target.value }))} /><p className="project-description">Üks torutee. Erinevad võimalused. Nähtav mõju tõmbele.</p></div><div className="heading-actions"><button className="button" onClick={() => setShowMaterials(true)}><Layers size={16} />Komponentide nimekiri</button><button className="button" onClick={() => setShowVariants(true)}><GitCompareArrows size={16} />Võrdle <span className="count-badge">{variants.length}</span></button><button className="button" onClick={saveVariant}><Save size={16} />Salvesta variant</button></div></div>

      <div className="workspace-grid">
        <aside className="controls-panel panel">
          <div className="panel-header"><h2>Lahenduse seadistus</h2><div className="history-actions"><button title="Võta tagasi" aria-label="Võta tagasi" disabled={!history.past.length} onClick={() => moveHistory('undo')}><Undo2 size={16} /></button><button title="Tee uuesti" aria-label="Tee uuesti" disabled={!history.future.length} onClick={() => moveHistory('redo')}><Redo2 size={16} /></button></div></div>
          <div className="control-tabs" role="tablist" aria-label="Seadistuse kategooria">{([
            ['building', Home, 'Hoone'], ['appliance', Flame, 'Kütteseade'], ['pipes', Layers, 'Torustik'], ['conditions', Wind, 'Olud'],
          ] as const).map(([key, Icon, label]) => <button key={key} role="tab" aria-selected={tab === key} aria-controls={`tab-${key}`} id={`button-${key}`} onClick={() => setTab(key)} className={tab === key ? 'active' : ''}><Icon size={18} /><span>{label}</span></button>)}</div>
          <div className="controls-content" role="tabpanel" id={`tab-${tab}`} aria-labelledby={`button-${tab}`}>
            {tab === 'building' && <>
              <Section title="Seinaläbiviik" description="Kõrgus mõõdetakse põrandast. Läbiviigu tõstmisel liigub väliskorsten üles ja sisemine suitsutoru kohandub.">
                {penetrationOption ? <>
                  <div className="field-grid">
                    <Field label="Läbiviigu kõrgus" value={penetrationOption.heightM} min={0.2} max={12} step={0.05} unit="m" onChange={heightM => setPenetration({ heightM })} />
                    <Field label="Läbiviigu külgnihe" value={penetrationOption.offsetM} min={-15} max={15} step={0.05} unit="m" onChange={offsetM => setPenetration({ offsetM })} />
                    <Field label="Suitsutoru sise-Ø" value={penetrationOption.connectorMm} min={60} max={500} step={5} unit="mm" onChange={connectorMm => setPenetration({ connectorMm })} />
                    <Field label="Seinast kolmiku sisendini" value={penetrationOption.teeDistanceM} min={0.1} max={5} step={0.05} unit="m" onChange={teeDistanceM => setPenetration({ teeDistanceM })} />
                  </div>
                  <button className="button" disabled={penetrationOption.heightM > 11.7} onClick={() => setPenetration({ heightM: Math.round((penetrationOption.heightM + 0.3) * 1000) / 1000 })}><Plus size={14} />Tõsta läbiviiku 0,30 m</button>
                  {project.penetration && <p className="inline-note"><button className="text-button" onClick={() => change(p => ({ ...p, penetration: undefined }))}>Taasta käsitsi ühendatud torutee</button></p>}
                </> : canStartPenetration ? <>
                  <button className="button" onClick={addPenetration}><Plus size={15} />Lisa läbiviik ja väliskolmik</button>
                  <p className="inline-note">Seejärel saad valida läbiviigu kõrguse ja sisemised põlved. Väliskorstna moodulid saad lisada Torustiku alt.</p>
                </> : <p className="inline-note">Automaatseks ühenduseks lisa valitud seina taha otse üles pöörav kolmik, mille juurde toru tuleb seinaga risti.</p>}
                {penetrationError && <p className="penetration-error" role="alert"><AlertTriangle size={15} />{penetrationError}</p>}
              </Section>
              {penetrationOption && <Section title="Sisemine suitsutoru" description="Vali põlvepaar. Põlvede vaheline toru sobitub läbiviigu kõrguse ja külgnihkega.">
                <label className="field"><span className="field-name">Sisemise suitsutoru põlved</span><span className="select-wrap"><select value={penetrationOption.connectorBendDeg ?? ''} onChange={event => {
                  const connectorBendDeg = CONNECTOR_BEND_ANGLES.find(angle => angle === Number(event.target.value));
                  setPenetration({ connectorBendDeg });
                }}><option value="">Automaatne nurk</option>{CONNECTOR_BEND_ANGLES.map(angle => <option key={angle} value={angle}>2 × {angle}°</option>)}</select><ChevronDown size={15} /></span></label>
                <label className="field"><span className="field-name">Põlvepaari asukoht</span><span className="select-wrap"><select value={penetrationOption.connectorBendPlacement ?? ''} onChange={event => {
                  const placement = event.target.value;
                  setPenetration({ connectorBendPlacement: placement === 'stove' || placement === 'wall' ? placement : undefined });
                }}><option value="">Keskel</option><option value="stove">Ahju poole</option><option value="wall">Seina poole</option></select><ChevronDown size={15} /></span></label>
                {insideBend && betweenBends ? <p className="connector-summary"><strong>2 × {fmt(insideBend.component.bendDeg, Number.isInteger(insideBend.component.bendDeg) ? 0 : 1)}°</strong><span>{betweenBends.component.label} {fmt(betweenBends.lengthM, 2)} m</span></p>
                  : <p className="inline-note">Põlvepaar ilmub, kui tõstad läbiviiku või muudad külgnihet.</p>}
                <p className="inline-note">Kahe 90° põlve vahele jääb nullkülgnihke korral püstine toru.</p>
                {penetrationFeedback?.bends && <p className="penetration-error" role="alert"><AlertTriangle size={15} />{penetrationFeedback.text}</p>}
              </Section>}
              <Section title="Kamina ja korstna paigutus" description="Seinavahetus tõstab kamina ja kogu ühendatud torutee korraga valitud seina juurde.">
                <label className="field"><span className="field-name">Paigaldussein</span><span className="select-wrap"><select value={project.building.mountingWall} onChange={e => building('mountingWall', e.target.value as MountingWall)}>{Object.entries(WALL_LABELS).map(([wall, label]) => <option key={wall} value={wall}>{label}</option>)}</select><ChevronDown size={15} /></span></label>
                <Field label="Asukoht seina keskkohast" value={project.building.wallOffsetM} min={-wallOffsetLimit(project.building)} max={wallOffsetLimit(project.building)} step={0.05} unit="m" onChange={v => building('wallOffsetM', v)} />
                <input type="range" aria-label="Nihuta mööda seina" min={-wallOffsetLimit(project.building)} max={wallOffsetLimit(project.building)} step={0.01} value={project.building.wallOffsetM} onChange={e => building('wallOffsetM', Number(e.target.value))} />
                <div className="range-labels"><span>Vasakule</span><button className="center-wall-button" onClick={() => building('wallOffsetM', 0)}>Seina keskele</button><span>Paremale</span></div>
                <p className="inline-note">Suund on antud väljast valitud seina poole vaadates. Viiluseina keskel paikneb korsten katuseharja teljel. Torude pikkused ja põlved säilivad.</p>
              </Section>
              <Section title="Hoone mõõdud" description="Mõõdud uuendavad 3D-vaadet kohe."><div className="field-grid">
                <Field label="Seina kõrgus" value={project.building.wallHeightM} min={1} max={20} unit="m" onChange={v => building('wallHeightM', v)} />
                <Field label="Seina paksus" value={Math.round(project.building.wallThicknessM * 1000)} min={50} max={1000} step={10} unit="mm" onChange={v => building('wallThicknessM', v / 1000)} />
                <Field label="Hoone laius" value={project.building.widthM} min={2} max={30} unit="m" onChange={v => building('widthM', v)} />
                <Field label="Hoone sügavus" value={project.building.depthM} min={2} max={30} unit="m" onChange={v => building('depthM', v)} />
              </div></Section>
              <Section title="Katus ja räästas"><Field label="Katuse kalle" value={project.building.roofPitchDeg} min={0} max={65} step={1} unit="°" onChange={v => building('roofPitchDeg', v)} />
                <div className="eave-control"><Field label="Räästa ulatus seinast" value={Math.round(project.building.eaveM * 1000)} min={0} max={3000} step={10} unit="mm" onChange={v => building('eaveM', v / 1000)} /><input type="range" aria-label="Räästa ulatus" min={0} max={3000} step={10} value={Math.round(project.building.eaveM * 1000)} onChange={e => building('eaveM', Number(e.target.value) / 1000)} /><div className="range-labels"><span>0 mm</span><span>3000 mm</span></div></div>
                <p className="inline-note">Räästa serv on 3D-vaates oranž. Torutee jääb mõõtude muutmisel sinu kontrollida.</p>
              </Section>
              <Section title="Kütteseadme asukoht"><div className="field-grid"><Field label="Väljundist seinani" value={project.building.stoveDistanceM} min={0.1} max={5} unit="m" onChange={v => building('stoveDistanceM', v)} /><Field label="Väljundi kõrgus" value={project.building.outletHeightM} min={0.2} max={3} unit="m" onChange={v => building('outletHeightM', v)} /></div><p className="inline-note">Väljund on suunatud seina poole. Torustiku pikkused määrad eraldi.</p></Section>
              <Section title="Lähteolukord"><div className="start-buttons"><button className="button" onClick={() => { change(() => createProject()); setSelectedId(null); setToast('Näidislahendus taastatud. Eelmise saad tagasi võtta.'); }}><RotateCcw size={14} />Näidislahendus</button><button className="button" onClick={() => { change(p => ({ ...p, components: [], adjustableId: '', penetration: undefined })); setSelectedId(null); setTab('pipes'); }}><Plus size={14} />Tühi torutee</button></div></Section>
            </>}
            {tab === 'appliance' && <>
              <Section title="Kütteseade" description="Näidisseadet saad vahetada või andmed käsitsi sisestada."><label className="field"><span className="field-name">Seadme profiil</span><span className="select-wrap"><select value={project.appliance.preset} onChange={e => {
                const preset = e.target.value as keyof typeof PRESETS;
                if (preset in PRESETS) change(p => ({ ...p, appliance: { preset, ...PRESETS[preset] } }));
                else change(p => ({ ...p, appliance: { ...p.appliance, preset: 'custom' } }));
              }}><option value="dovre-v2">Dovre 40CBS/V2</option><option value="dovre-original">Dovre 40CBS · varasem</option><option value="custom">Käsitsi sisestatud</option></select><ChevronDown size={15} /></span></label>
                <label className="field"><span className="field-name">Seadme nimetus</span><input maxLength={100} value={project.appliance.name} onChange={e => appliance('name', e.target.value)} /></label>
              </Section>
              <Section title="Arvutuse lähteandmed"><div className="field-grid"><Field label="Nimivõimsus" value={project.appliance.outputKw} min={0.1} max={100} unit="kW" onChange={v => appliance('outputKw', v)} /><Field label="Väljundi läbimõõt" value={project.appliance.outletMm} min={60} max={500} step={5} unit="mm" onChange={v => appliance('outletMm', v)} /><Field label="Suitsugaaside temp." value={project.appliance.gasTemperatureC} min={1} max={1000} step={5} unit="°C" onChange={v => appliance('gasTemperatureC', v)} /><Field label="Massivool" value={project.appliance.massFlowGs} min={0.1} max={200} unit="g/s" onChange={v => appliance('massFlowGs', v)} /></div>
                <Field label="Soovitud tõmme" value={project.appliance.targetPa} min={1} max={100} step={1} unit="Pa" help="15 Pa on näidise siht. Dovre juhendi ideaalvahemik on 15–20 Pa; tehniliste andmete miinimum 11 Pa. Kinnita tegeliku seadme andmed." onChange={v => appliance('targetPa', v)} />
                <p className="inline-note">Võimsus on informatiivne. Arvutus kasutab temperatuuri ja massivoolu; osakoormuse hindamiseks muuda mõlemat tootja andmete järgi.</p>
              </Section>
              <div className="source-card"><Info size={16} /><div><strong>Näidisandmete allikad</strong><p>V2: 270 °C ja 7,3 g/s. Varasem: 384 °C ja 6,4 g/s. Kasutame seadme väljundis mõõdetud temperatuuri.</p><a href="https://www.dovrepeisen.no/Documents/03_28349_000%20-%2040CBS_V2%20NL-EN-FR-DE-ES-IT-NO.pdf#page=44" target="_blank" rel="noreferrer">V2 juhend</a><a href="https://www.dovrepeisen.no/Documents/VEdovner/40-45/dovre-40cbs-monteringsanvisning.pdf#page=42" target="_blank" rel="noreferrer">Varasem juhend</a></div></div>
            </>}
            {tab === 'pipes' && <>
              {(penetrationOption || canStartPenetration) && <Section title="Sisemine suitsutoru">
                <button className="button" onClick={() => setTab('building')}><Ruler size={15} />{penetrationOption ? 'Muuda kõrgust ja põlvi' : 'Seadista seinaläbiviik'}</button>
              </Section>}
              <Section title="Korstnasüsteem">
                {productSystemSelector('Moodulkorstna tooteseeria')}
                {isVilpra && <>
                  <p className="inline-note">Vilpra DW50 · 50 mm isolatsioon · DN 130, 150, 180 ja 200.</p>
                  {isDw50Size(outsideDiameter) && <div className="dw50-stock" aria-label="Lisa DW50 sirge moodul">{DW50_STRAIGHTS.map(stock => <button key={stock.codeLength} className="button" title={dw50Code('1001', outsideDiameter, stock.codeLength)} disabled={project.components.length >= 100 || (teeIndex >= 0 && !generatedSelected && project.components.some((c, i) => c.id === selectedId && i < teeIndex))} onClick={() => addPart(stock)}><Plus size={14} />{stock.nominalMm} mm <small>({stock.installedMm} mm)</small></button>)}</div>}
                  <p className="inline-note">Nupul on müügipikkus ja sulgudes paigalduspikkus. Vasteid ülejäänud toruteele näed komponentide nimekirjas.</p>
                  {installation.metreModuleLengths.size > 0 && <div className="dw50-stock"><button className="button" aria-label="Muuda meetrised Vilpra torud 950 mm peale" onClick={() => {
                    change(p => applyModuleLengths(p, installation.metreModuleLengths));
                    setToast(`Paigalduspikkuseks määrati 950 mm (${installation.metreModuleLengths.size} toru).`);
                  }}><Ruler size={14} />{installation.metreModuleLengths.size} meetrist toru → 950 mm</button></div>}
                  {adjustableTee && <><button className="button" onClick={adoptDw50Tee}>Sobita Vilpra 85° kolmik</button><p className="inline-note">Seob kolmiku läbiviiguga, seab ühenduslõigu 5° tõusule ja tõstab vajadusel läbiviiku.</p></>}
                </>}
              </Section>
              {(canAddTerminal || installation.canFitCowl) && <Section title="Korstna tipp">
                {canAddTerminal && <button className="button" disabled={project.components.length >= 100} onClick={() => addPart(undefined, 'terminal')}><Plus size={14} />Lisa ülaotsik</button>}
                {installation.canFitCowl && <label className="checkbox-field"><input type="checkbox" checked={!!installationSettings.vilpraCowl} onChange={event => setInstallation({ vilpraCowl: event.target.checked })} />Lisa Vilpra vihmamüts</label>}
                {installation.cowl && <p className="inline-note">{installation.cowl.code} · <a href={VILPRA.cowl} target="_blank" rel="noreferrer">Vilpra tooteleht</a></p>}
              </Section>}
              <Section title="Läbimõõtude katsetamine" description="Muuda väliskorstna või toas oleva ühendustoru läbimõõtu korraga."><div className="field-grid">
                <Field label="Ühendustoru" value={project.penetration?.connectorMm ?? project.components.find(c => c.exposure === 'inside' && c.kind !== 'adapter')?.diameterMm ?? project.appliance.outletMm} min={60} max={500} step={5} unit="mm" onChange={v => project.penetration ? setPenetration({ connectorMm: v }) : change(p => ({ ...p, components: p.components.map(c => c.exposure === 'inside' && c.kind !== 'adapter' ? { ...c, diameterMm: v } : c) }))} />
                <Field label="Väliskorsten" value={project.components.find(c => c.exposure === 'outside')?.diameterMm ?? 150} min={60} max={500} step={5} unit="mm" onChange={v => change(p => ({ ...p, components: p.components.map(c => c.exposure === 'outside' || c.kind === 'adapter' ? { ...c, diameterMm: v } : c) }))} />
              </div><p className="inline-note">Detaili läbimõõtu saad ka eraldi muuta. Seadme väljundi muutus vajab sobivat üleminekut.</p></Section>
              <Section title="Torutee" description="Järjekord algab ahju väljundist. Vali detail loendist või 3D-vaatest.">
                <div className="pipe-list">{(project.penetration ? route.length ? route.map(part => part.component) : project.components.slice(Math.max(0, teeIndex)) : project.components).map((c, i) => <button key={c.id} className={`pipe-item ${selectedId === c.id ? 'selected' : ''}`} onClick={() => setSelectedId(c.id)}><span className="part-number">{String(i + 1).padStart(2, '0')}</span><span className="pipe-item-name">{c.label}<small>{KIND_LABELS[c.kind]} · Ø {c.diameterMm}{c.kind === 'elbow' || c.kind === 'tee' ? ` · ${c.bendDeg}°` : c.kind === 'terminal' ? '' : ` · ${fmt(c.lengthM, 2)} m`}</small></span>{project.adjustableId === c.id ? <Ruler size={14} className="adjustable-icon" /> : generatedPart(c.id) ? <Ruler size={13} /> : <GripVertical size={13} />}</button>)}</div>
                {!project.components.length && <p className="inline-note">Lisa esimene toru. Algne suund on ahjust horisontaalselt seina poole; põlv või kolmik muudab suunda.</p>}
                <div className="add-part"><span className="select-wrap"><select aria-label="Lisatava detaili tüüp" value={addKind} onChange={e => setAddKind(e.target.value as ComponentKind)}>{Object.entries(KIND_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select><ChevronDown size={14} /></span><button className="button" onClick={() => addPart()} disabled={project.components.length >= 100 || (addKind === 'terminal' && project.components.some(c => c.kind === 'terminal'))}><Plus size={16} />Lisa</button></div>
                <p className="inline-note">Uus detail lisatakse valitud detaili järele, lõpetuse ette.</p>
              </Section>
              {generatedSelected && <Section title={generatedSelected.component.label} description="Mõõdud sõltuvad läbiviigu asukohast ja valitud põlvepaarist."><button className="button" onClick={() => setTab('building')}>Muuda kõrgust ja põlvi</button></Section>}{selected && <Section title="Valitud detail"><label className="field"><span className="field-name">Nimetus</span><input maxLength={100} value={selected.label} onChange={e => component(selected.id, { label: e.target.value })} /></label><div className="field-grid">
                {!['terminal', 'elbow', 'tee'].includes(selected.kind) && <Field label="Pikkus" value={selected.lengthM} min={0.05} max={20} step={0.05} unit="m" onChange={v => component(selected.id, { lengthM: v })} />}
                <Field label="Siseläbimõõt" value={selected.diameterMm} min={60} max={500} step={5} unit="mm" onChange={v => component(selected.id, { diameterMm: v })} />
                <Field label="Soojustuse paksus" value={selected.insulationMm} min={0} max={150} step={5} unit="mm" help="Määrab 3D-välismõõdu. Soojuskadu määratakse allpool eraldi." onChange={v => component(selected.id, { insulationMm: v })} />
                {(selected.kind === 'elbow' || selected.kind === 'tee') && <><Field label="Pöördenurk" value={selected.bendDeg} min={-90} max={90} step={isVilpra ? 5 : 15} unit="°" onChange={v => component(selected.id, { bendDeg: v })} /><Field label="Pöördetasandi pööre" value={selected.rollDeg} min={-180} max={180} step={15} unit="°" help="Pöörab põlve tasandit ümber sissetuleva toru telje. Võimaldab suunda muuta ka küljele." onChange={v => component(selected.id, { rollDeg: v })} />{!selectedFitting && <Field label="Põlve teljeraadius" value={selected.radiusM} min={0.05} max={1} step={0.01} unit="m" onChange={v => component(selected.id, { radiusM: v })} />}</>}
              </div><label className="field"><span className="field-name">Ümbritsev keskkond</span><span className="select-wrap"><select value={selected.exposure} onChange={e => component(selected.id, { exposure: e.target.value as PipeComponent['exposure'] })}><option value="inside">Toas</option><option value="outside">Õues</option></select><ChevronDown size={15} /></span></label>
                {selectedFitting && <p className="inline-note">Vilpra DW50 · {Math.abs(selected.bendDeg)}°{dw50FittingDimensions(selectedFitting.kind, selected.diameterMm, Math.abs(selected.bendDeg))}</p>}
                <div className="field-grid"><Field label="Kohtkaotegur ζ" value={selected.lossK} min={0} max={20} step={0.05} onChange={v => component(selected.id, { lossK: v })} help="Üldine hinnanguline tegur. Rakendatakse detaili väljundi kiirusrõhule; tootepõhised andmed tuleb sisestada eraldi." /><Field label="Lineaarne soojusläbivus" value={selected.heatLossWmK} min={0} max={10} step={0.05} unit="W/(m·K)" help="Hinnanguline soojuskadu ühe meetri ja temperatuurierinevuse kohta. Soojustuse paksus ei muuda seda automaatselt." onChange={v => component(selected.id, { heatLossWmK: v })} /></div>
                {selected.kind === 'straight' && <label className="checkbox-field"><input type="checkbox" checked={project.adjustableId === selected.id} onChange={e => change(p => ({ ...p, adjustableId: e.target.checked ? selected.id : '' }))} /><span>Muuda seda lõiku kõrguse otsingul</span></label>}
                <div className="part-actions">{selected.id !== project.penetration?.teeId && <Field label="Koht torutees" value={project.components.findIndex(c => c.id === selected.id) + 1} min={teeIndex < 0 ? 1 : teeIndex + 2} max={project.components.length} step={1} onChange={v => { if (Number.isInteger(v)) change(p => { const components = [...p.components]; const from = components.findIndex(c => c.id === selected.id); const [part] = components.splice(from, 1); components.splice(v - 1, 0, part); return { ...p, components }; }); }} />}<button className="icon-button danger" title="Kustuta detail" aria-label="Kustuta detail" onClick={() => { change(p => ({ ...p, components: p.components.filter(c => c.id !== selected.id), adjustableId: p.adjustableId === selected.id ? '' : p.adjustableId })); setSelectedId(null); }}><Trash2 size={17} /></button></div>
              </Section>}
              <div className="small-notice"><Info size={15} /><span>Üldised detailid ja muudetavad takistustegurid. Tootepõhine sobivus vajab eraldi kontrolli.</span></div>
            </>}
            {tab === 'conditions' && <>
              <Section title="Keskkond" description="Kasuta sama keskkonda variantide võrdlemiseks."><div className="field-grid"><Field label="Välisõhu temperatuur" value={project.environment.outsideC} min={-40} max={40} step={1} unit="°C" onChange={v => environment('outsideC', v)} /><Field label="Toatemperatuur" value={project.environment.insideC} min={0} max={40} step={1} unit="°C" onChange={v => environment('insideC', v)} /><Field label="Ruumi alarõhk" value={project.environment.roomDepressionPa} min={0} max={50} step={1} unit="Pa" onChange={v => environment('roomDepressionPa', v)} /><Field label="Õhurõhk" value={project.environment.pressurePa} min={70000} max={110000} step={100} unit="Pa" onChange={v => environment('pressurePa', v)} /></div><div className="weather-presets">{[-20, 0, 10, 20].map(temp => <button key={temp} className={project.environment.outsideC === temp ? 'active' : ''} onClick={() => environment('outsideC', temp)}>{temp > 0 ? '+' : ''}{temp} °C</button>)}</div></Section>
              <Section title="Mudeliparameetrid"><Field label="Sisetoru absoluutne karedus" value={project.environment.roughnessMm} min={0} max={5} step={0.01} unit="mm" onChange={v => environment('roughnessMm', v)} /><Field label="Suitsugaasi erisoojus" value={project.environment.heatCapacity} min={800} max={1500} step={10} unit="J/(kg·K)" onChange={v => environment('heatCapacity', v)} /><p className="inline-note">Gaasi tihedust lähendatakse õhu ideaalse gaasi konstandiga 287,05 J/(kg·K). Tuule mõju ei ole esimeses mudelis.</p></Section>
              <button className="button full-width" onClick={() => setShowMethod(true)}><HelpCircle size={16} />Arvutusmeetod ja eeldused</button>
            </>}
          </div>
          <div className="controls-footer"><span className="status-dot" />{route.length} detaili <span>·</span> {fmt(calculation.lengthM, 2)} m toruteed</div>
        </aside>

        <section className="scene-column">
          <div className="scene-panel panel">
            <div className="scene-toolbar">
              <div className="view-switch"><button className={view === 'perspective' ? 'active' : ''} onClick={() => setView('perspective')}><Box size={15} />3D-vaade</button><button className={view === 'side' ? 'active' : ''} onClick={() => setView('side')}>Külgvaade</button></div>
              <div className="scene-tools">
                <button className={`scene-rotate-toggle${rotating ? ' active' : ''}`} title={pivot ? 'Pööra korstent välispõlvest' : 'Pööramiseks on vaja püstise väliskorstna järel põlve'} disabled={!pivot} aria-label="Pööra korstent" aria-pressed={rotating} onClick={() => { setRotateChimney(open => !open); setRotationDraft(null); }}><RotateCw size={17} /><span>Pööra korstent</span></button>
                <button className={cutaway ? 'active' : ''} title="Läbipaistev hoone" aria-label="Läbipaistev hoone" aria-pressed={cutaway} onClick={() => setCutaway(v => !v)}><Eye size={17} /></button><button className={dimensions ? 'active' : ''} title="Näita mõõte" aria-label="Näita mõõte" aria-pressed={dimensions} onClick={() => setDimensions(v => !v)}><Ruler size={17} /></button><button className={thermal ? 'active' : ''} title="Värvi gaasi temperatuuri järgi" aria-label="Temperatuurivaade" aria-pressed={thermal} onClick={() => setThermal(v => !v)}><Thermometer size={17} /></button><button title="Lähtesta kaamera" aria-label="Lähtesta kaamera" onClick={() => setResetKey(k => k + 1)}><Maximize size={17} /></button>
              </div>
            </div>
            {rotating && <div className="scene-rotation">
              <div><strong>{pivot.component.label}</strong><span>Lohista 3D-vaates oranži käepidet vasakule või paremale.</span></div>
              <div className="scene-rotation-actions">
                <button className="button" title="Keera 15 kraadi vasakule" aria-label="Keera 15 kraadi vasakule" onClick={() => commitRotation(pivot.component.id, pivot.component.rollDeg - 15)}>−15°</button>
                <output aria-label="Pöördenurk">{fmt(pivot.component.rollDeg, 0)}°</output>
                <button className="button" title="Keera 15 kraadi paremale" aria-label="Keera 15 kraadi paremale" onClick={() => commitRotation(pivot.component.id, pivot.component.rollDeg + 15)}>+15°</button>
              </div>
            </div>}
            <div className="scene-live-summary"><span><Activity size={15} />{previewSolution?.dw50 ? 'Eelvaate tõmme' : 'Tõmme ühenduskohas'}</span><strong>{sceneCalculation.valid ? fmt(sceneCalculation.availablePa) : '—'} <small>Pa</small></strong><span>siht {fmt(project.appliance.targetPa, 0)} Pa</span></div>
            <div className="scene-canvas">
              <Suspense fallback={<div className="scene-loading"><Box size={25} /><span>3D-keskkond käivitub…</span></div>}>
                <Scene project={sceneProject} calculation={sceneCalculation} selectedId={selectedId} onSelect={selectPart} cutaway={cutaway} thermal={thermal} dimensions={dimensions} previewLength={previewLength} view={view} resetKey={resetKey} accessories={sceneInstallation.accessories} topSupport={sceneInstallation.topSupport} straightJoints={sceneInstallation.straightJoints} cowl={sceneInstallation.cowl}
                  pivotId={rotating ? pivot.component.id : undefined} onPivotPreview={(id, angle) => setRotationDraft({ id, angle })} onPivotCommit={commitRotation} onPivotCancel={() => setRotationDraft(null)} />
              </Suspense>
              <div className="scene-caption"><span className="caption-line" />{project.appliance.name}<small>{project.penetration ? 'Oranž rõngas tähistab läbiviiku' : 'Üldine seadmekuju'}</small></div>
              {previewSolution && <div className="preview-badge"><Eye size={14} />Kõrguse eelvaade · {fmt(previewSolution.heightM, 2)} m</div>}
              <div className="scene-help">Lohista kaamera pööramiseks · rullik suumimiseks · paremklõps nihutamiseks</div>
              {thermal && <div className="thermal-legend"><span>Jahedam</span><i /><span>Kuumem</span></div>}
            </div>
            {rotationIssue && <p className="scene-rotation-issue" role="status"><AlertTriangle size={15} /> Pööratud toruteel on takistus. Vaata üksikasju paigalduskontrollist.</p>}
            <div className="scene-stats"><div><span>VERTIKAALNE KÕRGUS</span><strong>{fmt(calculation.heightM, 2)} <small>m</small></strong></div><div><span>TORUTEE PIKKUS</span><strong>{fmt(calculation.lengthM, 2)} <small>m</small></strong></div><div><span>RÄÄSTA ULATUS</span><strong>{fmt(project.building.eaveM * 1000, 0)} <small>mm</small></strong></div></div>
          </div>
          <div className="chart-panel panel"><div className="chart-heading"><div><h2>Kõrguse mõju tõmbele</h2><p>Muutub valitud ülemine torulõik, ülejäänud lahendus püsib.</p></div><span className="chart-key"><i />Praegune</span></div><HeightChart project={project} calculation={calculation} curve={curve} /><div className="chart-legend"><span><i className="line-swatch" />Arvutatud tõmme</span><span><i className="dash-swatch" />Sihttõmme {fmt(project.appliance.targetPa, 0)} Pa</span></div></div>
        </section>

        <aside className="results-column">
          <section className="draught-card"><div className="result-eyebrow"><Activity size={15} />HINNANGULINE TÕMME<span>LIVE</span></div><div className="draught-number">{calculation.valid ? fmt(calculation.availablePa) : '—'}<span>Pa</span></div><p>kütteseadme ühenduskohas</p><div className={`margin-badge ${calculation.valid && calculation.marginPa >= 0 ? 'positive' : 'negative'}`}>{!calculation.valid ? <Info size={15} /> : calculation.marginPa >= 0 ? <Check size={15} /> : <AlertTriangle size={15} />}{!calculation.valid ? 'Torutee vajab täiendamist' : calculation.marginPa >= 0 ? `${fmt(calculation.marginPa)} Pa üle sihi` : `${fmt(Math.abs(calculation.marginPa))} Pa jääb puudu`}</div><div className="draught-target"><span>Valitud sihttõmme</span><strong>{fmt(project.appliance.targetPa, 0)} Pa</strong></div><div className="draught-gauge"><i style={{ width: `${Math.min(100, Math.max(0, calculation.availablePa / (project.appliance.targetPa * 1.7) * 100))}%` }} /><span style={{ left: `${100 / 1.7}%` }} /></div><div className="result-footnote">Püsirežiimi arvutus · {project.environment.outsideC > 0 ? '+' : ''}{project.environment.outsideC} °C õues</div></section>
          <section className="height-card panel">
            <div className="card-icon"><Ruler size={18} /></div><h2>Leia vajalik kõrgus</h2>
            <p>{isVilpra ? `Otsime lühimat Vilpra moodulite kombinatsiooni, mis saavutab vähemalt ${fmt(project.appliance.targetPa, 1)} Pa ja vajaliku suudmekõrguse. Kontrollime ka toestuse paigutust.` : 'Otsime kõrguse, millega saavutada valitud sihttõmme.'}</p>
            {solution.status === 'found' ? <>
              <div className="height-result"><strong>{fmt(solution.heightM, 2)}<span> m</span></strong><small>ahju väljundist suudmeni</small></div>
              <dl className="height-details">
                <div><dt>{moduleSolution ? 'Ülemine sirge osa' : 'Muudetav lõik'}</dt><dd>{fmt(solution.lengthM, 2)} m</dd></div>
                <div><dt>Suue põrandast</dt><dd>{fmt(solution.terminalHeightM, 2)} m</dd></div>
                {moduleSolution && <>
                  <div><dt>Vähim suue põrandast</dt><dd>{fmt(moduleSolution.roof.minimumOutletHeightM, 2)} m</dd></div>
                  <div><dt>Hinnanguline tõmme</dt><dd>{fmt(solution.availablePa, 1)} Pa</dd></div>
                  {solutionSupport?.freeM !== undefined && <div><dt>Toestamata ülaosa</dt><dd>{fmt(solutionSupport.freeM, 2)} m / max {fmt(solutionSupport.limitM, 2)} m</dd></div>}
                  {solutionSupport?.roofBrace && <div><dt>Teleskooptoega kavandis</dt><dd>{fmt(solutionSupport.roofBrace.freeM, 2)} m</dd></div>}
                </>}
              </dl>
              {moduleSolution?.roofDeterminesHeight && <p className="height-modules">Lühem kombinatsioon saavutab sihttõmbe, kuid suue jääb katuse suhtes liiga madalale.</p>}
              {moduleSolution?.roof.coverUnknown && <p className="height-modules">Katusekate on määramata. Otsing kasutab põleva katte kõrguspiiri.</p>}
              {solutionSupport?.requiredHeightM !== undefined && <p className={`height-support-warning${solutionSupport.roofBrace ? ' height-support-plan' : ''}`}>
                <strong>Ülemine tugi vähemalt {fmt(solutionSupport.requiredHeightM, 2)} m põrandast.</strong>{' '}
                {solutionSupport.roofBrace ? <>Vilpra teleskooptoe klamber on kavandis {fmt(solutionSupport.roofBrace.collar[1], 2)} m kõrgusel. Mõlemad vardad ulatuvad mudelis katuseni. Kandekonstruktsioon ja ankrud vajavad kinnitamist. <a href={VILPRA.roofBraceCatalog} target="_blank" rel="noreferrer">Vilpra toe joonis</a></>
                  : solutionSupport.aboveWall ? 'See jääb mudelis seina ülaservast kõrgemale. Vilpra teleskooptoele ei leitud sobivat asetust.' : 'Vilpra teleskooptoele ei leitud mudelis sobivat asetust.'}
              </p>}
              {!!solutionSupport?.added.length && <p className="height-modules">Kavandatud lisakinnitused on {solutionSupport.added.map(point => fmt(point[1], 2)).join(' ja ')} m kõrgusel põrandast.</p>}
              {moduleSolution && !solutionSupport?.enough && !solutionSupport?.requiredPoint && <p className="height-support-warning">{solutionSupport?.enabled === false ? 'Seinakinnitused on kavandis välja lülitatud.' : 'Kinnituste paigutus vajab eraldi kontrolli.'}</p>}
              {moduleSolution && (solutionModules.length ? <ul className="height-modules" aria-label="Ülemise sirge osa moodulid">
                {solutionModules.map(item => <li key={item.code}><strong>{item.quantity} × {item.nominalMm} mm</strong><small>Paigalduses {item.installedMm} mm/tk · {item.code}</small></li>)}
              </ul> : <p className="inline-note height-modules">Ülemisse sirgesse ossa on vaja 0 moodulit. Alumine torutee saavutab sihttõmbe ja mudeli suudmekõrguse piiri.</p>)}
              <button className="button orange full-width" onClick={() => setShowPreview(v => !v)}><Crosshair size={16} />{showPreview ? 'Peida eelvaade' : 'Näita kõrguse eelvaadet'}</button>
              {showPreview && <button className="button full-width apply-height" onClick={() => {
                change(p => moduleSolution ? moduleSolution.project : withHeight(p, solution.lengthM));
                if (moduleSolution) setSelectedId(null);
                setToast('Arvutatud kõrgus rakendatud.');
              }}><Check size={16} />Rakenda kõrgus</button>}
            </> : <div className="height-unavailable"><Info size={16} /><p>{solution.reason}</p></div>}
            <p className="micro-copy">{isVilpra ? 'Katusekatte ja kõrguspiiri saad määrata paigalduskontrollis.' : 'Suudmekõrgust katuse suhtes vaata paigalduskontrollist.'}</p>
          </section>
          <section className="balance-card panel"><div className="panel-header"><h2>Rõhubilanss</h2><Wind size={16} /></div><dl><div><dt>Kõrgusest tekkiv tõmme</dt><dd>+{fmt(calculation.buoyancyPa)} Pa</dd></div><div><dt>Torude hõõrdekadu</dt><dd>−{fmt(calculation.frictionPa)} Pa</dd></div><div><dt>Liitmikud ja väljavool</dt><dd>−{fmt(calculation.localPa)} Pa</dd></div><div><dt>Ruumi alarõhk</dt><dd>−{fmt(project.environment.roomDepressionPa)} Pa</dd></div><div className="balance-total"><dt>Kasutatav tõmme</dt><dd>{fmt(calculation.availablePa)} Pa</dd></div></dl><button className="text-button" onClick={() => setShowLosses(v => !v)}><Layers size={14} />{showLosses ? 'Peida detailide kaod' : 'Vaata detailide kadusid'}<ChevronDown size={14} /></button></section>
          <section className="panel installation-card"><div className="panel-header"><h2>Paigaldus ja tuleohutus</h2><AlertTriangle size={17} /></div><p>{sceneInstallation.checks.filter(check => check.state === "issue").length + sceneIssues.length} geomeetria- või piirväärtuse märkust</p><button className="text-button" onClick={() => setShowInstallation(true)}>Ava paigalduskontroll ja seaded</button></section><section className="temperature-card panel"><Thermometer size={18} /><div><span>Suitsugaas suudmes</span><strong>{fmt(calculation.outletC, 0)} °C</strong><small>Gaasi temperatuur; kondensatsioonikontroll lisandub.</small></div></section>
        </aside>
      </div>

      {(issues.length > 0 || calculation.warnings.length > 0) && <section className="issues-panel"><AlertTriangle size={19} /><div><strong>Lahenduse tähelepanekud</strong>{calculation.warnings.map(w => <p key={w}>{w}</p>)}{issues.map((issue, i) => <button key={`${issue.id}-${i}`} onClick={() => selectPart(issue.id)}>{issue.message}</button>)}</div></section>}
      {showLosses && <section className="losses-panel panel"><div className="panel-header"><h2>Detailide arvutus</h2><button className="icon-button" aria-label="Sulge detailide arvutus" onClick={() => setShowLosses(false)}><X size={17} /></button></div><div className="table-scroll"><table><thead><tr><th>Detail</th><th>Pikkus</th><th>Kõrguse muutus</th><th>Temp. sisse / välja</th><th>Hõõrdekadu</th><th>Kohtkadu</th><th>Kiirus</th><th>Re</th></tr></thead><tbody>{calculation.parts.map(p => <tr key={p.id} onClick={() => selectPart(p.id)}><td>{p.label}</td><td>{fmt(p.lengthM, 2)} m</td><td>{fmt(p.riseM, 2)} m</td><td>{fmt(p.inletC, 0)} / {fmt(p.outletC, 0)} °C</td><td>{fmt(p.frictionPa, 2)} Pa</td><td>{fmt(p.localPa, 2)} Pa</td><td>{fmt(p.velocityMs, 2)} m/s</td><td>{fmt(p.reynolds, 0)}</td></tr>)}</tbody></table></div></section>}
      <footer className="workspace-footer"><span><Info size={14} />Paigalduskontroll võrdleb mudelit sisestatud tootjapiiridega. Tõmbearvutus on hinnanguline.</span><button onClick={() => setShowMethod(true)}>Meetod ja allikad</button></footer>
    </main>

    {toast && <div className="toast" role="status"><Info size={17} /><span>{toast}</span><button aria-label="Sulge teade" onClick={() => setToast('')}><X size={15} /></button></div>}
    {showMaterials && <Modal title="Komponentide nimekiri" onClose={() => setShowMaterials(false)}>
      {productSystemSelector('Moodulkorstna tooteseeria')}
      {previewSolution?.dw50 && <p>Loend näitab kõrguse eelvaate komponente.</p>}
      <p>{isVilpra ? 'Koodid pärinevad Vilpra kataloogist. Kandidaadiks märgitud read vajavad joonise, mõõtude või kinnituse sobitamist. Laoseisu küsi edasimüüjalt.' : 'Loend uueneb koos mudeliga. Tootekoodide kuvamiseks vali tooteseeria.'}</p>
      {isVilpra && <p><a href={VILPRA.catalog} target="_blank" rel="noreferrer">Vilpra kataloog</a> · <a href={VILPRA.dealer} target="_blank" rel="noreferrer">Eesti edasimüüja</a>{sceneInstallation.topSupport?.roofBrace && <> · <a href={VILPRA.roofBraceCatalog} target="_blank" rel="noreferrer">Teleskooptoe joonis</a></>}</p>}
      {sceneInstallation.rows.length ? <>
        <div className="table-scroll material-table"><table><thead><tr><th>Komponent</th><th>Mõõt / kirjeldus</th>{isVilpra && <th>Tootekood</th>}<th>Kogus</th></tr></thead><tbody>
          {sceneInstallation.rows.map(row => <tr key={JSON.stringify([row.name, row.detail, row.code, row.note])}><td>{row.name}</td><td>{row.detail}{row.note && <small>{row.note}</small>}</td>{isVilpra && <td>{row.code ? <code>{row.code}</code> : '—'}</td>}<td>{row.quantity}</td></tr>)}
        </tbody></table></div>
        <button className="button materials-export" onClick={exportMaterials}><Download size={16} />Laadi alla CSV</button>
      </> : <p>Lisa toruteele detailid või lahenda läbiviigu juures kuvatud mõõduviga.</p>}
    </Modal>}
    {showInstallation && <Modal title="Paigalduskontroll ja seaded" onClose={() => setShowInstallation(false)}>
      {productSystemSelector('Moodulkorstna tooteseeria')}
      {isVilpra && <Section title="Vilpra DW50 paigaldusprofiil" description="Vali tarnitava toote märgistuse ja juhendis kirjeldatud paigaldusviisi järgi. Rakendus võrdleb mudelit valitud profiiliga.">
        <label className="field"><span className="field-name">Märgistus ja paigaldusviis</span><span className="select-wrap"><select value={installationSettings.vilpraClearance ?? ''}
          onChange={event => setInstallation({ vilpraClearance: event.target.value === 'g50' || event.target.value === 'g100' ? event.target.value : undefined })}>
          <option value="">Märgistus või paigaldusviis teadmata</option>
          <option value="g50">T600 N1 W G50 · ventileeritav</option>
          <option value="g100">T600 N1 W G100 · isoleeritud</option>
        </select><ChevronDown size={15} /></span></label>
        <p><a href={VILPRA.guide} target="_blank" rel="noreferrer">Vilpra DW50 paigaldusjuhend, v. 2016-10</a> · <a href={VILPRA.product} target="_blank" rel="noreferrer">Tootja DW50 ülevaade</a></p>
      </Section>}
      <Section title="Kinnitused ja kondensaat" description="3D-vaade ja nimekiri näitavad kavandatud tarvikuid. Kinnitusvahe on paigutuse sisend.">
        <label className="checkbox-field"><input type="checkbox" checked={installationSettings.showSupports} onChange={e => setInstallation({ showSupports: e.target.checked })} />Kandekonsool ja seinakinnitused</label>
        <label className="checkbox-field"><input type="checkbox" checked={installationSettings.collector} onChange={e => setInstallation({ collector: e.target.checked })} />Kondensaadikoguja väliskolmiku all</label>
        <Field label="Kinnitusvahe kavandis" value={installationSettings.layoutSpacingM} min={0.3} max={5} unit="m" onChange={layoutSpacingM => setInstallation({ layoutSpacingM })} />
      </Section>
      <Section title="Katuse ja räästa ohutusvahe" description="Vahe on mõõdetud toru välispinnast 3D-katuse ja räästani. Räästakasti ja varjatud kihtide kaugused tuleb üle mõõta.">
        <label className="field"><span className="field-name">Katuse ja räästa materjal</span><span className="select-wrap"><select value={installationSettings.roofMaterial ?? 'unknown'} onChange={e => setInstallation({ roofMaterial: e.target.value as InstallationSettings['roofMaterial'] })}><option value="unknown">Teadmata</option><option value="combustible">Sisaldab põlevaid kihte</option><option value="noncombustible">Mittepõlev</option></select><ChevronDown size={15} /></span></label>
        <Field label="Täiendav nõutav vahe katusest ja räästast" value={installationSettings.roofClearanceMm ?? 0} min={0} max={2000} step={5} unit="mm" onChange={roofClearanceMm => setInstallation({ roofClearanceMm })} />
      </Section>
      <Section title="Suudme kõrgus katuse suhtes" description={isVilpra ? 'Vilpra kõrguse otsing kasutab 3D-katuse kuju ja katusekatte tüüpi. Lähedaste takistuste korral sisesta projektis määratud rangem piir.' : undefined}>
        {isVilpra && <label className="field"><span className="field-name">Katuse pealmine kate</span><span className="select-wrap"><select value={installationSettings.roofCover ?? ''} onChange={event => {
          const value = event.target.value;
          setInstallation({ roofCover: value === 'standard' || value === 'combustible' ? value : undefined });
        }}><option value="">Teadmata · kasuta põleva katte piiri</option><option value="standard">Tavaline kate, nt plekk või kivi</option><option value="combustible">Põlev kate, nt puit või roog</option></select><ChevronDown size={15} /></span></label>}
        <Field label="Täiendav vähim kõrgus katusepinnast püstsuunas" value={installationSettings.outletAboveRoofM ?? 0} min={0} max={10} unit="m" onChange={outletAboveRoofM => setInstallation({ outletAboveRoofM })} />
        {isVilpra && <p><a href={OUTLET_HEIGHT_GUIDE} target="_blank" rel="noreferrer">Päästeameti juhend, ptk 4.5</a></p>}
      </Section>
      <Section title={isVilpra ? 'Sein ja täiendavad piirväärtused' : 'Tootja juhendi andmed'} description={isVilpra ? 'Määra seinamaterjal ning sisesta vajadusel rangemad piirid või ühendustoru tootja andmed. Null jätab kehtima valitud profiili piirid.' : 'Sisesta selle paigalduse kohta tootesüsteemi juhendis antud mõõdud. Null jätab võrdluse ootele.'}>
        {!isVilpra && <label className="field"><span className="field-name">Tootesüsteem ja juhendi viide</span><input maxLength={200} value={installationSettings.instructions} onChange={e => setInstallation({ instructions: e.target.value })} /></label>}
        <label className="field"><span className="field-name">Seina materjal</span><span className="select-wrap"><select value={installationSettings.wallMaterial} onChange={e => setInstallation({ wallMaterial: e.target.value as InstallationSettings['wallMaterial'] })}><option value="unknown">Teadmata</option><option value="combustible">Sisaldab põlevaid kihte</option><option value="noncombustible">Mittepõlev</option></select><ChevronDown size={15} /></span></label>
        <div className="field-grid">
          <Field label="Tsentreeritud ava läbimõõt / kitsaim laius" value={installationSettings.openingMm} min={0} max={4000} step={10} unit="mm" onChange={openingMm => setInstallation({ openingMm })} />
          <Field label="Läbiviigu nõutav külgvahe" value={installationSettings.penetrationClearanceMm} min={0} max={2000} step={5} unit="mm" onChange={penetrationClearanceMm => setInstallation({ penetrationClearanceMm })} />
          <Field label="Suitsutoru nõutav vahe põlevast seinast" value={installationSettings.connectorClearanceMm} min={0} max={2000} step={5} unit="mm" onChange={connectorClearanceMm => setInstallation({ connectorClearanceMm })} />
          <Field label="Lubatud kinnituste kõrgusvahe" value={installationSettings.supportLimitM} min={0} max={10} unit="m" onChange={supportLimitM => setInstallation({ supportLimitM })} />
          <Field label="Lubatud toestamata kõrgus" value={installationSettings.unsupportedLimitM} min={0} max={10} unit="m" onChange={unsupportedLimitM => setInstallation({ unsupportedLimitM })} />
        </div>
      </Section>
      <Section title="Kontrollitulemused" description={previewSolution?.dw50 ? 'Tulemused käivad 3D-eelvaate kohta.' : 'Programm kontrollib mudeli mõõte ja piirväärtusi. Paigaldusprojekti sobivuse kinnitab valitud süsteemi juhendi ja Eesti nõuete järgi pädev spetsialist.'}>
        <ul className="installation-checks">{[...sceneIssues.map(issue => ({ state: 'issue', text: issue.message })), ...sceneInstallation.checks].map(check => <li key={check.text} data-state={check.state}><strong>{check.state === 'issue' ? 'Märkus' : check.state === 'checked' ? 'Võrreldud' : 'Vajab kontrolli'}</strong> {check.text}</li>)}</ul>
        <p><a href={INSTALLATION_SOURCES.law} target="_blank" rel="noreferrer">Tuleohutuse seadus § 8</a> · <a href={INSTALLATION_SOURCES.standard} target="_blank" rel="noreferrer">EVS 812-3</a>{!isVilpra && <> · <a href={INSTALLATION_SOURCES.example} target="_blank" rel="noreferrer">Tootja juhendi näide</a></>}</p>
      </Section>
    </Modal>}
    {showMethod && <Modal title="Arvutusmeetod ja eeldused" onClose={() => setShowMethod(false)}><p>Esimene versioon arvutab soojenenud süsteemi hinnangulise püsirežiimi ühe sisestatud suitsugaaside massivoolu korral.</p><div className="formula-card">Kasutatav tõmme = kõrgusest tekkiv tõmme − hõõrdekaod − kohtkaod − ruumi alarõhk</div><h3>Arvutus lõikude kaupa</h3><p>Tihedus: ρ = p / (287,05 · T). Kõrgusest tekkiv rõhk: g · (ρõhk − ρgaas) · Δh. Hõõrdekadu arvutatakse Darcy–Weisbachi valemiga. Laminaarses voolus f = 64/Re, turbulentses Haalandi lähend; üleminekualas 2300–4000 lineaarne ühendus.</p><p>Jahtumine: Tout = Tamb + (Tin − Tamb) · exp(−U′ · L / (ṁ · cp)). Integreerimissamm on kuni 5 cm. U′ on sisestatav lineaarne soojusläbivus; 3D-soojustuse paksus muudab välismõõtu. U′ tuleb valida eraldi.</p><p>Kohtkadu: ζ · ρ · v² / 2, viidatud detaili väljundi kiirusele. Üldised ζ-väärtused ja soojusläbivused on näidise eeldused. Ristlõike muutus vajab eraldi üleminekut.</p><h3>Kõrguse otsing</h3><p>Muudame valitud viimase vertikaalse sirge pikkust vahemikus 0,05–20 m. Esmalt skannime 10 cm sammuga ning esimeses sihti ületavas vahemikus täpsustame poolitusmeetodil. Tulemus ümardatakse sentimeetrini üles. Selle täpsusega esitus ei tähenda sentimeetritäpset füüsikalist prognoosi.</p><h3>Tulemuse kasutamine</h3><p>Mudel ei arvuta külmkäivitust, tuult, kütuse põlemist, kondensatsiooni ega hoone enda korstnaefekti. Ruumi alarõhk on käsitsi sisestatav. Võrdlus kasutab salvestatud variantide puhul praeguse projekti keskkonda.</p><p>Katusekokkupõrge on geomeetriline tähelepanek. Tootepõhine läbiviik, ohutuskujad, suudmekõrguse nõuded, toed ja kinnitused vajavad eraldi kontrolli. See versioon ei ole täielik EN 13384 arvutus ega paigalduse vastavustõend.</p><h3>Allikad</h3><ul><li><a href="https://nvlpubs.nist.gov/nistpubs/TechnicalNotes/NIST.TN.2206.pdf" target="_blank" rel="noreferrer">NIST: toruliitmike rõhukadude ülevaade</a></li><li><a href="https://handbook.ashrae.org/Handbooks/F21/SI/f21_ch21/F21_Ch21_si.aspx" target="_blank" rel="noreferrer">ASHRAE: Darcy–Weisbach ja kohtkaod</a></li><li><a href="https://www.dovrepeisen.no/Documents/03_28349_000%20-%2040CBS_V2%20NL-EN-FR-DE-ES-IT-NO.pdf#page=44" target="_blank" rel="noreferrer">Dovre 40CBS/V2 juhend</a></li><li><a href="https://www.dovrepeisen.no/Documents/VEdovner/40-45/dovre-40cbs-monteringsanvisning.pdf#page=42" target="_blank" rel="noreferrer">Dovre 40CBS varasem juhend</a></li></ul></Modal>}
    {showVariants && <Modal title="Võrdle lahendusi" onClose={() => setShowVariants(false)}><p>Salvestatud variante arvutatakse praeguse projekti keskkonnatingimustes: õues {project.environment.outsideC} °C, ruumi alarõhk {project.environment.roomDepressionPa} Pa. Geomeetria ja seadme andmed jäävad iga variandi omadeks.</p><div className="variants-grid"><VariantCard title={`${project.name} · praegune`} project={project} calculation={calculation} />{variants.map(v => <VariantCard key={v.id} title={v.project.name} project={v.project} calculation={calculate({ ...v.project, environment: project.environment })} actions={<><button className="button" onClick={() => { change(() => structuredClone(v.project)); setSelectedId(null); setShowVariants(false); setToast('Salvestatud variant avatud.'); }}><FolderOpen size={14} />Ava</button><button className="icon-button danger" aria-label={`Kustuta variant ${v.project.name}`} onClick={() => setVariants(list => list.filter(item => item.id !== v.id))}><Trash2 size={15} /></button></>} />)}</div>{!variants.length && <div className="empty-variants"><Copy size={24} /><p>Salvesta esimene variant, muuda lahendust ja ava võrdlus uuesti.</p><button className="button" onClick={saveVariant}><Save size={15} />Salvesta praegune variant</button></div>}</Modal>}
  </div>;
}

function VariantCard({ title, project, calculation, actions }: { title: string; project: Project; calculation: Calculation; actions?: ReactNode }) {
  return <article className="variant-card"><h3>{title}</h3><p>{project.appliance.name}</p><strong>{calculation.valid ? fmt(calculation.availablePa) : '—'} <span>Pa</span></strong><dl><div><dt>Vertikaalne kõrgus</dt><dd>{fmt(calculation.heightM, 2)} m</dd></div><div><dt>Torutee</dt><dd>{fmt(calculation.lengthM, 2)} m</dd></div><div><dt>Sihttõmme</dt><dd>{fmt(project.appliance.targetPa, 0)} Pa</dd></div><div><dt>Gaas suudmes</dt><dd>{fmt(calculation.outletC, 0)} °C</dd></div></dl>{actions && <div className="variant-actions">{actions}</div>}</article>;
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} className="modal" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-label={title}><div className="modal-inner"><div className="modal-header"><h2>{title}</h2><button className="icon-button" aria-label="Sulge aken" onClick={onClose}><X size={20} /></button></div><div className="modal-content">{children}</div></div></dialog>;
}



