import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X, FlaskConical, ChevronDown, ChevronUp } from 'lucide-react';
import type { SaveSoilAnalysisInput } from '../../db/database';
import type {
  Field,
  SoilAnalysis,
  SoilDepthClass,
  SoilDrainageClass,
  SoilSlopeClass,
} from '../../types';
import {
  SOIL_DEPTH_CLASS_LABELS,
  SOIL_DRAINAGE_CLASS_LABELS,
  SOIL_SAMPLE_DEPTHS,
  SOIL_SLOPE_CLASS_LABELS,
  SOIL_TEXTURES,
  evaluateLime,
  evaluateOrganicMatter,
  evaluatePh,
  evaluatePhosphorus,
  evaluatePotassium,
  evaluateSalinity,
  readMicroElementValue,
  type SoilRatingLevel,
} from '../../utils/soilEvaluator';
import {
  PHOSPHORUS_UNIT_OPTIONS,
  POTASSIUM_UNIT_OPTIONS,
  SALINITY_UNIT_OPTIONS,
  classifyTextureFromSaturationPercent,
  convertPhosphorusToKgP2O5PerDekar,
  convertPotassiumToKgK2OPerDekar,
  convertSalinityToEceMsCm,
  type PhosphorusInputUnit,
  type PotassiumInputUnit,
  type SalinityInputUnit,
} from '../../utils/soilUnitConverters';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';

