import { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Sprout,
  Droplets,
  Sun,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Printer,
  History,
  FlaskConical,
  Info,
  Award,
  Sparkles,
  Landmark,
  ShieldAlert,
} from 'lucide-react';
import {
  TURKISH_PROVINCES,
  findNearestTurkishProvince,
  type IrrigationMode,
} from '../../constants/agronomicStandards';
import {
  CROP_PRICE_REFERENCE_LABEL,
  loadCropSimulatorOverrides,
  resetOverridesStoreForContext,
  resolveOverridesForContext,
  saveCropSimulatorOverrides,
  updateOverridesStoreForContext,
  type CropEconomicParams,
  type CropSimulatorOverridesStore,
  type CropSimulatorUserOverride,
} from '../../constants/cropEconomicsDefaults';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  SoilAnalysis,
  SubsidyRecord,
} from '../../types';
import {
  getSimulatableCropProfiles,
  simulateCropProfitability,
  type SimulatedCropScenario,
} from '../../utils/cropProfitSimulator';
import { evaluateCropSuitabilityForField } from '../../utils/cropSuitabilityEngine';
import { printHtmlViaHiddenIframe } from '../../utils/exportReports';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';

interface CropProfitSimulatorPanelProps {
  fields: Field[];
  seasons?: CropSeason[];
  soilAnalyses?: SoilAnalysis[];
  financialRecords?: FinancialRecord[];
  subsidies?: SubsidyRecord[];
  initialFieldId?: string | null;
  initialCropId?: string | null;
  initialIrrigationMode?: IrrigationMode;
}

