import { useEffect, useMemo, useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  Wallet,
  FileText,
  Trash2,
  Calendar,
  PieChart,
  Scale,
  RotateCcw,
} from 'lucide-react';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../constants/finance';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  FinancialRecordType,
} from '../../types';
import {
  getDateRangeForPreset,
  type DatePresetId,
} from '../../utils/historyFilter';
import { calculateProfitability } from '../../utils/profitCalculator';
import { resolveSeasonIdForUnlinkedDate } from '../../utils/seasonComparator';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';
import { ReportExportModal } from '../reports/ReportExportModal';

const FINANCE_DATE_PRESETS: { id: DatePresetId; label: string }[] = [
  { id: 'all', label: 'Tüm Zamanlar' },
  { id: 'last30', label: 'Son 30 Gün' },
  { id: 'thisYear', label: 'Bu Yıl' },
  { id: 'lastSeason', label: 'Geçen Sezon' },
  { id: 'last3Years', label: 'Son 3 Yıl' },
];

interface FinanceDashboardProps {
  fields: Field[];
  seasons: CropSeason[];
  records: FinancialRecord[];
  searchQuery?: string;
  onOpenNewRecord: (type: FinancialRecordType, fieldId?: string) => void;
  onDeleteRecord: (id: string) => void;
  onUpdateRecordSeason?: (recordId: string, seasonId?: string) => void;
}

const FINANCE_LEDGER_PAGE_SIZE = 50;

