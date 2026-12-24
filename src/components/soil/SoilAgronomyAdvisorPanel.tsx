import { useEffect, useMemo, useState } from 'react';
import {
  Sprout,
  FlaskConical,
  Droplets,
  Sun,
  BookOpen,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Info,
  RotateCcw,
  ArrowRight,
  Package,
  MapPin,
  Printer,
  PlusCircle,
  Calculator,
} from 'lucide-react';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import {
  AGRONOMIC_REFERENCES,
  COMMERCIAL_FERTILIZER_CATALOG,
  CROP_AGRONOMIC_PROFILES,
  DRYLAND_RAINFALL_BAND_LABELS,
  TURKISH_PROVINCES,
  findAgronomicProfile,
  findNearestTurkishProvince,
  findTurkishProvince,
  getTurkishRegionLabel,
  type IrrigationMode,
  type NutrientRange,
  type TurkishProvinceMeta,
} from '../../constants/agronomicStandards';
import { reverseGeocodeTR } from '../../services/geocodingService';
import {
  evaluateCropSuitabilityForField,
  type CropSuitabilityResult,
  type SuitabilityClassCode,
} from '../../utils/cropSuitabilityEngine';
import { openPrintableFertilizerPrescription } from '../../utils/exportReports';
import {
  generateFertilizerAdvice,
  type AlfalfaStage,
  type ApplicationStepId,
  type ApplicationStepPlan,
  type NutrientBalanceStatus,
  type SelectedFertilizersByStep,
} from '../../utils/fertilizerAdvisor';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';

export interface FertilizerStepPrefill {
  fieldId: string;
  fertilizerType: string;
  applicationStage: string;
  amountPerDekar: number;
  note: string;
}

interface SoilAgronomyAdvisorPanelProps {
  fields: Field[];
  analyses: SoilAnalysis[];
  seasons?: CropSeason[];
  activities?: FieldActivity[];
  selectedFieldFilter: string;
  onRecordFertilizerStep?: (prefill: FertilizerStepPrefill) => void;
  onSimulateCropProfit?: (
    fieldId: string,
    cropId: string,
    irrigationMode: IrrigationMode,
  ) => void;
}

type AdvisorTab = 'crops' | 'fertilizer';
type SuitabilityGroupTab = 'field' | 'perennial';

const FERTILIZER_ID_TO_FORM_OPTION: Record<string, string> = {
  '20-20-0': '20-20-0 Kompoze',
  '20-20-0-zn': '20-20-0 + Zn Kompoze',
  '20-20-0-so3': '20-20-0 + SO3 (Kükürtlü Kompoze)',
  dap: 'DAP (18-46-0)',
  '15-15-15': '15-15-15 Kompoze',
  '15-15-15-zn': '15-15-15 + Zn Kompoze',
  '13-24-12': '13-24-12 + SO3 + Zn (Süper Kompoze)',
  '10-25-10': '10-25-10 + Zn Kompoze',
  map: 'MAP (12-61-0)',
  tsp: 'TSP (%43 P2O5)',
  ure: 'Üre (%46 N)',
  'can-26': 'Amonyum Nitrat / CAN (%26)',
  'amonyum-sulfat': 'Amonyum Sülfat (%21)',
  'an-33': 'Amonyum Nitrat (%33)',
  'uan-32': 'UAN-32 (Sıvı %32 N)',
  'kalsiyum-nitrat': 'Kalsiyum Nitrat',
  'potasyum-sulfat': 'Potasyum Sülfat (%50 K2O)',
  'potasyum-klorur': 'Potasyum Klorür / MOP (%60 K2O)',
};

const CLASS_BADGE_STYLES: Record<SuitabilityClassCode, string> = {
  S1: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  S2: 'bg-sky-100 text-sky-800 border-sky-200',
  S3: 'bg-amber-100 text-amber-900 border-amber-200',
  N: 'bg-red-100 text-red-800 border-red-200',
};

const CLASS_BAR_STYLES: Record<SuitabilityClassCode, string> = {
  S1: 'bg-emerald-600',
  S2: 'bg-sky-600',
  S3: 'bg-amber-500',
  N: 'bg-red-500',
};

const BALANCE_STATUS_META: Record<
  NutrientBalanceStatus,
  { label: string; cls: string }