const SIMULATOR_CROP_CATEGORY_ORDER: SimulatedCropScenario['category'][] = [
  'Tahıllar',
  'Endüstri & Yağlı Tohum',
  'Baklagil & Yem',
  'Bahçe & Çok Yıllık',
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableSimulationHtml(
  field: Field,
  irrigationMode: IrrigationMode,
  provinceName: string | undefined,
  dataModeLabel: string,
  scenarios: SimulatedCropScenario[],
): string {
  const hasAnySubsidy = scenarios.some(
    (s) => !s.isInfeasibleInCurrentMode && s.params.subsidyPerDekarTry > 0,
  );
  const rowsHtml = scenarios
    .map((s) => {
      if (s.isInfeasibleInCurrentMode) {
        return `
      <tr>
        <td><strong>${escapeHtml(s.cropName)}</strong><br/><small>${escapeHtml(s.suitabilityBadgeText)}</small></td>
        <td colspan="${hasAnySubsidy ? 9 : 8}" style="color:#92400e;"><em>Kuru tarımda yetiştirilemez — sulama gereklidir (yapay kâr hesaplanmadı).</em></td>
      </tr>`;
      }
      const netPerDa = s.netProfitWithSubsidyPerDekarTry;
      const totalNet = s.totalFieldNetProfitWithSubsidyTry;
      const stressNet = s.sensitivityBand?.stressNetPerDekarTry ?? null;
      return `
      <tr>
        <td><strong>${escapeHtml(s.cropName)}</strong><br/><small>${escapeHtml(s.suitabilityBadgeText)}</small></td>
        <td class="num">${s.expectedYieldKgPerDekar.toLocaleString('tr-TR')} kg/da</td>
        <td class="num">${s.params.salePriceTryPerKg.toLocaleString('tr-TR')} TL/kg</td>
        <td class="num">${s.grossRevenuePerDekarTry.toLocaleString('tr-TR')} TL</td>
        <td class="num">${s.totalCostPerDekarTry.toLocaleString('tr-TR')} TL</td>
        ${hasAnySubsidy ? `<td class="num">+${s.params.subsidyPerDekarTry.toLocaleString('tr-TR')} TL</td>` : ''}
        <td class="num ${netPerDa >= 0 ? 'inc' : 'exp'}"><strong>${netPerDa >= 0 ? '+' : ''}${netPerDa.toLocaleString('tr-TR')} TL/da</strong></td>
        <td class="num ${totalNet >= 0 ? 'inc' : 'exp'}"><strong>${totalNet >= 0 ? '+' : ''}${totalNet.toLocaleString('tr-TR')} TL</strong></td>
        <td class="num ${stressNet !== null && stressNet >= 0 ? 'inc' : 'exp'}">${stressNet !== null ? `${stressNet >= 0 ? '+' : ''}${stressNet.toLocaleString('tr-TR')} TL/da` : '—'}</td>
        <td class="num">${s.breakevenPricePerKgTry !== null ? `${s.breakevenPricePerKgTry.toLocaleString('tr-TR')} TL/kg` : '—'}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
  <title>TarlaMetri — Ne Eksem? Kârlılık Simülasyonu</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; font-size: 11px; margin: 12px; }
    .banner { background: #14532d; color: #fff; padding: 12px 16px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    h1 { margin: 0; font-size: 16px; }
    .meta { font-size: 10.5px; color: #d1fae5; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #d6d3d1; padding: 6px 8px; text-align: left; }
    th { background: #166534; color: #fff; font-size: 10.5px; }
    tbody tr:nth-child(even) { background: #fafaf9; }
    .num { text-align: right; white-space: nowrap; }
    .inc { color: #15803d; }
    .exp { color: #b91c1c; }
    small { color: #57534e; }
    .note { margin-top: 10px; font-size: 9.5px; color: #57534e; }
  </style>
</head>
<body>
  <div class="banner">
    <div>
      <h1>TarlaMetri — "Ne Eksem?" Kârlılık Simülasyonu</h1>
      <div class="meta">${escapeHtml(field.customName)} (${field.calculatedAreaDekar.toLocaleString('tr-TR')} dekar) • ${irrigationMode === 'irrigated' ? 'Sulu Tarım' : 'Kuru Tarım'}${provinceName ? ` • ${escapeHtml(provinceName)}` : ''} • ${escapeHtml(dataModeLabel)}</div>
    </div>
    <div><strong>${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Ürün &amp; Uygunluk</th>
        <th class="num">Beklenen Verim</th>
        <th class="num">Satış Fiyatı</th>
        <th class="num">Brüt Gelir / da</th>
        <th class="num">Toplam Maliyet / da</th>
        ${hasAnySubsidy ? '<th class="num">ÇKS / Destek</th>' : ''}
        <th class="num">${hasAnySubsidy ? 'Net Kâr / da (Destek Dâhil)' : 'Net Kâr / da'}</th>
        <th class="num">${hasAnySubsidy ? 'Toplam Tarla Net (Destek Dâhil)' : 'Toplam Tarla Net'}</th>
        <th class="num">Stres Testi (Kötü)</th>
        <th class="num">Başabaş Fiyat</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <p class="note">Not: Bu simülasyon kullanıcı tarafından düzenlenen fiyat/maliyet tahminleri ile agronomik uygunluk modeline dayanır; piyasa ve iklim koşullarına göre gerçekleşen sonuçlar değişebilir.</p>
</body>
</html>`;
}

function suitabilityBadgeClasses(sc: SimulatedCropScenario): string {
  if (sc.isInfeasibleInCurrentMode) {
    return 'border-amber-300 bg-amber-100 text-amber-950';
  }
  if (sc.suitabilityBasis === 'climate_only') {
    return 'border-dashed border-sky-300 bg-sky-50 text-sky-900';
  }
  switch (sc.suitabilityClass) {
    case 'S1':
      return 'border-emerald-200 bg-emerald-100 text-emerald-900';
    case 'S2':
      return 'border-sky-200 bg-sky-100 text-sky-900';
    case 'S3':
      return 'border-amber-200 bg-amber-100 text-amber-900';
    case 'N':
      return 'border-red-200 bg-red-100 text-red-900';
  }
}

export function CropProfitSimulatorPanel({
  fields,
  seasons = [],
  soilAnalyses = [],
  financialRecords = [],
  subsidies = [],
  initialFieldId = null,
  initialCropId = null,
  initialIrrigationMode,
}: CropProfitSimulatorPanelProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const allCropProfiles = useMemo(() => getSimulatableCropProfiles(), []);

  const [selectedFieldId, setSelectedFieldId] = useState<string>(
    initialFieldId && actionableFields.some((f) => f.id === initialFieldId)
      ? initialFieldId
      : (actionableFields[0]?.id ?? ''),
  );
  const [irrigationMode, setIrrigationMode] = useState<IrrigationMode>(
    initialIrrigationMode ?? 'dry',
  );
  const [provinceOverride, setProvinceOverride] = useState<string>('');
  const [landlordCostSharePercent, setLandlordCostSharePercent] = useState<number>(0);
  const [selectedCropIds, setSelectedCropIds] = useState<string[]>(() => {
    const base =
      initialIrrigationMode === 'irrigated'
        ? ['bugday', 'misir', 'aycicegi']
        : ['bugday', 'aycicegi', 'kanola'];
    if (initialCropId && allCropProfiles.some((p) => p.id === initialCropId)) {
      return [initialCropId, ...base.filter((id) => id !== initialCropId)].slice(0, 3);
    }
    return base;
  });
  const [overridesStore, setOverridesStore] = useState<CropSimulatorOverridesStore>(
    () => loadCropSimulatorOverrides(),
  );

  useEffect(() => {
    if (initialFieldId && actionableFields.some((f) => f.id === initialFieldId)) {
      setSelectedFieldId(initialFieldId);
    }
  }, [initialFieldId, actionableFields]);

  useEffect(() => {
    if (initialIrrigationMode) {
      setIrrigationMode(initialIrrigationMode);
    }
  }, [initialIrrigationMode]);

  useEffect(() => {
    if (initialCropId && allCropProfiles.some((p) => p.id === initialCropId)) {
      setSelectedCropIds((prev) =>
        prev.includes(initialCropId)
          ? prev
          : [initialCropId, ...prev].slice(0, 4),
      );
    }
  }, [initialCropId, allCropProfiles]);

  useEffect(() => {
    if (
      actionableFields.length > 0 &&
      !actionableFields.some((f) => f.id === selectedFieldId)
    ) {
      setSelectedFieldId(actionableFields[0].id);
    }
  }, [actionableFields, selectedFieldId]);

  const selectedField = useMemo(
    () => actionableFields.find((f) => f.id === selectedFieldId) ?? null,
    [actionableFields, selectedFieldId],
  );

  // Tarla değişince ili otomatik çöz (TKGM -> en yakın il merkezi)
  const autoProvinceName = useMemo(() => {
    if (!selectedField) return '';
    if (selectedField.tkgmInfo?.il?.trim()) {
      return selectedField.tkgmInfo.il.trim();
    }
    if (
      Array.isArray(selectedField.center) &&
      selectedField.center.length >= 2 &&
      Number.isFinite(selectedField.center[0]) &&
      Number.isFinite(selectedField.center[1])
    ) {
      return (
        findNearestTurkishProvince(
          selectedField.center[1],
          selectedField.center[0],
        )?.name ?? ''
      );
    }
    return '';
  }, [selectedField]);

  useEffect(() => {
    setProvinceOverride('');
    setLandlordCostSharePercent(0);
  }, [selectedFieldId]);

  const effectiveProvinceName = provinceOverride || autoProvinceName || undefined;

  const fieldSeasons = useMemo(
    () =>
      selectedField
        ? seasons
            .filter((s) => s.fieldId === selectedField.id)
            .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate))
        : [],
    [seasons, selectedField],
  );

  const latestSoilAnalysis = useMemo(() => {
    if (!selectedField) return null;
    const matches = soilAnalyses
      .filter((a) => a.fieldId === selectedField.id)
      .sort((a, b) => b.analysisDate.localeCompare(a.analysisDate));
    return matches[0] ?? null;
  }, [soilAnalyses, selectedField]);

  const overridesByCropId = useMemo(
    () =>
      selectedField
        ? resolveOverridesForContext(
            overridesStore,
            selectedField.id,
            irrigationMode,
            selectedCropIds,
          )
        : {},
    [overridesStore, selectedField, irrigationMode, selectedCropIds],
  );

  const isCropShareField =
    selectedField?.ownershipType === 'rented' &&
    selectedField.leaseInfo?.leaseType === 'crop_share';

  const simulation = useMemo(() => {
    if (!selectedField) return null;
    return simulateCropProfitability({
      field: selectedField,
      allFields: fields,
      selectedCropIds,
      irrigationMode,
      provinceName: effectiveProvinceName,
      latestSoilAnalysis,
      fieldSeasons,
      allSeasons: seasons,
      financialRecords,
      subsidyRecords: subsidies,
      overridesByCropId,
      landlordInputCostSharePercent: isCropShareField
        ? landlordCostSharePercent
        : 0,
    });
  }, [
    selectedField,
    fields,
    selectedCropIds,
    irrigationMode,
    effectiveProvinceName,
    latestSoilAnalysis,
    fieldSeasons,
    seasons,
    financialRecords,
    subsidies,
    overridesByCropId,
    isCropShareField,
    landlordCostSharePercent,
  ]);

  const updateCropOverride = (
    cropId: string,
    patch: Partial<CropSimulatorUserOverride>,
  ) => {
    if (!selectedField) return;
    setOverridesStore((prev) => {
      const next = updateOverridesStoreForContext(
        prev,
        selectedField.id,
        irrigationMode,
        cropId,
        patch,
      );
      saveCropSimulatorOverrides(next);
      return next;
    });
  };

  const resetCropOverride = (cropId: string) => {
    if (!selectedField) return;
    setOverridesStore((prev) => {
      const next = resetOverridesStoreForContext(
        prev,
        selectedField.id,
        irrigationMode,
        cropId,
      );
      saveCropSimulatorOverrides(next);
      return next;
    });
  };

  const toggleCropSelection = (cropId: string) => {
    setSelectedCropIds((prev) => {
      if (prev.includes(cropId)) {
        if (prev.length <= 1) return prev; // En az 1 ürün seçili kalsın
        return prev.filter((id) => id !== cropId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), cropId];
      }
      return [...prev, cropId];
    });
  };

  const handleSelectTopSuitable = () => {
    if (!latestSoilAnalysis || !selectedField) return;
    const report = evaluateCropSuitabilityForField(
      latestSoilAnalysis,
      fieldSeasons,
      {
        irrigationMode,
        provinceName: effectiveProvinceName,
        landUseType: selectedField.landUseType,
      },
    );
    const topIds = report.recommendedCrops
      .filter((r) => !r.isPerennial || r.cropId === 'yonca' || r.cropId === 'korunga')
      .slice(0, 3)
      .map((r) => r.cropId);
    if (topIds.length > 0) {
      setSelectedCropIds(topIds);
    }
  };

  if (actionableFields.length === 0 || !selectedField || !simulation) {
    return (
      <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <Compass className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-base font-bold text-stone-900">
          Simülasyon için önce bir tarla ekleyin
        </h2>
        <p className="mt-1 text-xs text-stone-500">
          Kendi tarlanızı veya kiralık parselinizi eklediğinizde ürün bazlı net kâr kıyaslaması hemen açılır.
        </p>
      </div>
    );
  }

  const feasibleScenarios = simulation.scenarios.filter(
    (s) => !s.isInfeasibleInCurrentMode,
  );
  const maxAbsProfit = Math.max(
    ...feasibleScenarios.map((s) => Math.abs(s.netProfitWithSubsidyPerDekarTry)),
    100,
  );

  const groupedCropProfiles = SIMULATOR_CROP_CATEGORY_ORDER.map((category) => ({
    category,
    profiles: allCropProfiles.filter((p) => p.category === category),
  })).filter((g) => g.profiles.length > 0);

  const dataModeLabel =
    simulation.dataMode === 'soil_and_climate'
      ? `Toprak Analizi + İklim Modu (${latestSoilAnalysis ? new Date(latestSoilAnalysis.analysisDate).toLocaleDateString('tr-TR') : ''})`
      : 'Hızlı Planlama Modu (İl İklimi + Münavebe)';

  return (
    <div data-testid="crop-profit-simulator" className="space-y-5">
      {/* Üst Kontrol Paneli */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
              <Compass className="h-4 w-4 text-emerald-700" />
              &ldquo;Ne Eksem?&rdquo; Kârlılık Simülatörü
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Agronomik uygunluk, münavebe, kira/ortakçılık ve güncel piyasa maliyetleriyle ürünleri yan yana kıyaslayın
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Kuru / Sulu Tarım Geçişi */}
            <div className="inline-flex rounded-xl border border-stone-200 bg-stone-100 p-0.5">
              <button
                type="button"
                aria-pressed={irrigationMode === 'dry'}
                onClick={() => setIrrigationMode('dry')}
                className={[
                  'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  irrigationMode === 'dry'
                    ? 'bg-amber-500 text-white shadow-2xs'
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
                  'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  irrigationMode === 'irrigated'
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900',
                ].join(' ')}
              >
                <Droplets className="h-3.5 w-3.5" />
                Sulu Tarım
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const html = buildPrintableSimulationHtml(
                  selectedField,
                  irrigationMode,
                  effectiveProvinceName,
                  dataModeLabel,
                  simulation.scenarios,
                );
                printHtmlViaHiddenIframe(html);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <Printer className="h-3.5 w-3.5 text-emerald-700" />
              Yazdır
            </button>
          </div>
        </div>

        {/* Tarla & İl Seçiciler */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
            <SearchableFieldSingleSelect
              fields={actionableFields}
              value={selectedFieldId}
              onChange={setSelectedFieldId}
              title="Simülasyon Tarlası Seçin"
              ariaLabel="Simülasyon tarlası seç"
              buttonClassName="h-9 rounded-xl"
              testId="simulator-field-select"
            />
          ) : (
            <select
              aria-label="Simülasyon tarlası seç"
              data-testid="simulator-field-select"
              value={selectedFieldId}
              onChange={(e) => setSelectedFieldId(e.target.value)}
              className="h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800"
            >
              {actionableFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.customName} ({f.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Simülasyon ili seç"
            data-testid="simulator-province-select"
            value={effectiveProvinceName ?? ''}
            onChange={(e) => setProvinceOverride(e.target.value)}
            className="h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700"
          >
            <option value="">İl Seçin (Otomatik)</option>
            {TURKISH_PROVINCES.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          {latestSoilAnalysis && (
            <button
              type="button"
              onClick={handleSelectTopSuitable}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              En Uygun 3 Ürünü Seç
            </button>
          )}

          {feasibleScenarios.length > 0 && (
            <button
              type="button"
              data-testid="apply-all-subsidies-btn"
              onClick={() => {
                if (!selectedField) return;
                setOverridesStore((prev) => {
                  let next = prev;
                  for (const sc of feasibleScenarios) {
                    next = updateOverridesStoreForContext(
                      next,
                      selectedField.id,
                      irrigationMode,
                      sc.cropId,
                      { subsidyPerDekarTry: sc.subsidyHint.amountPerDekarTry },
                    );
                  }
                  saveCropSimulatorOverrides(next);
                  return next;
                });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-950 transition hover:bg-amber-100"
            >
              <Landmark className="h-3.5 w-3.5 text-amber-700" />
              ÇKS Desteklerini Uygula
            </button>
          )}
        </div>

        {/* Ortakçılık Masraf Paylaşımı Seçeneği (yalnızca ortakçılık/yarıcılık tarlalarında görünür) */}
        {isCropShareField && (
          <div
            data-testid="simulator-cost-share-control"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950"
          >
            <span className="font-semibold">
              Ortakçılıkta Tarla Sahibi Masraf Katılımı{' '}
              <span className="font-normal text-amber-900">
                (Tohum, gübre, ilaç, sulama, hasat):
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {[0, 25, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={landlordCostSharePercent === pct}
                  onClick={() => setLandlordCostSharePercent(pct)}
                  className={[
                    'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition',
                    landlordCostSharePercent === pct
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100',
                  ].join(' ')}
                >
                  {pct === 0
                    ? '%0 (Çiftçide)'
                    : pct === 50
                      ? '%50 (Yarıcılık)'
                      : `%${pct}`}
                </button>
              ))}
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold">
                <span>Özel %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Tarla sahibi masraf katılım yüzdesi"
                  value={landlordCostSharePercent}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      setLandlordCostSharePercent(Math.max(0, Math.min(100, val)));
                    }
                  }}
                  className="h-7 w-14 rounded-lg border border-amber-300 bg-white px-2 text-xs font-bold text-stone-900"
                />
              </label>
            </div>
          </div>
        )}

        {/* Veri Modu Bilgilendirme Bandı */}
        <div
          data-testid="simulator-data-mode-banner"
          className={[
            'mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2 text-xs',
            simulation.dataMode === 'soil_and_climate'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-sky-200 bg-sky-50/70 text-sky-950',
          ].join(' ')}
        >
          {simulation.dataMode === 'soil_and_climate' ? (
            <>
              <FlaskConical className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                <strong>Tam Hassas Mod ({dataModeLabel}):</strong> Toprak analizinizdeki
                uygunluk skoru ve Gübre Danışmanı NPK ihtiyacı otomatik dahil edildi.
              </span>
            </>
          ) : (
            <>
              <Info className="h-4 w-4 shrink-0 text-sky-700" />
              <span>
                <strong>Hızlı Planlama Modu:</strong> Bu tarla için toprak analizi henüz
                girilmemiş; hesaplama il iklimi, münavebe ve piyasa maliyetlerinize göre
                yapılıyor. Toprak analizi eklerseniz gübre ve verim tahmini otomatik hassaslaşır.
              </span>
            </>
          )}
        </div>

        {/* Mera / Çayır Mevzuat & Arazi Kullanımı Uyarısı */}
        {simulation.landUseNotice && (
          <div
            data-testid="simulator-land-use-notice"
            className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{simulation.landUseNotice}</span>
          </div>
        )}

        {/* Eski / Tutarsız Toprak Analizi Uyarıları */}
        {simulation.soilQualityWarnings.length > 0 && (
          <div
            data-testid="simulator-soil-quality-warnings"
            className="mt-2.5 space-y-1.5"
          >
            {simulation.soilQualityWarnings.map((w) => (
              <div
                key={w.id}
                className={[
                  'flex items-start gap-2 rounded-xl border px-3.5 py-2 text-xs',
                  w.severity === 'warning'
                    ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                    : 'border-sky-200 bg-sky-50/70 text-sky-950',
                ].join(' ')}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>{w.title}:</strong> {w.detail}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Kıyaslanacak Ürün Seçimi (Tüm 31 ürün — kategorili yuvarlak kutucuklar, en fazla 4 seçim) */}
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase text-stone-500">
              Kıyaslanacak Ürünler ({selectedCropIds.length}/4 seçili • {allCropProfiles.length} ürün)
            </span>
          </div>

          <div
            data-testid="simulator-crop-pills"
            className="mt-2.5 space-y-2.5"
          >
            {groupedCropProfiles.map((group) => (
              <div key={group.category}>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  {group.category}
                </span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {group.profiles.map((prof) => {
                    const isSelected = selectedCropIds.includes(prof.id);
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleCropSelection(prof.id)}
                        className={[
                          'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition',
                          isSelected
                            ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        <span>{prof.emoji}</span>
                        <span>{prof.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Özet Karar Kartları & Görsel Kârlılık Kıyaslama Çubuğu */}
      {simulation.scenarios.length > 0 && (
        <section
          data-testid="simulator-comparison-bars"
          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
        >
          {feasibleScenarios.length === 0 ? (
            <div
              data-testid="simulator-all-infeasible-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">
                    Seçili ürünlerin tamamı sulu tarım gerektiriyor
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-900">
                    Kuru tarım modunda sulama zorunlu ürünler için yapay kâr hesaplanmaz.
                    Kıyaslama için kuru tarıma uygun ürün ekleyin veya Sulu Tarım moduna geçin.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIrrigationMode('irrigated')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-sky-700"
              >
                <Droplets className="h-3.5 w-3.5" />
                Sulu Tarıma Geç
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {simulation.bestProfitScenario && (
                <div
                  data-testid="simulator-best-profit-card"
                  className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-800">
                    <TrendingUp className="h-3.5 w-3.5" />
                    En Yüksek Tahmini Net Kâr
                  </span>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-base font-extrabold text-emerald-950">
                      {simulation.bestProfitScenario.emoji}{' '}
                      {simulation.bestProfitScenario.cropName}
                    </span>
                    <span
                      className={[
                        'text-base font-extrabold',
                        simulation.bestProfitScenario.netProfitWithSubsidyPerDekarTry >= 0
                          ? 'text-emerald-800'
                          : 'text-red-700',
                      ].join(' ')}
                    >
                      {simulation.bestProfitScenario.netProfitWithSubsidyPerDekarTry >= 0
                        ? '+'
                        : ''}
                      {simulation.bestProfitScenario.netProfitWithSubsidyPerDekarTry.toLocaleString(
                        'tr-TR',
                      )}{' '}
                      TL/da
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-900">
                    {simulation.areaDekar.toLocaleString('tr-TR')} dekar toplam tahmini net:{' '}
                    <strong>
                      {simulation.bestProfitScenario.totalFieldNetProfitWithSubsidyTry >= 0
                        ? '+'
                        : ''}
                      {simulation.bestProfitScenario.totalFieldNetProfitWithSubsidyTry.toLocaleString(
                        'tr-TR',
                      )}{' '}
                      TL
                    </strong>
                  </p>
                </div>
              )}

              {simulation.bestBalancedScenario && (
                <div
                  data-testid="simulator-best-balanced-card"
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-800">
                    <Award className="h-3.5 w-3.5" />
                    En Dengeli Seçenek (Agronomi + Kâr)
                  </span>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-base font-extrabold text-amber-950">
                      {simulation.bestBalancedScenario.emoji}{' '}
                      {simulation.bestBalancedScenario.cropName}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${suitabilityBadgeClasses(simulation.bestBalancedScenario)}`}
                    >
                      {simulation.bestBalancedScenario.suitabilityBadgeText}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-amber-900">
                    Başabaş satış fiyatı:{' '}
                    <strong>
                      {simulation.bestBalancedScenario.breakevenPricePerKgTry !== null
                        ? `${simulation.bestBalancedScenario.breakevenPricePerKgTry.toLocaleString('tr-TR')} TL/kg`
                        : '—'}
                    </strong>{' '}
                    • Tahmini satış:{' '}
                    {simulation.bestBalancedScenario.params.salePriceTryPerKg.toLocaleString(
                      'tr-TR',
                    )}{' '}
                    TL/kg
                    {simulation.bestBalancedScenario.balanceScore !== null && (
                      <>
                        {' '}
                        • Denge:{' '}
                        <strong>{simulation.bestBalancedScenario.balanceScore}/100</strong>
                      </>
                    )}
                  </p>
                  {simulation.allFeasibleAreRisky && (
                    <p
                      data-testid="simulator-all-risky-warning"
                      className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-800"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Seçili ürünlerin tamamı agronomik veya münavebe riski taşıyor.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Yatay Net Kâr Kıyaslama Çubukları */}
          <div className="mt-4 space-y-2.5">
            {[...simulation.scenarios]
              .sort((a, b) => {
                if (a.isInfeasibleInCurrentMode !== b.isInfeasibleInCurrentMode) {
                  return a.isInfeasibleInCurrentMode ? 1 : -1;
                }
                return (
                  b.netProfitWithSubsidyPerDekarTry -
                  a.netProfitWithSubsidyPerDekarTry
                );
              })
              .map((sc) => {
                if (sc.isInfeasibleInCurrentMode) {
                  return (
                    <div
                      key={sc.cropId}
                      data-testid={`simulator-infeasible-bar-${sc.cropId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-amber-200 bg-amber-50/50 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-bold text-stone-700">
                        <span>{sc.emoji}</span>
                        <span>{sc.cropName}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${suitabilityBadgeClasses(sc)}`}
                        >
                          {sc.suitabilityBadgeText}
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-amber-900">
                        Kuru tarımda yetiştirilemez — sulama gerekir
                      </span>
                    </div>
                  );
                }

                const val = sc.netProfitWithSubsidyPerDekarTry;
                const widthPct = Math.max(
                  6,
                  Math.round((Math.abs(val) / maxAbsProfit) * 100),
                );
                const isProfit = val >= 0;
                return (
                  <div key={sc.cropId} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-stone-800">
                        <span>{sc.emoji}</span>
                        <span>{sc.cropName}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${suitabilityBadgeClasses(sc)}`}
                        >
                          {sc.suitabilityBadgeText}
                        </span>
                      </span>
                      <span
                        className={[
                          'font-extrabold',
                          isProfit ? 'text-emerald-800' : 'text-red-700',
                        ].join(' ')}
                      >
                        {isProfit ? '+' : ''}
                        {val.toLocaleString('tr-TR')} TL/da{' '}
                        <span className="font-normal text-stone-500">
                          (Toplam {isProfit ? '+' : ''}
                          {sc.totalFieldNetProfitWithSubsidyTry.toLocaleString('tr-TR')}{' '}
                          TL)
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className={[
                          'h-full rounded-full transition-all',
                          isProfit
                            ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                            : 'bg-gradient-to-r from-red-600 to-rose-400',
                        ].join(' ')}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Ürün Bazlı Düzenlenebilir Simülasyon Kartları */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {simulation.scenarios.map((sc) => {
          const hasOverride = Boolean(overridesByCropId[sc.cropId]);
          const isBest = simulation.bestProfitScenario?.cropId === sc.cropId;

          const costFields: {
            key: keyof CropEconomicParams;
            label: string;
            hint?: string;
            hidden?: boolean;
          }[] = [
            {
              key: 'seedCostPerDekarTry',
              label:
                sc.category === 'Bahçe & Çok Yıllık'
                  ? 'Budama / Bakım (TL/da)'
                  : 'Tohum / Fide (TL/da)',
            },
            {
              key: 'fertilizerCostPerDekarTry',
              label: 'Gübre (TL/da)',
              hint: sc.usedSoilFertilizerEstimate ? 'Analizden' : undefined,
            },
            { key: 'pesticideCostPerDekarTry', label: 'İlaçlama (TL/da)' },
            { key: 'tillageAndFuelPerDekarTry', label: 'Mazot & İşçilik (TL/da)' },
            {
              key: 'irrigationCostPerDekarTry',
              label: 'Sulama / Enerji (TL/da)',
              hidden: irrigationMode === 'dry',
            },
            { key: 'harvestCostPerDekarTry', label: 'Hasat / Nakliye (TL/da)' },
            { key: 'subsidyPerDekarTry', label: 'ÇKS / Destek (Ops., TL/da)' },
          ];

          return (
            <article
              key={sc.cropId}
              data-testid={`simulator-crop-card-${sc.cropId}`}
              className={[
                'flex flex-col rounded-2xl border bg-white p-4 shadow-xs',
                isBest ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-stone-200',
              ].join(' ')}
            >
              {/* Kart Başlığı */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-extrabold text-stone-900">
                      {sc.emoji} {sc.cropName}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${suitabilityBadgeClasses(sc)}`}
                    >
                      {sc.isInfeasibleInCurrentMode
                        ? sc.suitabilityBadgeText
                        : `${sc.suitabilityLabel} (%${sc.suitabilityScore})`}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-500">
                    {sc.category}
                    {!sc.isInfeasibleInCurrentMode && (
                      <>
                        {' '}
                        • Model verim tahmini:{' '}
                        <strong>
                          {sc.recommendedYieldKgPerDekar.toLocaleString('tr-TR')}
                        </strong>{' '}
                        {sc.yieldUnitLabel}
                      </>
                    )}
                  </p>
                </div>

                {hasOverride && !sc.isInfeasibleInCurrentMode && (
                  <button
                    type="button"
                    onClick={() => resetCropOverride(sc.cropId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-semibold text-stone-600 hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Sıfırla
                  </button>
                )}
              </div>

              {sc.isInfeasibleInCurrentMode ? (
                <div
                  data-testid={`simulator-infeasible-card-${sc.cropId}`}
                  className="mt-3 flex flex-1 flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-bold">
                        Kuru Tarımda Yetiştirilemez (Sulama Zorunlu)
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-amber-900">
                        {sc.cropName} düzenli sulama olmadan ekonomik verim vermez; bu
                        nedenle kuru tarım modunda yapay verim ve kâr hesaplanmadı.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`switch-irrigated-from-${sc.cropId}`}
                    onClick={() => setIrrigationMode('irrigated')}
                    className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-sky-700"
                  >
                    <Droplets className="h-3.5 w-3.5" />
                    Sulu Tarıma Geçip Hesapla
                  </button>
                </div>
              ) : (
                <>
                  {/* Uyarılar (Sulama / Münavebe / Çok Yıllık / Geçmiş) */}
                  <div className="mt-2.5 space-y-1.5">
                    {sc.irrigationDiseaseWarning && (
                      <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{sc.irrigationDiseaseWarning}</span>
                      </p>
                    )}

                    {sc.perennialNote && (
                      <p className="flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px] text-sky-950">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
                        <span>{sc.perennialNote}</span>
                      </p>
                    )}

                    {sc.rotationAdvice && sc.rotationAdvice.level !== 'good' && (
                      <p
                        className={[
                          'flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px]',
                          sc.rotationAdvice.level === 'danger'
                            ? 'border-red-200 bg-red-50 text-red-900'
                            : 'border-amber-200 bg-amber-50 text-amber-900',
                        ].join(' ')}
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>{sc.rotationAdvice.title}:</strong>{' '}
                          {sc.rotationAdvice.message}
                        </span>
                      </p>
                    )}

                    {sc.rotationAdvice && sc.rotationAdvice.level === 'good' && (
                      <p className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-medium text-emerald-900">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>Münavebe uygun — {sc.rotationAdvice.title}</span>
                      </p>
                    )}

                    {sc.farmerHistoryHint && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px] text-sky-900">
                        <span className="flex flex-wrap items-center gap-1">
                          <History className="h-3.5 w-3.5 shrink-0" />
                          Geçmişiniz ({sc.farmerHistoryHint.seasonCount} sezon):
                          {sc.farmerHistoryHint.avgYieldKgPerDekar !== undefined && (
                            <strong>
                              {' '}
                              {sc.farmerHistoryHint.avgYieldKgPerDekar} kg/da
                            </strong>
                          )}
                          {sc.farmerHistoryHint.avgSalePriceTryPerKg !== undefined && (
                            <strong>
                              {' '}
                              • {sc.farmerHistoryHint.avgSalePriceTryPerKg} TL/kg
                            </strong>
                          )}
                          {sc.farmerHistoryHint.avgTotalRecordedCostPerDekarTry !==
                            undefined && (
                            <strong>
                              {' '}
                              • Gider:{' '}
                              {sc.farmerHistoryHint.avgTotalRecordedCostPerDekarTry.toLocaleString(
                                'tr-TR',
                              )}{' '}
                              TL/da
                            </strong>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const costs = sc.farmerHistoryHint?.avgCostsPerDekar ?? {};
                            const costPatch: Partial<CropSimulatorUserOverride> = {
                              ...(costs.seedCostPerDekarTry !== undefined
                                ? { seedCostPerDekarTry: costs.seedCostPerDekarTry }
                                : {}),
                              ...(costs.fertilizerCostPerDekarTry !== undefined
                                ? {
                                    fertilizerCostPerDekarTry:
                                      costs.fertilizerCostPerDekarTry,
                                  }
                                : {}),
                              ...(costs.pesticideCostPerDekarTry !== undefined
                                ? {
                                    pesticideCostPerDekarTry:
                                      costs.pesticideCostPerDekarTry,
                                  }
                                : {}),
                              ...(costs.tillageAndFuelPerDekarTry !== undefined
                                ? {
                                    tillageAndFuelPerDekarTry:
                                      costs.tillageAndFuelPerDekarTry,
                                  }
                                : {}),
                              ...(irrigationMode === 'irrigated' &&
                              costs.irrigationCostPerDekarTry !== undefined
                                ? {
                                    irrigationCostPerDekarTry:
                                      costs.irrigationCostPerDekarTry,
                                  }
                                : {}),
                              ...(costs.harvestCostPerDekarTry !== undefined
                                ? {
                                    harvestCostPerDekarTry: costs.harvestCostPerDekarTry,
                                  }
                                : {}),
                            };
                            updateCropOverride(sc.cropId, {
                              ...(sc.farmerHistoryHint?.avgYieldKgPerDekar !== undefined
                                ? {
                                    customYieldKgPerDekar:
                                      sc.farmerHistoryHint.avgYieldKgPerDekar,
                                  }
                                : {}),
                              ...(sc.farmerHistoryHint?.avgSalePriceTryPerKg !== undefined
                                ? {
                                    salePriceTryPerKg:
                                      sc.farmerHistoryHint.avgSalePriceTryPerKg,
                                  }
                                : {}),
                              ...costPatch,
                            });
                          }}
                          className="rounded-md border border-sky-300 bg-white px-2 py-0.5 text-[10px] font-bold text-sky-900 hover:bg-sky-100"
                        >
                          Ortalamamı Uygula
                        </button>
                      </div>
                    )}

                    {/* ÇKS Destek Önerisi (Kendi ÇKS Kaydı veya 2025 Resmî Temel Ref.) */}
                    {sc.params.subsidyPerDekarTry !== sc.subsidyHint.amountPerDekarTry && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1 text-[11px] text-amber-950">
                        <span className="flex items-center gap-1">
                          <Landmark className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                          <span>
                            {sc.subsidyHint.label}:{' '}
                            <strong>
                              +{sc.subsidyHint.amountPerDekarTry.toLocaleString('tr-TR')}{' '}
                              TL/da
                            </strong>
                          </span>
                        </span>
                        <button
                          type="button"
                          data-testid={`apply-subsidy-hint-${sc.cropId}`}
                          onClick={() =>
                            updateCropOverride(sc.cropId, {
                              subsidyPerDekarTry: sc.subsidyHint.amountPerDekarTry,
                            })
                          }
                          className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Desteği Uygula
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Verim & Satış Fiyatı Girdileri */}
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="text-[11px] font-bold text-stone-700">
                        Beklenen Verim (kg/da)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        aria-label={`${sc.cropName} beklenen verim kg/da`}
                        value={sc.expectedYieldKgPerDekar}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 0) {
                            updateCropOverride(sc.cropId, { customYieldKgPerDekar: val });
                          }
                        }}
                        className="mt-1 h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-bold text-stone-900"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-bold text-stone-700">
                        Satış Fiyatı (TL/kg)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        aria-label={`${sc.cropName} satış fiyatı TL/kg`}
                        value={sc.params.salePriceTryPerKg}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 0) {
                            updateCropOverride(sc.cropId, { salePriceTryPerKg: val });
                          }
                        }}
                        className="mt-1 h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-bold text-stone-900"
                      />
                    </label>
                  </div>

                  {/* Girdi Maliyetleri Izgarası */}
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {costFields
                      .filter((f) => !f.hidden)
                      .map((cf) => (
                        <label key={cf.key} className="block">
                          <span className="flex items-center justify-between gap-1 text-[10px] font-semibold text-stone-600">
                            <span className="truncate">{cf.label}</span>
                            {cf.hint && (
                              <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-800">
                                {cf.hint}
                              </span>
                            )}
                          </span>
                          <input
                            type="number"
                            min={0}
                            step={50}
                            aria-label={`${sc.cropName} ${cf.label}`}
                            value={sc.params[cf.key]}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val) && val >= 0) {
                                updateCropOverride(sc.cropId, { [cf.key]: val });
                              }
                            }}
                            className="mt-0.5 h-7 w-full rounded-lg border border-stone-200 bg-stone-50 px-2 text-xs font-semibold text-stone-800"
                          />
                        </label>
                      ))}
                  </div>

                  {/* Kira / Ortakçılık Notu */}
                  {sc.leaseTypeLabel && (
                    <p className="mt-2.5 text-[11px] font-semibold text-stone-600">
                      Kira / Ortakçılık Etkisi:{' '}
                      <span className="text-red-700">
                        -{sc.leaseCostPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </span>
                      {sc.landlordInputContributionPerDekarTry > 0 && (
                        <>
                          {' '}
                          • Masraf Katkısı:{' '}
                          <span className="text-emerald-700">
                            +
                            {sc.landlordInputContributionPerDekarTry.toLocaleString(
                              'tr-TR',
                            )}{' '}
                            TL/da
                          </span>
                        </>
                      )}{' '}
                      ({sc.leaseTypeLabel})
                    </p>
                  )}

                  {/* Sonuç Özeti */}
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-center">
                    <div>
                      <span className="block text-[10px] font-semibold text-stone-500">
                        Brüt Gelir
                      </span>
                      <span className="text-xs font-extrabold text-stone-900">
                        {sc.grossRevenuePerDekarTry.toLocaleString('tr-TR')} TL
                      </span>
                    </div>
                    <div className="border-x border-stone-200">
                      <span className="block text-[10px] font-semibold text-stone-500">
                        Toplam Maliyet
                      </span>
                      <span className="text-xs font-extrabold text-red-700">
                        {sc.totalCostPerDekarTry.toLocaleString('tr-TR')} TL
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold text-stone-500">
                        Başabaş Fiyat
                      </span>
                      <span className="text-xs font-extrabold text-stone-900">
                        {sc.breakevenPricePerKgTry !== null
                          ? `${sc.breakevenPricePerKgTry.toLocaleString('tr-TR')} TL/kg`
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div
                    className={[
                      'mt-2 flex items-center justify-between rounded-xl px-3 py-2 text-xs',
                      sc.netProfitWithSubsidyPerDekarTry >= 0
                        ? 'bg-emerald-50 text-emerald-950'
                        : 'bg-red-50 text-red-900',
                    ].join(' ')}
                  >
                    <span className="font-bold">
                      Net Kâr{sc.params.subsidyPerDekarTry > 0 ? ' (Destek Dâhil)' : ''}
                      {sc.profitMarginPercent !== null && (
                        <span className="ml-1.5 font-semibold opacity-75">
                          • Marj %{Math.round(sc.profitMarginPercent)}
                        </span>
                      )}
                    </span>
                    <span className="text-right font-extrabold">
                      {sc.netProfitWithSubsidyPerDekarTry >= 0 ? '+' : ''}
                      {sc.netProfitWithSubsidyPerDekarTry.toLocaleString('tr-TR')} TL/da
                      <span className="ml-1.5 text-[11px] font-semibold opacity-80">
                        ({sc.totalFieldNetProfitWithSubsidyTry >= 0 ? '+' : ''}
                        {sc.totalFieldNetProfitWithSubsidyTry.toLocaleString('tr-TR')} TL)
                      </span>
                    </span>
                  </div>

                  {/* Risk / Duyarlılık Bandı (Kötü / Normal / İyi Stres Testi) */}
                  {sc.sensitivityBand && (
                    <div
                      data-testid={`simulator-risk-band-${sc.cropId}`}
                      className="mt-2 rounded-xl border border-stone-200 bg-stone-50/80 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="flex items-center gap-1 font-bold uppercase tracking-wide text-stone-600">
                          <ShieldAlert className="h-3 w-3 text-stone-500" />
                          Risk Bandı (Stres Testi)
                        </span>
                        <span
                          className={[
                            'rounded-full border px-2 py-0.5 font-bold',
                            sc.sensitivityBand.resilienceLevel === 'high'
                              ? 'border-emerald-200 bg-emerald-100 text-emerald-900'
                              : sc.sensitivityBand.resilienceLevel === 'medium'
                                ? 'border-amber-200 bg-amber-100 text-amber-900'
                                : 'border-red-200 bg-red-100 text-red-900',
                          ].join(' ')}
                        >
                          {sc.sensitivityBand.resilienceLabel}
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-[11px]">
                        <div className="rounded-lg bg-white px-1.5 py-1 ring-1 ring-stone-200/80">
                          <span className="block text-[9.5px] font-semibold text-stone-500">
                            Kötü (-%20V, -%15F)
                          </span>
                          <span
                            className={[
                              'font-extrabold',
                              sc.sensitivityBand.stressNetPerDekarTry >= 0
                                ? 'text-emerald-700'
                                : 'text-red-700',
                            ].join(' ')}
                          >
                            {sc.sensitivityBand.stressNetPerDekarTry >= 0 ? '+' : ''}
                            {sc.sensitivityBand.stressNetPerDekarTry.toLocaleString(
                              'tr-TR',
                            )}{' '}
                            TL
                          </span>
                        </div>
                        <div className="rounded-lg bg-white px-1.5 py-1 ring-1 ring-stone-200/80">
                          <span className="block text-[9.5px] font-semibold text-stone-500">
                            Normal
                          </span>
                          <span
                            className={[
                              'font-extrabold',
                              sc.sensitivityBand.baseNetPerDekarTry >= 0
                                ? 'text-stone-900'
                                : 'text-red-700',
                            ].join(' ')}
                          >
                            {sc.sensitivityBand.baseNetPerDekarTry >= 0 ? '+' : ''}
                            {sc.sensitivityBand.baseNetPerDekarTry.toLocaleString(
                              'tr-TR',
                            )}{' '}
                            TL
                          </span>
                        </div>
                        <div className="rounded-lg bg-white px-1.5 py-1 ring-1 ring-stone-200/80">
                          <span className="block text-[9.5px] font-semibold text-stone-500">
                            İyi (+%15V, +%10F)
                          </span>
                          <span
                            className={[
                              'font-extrabold',
                              sc.sensitivityBand.optimisticNetPerDekarTry >= 0
                                ? 'text-emerald-700'
                                : 'text-red-700',
                            ].join(' ')}
                          >
                            {sc.sensitivityBand.optimisticNetPerDekarTry >= 0 ? '+' : ''}
                            {sc.sensitivityBand.optimisticNetPerDekarTry.toLocaleString(
                              'tr-TR',
                            )}{' '}
                            TL
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>

      {/* Şeffaflık Notu */}
      <p className="flex items-start gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-[11px] text-stone-500">
        <Sprout className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
        <span>
          Başlangıç satış fiyatları <strong>{CROP_PRICE_REFERENCE_LABEL}</strong>{' '}
          temel alınarak hazırlanmıştır; kendi bölgenizdeki alım ve girdi fiyatlarını
          girdiğinizde cihazınızda otomatik hatırlanır.
        </span>
      </p>
    </div>
  );
}