export function FinanceDashboard({
  fields,
  seasons,
  records,
  searchQuery = '',
  onOpenNewRecord,
  onDeleteRecord,
  onUpdateRecordSeason,
}: FinanceDashboardProps) {
  const [activeDatePreset, setActiveDatePreset] = useState<DatePresetId | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [fieldFilter, setFieldFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | FinancialRecordType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [seasonLabelFilter, setSeasonLabelFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(FINANCE_LEDGER_PAGE_SIZE);
  const [pendingDeleteRecord, setPendingDeleteRecord] =
    useState<FinancialRecord | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  useEffect(() => {
    setVisibleCount(FINANCE_LEDGER_PAGE_SIZE);
  }, [
    startDate,
    endDate,
    fieldFilter,
    typeFilter,
    categoryFilter,
    seasonLabelFilter,
    searchQuery,
  ]);

  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const fieldMap = useMemo(
    () => new Map(fields.map((f) => [f.id, f.customName])),
    [fields],
  );
  const seasonMap = useMemo(
    () => new Map(seasons.map((s) => [s.id, s])),
    [seasons],
  );
  const seasonsByFieldId = useMemo(() => {
    const map = new Map<string, CropSeason[]>();
    for (const s of seasons) {
      const list = map.get(s.fieldId) ?? [];
      list.push(s);
      map.set(s.fieldId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));
    }
    return map;
  }, [seasons]);

  const availableSeasonLabels = useMemo(() => {
    const latestByLabel = new Map<string, string>();
    for (const s of seasons) {
      const lbl = s.seasonLabel?.trim();
      if (!lbl) continue;
      const prev = latestByLabel.get(lbl) ?? '';
      if (s.plantingDate > prev) {
        latestByLabel.set(lbl, s.plantingDate);
      }
    }
    return Array.from(latestByLabel.entries())
      .sort(
        (a, b) =>
          b[1].localeCompare(a[1]) || b[0].localeCompare(a[0], 'tr-TR'),
      )
      .map(([lbl]) => lbl);
  }, [seasons]);

  const applyDatePreset = (preset: DatePresetId) => {
    const range = getDateRangeForPreset(preset);
    setActiveDatePreset(preset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const hasActiveFilters =
    Boolean(startDate) ||
    Boolean(endDate) ||
    fieldFilter !== 'all' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    seasonLabelFilter !== 'all';

  const resetAllFilters = () => {
    setActiveDatePreset('all');
    setStartDate('');
    setEndDate('');
    setFieldFilter('all');
    setTypeFilter('all');
    setCategoryFilter('all');
    setSeasonLabelFilter('all');
  };

  const allCategories = useMemo(
    () => [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES],
    [],
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return records
      .filter((rec) => {
        const recDate = typeof rec.date === 'string' ? rec.date.slice(0, 10) : '';
        if (startDate && recDate < startDate) return false;
        if (endDate && recDate > endDate) return false;
        if (fieldFilter === 'general' && rec.fieldId) return false;
        if (
          fieldFilter !== 'all' &&
          fieldFilter !== 'general' &&
          rec.fieldId !== fieldFilter
        ) {
          return false;
        }
        if (typeFilter !== 'all' && rec.recordType !== typeFilter) return false;
        if (categoryFilter !== 'all' && rec.category !== categoryFilter) return false;
        if (seasonLabelFilter !== 'all') {
          let matchedSeason = rec.seasonId ? seasonMap.get(rec.seasonId) : undefined;
          if (!matchedSeason && rec.fieldId) {
            const fieldSeasons = seasonsByFieldId.get(rec.fieldId);
            if (fieldSeasons && fieldSeasons.length > 0) {
              const resolvedId = resolveSeasonIdForUnlinkedDate(recDate, fieldSeasons);
              if (resolvedId) matchedSeason = seasonMap.get(resolvedId);
            }
          }
          if (matchedSeason?.seasonLabel !== seasonLabelFilter) return false;
        }
        if (q) {
          const fname = rec.fieldId ? fieldMap.get(rec.fieldId) ?? '' : 'Genel İşletme';
          const hay = [rec.category, fname, rec.counterparty, rec.notes]
            .filter(Boolean)
            .join(' ')
            .toLocaleLowerCase('tr-TR');
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aDate = typeof a.date === 'string' ? a.date.slice(0, 10) : '';
        const bDate = typeof b.date === 'string' ? b.date.slice(0, 10) : '';
        const dateCmp = bDate.localeCompare(aDate);
        if (dateCmp !== 0) return dateCmp;
        return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
      });
  }, [
    records,
    startDate,
    endDate,
    fieldFilter,
    typeFilter,
    categoryFilter,
    seasonLabelFilter,
    searchQuery,
    fieldMap,
    seasonMap,
    seasonsByFieldId,
  ]);

  // Dekara Net Kazanç hesabında sadece seçili tarlanın (veya tüm tarlaların) alanını kullan
  const scopedFields = useMemo(() => {
    if (fieldFilter === 'all') return fields;
    if (fieldFilter === 'general') return [];
    return fields.filter((f) => f.id === fieldFilter);
  }, [fields, fieldFilter]);

  const selectedFieldName =
    fieldFilter !== 'all' && fieldFilter !== 'general'
      ? fieldMap.get(fieldFilter) ?? null
      : null;

  const report = useMemo(
    () => calculateProfitability(scopedFields, seasons, filteredRecords),
    [scopedFields, seasons, filteredRecords],
  );

  const dateRangeLabel =
    startDate || endDate
      ? `${startDate || 'Başlangıç'} — ${endDate || 'Bugün'}`
      : 'Tüm Zamanlar';

  const financeFilterBadges = useMemo(() => {
    const badges: string[] = [`Dönem: ${dateRangeLabel}`];
    if (fieldFilter === 'general') {
      badges.push('Kapsam: Sadece Genel İşletme');
    } else if (selectedFieldName) {
      badges.push(`Tarla: ${selectedFieldName}`);
    } else {
      badges.push('Kapsam: Tüm Tarlalar & Genel');
    }
    if (seasonLabelFilter !== 'all') badges.push(`Sezon: ${seasonLabelFilter}`);
    if (typeFilter === 'income') badges.push('Tür: Sadece Gelirler');
    if (typeFilter === 'expense') badges.push('Tür: Sadece Giderler');
    if (categoryFilter !== 'all') badges.push(`Kategori: ${categoryFilter}`);
    if (searchQuery.trim()) badges.push(`Arama: "${searchQuery.trim()}"`);
    return badges;
  }, [
    dateRangeLabel,
    fieldFilter,
    selectedFieldName,
    seasonLabelFilter,
    typeFilter,
    categoryFilter,
    searchQuery,
  ]);

  const financeExportPayload = useMemo(
    () => ({
      report,
      records: filteredRecords,
      fields,
      dateRangeLabel,
      filterBadges: financeFilterBadges,
    }),
    [report, filteredRecords, fields, dateRangeLabel, financeFilterBadges],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Aksiyon Çubuğu */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            Gelir - Gider ve Tarla Kârlılık Analizi
          </h2>
          <p className="text-xs text-stone-500">
            Mazot, tohum, gübre, ilaç giderleri ve ürün satış gelirleriyle dekar başı net kazanç
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={() => onOpenNewRecord('expense')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-red-700"
          >
            <TrendingDown className="h-4 w-4" />
            + Gider Ekle
          </button>
          <button
            type="button"
            onClick={() => onOpenNewRecord('income')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <TrendingUp className="h-4 w-4 text-amber-300" />
            + Gelir Ekle
          </button>
          <button
            type="button"
            data-testid="finance-open-export-modal-btn"
            disabled={filteredRecords.length === 0}
            onClick={() => setExportModalOpen(true)}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-45 sm:col-span-1"
          >
            <FileText className="h-4 w-4 text-amber-300" />
            Raporla
          </button>
        </div>
      </div>

      {/* Filtre Şeridi */}
      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {FINANCE_DATE_PRESETS.map((preset) => {
              const isActive = activeDatePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => applyDatePreset(preset.id)}
                  className={[
                    'rounded-full px-3 py-1 text-xs font-semibold transition',
                    isActive
                      ? 'bg-emerald-800 text-white shadow-2xs'
                      : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
                  ].join(' ')}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-100"
            >
              <RotateCcw className="h-3 w-3" />
              Filtreleri Sıfırla
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-stone-400" />
            <input
              type="date"
              aria-label="Finans başlangıç tarihi"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActiveDatePreset(e.target.value || endDate ? 'custom' : 'all');
              }}
              className="h-8 rounded-lg border border-stone-200 px-2 text-xs"
            />
            <span className="text-xs text-stone-400">—</span>
            <input
              type="date"
              aria-label="Finans bitiş tarihi"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActiveDatePreset(startDate || e.target.value ? 'custom' : 'all');
              }}
              className="h-8 rounded-lg border border-stone-200 px-2 text-xs"
            />
          </div>

          {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
            <SearchableFieldSingleSelect
              fields={actionableFields}
              value={fieldFilter}
              onChange={setFieldFilter}
              extraOptions={[
                { value: 'all', label: 'Tüm Tarlalar & Genel' },
                { value: 'general', label: 'Sadece Genel İşletme' },
              ]}
              title="Finans Tarlası Seçin"
              ariaLabel="Finans tarla filtresi"
              buttonClassName="h-8 rounded-lg"
              testId="finance-searchable-field-select"
            />
          ) : (
            <select
              aria-label="Finans tarla filtresi"
              value={fieldFilter}
              onChange={(e) => setFieldFilter(e.target.value)}
              className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
            >
              <option value="all">Tüm Tarlalar &amp; Genel</option>
              <option value="general">Sadece Genel İşletme</option>
              {actionableFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.customName}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Gelir gider türü filtresi"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'all' | FinancialRecordType)
            }
            className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
          >
            <option value="all">Gelir + Gider</option>
            <option value="income">Sadece Gelirler</option>
            <option value="expense">Sadece Giderler</option>
          </select>

          <select
            aria-label="Kategori filtresi"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
          >
            <option value="all">Tüm Kategoriler</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Finans sezon filtresi"
            value={seasonLabelFilter}
            onChange={(e) => setSeasonLabelFilter(e.target.value)}
            className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
          >
            <option value="all">Tüm Sezonlar</option>
            {availableSeasonLabels.map((lbl) => (
              <option key={lbl} value={lbl}>
                {lbl}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Özet KPI Kartı */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-emerald-700">
            Toplam Gelir
          </span>
          <p
            data-testid="finance-kpi-income"
            className="mt-1 text-xl font-extrabold text-emerald-900 sm:text-2xl"
          >
            {report.totalIncomeTry.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">TL</span>
          </p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-red-700">
            Toplam Gider
          </span>
          <p
            data-testid="finance-kpi-expense"
            className="mt-1 text-xl font-extrabold text-red-900 sm:text-2xl"
          >
            {report.totalExpenseTry.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">TL</span>
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-stone-500">
            Net Kâr / Zarar
          </span>
          <p
            data-testid="finance-kpi-net"
            className={[
              'mt-1 text-xl font-extrabold sm:text-2xl',
              report.netProfitTry >= 0 ? 'text-emerald-800' : 'text-red-700',
            ].join(' ')}
          >
            {report.netProfitTry >= 0 ? '+' : ''}
            {report.netProfitTry.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">TL</span>
          </p>
          {report.profitMarginPercent !== null && (
            <p className="mt-0.5 text-[11px] font-semibold text-stone-500">
              Kâr Marjı: %{report.profitMarginPercent.toLocaleString('tr-TR')}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-amber-800">
            Dekara Net Kazanç
          </span>
          <p
            data-testid="finance-kpi-per-dekar"
            className="mt-1 text-xl font-extrabold text-amber-950 sm:text-2xl"
          >
            {fieldFilter === 'general' ? (
              '—'
            ) : (
              <>
                {report.avgNetProfitPerDekarTry.toLocaleString('tr-TR')}{' '}
                <span className="text-xs font-semibold">TL/da</span>
              </>
            )}
          </p>
          <p
            data-testid="finance-kpi-dekar-scope"
            className="mt-0.5 text-[11px] text-amber-900/75"
          >
            {fieldFilter === 'general'
              ? 'Genel işletme (alan bağımsız)'
              : selectedFieldName
                ? `${report.totalTrackedDekar.toLocaleString('tr-TR')} dekar (${selectedFieldName})`
                : `${report.totalTrackedDekar.toLocaleString('tr-TR')} dekar toplam`}
          </p>
        </div>
      </div>

      {/* Tarla Bazlı Kârlılık Tablosu & Kategori Gider Dağılımı */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section
          data-testid="field-profitability-table"
          className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs lg:col-span-2"
        >
          <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-3.5">
            <Scale className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-stone-900">
              Tarla Bazlı Net Kazanç &amp; 1 kg Başabaş Üretim Maliyeti
            </h3>
          </div>

          {report.fieldRows.length === 0 ? (
            <p className="p-5 text-xs text-stone-500">
              Tarla bazlı kârlılık tablosunu görmek için tarlalarınıza gider veya satış
              geliri kaydedin.
            </p>
          ) : (
            <div
              data-testid="field-profitability-table-wrapper"
              className={[
                'overflow-x-auto',
                report.fieldRows.length > 8 ? 'max-h-[500px] overflow-y-auto' : '',
              ].join(' ')}
            >
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-2.5">Tarla</th>
                    <th className="px-3 py-2.5">Gelir</th>
                    <th className="px-3 py-2.5">Gider</th>
                    <th className="px-3 py-2.5">Net Kâr</th>
                    <th className="px-3 py-2.5">TL / Dekar</th>
                    <th className="px-3 py-2.5">1 kg Maliyet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {report.fieldRows.map((row) => (
                    <tr key={row.fieldId} className="hover:bg-stone-50/70">
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-stone-900">{row.fieldName}</p>
                        <p className="text-[11px] text-stone-500">
                          {row.areaDekar.toLocaleString('tr-TR')} da
                          {row.cropName ? ` • ${row.cropName}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-800">
                        {row.totalIncomeTry.toLocaleString('tr-TR')} TL
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-red-700">
                        {row.totalExpenseTry.toLocaleString('tr-TR')} TL
                      </td>
                      <td
                        className={[
                          'px-3 py-2.5 font-extrabold',
                          row.netProfitTry >= 0 ? 'text-emerald-800' : 'text-red-700',
                        ].join(' ')}
                      >
                        {row.netProfitTry >= 0 ? '+' : ''}
                        {row.netProfitTry.toLocaleString('tr-TR')} TL
                      </td>
                      <td className="px-3 py-2.5 font-bold text-amber-900">
                        {row.netProfitPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-stone-700">
                        {row.breakevenCostPerKgTry !== null
                          ? `${row.breakevenCostPerKgTry.toLocaleString('tr-TR')} TL/kg`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Kategori Bazlı Gider Dağılımı */}
        <section
          data-testid="expense-category-breakdown"
          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <PieChart className="h-4 w-4 text-red-600" />
            Gider Dağılımı
          </h3>

          {report.expenseByCategory.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">
              Seçilen aralıkta gider kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {report.expenseByCategory.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-stone-800">
                      {cat.category}
                    </span>
                    <span className="shrink-0 font-bold text-stone-900">
                      {cat.totalTry.toLocaleString('tr-TR')} TL (%{cat.percent})
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-red-500 to-amber-500"
                      style={{ width: `${Math.max(6, cat.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Gelir & Gider Kayıt Listesi */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="border-b border-stone-100 px-4 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Wallet className="h-4 w-4 text-emerald-700" />
            Finans Hareketleri ({filteredRecords.length})
          </h3>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            Henüz gelir veya gider hareketi bulunmuyor. Yukarıdan{' '}
            <strong>+ Gider Ekle</strong> veya <strong>+ Gelir Ekle</strong> ile
            başlayabilirsiniz.
          </div>
        ) : (
          <div
            data-testid="finance-ledger-list"
            className={[
              'divide-y divide-stone-100',
              filteredRecords.length > 8 ? 'max-h-[560px] overflow-y-auto' : '',
            ].join(' ')}
          >
            {filteredRecords.slice(0, visibleCount).map((rec) => {
              const isIncome = rec.recordType === 'income';
              const fieldLabel = rec.fieldId
                ? fieldMap.get(rec.fieldId) ?? 'Silinmiş Tarla'
                : 'Genel İşletme';
              const fieldSeasons = rec.fieldId
                ? seasonsByFieldId.get(rec.fieldId) ?? []
                : [];
              const linkedSeason = rec.seasonId ? seasonMap.get(rec.seasonId) : undefined;

              return (
                <div
                  key={rec.id}
                  data-testid="finance-ledger-row"
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={[
                          'rounded-full px-2 py-0.5 text-[10px] font-bold',
                          isIncome
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800',
                        ].join(' ')}
                      >
                        {isIncome ? 'Gelir' : 'Gider'}
                      </span>
                      <span className="text-xs font-bold text-stone-900">
                        {rec.category}
                      </span>
                      <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                        {fieldLabel}
                      </span>
                      {fieldSeasons.length > 0 && onUpdateRecordSeason ? (
                        <select
                          aria-label={`${rec.category} kaydı sezonu`}
                          value={rec.seasonId ?? ''}
                          onChange={(e) =>
                            onUpdateRecordSeason(rec.id, e.target.value || undefined)
                          }
                          className="h-6 rounded-md border border-emerald-200 bg-emerald-50/70 px-1.5 text-[10px] font-semibold text-emerald-900 focus:border-emerald-600 focus:outline-none"
                        >
                          <option value="">Sezon Seçilmedi</option>
                          {fieldSeasons.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.seasonLabel.replace(' Sezonu', '')} • {s.cropName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        linkedSeason && (
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {linkedSeason.seasonLabel.replace(' Sezonu', '')} •{' '}
                            {linkedSeason.cropName}
                          </span>
                        )
                      )}
                      <span className="text-xs text-stone-500">
                        {new Date(rec.date).toLocaleDateString('tr-TR')}
                      </span>
                    </div>
                    {(rec.quantity || rec.counterparty || rec.notes) && (
                      <p className="mt-1 text-xs text-stone-500">
                        {[
                          rec.quantity && rec.unitPriceTry
                            ? `${rec.quantity.toLocaleString('tr-TR')} ${rec.unit ?? ''} × ${rec.unitPriceTry.toLocaleString('tr-TR')} TL`
                            : null,
                          rec.counterparty,
                          rec.notes,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span
                      className={[
                        'text-sm font-extrabold',
                        isIncome ? 'text-emerald-700' : 'text-red-700',
                      ].join(' ')}
                    >
                      {isIncome ? '+' : '-'}
                      {rec.amountTry.toLocaleString('tr-TR')} TL
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteRecord(rec)}
                      aria-label="Finans kaydını sil"
                      className="rounded-lg border border-stone-200 p-1.5 text-stone-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredRecords.length > visibleCount && (
              <div className="flex flex-wrap items-center justify-center gap-2 bg-stone-50/70 px-4 py-3">
                <button
                  type="button"
                  data-testid="finance-load-more-btn"
                  onClick={() => setVisibleCount((c) => c + FINANCE_LEDGER_PAGE_SIZE)}
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
                >
                  Daha Fazla Hareket Göster ({filteredRecords.length - visibleCount} kaldı)
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredRecords.length)}
                  className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
                >
                  Tümünü Göster ({filteredRecords.length})
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteRecord)}
        title="Finans Kaydını Sil"
        message={
          pendingDeleteRecord
            ? `${pendingDeleteRecord.category} (${pendingDeleteRecord.amountTry.toLocaleString('tr-TR')} TL) kaydını silmek istediğinizden emin misiniz?`
            : ''
        }
        onCancel={() => setPendingDeleteRecord(null)}
        onConfirm={() => {
          if (pendingDeleteRecord) {
            onDeleteRecord(pendingDeleteRecord.id);
          }
          setPendingDeleteRecord(null);
        }}
      />

      <ReportExportModal
        open={exportModalOpen}
        mode="finance"
        payload={financeExportPayload}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}