> = {
  needed: {
    label: 'İhtiyaç Var',
    cls: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  maintenance: {
    label: 'Bakım Dozu',
    cls: 'bg-sky-100 text-sky-900 border-sky-200',
  },
  optional: {
    label: 'Opsiyonel',
    cls: 'bg-stone-100 text-stone-700 border-stone-200',
  },
  within_range: {
    label: 'Hedefte / Yeterli',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  exceeded: {
    label: 'Hedef Aşıldı',
    cls: 'bg-red-100 text-red-800 border-red-200',
  },
  not_required: {
    label: 'Gerekmez',
    cls: 'bg-stone-100 text-stone-700 border-stone-200',
  },
  missing_soil_data: {
    label: 'Analiz Eksik',
    cls: 'bg-stone-100 text-stone-600 border-stone-200',
  },
};

function formatRange(range: NutrientRange, unit: string): string {
  const minStr = range.min.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const maxStr = range.max.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  if (range.min === range.max) {
    return `${maxStr} ${unit}`;
  }
  return `${minStr} – ${maxStr} ${unit}`;
}

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays);
  const d = new Date(utc);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function CropSuitabilityRow({
  item,
  rank,
  expanded,
  onToggleExpand,
  onSelectForFertilizer,
  onSimulateProfit,
}: {
  item: CropSuitabilityResult;
  rank: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectForFertilizer: (cropName: string) => void;
  onSimulateProfit?: (cropId: string) => void;
}) {
  return (
    <div
      data-testid={`crop-suitability-card-${item.cropId}`}
      className="rounded-xl border border-stone-200 bg-white p-3 transition hover:border-emerald-300"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
            #{rank}
          </span>
          <span className="text-base" aria-hidden="true">
            {item.emoji}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-stone-900">
                {item.cropName}
              </span>
              <span
                className={[
                  'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                  CLASS_BADGE_STYLES[item.suitabilityClass],
                ].join(' ')}
              >
                {item.suitabilityLabel} ({item.suitabilityClass})
              </span>
              {item.rotationAdvice && (
                <span
                  className={[
                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    item.rotationAdvice.level === 'good'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : item.rotationAdvice.level === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-red-200 bg-red-50 text-red-800',
                  ].join(' ')}
                >
                  {item.rotationAdvice.badgeLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500">{item.category}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-right">
            <span className="text-base font-extrabold text-stone-900">
              %{item.finalScore}
            </span>
            {(item.rotationMultiplier < 1 ||
              (item.climateScore !== null && item.climateScore < item.soilScore)) && (
              <p className="text-[10px] text-stone-500">
                Toprak: %{item.soilScore}
                {item.climateScore !== null ? ` · İklim: %${item.climateScore}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
          >
            Detay
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Skor Çubuğu */}
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className={[
            'h-full rounded-full transition-all',
            CLASS_BAR_STYLES[item.suitabilityClass],
          ].join(' ')}
          style={{ width: `${item.finalScore}%` }}
        />
      </div>

      {/* Kısıtlayıcı Faktör Özeti (Kapalıyken tek satır) */}
      {!expanded && item.limitingFactors.length > 0 && (
        <p className="mt-1.5 truncate text-[11px] text-amber-800">
          Kısıt: {item.limitingFactors[0]}
        </p>
      )}

      {/* Açılır Şeffaf Parametre Kırılımı */}
      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-stone-100 pt-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {item.breakdown.map((b) => (
              <div
                key={b.key}
                className="rounded-lg border border-stone-200 bg-stone-50/70 p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-stone-800">
                    {b.label} ({b.measuredText})
                  </span>
                  <span
                    className={[
                      'rounded-md border px-1.5 py-0.5 text-[10px] font-bold',
                      CLASS_BADGE_STYLES[b.ratingClass],
                    ].join(' ')}
                  >
                    {b.score}/100
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-stone-600">
                  {b.note}
                </p>
                <p className="mt-0.5 text-[10px] text-stone-400">
                  Kaynak: {b.source}
                </p>
              </div>
            ))}
          </div>

          {item.rotationAdvice && (
            <div
              className={[
                'rounded-lg border p-2.5 text-[11px]',
                item.rotationAdvice.level === 'good'
                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                  : item.rotationAdvice.level === 'warning'
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-red-200 bg-red-50/70 text-red-900',
              ].join(' ')}
            >
              <p className="font-bold">
                Münavebe — {item.rotationAdvice.title}
              </p>
              <p className="mt-0.5 leading-snug">{item.rotationAdvice.message}</p>
              {item.rotationAdvice.recommendation && (
                <p className="mt-1 font-medium">
                  Öneri: {item.rotationAdvice.recommendation}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-stone-600">{item.agronomyNote}</p>
            <div className="flex flex-wrap items-center gap-2">
              {onSimulateProfit &&
                (!item.isPerennial ||
                  item.cropId === 'yonca' ||
                  item.cropId === 'korunga') && (
                  <button
                    type="button"
                    onClick={() => onSimulateProfit(item.cropId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-100"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    Kârlılığı Simüle Et
                  </button>
                )}
              <button
                type="button"
                onClick={() => onSelectForFertilizer(item.cropName)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
              >
                Bu Ürün İçin Gübre Programı
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const BASE_FERT_OPTIONS = COMMERCIAL_FERTILIZER_CATALOG.filter((f) =>
  f.typicalRoles.includes('taban'),
);
const TOP_FERT_OPTIONS = COMMERCIAL_FERTILIZER_CATALOG.filter((f) =>
  f.typicalRoles.includes('ust'),
);
const POTASSIUM_FERT_OPTIONS = COMMERCIAL_FERTILIZER_CATALOG.filter(
  (f) => f.typicalRoles.includes('potasyum') && !f.typicalRoles.includes('taban'),
);

function formatFertilizerSelectOption(
  name: string,
  formulaLabel: string,
  isDefault: boolean,
): string {
  const cleanName = name.trim();
  const suffix = isDefault ? ' ★ Önerilen' : '';
  // Gübre adında zaten formül yüzdesi veya NPK kodu varsa tekrar etme (mobilde taşmayı önler)
  if (cleanName.includes('(')) {
    return `${cleanName}${suffix}`;
  }
  return `${cleanName} (${formulaLabel})${suffix}`;
}

function ApplicationStepCard({
  step,
  onSelectFertilizer,
  onRecordStep,
}: {
  step: ApplicationStepPlan;
  onSelectFertilizer: (stepId: ApplicationStepId, fertId: string) => void;
  onRecordStep?: (step: ApplicationStepPlan) => void;
}) {
  const isCustomSelected = step.selectedFertilizerId !== step.defaultFertilizerId;
  const contributions: string[] = [];
  if (step.suppliedPureN.max > 0) {
    contributions.push(`${formatRange(step.suppliedPureN, 'N')}`);
  }
  if (step.suppliedPureP.max > 0) {
    contributions.push(`${formatRange(step.suppliedPureP, 'P₂O₅')}`);
  }
  if (step.suppliedPureK.max > 0) {
    contributions.push(`${formatRange(step.suppliedPureK, 'K₂O')}`);
  }

  return (
    <div
      data-testid={`fertilizer-step-${step.stepId}`}
      className={[
        'min-w-0 space-y-2.5 overflow-hidden rounded-2xl border p-3.5 text-xs',
        step.warningSeverity === 'critical'
          ? 'border-red-300 bg-red-50/40'
          : step.warning
            ? 'border-amber-300 bg-amber-50/40'
            : 'border-emerald-200 bg-emerald-50/35',
      ].join(' ')}
    >
      {/* Adım Başlığı ve Zamanlama */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
              ADIM {step.stepNumber}
            </span>
            <span className="text-sm font-bold text-stone-900">{step.title}</span>
            {step.isOptional && (
              <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                Opsiyonel / Düşük İhtiyaç
              </span>
            )}
            {isCustomSelected && (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                Özel Seçim
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-stone-500">{step.timingLabel}</p>
        </div>

        {/* Hesaplanan Miktar ve Çuval */}
        <div className="shrink-0 text-right">
          <p
            data-testid={`fertilizer-step-${step.stepId}-rate`}
            className="text-base font-extrabold text-emerald-900"
          >
            {formatRange(step.perDekarKg, 'kg/da')}
          </p>
          <p className="text-[11px] font-semibold text-stone-700">
            Toplam: {formatRange(step.totalFieldKg, 'kg')}
          </p>
          <p className="text-[10px] text-stone-500">
            ≈ {formatRange(step.bags50Kg, 'çuval (50 kg)')}
          </p>
        </div>
      </div>

      {/* İnteraktif Gübre Çeşidi Seçici */}
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-stone-200 bg-white p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:gap-2">
          <label
            htmlFor={`step-fert-select-${step.stepId}`}
            className="shrink-0 text-[11px] font-bold text-stone-700"
          >
            Gübre Çeşidi:
          </label>
          <select
            id={`step-fert-select-${step.stepId}`}
            aria-label={`Adım ${step.stepNumber} gübre seçimi`}
            value={step.selectedFertilizerId}
            onChange={(e) => onSelectFertilizer(step.stepId, e.target.value)}
            className="h-9 w-full min-w-0 max-w-full truncate rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none sm:h-8 sm:max-w-sm"
          >
            <optgroup label="Taban / Kompoze Gübreler (N + P₂O₅)">
              {BASE_FERT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {formatFertilizerSelectOption(
                    f.name,
                    f.formulaLabel,
                    f.id === step.defaultFertilizerId,
                  )}
                </option>
              ))}
            </optgroup>
            <optgroup label="Azotlu Üst Gübreler (Saf N)">
              {TOP_FERT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {formatFertilizerSelectOption(
                    f.name,
                    f.formulaLabel,
                    f.id === step.defaultFertilizerId,
                  )}
                </option>
              ))}
            </optgroup>
            <optgroup label="Potasyumlu Gübreler (K₂O)">
              {POTASSIUM_FERT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {formatFertilizerSelectOption(
                    f.name,
                    f.formulaLabel,
                    f.id === step.defaultFertilizerId,
                  )}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        {contributions.length > 0 && (
          <span className="max-w-full self-start rounded-lg bg-stone-100 px-2 py-1 text-[10px] font-semibold text-stone-700 sm:self-auto">
            Saf Katkı: {contributions.join(' · ')} kg/da
          </span>
        )}
      </div>

      {/* Bilimsel Açıklama & Tek Tıkla İşlem Kaydet */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-[11px] leading-snug text-stone-600">
          {step.rationale}
        </p>
        {onRecordStep && step.perDekarKg.max > 0 && (
          <button
            type="button"
            data-testid={`record-step-${step.stepId}`}
            onClick={() => onRecordStep(step)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-700 hover:text-white"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            İşlem Olarak Kaydet
          </button>
        )}
      </div>

      {/* Uyumsuzluk / Dikkat Uyarısı (ör. Çeltik denitrifikasyon veya tabanda fosforsuz gübre uyarısı) */}
      {step.warning && (
        <div
          data-testid={`fertilizer-step-${step.stepId}-warning`}
          className={[
            'flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px]',
            step.warningSeverity === 'critical'
              ? 'border-red-300 bg-red-50 text-red-950'
              : 'border-amber-300 bg-amber-50 text-amber-950',
          ].join(' ')}
        >
          {step.warningSeverity === 'critical' ? (
            <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          )}
          <span>{step.warning}</span>
        </div>
      )}
    </div>
  );
}

export function SoilAgronomyAdvisorPanel({
  fields,
  analyses,
  seasons = [],
  activities = [],
  selectedFieldFilter,
  onRecordFertilizerStep,
  onSimulateCropProfit,
}: SoilAgronomyAdvisorPanelProps) {
  const fieldById = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  // Tarla bazında analizleri en yeniden en eskiye grupla
  const analysesByField = useMemo(() => {
    const map = new Map<string, SoilAnalysis[]>();
    for (const item of analyses) {
      const list = map.get(item.fieldId) ?? [];
      list.push(item);
      map.set(item.fieldId, list);
    }
    for (const [id, list] of map.entries()) {
      list.sort((a, b) => {
        const cmp = b.analysisDate.localeCompare(a.analysisDate);
        if (cmp !== 0) return cmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
      map.set(id, list);
    }
    return map;
  }, [analyses]);

  // En az 1 analizi olan tarlalar (en son analiz tarihine göre sıralı)
  const fieldsWithAnalyses = useMemo(() => {
    const items: { field: Field; latestDate: string }[] = [];
    for (const [fieldId, list] of analysesByField.entries()) {
      const field = fieldById.get(fieldId);
      if (field && list.length > 0) {
        items.push({ field, latestDate: list[0].analysisDate });
      }
    }
    items.sort((a, b) => b.latestDate.localeCompare(a.latestDate));
    return items.map((i) => i.field);
  }, [analysesByField, fieldById]);

  const [manualFieldId, setManualFieldId] = useState<string>('');
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>('');
  const [irrigationMode, setIrrigationMode] = useState<IrrigationMode>('dry');
  const [manualProvinceByField, setManualProvinceByField] = useState<
    Record<string, string | 'none'>
  >({});
  const [geocodedProvinceByField, setGeocodedProvinceByField] = useState<
    Record<string, string>
  >({});
  const [manualTargetYieldByKey, setManualTargetYieldByKey] = useState<
    Record<string, string>
  >({});
  const [alfalfaStageByField, setAlfalfaStageByField] = useState<
    Record<string, AlfalfaStage>
  >({});
  const [selectedFertilizersByKey, setSelectedFertilizersByKey] = useState<
    Record<string, SelectedFertilizersByStep>
  >({});
  const [activeTab, setActiveTab] = useState<AdvisorTab>('crops');
  const [suitabilityGroup, setSuitabilityGroup] =
    useState<SuitabilityGroupTab>('field');
  const [manualCropName, setManualCropName] = useState<string>('');
  const [expandedCropId, setExpandedCropId] = useState<string | null>(null);
  const [showAllCrops, setShowAllCrops] = useState(false);
  const [showIrrigatedSection, setShowIrrigatedSection] = useState(false);
  const [showReferences, setShowReferences] = useState(false);

  // Hedef tarla
  const targetFieldId = useMemo(() => {
    if (selectedFieldFilter !== 'all') {
      return (analysesByField.get(selectedFieldFilter)?.length ?? 0) > 0
        ? selectedFieldFilter
        : '';
    }
    if (manualFieldId && (analysesByField.get(manualFieldId)?.length ?? 0) > 0) {
      return manualFieldId;
    }
    return fieldsWithAnalyses[0]?.id ?? '';
  }, [selectedFieldFilter, manualFieldId, analysesByField, fieldsWithAnalyses]);

  // Üst filtre veya iç seçiciden tarla değişince önceki tarlanın manuel ürün/analiz seçimini sıfırla
  useEffect(() => {
    setManualCropName('');
    setSelectedAnalysisId('');
  }, [targetFieldId]);

  const targetField = targetFieldId ? fieldById.get(targetFieldId) : undefined;
  const fieldAnalyses = useMemo(
    () => (targetFieldId ? analysesByField.get(targetFieldId) ?? [] : []),
    [targetFieldId, analysesByField],
  );

  const activeAnalysis = useMemo(() => {
    if (fieldAnalyses.length === 0) return undefined;
    return (
      fieldAnalyses.find((a) => a.id === selectedAnalysisId) ?? fieldAnalyses[0]
    );
  }, [fieldAnalyses, selectedAnalysisId]);

  // Tarlanın sezon geçmişi ve aktif sezonu
  const fieldSeasons = useMemo(
    () =>
      seasons
        .filter((s) => s.fieldId === targetFieldId)
        .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate)),
    [seasons, targetFieldId],
  );

  const activeSeason = useMemo(
    () => fieldSeasons.find((s) => s.status === 'active') ?? fieldSeasons[0],
    [fieldSeasons],
  );

  const activeCropName =
    activeSeason?.status === 'active'
      ? activeSeason.cropName
      : targetField?.currentCrop;

  // 1. Katman: TKGM parsel bilgisindeki il
  const tkgmProvince: TurkishProvinceMeta | null = useMemo(
    () => findTurkishProvince(targetField?.tkgmInfo?.il),
    [targetField?.tkgmInfo?.il],
  );

  // 2a. Katman (Çevrimdışı / Anında): Elle çizilmiş tarlanın harita koordinatından en yakın il
  const coordFallbackProvince: TurkishProvinceMeta | null = useMemo(() => {
    if (tkgmProvince || !targetField?.center) return null;
    const [lng, lat] = targetField.center;
    return findNearestTurkishProvince(lat, lng);
  }, [tkgmProvince, targetField?.center]);

  // 2b. Katman (Çevrimiçi Sınır Doğrulama): TKGM ili yoksa ücretsiz ters konum servisiyle il sınırını doğrula
  useEffect(() => {
    if (!targetField || tkgmProvince || !targetField.center) return;
    if (geocodedProvinceByField[targetField.id]) return;

    const [lng, lat] = targetField.center;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    let cancelled = false;
    reverseGeocodeTR(lat, lng)
      .then((place) => {
        if (cancelled || !place?.il) return;
        const matched = findTurkishProvince(place.il);
        if (!matched) return;
        setGeocodedProvinceByField((prev) =>
          prev[targetField.id] === matched.name
            ? prev
            : { ...prev, [targetField.id]: matched.name },
        );
      })
      .catch(() => {
        // Çevrimdışıysa 2a katmanı (koordinat tabanlı en yakın il) sessizce devrede kalır
      });

    return () => {
      cancelled = true;
    };
  }, [targetField, tkgmProvince, geocodedProvinceByField]);

  const detectedProvinceInfo = useMemo<{
    province: TurkishProvinceMeta | null;
    source: 'tkgm' | 'location' | null;
  }>(() => {
    if (tkgmProvince) return { province: tkgmProvince, source: 'tkgm' };
    if (targetFieldId && geocodedProvinceByField[targetFieldId]) {
      const matched =
        findTurkishProvince(geocodedProvinceByField[targetFieldId]) ?? coordFallbackProvince;
      return { province: matched, source: matched ? 'location' : null };
    }
    return {
      province: coordFallbackProvince,
      source: coordFallbackProvince ? 'location' : null,
    };
  }, [tkgmProvince, targetFieldId, geocodedProvinceByField, coordFallbackProvince]);

  const detectedProvince = detectedProvinceInfo.province;
  const detectedProvinceSource = detectedProvinceInfo.source;

  const effectiveProvince: TurkishProvinceMeta | null = useMemo(() => {
    if (!targetFieldId) return null;
    const manual = manualProvinceByField[targetFieldId];
    if (manual === 'none') return null;
    if (manual) return findTurkishProvince(manual);
    return detectedProvince;
  }, [targetFieldId, manualProvinceByField, detectedProvince]);

  // Ürün uygunluk raporu
  const suitabilityReport = useMemo(() => {
    if (!activeAnalysis) return null;
    return evaluateCropSuitabilityForField(activeAnalysis, fieldSeasons, {
      irrigationMode,
      landUseType: targetField?.landUseType,
      provinceName: effectiveProvince?.name ?? null,
    });
  }, [
    activeAnalysis,
    fieldSeasons,
    irrigationMode,
    targetField?.landUseType,
    effectiveProvince?.name,
  ]);

  // Gübre danışmanında seçili ürün
  const effectiveFertilizerCrop = useMemo(() => {
    if (manualCropName) return manualCropName;
    if (activeCropName?.trim()) return activeCropName.trim();
    return suitabilityReport?.recommendedCrops[0]?.cropName ?? 'Buğday';
  }, [manualCropName, activeCropName, suitabilityReport]);

  const isEvaluatingActiveSeasonCrop = useMemo(() => {
    if (!activeSeason || activeSeason.status !== 'active') return false;
    const activeNorm = activeSeason.cropName.trim().toLocaleLowerCase('tr-TR');
    const selectedNorm = effectiveFertilizerCrop.trim().toLocaleLowerCase('tr-TR');
    if (activeNorm === selectedNorm) return true;
    const activeProf = findAgronomicProfile(activeSeason.cropName);
    const selectedProf = findAgronomicProfile(effectiveFertilizerCrop);
    return Boolean(activeProf && selectedProf && activeProf.id === selectedProf.id);
  }, [activeSeason, effectiveFertilizerCrop]);

  // Yalnızca aktif ekili ürün değerlendiriliyorsa bu sezonun (ekim öncesi 15 gün taban dahil) gübrelemelerini düş
  const activeSeasonFertActivities = useMemo(() => {
    if (!isEvaluatingActiveSeasonCrop || !activeSeason || !targetFieldId) {
      return [];
    }
    const previousSeason = fieldSeasons.find(
      (s) => s.id !== activeSeason.id && s.plantingDate < activeSeason.plantingDate,
    );
    const prePlantWindowStart = shiftIsoDateDays(activeSeason.plantingDate, -15);

    return activities.filter((act) => {
      if (act.fieldId !== targetFieldId || act.activityType !== 'fertilizer') {
        return false;
      }
      if (act.seasonId) {
        return act.seasonId === activeSeason.id;
      }
      if (previousSeason?.harvestDate && act.date <= previousSeason.harvestDate) {
        return false;
      }
      return act.date >= prePlantWindowStart;
    });
  }, [isEvaluatingActiveSeasonCrop, activeSeason, fieldSeasons, targetFieldId, activities]);

  const currentAlfalfaStage: AlfalfaStage =
    (targetFieldId ? alfalfaStageByField[targetFieldId] : undefined) ?? 'establishment';

  const yieldContextKey = `${targetFieldId}|${effectiveFertilizerCrop}|${irrigationMode}|${effectiveProvince?.name ?? 'none'}|${currentAlfalfaStage}`;
  const rawTargetYieldStr = manualTargetYieldByKey[yieldContextKey] ?? '';
  const parsedCustomTargetYield = useMemo(() => {
    const num = Number(rawTargetYieldStr.replace(',', '.'));
    return rawTargetYieldStr.trim() && Number.isFinite(num) && num > 0
      ? num
      : undefined;
  }, [rawTargetYieldStr]);

  const fertSelectionKey = `${targetFieldId}|${effectiveFertilizerCrop}|${irrigationMode}|${currentAlfalfaStage}`;
  const currentSelectedFertilizers = selectedFertilizersByKey[fertSelectionKey];
  const hasCustomFertilizerSelection = Boolean(
    currentSelectedFertilizers &&
      Object.values(currentSelectedFertilizers).some(Boolean),
  );

  const fertilizerReport = useMemo(() => {
    if (!activeAnalysis || !targetField) return null;
    return generateFertilizerAdvice({
      analysis: activeAnalysis,
      cropName: effectiveFertilizerCrop,
      irrigationMode,
      provinceName: effectiveProvince?.name ?? null,
      targetYieldKgPerDekar: parsedCustomTargetYield,
      alfalfaStage: currentAlfalfaStage,
      selectedFertilizers: currentSelectedFertilizers,
      areaDekar: targetField.calculatedAreaDekar,
      seasonActivities: activeSeasonFertActivities,
      previousSeasons: fieldSeasons,
      activeSeasonId: isEvaluatingActiveSeasonCrop ? activeSeason?.id : undefined,
    });
  }, [
    activeAnalysis,
    targetField,
    effectiveFertilizerCrop,
    irrigationMode,
    effectiveProvince?.name,
    parsedCustomTargetYield,
    currentAlfalfaStage,
    currentSelectedFertilizers,
    activeSeasonFertActivities,
    fieldSeasons,
    isEvaluatingActiveSeasonCrop,
    activeSeason?.id,
  ]);

  const fertilizerCropSelectOptions = useMemo(() => {
    const names = CROP_AGRONOMIC_PROFILES.map((p) => p.name);
    if (
      activeCropName &&
      !names.some(
        (n) =>
          n.toLocaleLowerCase('tr-TR') ===
          activeCropName.trim().toLocaleLowerCase('tr-TR'),
      )
    ) {
      return [activeCropName.trim(), ...names];
    }
    return names;
  }, [activeCropName]);

  if (!targetField || !activeAnalysis || !suitabilityReport || !fertilizerReport) {
    return null;
  }

  const activeSuitabilityList =
    suitabilityGroup === 'perennial'
      ? suitabilityReport.perennialCrops
      : suitabilityReport.recommendedCrops;

  const visibleCrops = showAllCrops
    ? activeSuitabilityList
    : activeSuitabilityList.slice(0, 6);

  const handleRecordStep = (step: ApplicationStepPlan) => {
    if (!onRecordFertilizerStep || !targetField) return;
    const midpoint =
      Math.round(((step.perDekarKg.min + step.perDekarKg.max) / 2) * 10) / 10;
    const fertilizerType =
      FERTILIZER_ID_TO_FORM_OPTION[step.selectedFertilizerId] ?? step.fertilizerName;
    const applicationStage =
      step.stepId === 'base' || step.stepId === 'potassium'
        ? 'Taban Gübresi'
        : 'Üst Gübreleme';
    onRecordFertilizerStep({
      fieldId: targetField.id,
      fertilizerType,
      applicationStage,
      amountPerDekar: midpoint > 0 ? midpoint : step.perDekarKg.max,
      note: `${fertilizerReport.cropName} — ${step.title} (Danışman önerisi: ${formatRange(step.perDekarKg, 'kg/da')})`,
    });
  };

  return (
    <section
      data-testid="soil-agronomy-advisor"
      className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs"
    >
      {/* Üst Başlık ve Kontroller */}
      <div className="space-y-3 border-b border-emerald-100 bg-emerald-50/70 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sprout
                className="h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-emerald-950">
                Bilimsel Ürün Uygunluğu & Gübre Danışmanı — {targetField.customName}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-emerald-900/80">
              Sys et al. (1993), FAO-29 (Maas & Hoffman), TAGEM / Ülgen & Yurtsever (1995)
              ve Lindsay & Norvell (1978) referanslarıyla hesaplanır
            </p>
          </div>

          {/* Kuru / Sulu Tarım Anahtarı */}
          <div
            role="group"
            aria-label="Tarım şekli seçimi"
            className="inline-flex rounded-xl border border-emerald-200 bg-white p-0.5 shadow-xs"
          >
            <button
              type="button"
              aria-pressed={irrigationMode === 'dry'}
              onClick={() => setIrrigationMode('dry')}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                irrigationMode === 'dry'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <Sun className="h-3.5 w-3.5" />
              Kuru Tarım
            </button>
            <button
              type="button"
              aria-pressed={irrigationMode === 'irrigated'}
              onClick={() => setIrrigationMode('irrigated')}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                irrigationMode === 'irrigated'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <Droplets className="h-3.5 w-3.5" />
              Sulu Tarım
            </button>
          </div>
        </div>

        {/* Tarla & Analiz Seçici + Sekmeler */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {selectedFieldFilter === 'all' && fieldsWithAnalyses.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-2.5 py-1 shadow-2xs">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span className="text-[11px] font-bold text-emerald-900">Tarla:</span>
                {fieldsWithAnalyses.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
                  <SearchableFieldSingleSelect
                    fields={fieldsWithAnalyses}
                    value={targetFieldId}
                    onChange={(id) => {
                      setManualFieldId(id);
                      setSelectedAnalysisId('');
                      setManualCropName('');
                    }}
                    title="Danışman Tarlası Seçin"
                    ariaLabel="Danışman için tarla seçin"
                    buttonClassName="h-7 border-0 px-1 shadow-none"
                    renderFieldSuffix={(f) =>
                      `(${analysesByField.get(f.id)?.length ?? 0} analiz)`
                    }
                    testId="advisor-field-picker"
                  />
                ) : (
                  <select
                    aria-label="Danışman için tarla seçin"
                    data-testid="advisor-field-picker"
                    value={targetFieldId}
                    onChange={(e) => {
                      setManualFieldId(e.target.value);
                      setSelectedAnalysisId('');
                      setManualCropName('');
                    }}
                    className="h-7 bg-transparent pr-1 text-xs font-bold text-stone-800 focus:outline-none"
                  >
                    {fieldsWithAnalyses.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.customName} ({analysesByField.get(f.id)?.length ?? 0} analiz)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {fieldAnalyses.length > 1 ? (
              <select
                aria-label="Baz alınan toprak analizi"
                value={activeAnalysis.id}
                onChange={(e) => setSelectedAnalysisId(e.target.value)}
                className="h-9 rounded-xl border border-emerald-200 bg-white px-2.5 text-xs font-medium text-stone-700 focus:border-emerald-600 focus:outline-none"
              >
                {fieldAnalyses.map((a) => (
                  <option key={a.id} value={a.id}>
                    Analiz: {new Date(a.analysisDate).toLocaleDateString('tr-TR')}
                    {a.sampleDepthCm ? ` • ${a.sampleDepthCm.split(' ')[0]}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex h-9 items-center rounded-xl border border-emerald-200/80 bg-white/80 px-3 text-xs font-medium text-stone-700">
                Analiz:{' '}
                {new Date(activeAnalysis.analysisDate).toLocaleDateString('tr-TR')}
              </span>
            )}

            {/* 81 İl Seçici (TKGM İl'den otomatik algılanır) */}
            <select
              aria-label="Tarım ili seçimi"
              value={effectiveProvince?.name ?? 'none'}
              onChange={(e) => {
                const val = e.target.value;
                setManualProvinceByField((prev) => ({
                  ...prev,
                  [targetFieldId]: val,
                }));
              }}
              className="h-9 rounded-xl border border-emerald-200 bg-white px-2.5 text-xs font-medium text-stone-700 focus:border-emerald-600 focus:outline-none"
            >
              <option value="none">İl Seçilmedi (Yalnızca Toprak)</option>
              {TURKISH_PROVINCES.map((prov) => (
                <option key={prov.name} value={prov.name}>
                  İl: {prov.name} ({getTurkishRegionLabel(prov.region)})
                  {detectedProvince?.name === prov.name
                    ? detectedProvinceSource === 'tkgm'
                      ? ' • TKGM'
                      : ' • Konum'
                    : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Alt Sekme Butonları */}
          <div className="inline-flex rounded-xl border border-emerald-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('crops')}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                activeTab === 'crops'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <Sprout className="h-3.5 w-3.5" />
              Uygun Ürün Önerileri
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('fertilizer')}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                activeTab === 'fertilizer'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Gübre & Islah
              {activeCropName && (
                <span
                  className={[
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                    activeTab === 'fertilizer'
                      ? 'bg-emerald-800 text-amber-200'
                      : 'bg-emerald-100 text-emerald-800',
                  ].join(' ')}
                >
                  {activeCropName}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* İçerik Alanı */}
      <div className="space-y-4 p-4 sm:p-5">
        {/* ==================== SEKME 1: ÜRÜN UYGUNLUĞU ==================== */}
        {activeTab === 'crops' && (
          <div data-testid="advisor-crops-tab" className="space-y-3.5">
            {/* Veri Tamlığı ve Münavebe Durumu Şeridi */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold',
                  suitabilityReport.measuredParamsCount === 4
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : suitabilityReport.measuredParamsCount >= 2
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-red-200 bg-red-50 text-red-800',
                ].join(' ')}
              >
                Toprak Verisi: {suitabilityReport.measuredParamsCount}/
                {suitabilityReport.totalCoreParamsCount} parametre
              </span>

              {suitabilityReport.climateRegionLabel ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                    <MapPin className="h-3 w-3" />
                    {suitabilityReport.provinceName
                      ? `${suitabilityReport.provinceName} → ${suitabilityReport.climateRegionLabel}`
                      : `Bölge / İklim: ${suitabilityReport.climateRegionLabel}`}
                  </span>
                  {suitabilityReport.agroZoneLabel && (
                    <span
                      data-testid="advisor-agro-zone-badge"
                      className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 font-semibold text-teal-800"
                    >
                      Zon: {suitabilityReport.agroZoneLabel}
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900">
                  <MapPin className="h-3 w-3" />
                  İl seçilmedi (yukarıdan il seçerek iklim ve yağış kuşağını ekleyin)
                </span>
              )}

              {suitabilityReport.hasRotationHistory ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-semibold text-sky-800">
                  <RotateCcw className="h-3 w-3" />
                  Münavebe Aktif · Son Ekim: {suitabilityReport.lastSeasonSummary}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 font-medium text-stone-600">
                  Münavebe geçmişi yok (yalnızca toprak analizi)
                </span>
              )}

              {suitabilityReport.missingParams.length > 0 && (
                <span className="text-[11px] text-stone-500">
                  Eksik: {suitabilityReport.missingParams.join(', ')}
                </span>
              )}
            </div>

            {suitabilityReport.microclimateNote && (
              <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2 text-[11px] text-sky-950">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>
                  <strong>{suitabilityReport.provinceName} İklim Notu:</strong>{' '}
                  {suitabilityReport.microclimateNote}
                </span>
              </div>
            )}

            {suitabilityReport.nonCropLandUseNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{suitabilityReport.nonCropLandUseNotice}</span>
              </div>
            )}

            {suitabilityReport.analysisQualityWarnings.length > 0 && (
              <div data-testid="advisor-analysis-quality-warnings" className="space-y-2">
                {suitabilityReport.analysisQualityWarnings.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-[11px] text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      <strong>{w.title}:</strong> {w.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {suitabilityReport.insufficientData ? (
              <div
                data-testid="advisor-insufficient-data"
                className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">Yeterli Toprak Verisi Bulunmuyor</p>
                  <p className="mt-1 leading-relaxed">
                    {suitabilityReport.insufficientDataReason}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Tarla Bitkileri vs Bahçe & Çok Yıllık Geçişi */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Ürün grubu seçimi"
                    className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      data-testid="suitability-group-field"
                      aria-pressed={suitabilityGroup === 'field'}
                      onClick={() => {
                        setSuitabilityGroup('field');
                        setShowAllCrops(false);
                      }}
                      className={[
                        'rounded-lg px-3 py-1 font-semibold transition',
                        suitabilityGroup === 'field'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900',
                      ].join(' ')}
                    >
                      Tarla Bitkileri ({suitabilityReport.recommendedCrops.length})
                    </button>
                    <button
                      type="button"
                      data-testid="suitability-group-perennial"
                      aria-pressed={suitabilityGroup === 'perennial'}
                      onClick={() => {
                        setSuitabilityGroup('perennial');
                        setShowAllCrops(false);
                      }}
                      className={[
                        'rounded-lg px-3 py-1 font-semibold transition',
                        suitabilityGroup === 'perennial'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900',
                      ].join(' ')}
                    >
                      Bahçe &amp; Çok Yıllık ({suitabilityReport.perennialCrops.length})
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {visibleCrops.map((crop, idx) => (
                    <CropSuitabilityRow
                      key={crop.cropId}
                      item={crop}
                      rank={idx + 1}
                      expanded={expandedCropId === crop.cropId}
                      onToggleExpand={() =>
                        setExpandedCropId((prev) =>
                          prev === crop.cropId ? null : crop.cropId,
                        )
                      }
                      onSelectForFertilizer={(cropName) => {
                        setManualCropName(cropName);
                        setActiveTab('fertilizer');
                      }}
                      onSimulateProfit={
                        onSimulateCropProfit && targetField
                          ? (cropId) =>
                              onSimulateCropProfit(
                                targetField.id,
                                cropId,
                                irrigationMode,
                              )
                          : undefined
                      }
                    />
                  ))}
                </div>

                {activeSuitabilityList.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCrops((v) => !v)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
                  >
                    {showAllCrops
                      ? 'Daha Az Göster (İlk 6 Ürün)'
                      : `Tüm Uygunluk Listesini Göster (${activeSuitabilityList.length} Ürün)`}
                  </button>
                )}

                {/* Kuru Tarımda Sulama Gerektiren Ürünler Ayrımı */}
                {suitabilityGroup === 'field' &&
                  suitabilityReport.irrigationRequiredCrops.length > 0 && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                    <button
                      type="button"
                      onClick={() => setShowIrrigatedSection((v) => !v)}
                      className="flex w-full items-center justify-between text-left text-xs font-semibold text-stone-700"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Droplets className="h-3.5 w-3.5 text-sky-600" />
                        Sulama Gerektiren Ürünler (Kuru Tarımda Hariç Tutuldu —{' '}
                        {suitabilityReport.irrigationRequiredCrops.length})
                      </span>
                      {showIrrigatedSection ? (
                        <ChevronUp className="h-4 w-4 text-stone-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-stone-500" />
                      )}
                    </button>
                    {showIrrigatedSection && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {suitabilityReport.irrigationRequiredCrops.map((c) => (
                          <span
                            key={c.cropId}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600"
                          >
                            <span>{c.emoji}</span>
                            <span>{c.cropName}</span>
                            <span className="font-bold text-stone-800">
                              (Toprak %{c.soilScore}
                              {c.climateScore !== null && c.climateScore < 75
                                ? ` · İklim %${c.climateScore}`
                                : ''}
                              )
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== SEKME 2: GÜBRE & ISLAH PROGRAMI ==================== */}
        {activeTab === 'fertilizer' && (
          <div data-testid="advisor-fertilizer-tab" className="space-y-4">
            {/* Ürün Seçici, Hedef Verim ve Aktif Sezon Bilgisi */}
            <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="advisor-fertilizer-crop"
                    className="text-xs font-bold text-stone-700"
                  >
                    Hedef Ürün:
                  </label>
                  <select
                    id="advisor-fertilizer-crop"
                    aria-label="Gübre programı için hedef ürün"
                    value={effectiveFertilizerCrop}
                    onChange={(e) => setManualCropName(e.target.value)}
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
                  >
                    {fertilizerCropSelectOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                        {activeCropName &&
                        name.toLocaleLowerCase('tr-TR') ===
                          activeCropName.trim().toLocaleLowerCase('tr-TR')
                          ? ' (Aktif Ekili)'
                          : ''}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-stone-500">
                    Alan:{' '}
                    <strong className="text-stone-800">
                      {targetField.calculatedAreaDekar.toLocaleString('tr-TR', {
                        maximumFractionDigits: 2,
                      })}{' '}
                      da
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isEvaluatingActiveSeasonCrop && activeSeason ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeSeason.seasonLabel} gübrelemeleri otomatik düşüldü
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600">
                      <Info className="h-3.5 w-3.5 text-sky-600" />
                      Planlama / Simülasyon Modu
                    </span>
                  )}

                  {fertilizerReport.supportedCrop && (
                    <button
                      type="button"
                      data-testid="print-fertilizer-prescription"
                      onClick={() =>
                        openPrintableFertilizerPrescription({
                          field: targetField,
                          analysis: activeAnalysis,
                          report: fertilizerReport,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Reçeteyi Yazdır / PDF
                    </button>
                  )}
                </div>
              </div>

              {/* Hedef Verim (kg/da) ve Yağış Kuşağı Şeridi */}
              {fertilizerReport.supportedCrop &&
                fertilizerReport.referenceTargetYieldKgPerDekar > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 pt-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="advisor-target-yield"
                        className="font-bold text-stone-700"
                      >
                        Hedef Verim:
                      </label>
                      <div className="inline-flex items-center gap-1">
                        <input
                          id="advisor-target-yield"
                          type="number"
                          min="50"
                          step="10"
                          aria-label="Hedef verim kg/da"
                          value={
                            rawTargetYieldStr ||
                            String(fertilizerReport.effectiveTargetYieldKgPerDekar)
                          }
                          onChange={(e) =>
                            setManualTargetYieldByKey((prev) => ({
                              ...prev,
                              [yieldContextKey]: e.target.value,
                            }))
                          }
                          className="h-8 w-24 rounded-lg border border-stone-300 bg-white px-2 text-xs font-bold text-stone-900 focus:border-emerald-600 focus:outline-none"
                        />
                        <span className="text-[11px] font-medium text-stone-500">
                          {fertilizerReport.yieldUnitLabel}
                        </span>
                      </div>

                      {/* Hızlı Verim Presetleri */}
                      <div className="inline-flex items-center gap-1">
                        {[
                          { label: 'Düşük', factor: 0.8 },
                          { label: 'Standart', factor: 1.0 },
                          { label: 'Yüksek', factor: 1.2 },
                        ].map((preset) => {
                          const presetYield = Math.round(
                            (fertilizerReport.referenceTargetYieldKgPerDekar *
                              preset.factor) /
                              10,
                          ) * 10;
                          const active =
                            Math.abs(
                              fertilizerReport.effectiveTargetYieldKgPerDekar -
                                presetYield,
                            ) <= 10;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                setManualTargetYieldByKey((prev) => ({
                                  ...prev,
                                  [yieldContextKey]:
                                    preset.factor === 1.0 ? '' : String(presetYield),
                                }))
                              }
                              className={[
                                'rounded-lg border px-2 py-1 text-[11px] font-semibold transition',
                                active
                                  ? 'border-emerald-600 bg-emerald-700 text-white'
                                  : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
                              ].join(' ')}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <span className="text-[11px] text-stone-500">
                      {irrigationMode === 'dry' ? (
                        <>
                          Kuşak:{' '}
                          <strong className="text-stone-700">
                            {effectiveProvince
                              ? `${effectiveProvince.name} · `
                              : ''}
                            {DRYLAND_RAINFALL_BAND_LABELS[fertilizerReport.drylandRainfallBand]}
                          </strong>
                        </>
                      ) : (
                        <>
                          Referans Sulu Verim:{' '}
                          <strong className="text-stone-700">
                            {fertilizerReport.referenceTargetYieldKgPerDekar.toLocaleString(
                              'tr-TR',
                            )}{' '}
                            {fertilizerReport.yieldUnitLabel}
                          </strong>
                        </>
                      )}
                    </span>
                  </div>
                )}

              {/* Çok Yıllık Yonca / Korunga: Tesis Yılı vs Bakım Yılı (2.–5. Yıl) Seçici */}
              {fertilizerReport.alfalfaStage !== undefined && (
                <div
                  data-testid="alfalfa-stage-toggle"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 pt-2.5 text-xs"
                >
                  <span className="font-bold text-stone-700">
                    {fertilizerReport.cropName} Gelişim Yılı:
                  </span>
                  <div
                    role="group"
                    aria-label="Yonca dönemi seçimi"
                    className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={currentAlfalfaStage === 'establishment'}
                      onClick={() =>
                        setAlfalfaStageByField((prev) => ({
                          ...prev,
                          [targetFieldId]: 'establishment',
                        }))
                      }
                      className={[
                        'rounded-md px-2.5 py-1 text-[11px] font-semibold transition',
                        currentAlfalfaStage === 'establishment'
                          ? 'bg-emerald-700 text-white'
                          : 'text-stone-600 hover:text-stone-900',
                      ].join(' ')}
                    >
                      Tesis Yılı (Ekim)
                    </button>
                    <button
                      type="button"
                      aria-pressed={currentAlfalfaStage === 'maintenance'}
                      onClick={() =>
                        setAlfalfaStageByField((prev) => ({
                          ...prev,
                          [targetFieldId]: 'maintenance',
                        }))
                      }
                      className={[
                        'rounded-md px-2.5 py-1 text-[11px] font-semibold transition',
                        currentAlfalfaStage === 'maintenance'
                          ? 'bg-emerald-700 text-white'
                          : 'text-stone-600 hover:text-stone-900',
                      ].join(' ')}
                    >
                      Bakım Yılı (2.–5. Yıl)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {isEvaluatingActiveSeasonCrop &&
              fertilizerReport.appliedNpkSummary.unclassifiedCount > 0 && (
                <div
                  data-testid="unclassified-fertilizer-notice"
                  className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-[11px] text-sky-950"
                >
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                  <span>
                    Bu sezonda kayıtlı{' '}
                    <strong>{fertilizerReport.appliedNpkSummary.unclassifiedCount} adet</strong>{' '}
                    gübreleme (
                    {fertilizerReport.appliedNpkSummary.unclassifiedNames.join(', ')}) standart
                    saf NPK yüzdesine sahip olmadığı için yukarıdaki mahsuptan düşülmedi;
                    organik/sıvı besin katkısını uygulama sırasında dikkate alın.
                  </span>
                </div>
              )}

            {fertilizerReport.irrigationMismatchWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{fertilizerReport.irrigationMismatchWarning}</span>
              </div>
            )}

            {fertilizerReport.analysisQualityWarnings.length > 0 && (
              <div className="space-y-2">
                {fertilizerReport.analysisQualityWarnings.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-[11px] text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      <strong>{w.title}:</strong> {w.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {fertilizerReport.previousCropNitrogenCredit && (
              <div
                data-testid="legume-nitrogen-credit-banner"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-950"
              >
                <Sprout className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>
                    Baklagil Ön Bitki Azot Kredisi (−
                    {fertilizerReport.previousCropNitrogenCredit.creditKgPerDekar.toLocaleString(
                      'tr-TR',
                    )}{' '}
                    kg/da saf N):
                  </strong>{' '}
                  {fertilizerReport.previousCropNitrogenCredit.note}
                </span>
              </div>
            )}

            {!fertilizerReport.supportedCrop ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{fertilizerReport.unsupportedReason}</span>
              </div>
            ) : (
              <>
                {/* 1. Saf Makro Besin İhtiyacı vs Atılan vs Kalan Tablosu */}
                <div className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
                      <tr>
                        <th className="px-3.5 py-2.5">Saf Besin</th>
                        <th className="px-3.5 py-2.5">Sezonluk Tavsiye</th>
                        <th className="px-3.5 py-2.5">Bu Sezon Atılan</th>
                        <th className="px-3.5 py-2.5">Kalan İhtiyaç</th>
                        <th className="px-3.5 py-2.5">Durum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {fertilizerReport.nutrients.map((n) => {
                        const badge = BALANCE_STATUS_META[n.status];
                        return (
                          <tr key={n.nutrient} className="align-top">
                            <td className="px-3.5 py-2.5">
                              <p className="font-bold text-stone-900">{n.label}</p>
                              <p className="text-[11px] font-medium text-stone-500">
                                {n.soilClassLabel}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-stone-600">
                                {n.explanation}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold text-stone-800">
                              {n.status === 'missing_soil_data'
                                ? '—'
                                : formatRange(n.recommendedPerDekar, 'kg/da')}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold text-emerald-800">
                              {n.appliedPerDekar.toLocaleString('tr-TR')} kg/da
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 font-extrabold text-stone-900">
                              {n.status === 'missing_soil_data'
                                ? '—'
                                : formatRange(n.remainingPerDekar, 'kg/da')}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5">
                              <span
                                className={[
                                  'inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold',
                                  badge.cls,
                                ].join(' ')}
                              >
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 2. Kalan İhtiyaca Göre Aşamalı & İnteraktif Ticari Gübre Programı */}
                {fertilizerReport.applicationSteps.length > 0 && (
                  <div
                    data-testid="commercial-fertilizer-steps"
                    className="space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                        <Package className="h-4 w-4 text-emerald-700" />
                        Kalan İhtiyaca Göre Aşamalı Ticari Gübre Programı
                      </div>

                      {hasCustomFertilizerSelection && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFertilizersByKey((prev) => {
                              const next = { ...prev };
                              delete next[fertSelectionKey];
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Önerilene Sıfırla
                        </button>
                      )}
                    </div>

                    <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-sky-950">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                      <span>
                        Aşağıdaki adımlar sezon içinde birbirini tamamlar. Her adımda{' '}
                        <strong>Gübre Çeşidi</strong> seçerek elinizdeki gübreye göre anlık{' '}
                        <strong>kg/da</strong> ve <strong>50 kg çuval</strong> hesabını
                        görebilirsiniz; bir adımdan gelen saf besin diğer adımlardan otomatik
                        mahsup edilir.
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {fertilizerReport.applicationSteps.map((step) => (
                        <ApplicationStepCard
                          key={step.stepId}
                          step={step}
                          onSelectFertilizer={(stepId, fertId) => {
                            setSelectedFertilizersByKey((prev) => ({
                              ...prev,
                              [fertSelectionKey]: {
                                ...(prev[fertSelectionKey] ?? {}),
                                [stepId]: fertId,
                              },
                            }));
                          }}
                          onRecordStep={
                            onRecordFertilizerStep ? handleRecordStep : undefined
                          }
                        />
                      ))}
                    </div>

                    {/* Canlı Toplam Saf Besin Bilançosu */}
                    <div
                      data-testid="fertilizer-plan-totals"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-bold text-stone-800">
                        Seçilen Program Toplam Saf Katkı:
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span
                          className={[
                            'rounded-full border px-2.5 py-0.5',
                            fertilizerReport.planTotals.overSuppliedN
                              ? 'border-red-300 bg-red-100 text-red-800'
                              : fertilizerReport.planTotals.unmetN
                                ? 'border-amber-300 bg-amber-100 text-amber-900'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                          ].join(' ')}
                        >
                          Saf N: {formatRange(fertilizerReport.planTotals.suppliedN, 'kg/da')}
                          {fertilizerReport.planTotals.overSuppliedN
                            ? ' (Fazla!)'
                            : fertilizerReport.planTotals.unmetN
                              ? ' (Eksik)'
                              : ''}
                        </span>
                        <span
                          className={[
                            'rounded-full border px-2.5 py-0.5',
                            fertilizerReport.planTotals.overSuppliedP ||
                            fertilizerReport.planTotals.unmetP
                              ? 'border-red-300 bg-red-100 text-red-800'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                          ].join(' ')}
                        >
                          Saf P₂O₅:{' '}
                          {formatRange(fertilizerReport.planTotals.suppliedP, 'kg/da')}
                          {fertilizerReport.planTotals.overSuppliedP
                            ? ' (Fazla!)'
                            : fertilizerReport.planTotals.unmetP
                              ? ' (Eksik!)'
                              : ''}
                        </span>
                        {(fertilizerReport.planTotals.targetRemainingK.max > 0 ||
                          fertilizerReport.planTotals.suppliedK.max > 0) && (
                          <span
                            className={[
                              'rounded-full border px-2.5 py-0.5',
                              fertilizerReport.planTotals.overSuppliedK
                                ? 'border-red-300 bg-red-100 text-red-800'
                                : fertilizerReport.planTotals.unmetK
                                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                            ].join(' ')}
                          >
                            Saf K₂O:{' '}
                            {formatRange(fertilizerReport.planTotals.suppliedK, 'kg/da')}
                            {fertilizerReport.planTotals.overSuppliedK
                              ? ' (Fazla!)'
                              : fertilizerReport.planTotals.unmetK
                                ? ' (Eksik)'
                                : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 3. Mikro Element (DTPA) & Toprak Islahı Uyarıları */}
            {fertilizerReport.amendmentAlerts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-stone-800">
                  Mikro Element (DTPA) & Toprak Islahı Önerileri
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {fertilizerReport.amendmentAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={[
                        'flex items-start gap-2.5 rounded-xl border p-3 text-xs',
                        alert.severity === 'critical'
                          ? 'border-red-200 bg-red-50/70 text-red-950'
                          : alert.severity === 'warning'
                            ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                            : 'border-sky-200 bg-sky-50/70 text-sky-950',
                      ].join(' ')}
                    >
                      {alert.severity === 'critical' ? (
                        <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      ) : alert.severity === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                      )}
                      <div>
                        <p className="font-bold">{alert.title}</p>
                        <p className="mt-0.5 text-[11px] leading-snug opacity-90">
                          {alert.detail}
                        </p>
                        <p className="mt-1 text-[10px] opacity-70">
                          Kaynak: {alert.source}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bilimsel Kaynaklar & Sorumluluk Sınırı */}
        <div className="space-y-2 border-t border-stone-100 pt-3">
          <button
            type="button"
            onClick={() => setShowReferences((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Bilimsel Kaynaklar & Hesaplama Yöntemi ({AGRONOMIC_REFERENCES.length} kaynak)
            {showReferences ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showReferences && (
            <ul
              data-testid="agronomic-references-list"
              className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-[11px] text-stone-700"
            >
              {AGRONOMIC_REFERENCES.map((ref) => (
                <li key={ref.id} className="leading-snug">
                  <span className="font-bold text-stone-900">{ref.shortCite}:</span>{' '}
                  {ref.fullCitation}{' '}
                  <span className="text-stone-500">({ref.scope})</span>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] leading-relaxed text-stone-500">
            <strong>Bilgilendirme:</strong> Hesaplamalar standart laboratuvar analiz
            yöntemleri (Olsen P₂O₅, Amonyum Asetat K₂O, saturasyon çamuru ECe, DTPA mikro
            element) ve hakemli akademik referans aralıklarına dayanır. Bölgesel iklim,
            çeşit ve hedef verime göre nihai uygulama kararında yerel bir{' '}
            <strong>Ziraat Mühendisi</strong> görüşü alınması önerilir.
          </p>
        </div>
      </div>
    </section>
  );
}