interface SoilAnalysisFormProps {
  open: boolean;
  fields: Field[];
  defaultFieldId?: string | null;
  initialAnalysis?: SoilAnalysis | null;
  onClose: () => void;
  onSave: (input: SaveSoilAnalysisInput) => Promise<void> | void;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseOptionalNumber(val: string): number | undefined {
  const cleaned = val.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

function MiniEvalBadge({
  level,
  label,
}: {
  level: SoilRatingLevel;
  label: string;
}) {
  const cls =
    level === 'ideal'
      ? 'bg-emerald-100 text-emerald-800'
      : level === 'warning'
        ? 'bg-amber-100 text-amber-900'
        : 'bg-red-100 text-red-800';
  return (
    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${cls}`}>
      {label}
    </span>
  );
}

export function SoilAnalysisForm({
  open,
  fields,
  defaultFieldId = null,
  initialAnalysis = null,
  onClose,
  onSave,
}: SoilAnalysisFormProps) {
  const isEditing = Boolean(initialAnalysis);
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const [fieldId, setFieldId] = useState('');
  const [analysisDate, setAnalysisDate] = useState(getTodayIso());
  const [labName, setLabName] = useState('');
  const [sampleDepthCm, setSampleDepthCm] = useState(SOIL_SAMPLE_DEPTHS[0]);
  const [texture, setTexture] = useState('');
  const [saturationPercent, setSaturationPercent] = useState('');

  const [ph, setPh] = useState('');
  const [organicMatter, setOrganicMatter] = useState('');
  const [phosphorus, setPhosphorus] = useState('');
  const [phosphorusUnit, setPhosphorusUnit] = useState<PhosphorusInputUnit>('kg_p2o5_da');
  const [potassium, setPotassium] = useState('');
  const [potassiumUnit, setPotassiumUnit] = useState<PotassiumInputUnit>('kg_k2o_da');
  const [lime, setLime] = useState('');
  const [salinity, setSalinity] = useState('');
  const [salinityUnit, setSalinityUnit] = useState<SalinityInputUnit>('ece_ms_cm');

  const [showExtras, setShowExtras] = useState(false);
  const [nitrogen, setNitrogen] = useState('');
  const [sulfur, setSulfur] = useState('');
  const [fe, setFe] = useState('');
  const [zn, setZn] = useState('');
  const [mn, setMn] = useState('');
  const [cu, setCu] = useState('');
  const [boron, setBoron] = useState('');
  const [soilDepthClass, setSoilDepthClass] = useState<SoilDepthClass | ''>('');
  const [drainageClass, setDrainageClass] = useState<SoilDrainageClass | ''>('');
  const [slopeClass, setSlopeClass] = useState<SoilSlopeClass | ''>('');
  const [costTry, setCostTry] = useState('');
  const [recommendations, setRecommendations] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialAnalysis) {
      const feVal = readMicroElementValue(initialAnalysis.microElements, 'Fe');
      const znVal = readMicroElementValue(initialAnalysis.microElements, 'Zn');
      const mnVal = readMicroElementValue(initialAnalysis.microElements, 'Mn');
      const cuVal = readMicroElementValue(initialAnalysis.microElements, 'Cu');
      const bVal = readMicroElementValue(initialAnalysis.microElements, 'B');
      const hasExtras =
        initialAnalysis.nitrogenPercent !== undefined ||
        initialAnalysis.sulfurPpm !== undefined ||
        Boolean(initialAnalysis.soilDepthClass) ||
        Boolean(initialAnalysis.drainageClass) ||
        Boolean(initialAnalysis.slopeClass) ||
        feVal !== undefined ||
        znVal !== undefined ||
        mnVal !== undefined ||
        cuVal !== undefined ||
        bVal !== undefined;

      setFieldId(initialAnalysis.fieldId);
      setAnalysisDate(initialAnalysis.analysisDate || getTodayIso());
      setLabName(initialAnalysis.labName ?? '');
      setSampleDepthCm(initialAnalysis.sampleDepthCm || SOIL_SAMPLE_DEPTHS[0]);
      setTexture(initialAnalysis.texture ?? '');
      setSaturationPercent('');
      setPh(initialAnalysis.ph !== undefined ? String(initialAnalysis.ph) : '');
      setOrganicMatter(
        initialAnalysis.organicMatterPercent !== undefined
          ? String(initialAnalysis.organicMatterPercent)
          : '',
      );
      setPhosphorus(
        initialAnalysis.phosphorus !== undefined ? String(initialAnalysis.phosphorus) : '',
      );
      setPhosphorusUnit('kg_p2o5_da');
      setPotassium(
        initialAnalysis.potassium !== undefined ? String(initialAnalysis.potassium) : '',
      );
      setPotassiumUnit('kg_k2o_da');
      setLime(
        initialAnalysis.limePercent !== undefined
          ? String(initialAnalysis.limePercent)
          : '',
      );
      setSalinity(
        initialAnalysis.salinityEc !== undefined ? String(initialAnalysis.salinityEc) : '',
      );
      setSalinityUnit('ece_ms_cm');
      setShowExtras(hasExtras);
      setNitrogen(
        initialAnalysis.nitrogenPercent !== undefined
          ? String(initialAnalysis.nitrogenPercent)
          : '',
      );
      setSulfur(
        initialAnalysis.sulfurPpm !== undefined
          ? String(initialAnalysis.sulfurPpm)
          : '',
      );
      setFe(feVal !== undefined ? String(feVal) : '');
      setZn(znVal !== undefined ? String(znVal) : '');
      setMn(mnVal !== undefined ? String(mnVal) : '');
      setCu(cuVal !== undefined ? String(cuVal) : '');
      setBoron(bVal !== undefined ? String(bVal) : '');
      setSoilDepthClass(initialAnalysis.soilDepthClass ?? '');
      setDrainageClass(initialAnalysis.drainageClass ?? '');
      setSlopeClass(initialAnalysis.slopeClass ?? '');
      setCostTry(
        initialAnalysis.costTry !== undefined ? String(initialAnalysis.costTry) : '',
      );
      setRecommendations(initialAnalysis.recommendations ?? '');
      setErrorMsg(null);
      setSubmitting(false);
      return;
    }

    setFieldId(defaultFieldId || actionableFields[0]?.id || '');
    setAnalysisDate(getTodayIso());
    setLabName('');
    setSampleDepthCm(SOIL_SAMPLE_DEPTHS[0]);
    setTexture('');
    setSaturationPercent('');
    setPh('');
    setOrganicMatter('');
    setPhosphorus('');
    setPhosphorusUnit('kg_p2o5_da');
    setPotassium('');
    setPotassiumUnit('kg_k2o_da');
    setLime('');
    setSalinity('');
    setSalinityUnit('ece_ms_cm');
    setShowExtras(false);
    setNitrogen('');
    setSulfur('');
    setFe('');
    setZn('');
    setMn('');
    setCu('');
    setBoron('');
    setSoilDepthClass('');
    setDrainageClass('');
    setSlopeClass('');
    setCostTry('');
    setRecommendations('');
    setErrorMsg(null);
    setSubmitting(false);
  }, [open, defaultFieldId, initialAnalysis, actionableFields]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const phNum = parseOptionalNumber(ph);
  const omNum = parseOptionalNumber(organicMatter);
  const pRawNum = parseOptionalNumber(phosphorus);
  const kRawNum = parseOptionalNumber(potassium);
  const limeNum = parseOptionalNumber(lime);
  const ecRawNum = parseOptionalNumber(salinity);

  const pNum =
    pRawNum !== undefined
      ? convertPhosphorusToKgP2O5PerDekar(pRawNum, phosphorusUnit)
      : undefined;
  const kNum =
    kRawNum !== undefined
      ? convertPotassiumToKgK2OPerDekar(kRawNum, potassiumUnit)
      : undefined;
  const ecNum =
    ecRawNum !== undefined
      ? convertSalinityToEceMsCm(ecRawNum, salinityUnit)
      : undefined;

  const phEval = phNum !== undefined ? evaluatePh(phNum) : null;
  const omEval = omNum !== undefined ? evaluateOrganicMatter(omNum) : null;
  const pEval = pNum !== undefined ? evaluatePhosphorus(pNum) : null;
  const kEval = kNum !== undefined ? evaluatePotassium(kNum) : null;
  const limeEval = limeNum !== undefined ? evaluateLime(limeNum) : null;
  const ecEval = ecNum !== undefined ? evaluateSalinity(ecNum) : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fieldId) {
      setErrorMsg('Lütfen analiz kaydının ait olduğu tarlayı seçin.');
      return;
    }

    const microElements: Record<string, number> = {};
    const feNum = parseOptionalNumber(fe);
    const znNum = parseOptionalNumber(zn);
    const mnNum = parseOptionalNumber(mn);
    const cuNum = parseOptionalNumber(cu);
    const bNum = parseOptionalNumber(boron);
    const nNum = parseOptionalNumber(nitrogen);
    const sNum = parseOptionalNumber(sulfur);
    if (feNum !== undefined) microElements['Fe (Demir)'] = feNum;
    if (znNum !== undefined) microElements['Zn (Çinko)'] = znNum;
    if (mnNum !== undefined) microElements['Mn (Mangan)'] = mnNum;
    if (cuNum !== undefined) microElements['Cu (Bakır)'] = cuNum;
    if (bNum !== undefined) microElements['B (Bor)'] = bNum;

    const hasAnyValue =
      phNum !== undefined ||
      omNum !== undefined ||
      pNum !== undefined ||
      kNum !== undefined ||
      limeNum !== undefined ||
      ecNum !== undefined ||
      nNum !== undefined ||
      sNum !== undefined ||
      Boolean(soilDepthClass) ||
      Boolean(drainageClass) ||
      Boolean(slopeClass) ||
      Object.keys(microElements).length > 0 ||
      Boolean(texture);

    if (!hasAnyValue) {
      setErrorMsg('Lütfen en az bir toprak analizi parametresi (pH, organik madde vb.) girin.');
      return;
    }

    setSubmitting(true);
    try {
      const costNum = parseOptionalNumber(costTry);
      await onSave({
        id: initialAnalysis?.id,
        fieldId,
        analysisDate,
        labName: labName.trim() || undefined,
        sampleDepthCm,
        ph: phNum,
        organicMatterPercent: omNum,
        phosphorus: pNum,
        potassium: kNum,
        limePercent: limeNum,
        salinityEc: ecNum,
        texture: texture || undefined,
        nitrogenPercent: nNum,
        sulfurPpm: sNum,
        soilDepthClass: soilDepthClass || undefined,
        drainageClass: drainageClass || undefined,
        slopeClass: slopeClass || undefined,
        microElements: Object.keys(microElements).length > 0 ? microElements : undefined,
        recommendations: recommendations.trim() || undefined,
        costTry: costNum !== undefined && costNum > 0 ? costNum : undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Toprak analizi kaydedilirken hata oluştu.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="soil-form-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <FlaskConical className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="soil-form-title"
                className="text-base font-bold text-stone-900 sm:text-lg"
              >
                {isEditing ? 'Toprak Analizini Düzenle' : 'Toprak Analizi Sonucu Ekle'}
              </h2>
              <p className="text-xs text-stone-500">
                Girilen değerler Türkiye toprak standartlarına göre anında yorumlanır
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Toprak analizi formunu kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Tarla, Tarih, Laboratuvar */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Tarla
                </label>
                {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
                  <div className="mt-1">
                    <SearchableFieldSingleSelect
                      fields={actionableFields}
                      value={fieldId}
                      onChange={setFieldId}
                      title="Analiz Tarlasını Seçin"
                      ariaLabel="Analiz tarlası"
                      buttonClassName="h-10 w-full border-stone-300"
                      testId="soil-form-searchable-field-select"
                    />
                  </div>
                ) : (
                  <select
                    aria-label="Analiz tarlası"
                    value={fieldId}
                    onChange={(e) => setFieldId(e.target.value)}
                    required
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    {actionableFields.length === 0 && (
                      <option value="">Önce tarla ekleyin</option>
                    )}
                    {actionableFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.customName} ({f.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Analiz Tarihi
                </label>
                <input
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  aria-label="Analiz tarihi"
                  value={analysisDate}
                  onChange={(e) => setAnalysisDate(e.target.value)}
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Laboratuvar Adı (Opsiyonel)
                </label>
                <input
                  type="text"
                  maxLength={CLOUD_SCHEMA_LIMITS.LAB_NAME_MAX}
                  aria-label="Laboratuvar adı"
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  placeholder="Örn: Konya Ziraat Odası Lab."
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Derinlik
                  </label>
                  <select
                    aria-label="Numune derinliği"
                    value={sampleDepthCm}
                    onChange={(e) => setSampleDepthCm(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-2 text-xs focus:border-emerald-600 focus:outline-none"
                  >
                    {SOIL_SAMPLE_DEPTHS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Bünye (Tekstür)
                  </label>
                  <select
                    aria-label="Toprak bünyesi"
                    value={texture}
                    onChange={(e) => {
                      setTexture(e.target.value);
                      setSaturationPercent('');
                    }}
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-2 text-xs focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="">Seçilmedi</option>
                    {SOIL_TEXTURES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="number"
                      step="1"
                      min="10"
                      max="150"
                      aria-label="Saturasyon yüzdesi"
                      value={saturationPercent}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSaturationPercent(val);
                        const num = parseOptionalNumber(val);
                        if (num !== undefined) {
                          const inferred = classifyTextureFromSaturationPercent(num);
                          if (inferred) setTexture(inferred);
                        }
                      }}
                      placeholder="Saturasyon %"
                      className="h-7 w-24 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] focus:border-emerald-600 focus:bg-white focus:outline-none"
                    />
                    <span className="text-[10px] text-stone-500">
                      % doygunluktan seç
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 6 Temel Kimyasal Parametre */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/35 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Standart Toprak Verimlilik Değerleri
              </p>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">pH</label>
                    {phEval && (
                      <MiniEvalBadge level={phEval.level} label={phEval.statusLabel} />
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="14"
                    aria-label="Toprak pH değeri"
                    value={ph}
                    onChange={(e) => setPh(e.target.value)}
                    placeholder="Örn: 7.2"
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Organik Madde (%)
                    </label>
                    {omEval && (
                      <MiniEvalBadge level={omEval.level} label={omEval.statusLabel} />
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={CLOUD_SCHEMA_LIMITS.PERCENT_MAX}
                    aria-label="Organik madde yüzdesi"
                    value={organicMatter}
                    onChange={(e) => setOrganicMatter(e.target.value)}
                    placeholder="Örn: 1.45"
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Fosfor (P₂O₅ / P)
                    </label>
                    {pEval && (
                      <MiniEvalBadge level={pEval.level} label={pEval.statusLabel} />
                    )}
                  </div>
                  <div className="mt-1 flex gap-1">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Fosfor miktarı"
                      value={phosphorus}
                      onChange={(e) => setPhosphorus(e.target.value)}
                      placeholder={phosphorusUnit === 'kg_p2o5_da' ? 'Örn: 5.4' : 'Örn: 18'}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                    <select
                      aria-label="Fosfor birimi"
                      value={phosphorusUnit}
                      onChange={(e) => setPhosphorusUnit(e.target.value as PhosphorusInputUnit)}
                      className="h-10 w-24 shrink-0 rounded-xl border border-stone-300 bg-stone-50 px-1.5 text-[11px] font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
                    >
                      {PHOSPHORUS_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  {phosphorusUnit !== 'kg_p2o5_da' && pNum !== undefined && (
                    <p
                      data-testid="phosphorus-converted-preview"
                      className="mt-1 text-[10px] font-semibold text-emerald-800"
                    >
                      → Standart kayıt: {pNum.toLocaleString('tr-TR')} kg P₂O₅/da
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Potasyum (K₂O / K)
                    </label>
                    {kEval && (
                      <MiniEvalBadge level={kEval.level} label={kEval.statusLabel} />
                    )}
                  </div>
                  <div className="mt-1 flex gap-1">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Potasyum miktarı"
                      value={potassium}
                      onChange={(e) => setPotassium(e.target.value)}
                      placeholder={potassiumUnit === 'kg_k2o_da' ? 'Örn: 48.0' : 'Örn: 160'}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                    <select
                      aria-label="Potasyum birimi"
                      value={potassiumUnit}
                      onChange={(e) => setPotassiumUnit(e.target.value as PotassiumInputUnit)}
                      className="h-10 w-24 shrink-0 rounded-xl border border-stone-300 bg-stone-50 px-1.5 text-[11px] font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
                    >
                      {POTASSIUM_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  {potassiumUnit !== 'kg_k2o_da' && kNum !== undefined && (
                    <p
                      data-testid="potassium-converted-preview"
                      className="mt-1 text-[10px] font-semibold text-emerald-800"
                    >
                      → Standart kayıt: {kNum.toLocaleString('tr-TR')} kg K₂O/da
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Kireç % CaCO₃
                    </label>
                    {limeEval && (
                      <MiniEvalBadge level={limeEval.level} label={limeEval.statusLabel} />
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={CLOUD_SCHEMA_LIMITS.PERCENT_MAX}
                    aria-label="Kireç yüzdesi"
                    value={lime}
                    onChange={(e) => setLime(e.target.value)}
                    placeholder="Örn: 18.5"
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Tuzluluk (EC / Tuz)
                    </label>
                    {ecEval && (
                      <MiniEvalBadge level={ecEval.level} label={ecEval.statusLabel} />
                    )}
                  </div>
                  <div className="mt-1 flex gap-1">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Tuzluluk EC değeri"
                      value={salinity}
                      onChange={(e) => setSalinity(e.target.value)}
                      placeholder={
                        salinityUnit === 'ece_us_cm'
                          ? 'Örn: 650'
                          : salinityUnit === 'total_salt_percent'
                            ? 'Örn: 0.12'
                            : 'Örn: 0.85'
                      }
                      className="h-10 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                    <select
                      aria-label="Tuzluluk birimi"
                      value={salinityUnit}
                      onChange={(e) => setSalinityUnit(e.target.value as SalinityInputUnit)}
                      className="h-10 w-24 shrink-0 rounded-xl border border-stone-300 bg-stone-50 px-1.5 text-[11px] font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
                    >
                      {SALINITY_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  {salinityUnit !== 'ece_ms_cm' && ecNum !== undefined && (
                    <p
                      data-testid="salinity-converted-preview"
                      className="mt-1 text-[10px] font-semibold text-emerald-800"
                    >
                      → Standart ECe: {ecNum.toLocaleString('tr-TR')} mS/cm (dS/m)
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Opsiyonel Mikro Elementler, Kükürt, Azot & Arazi Özellikleri */}
            <div className="rounded-2xl border border-stone-200 bg-stone-50/70">
              <button
                type="button"
                onClick={() => setShowExtras((p) => !p)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-stone-700"
              >
                <span>
                  Azot (% N), Kükürt (S), Mikro Elementler (Fe, Zn, Mn, Cu, Bor) &amp; Arazi
                  Özellikleri (Opsiyonel)
                </span>
                {showExtras ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showExtras && (
                <div className="space-y-3 border-t border-stone-200 p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Azot (% N)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.PERCENT_MAX}
                        aria-label="Toplam azot yüzdesi"
                        value={nitrogen}
                        onChange={(e) => setNitrogen(e.target.value)}
                        placeholder="0.12"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Kükürt S (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MAX}
                        aria-label="Kükürt ppm"
                        value={sulfur}
                        onChange={(e) => setSulfur(e.target.value)}
                        placeholder="12.0"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Bor B (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX}
                        aria-label="Bor ppm"
                        value={boron}
                        onChange={(e) => setBoron(e.target.value)}
                        placeholder="0.8"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Fe (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX}
                        aria-label="Demir ppm"
                        value={fe}
                        onChange={(e) => setFe(e.target.value)}
                        placeholder="3.5"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Zn (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX}
                        aria-label="Çinko ppm"
                        value={zn}
                        onChange={(e) => setZn(e.target.value)}
                        placeholder="0.6"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Mn (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX}
                        aria-label="Mangan ppm"
                        value={mn}
                        onChange={(e) => setMn(e.target.value)}
                        placeholder="6.2"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Cu (ppm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX}
                        aria-label="Bakır ppm"
                        value={cu}
                        onChange={(e) => setCu(e.target.value)}
                        placeholder="1.1"
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                  </div>

                  {/* Arazi Fiziksel Özellikleri (Derinlik / Drenaj / Eğim) */}
                  <div className="grid grid-cols-1 gap-3 border-t border-stone-200/80 pt-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Toprak Derinliği
                      </label>
                      <select
                        aria-label="Toprak derinliği sınıfı"
                        value={soilDepthClass}
                        onChange={(e) =>
                          setSoilDepthClass(e.target.value as SoilDepthClass | '')
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      >
                        <option value="">Belirtilmedi</option>
                        {(Object.keys(SOIL_DEPTH_CLASS_LABELS) as SoilDepthClass[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {SOIL_DEPTH_CLASS_LABELS[k]}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Drenaj / Taban Suyu
                      </label>
                      <select
                        aria-label="Drenaj sınıfı"
                        value={drainageClass}
                        onChange={(e) =>
                          setDrainageClass(e.target.value as SoilDrainageClass | '')
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      >
                        <option value="">Belirtilmedi</option>
                        {(Object.keys(SOIL_DRAINAGE_CLASS_LABELS) as SoilDrainageClass[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {SOIL_DRAINAGE_CLASS_LABELS[k]}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Arazi Eğimi
                      </label>
                      <select
                        aria-label="Arazi eğim sınıfı"
                        value={slopeClass}
                        onChange={(e) =>
                          setSlopeClass(e.target.value as SoilSlopeClass | '')
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs"
                      >
                        <option value="">Belirtilmedi</option>
                        {(Object.keys(SOIL_SLOPE_CLASS_LABELS) as SoilSlopeClass[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {SOIL_SLOPE_CLASS_LABELS[k]}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Analiz Maliyeti & Laboratuvar Gübre Tavsiyesi */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Analiz Maliyeti (TL — Opsiyonel)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={CLOUD_SCHEMA_LIMITS.COST_MAX}
                  aria-label="Toprak analizi maliyeti TL"
                  value={costTry}
                  onChange={(e) => setCostTry(e.target.value)}
                  placeholder="Örn: 850"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
                <p className="mt-1 text-[10px] leading-snug text-stone-500">
                  Girilirse Gelir &amp; Gider&apos;e otomatik &quot;Toprak Analizi&quot; gideri olarak yansır.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-700">
                  Laboratuvar Gübre Tavsiyesi / Not (Opsiyonel)
                </label>
                <textarea
                  rows={2}
                  maxLength={CLOUD_SCHEMA_LIMITS.RECOMMENDATIONS_MAX}
                  aria-label="Laboratuvar gübre tavsiyesi"
                  value={recommendations}
                  onChange={(e) => setRecommendations(e.target.value)}
                  placeholder="Örn: Ekimle 20 kg/da DAP, baharda 25 kg/da Üre önerildi..."
                  className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
              >
                {errorMsg}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={submitting || actionableFields.length === 0}
              className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-45"
            >
              {submitting
                ? 'Kaydediliyor...'
                : isEditing
                  ? 'Değişiklikleri Kaydet'
                  : 'Analizi Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
