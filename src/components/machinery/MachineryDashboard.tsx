import { useMemo, useState } from 'react';
import {
  Tractor,
  Plus,
  Fuel,
  Wrench,
  AlertTriangle,
  Gauge,
  Pencil,
  Trash2,
  CheckCircle2,
  Wallet,
} from 'lucide-react';
import {
  getContrastTextColor,
  MACHINE_LOG_TYPE_META,
  MACHINE_LOG_TYPE_OPTIONS,
  MACHINE_TYPE_META,
  METER_UNIT_LABEL,
} from '../../constants/machinery';
import type { SaveMachineInput, SaveMachineLogInput } from '../../db/database';
import type {
  Field,
  Machine,
  MachineLog,
  MachineLogType,
} from '../../types';
import { computeMachineryAnalytics } from '../../utils/machineryCalculator';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import { MachineFormModal } from './MachineFormModal';
import { MachineLogModal } from './MachineLogModal';

interface MachineryDashboardProps {
  machines: Machine[];
  logs: MachineLog[];
  fields: Field[];
  onSaveMachine: (input: SaveMachineInput) => Promise<void>;
  onDeleteMachine: (machineId: string) => Promise<void>;
  onSaveLog: (input: SaveMachineLogInput) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
}

export function MachineryDashboard({
  machines,
  logs,
  fields,
  onSaveMachine,
  onDeleteMachine,
  onSaveLog,
  onDeleteLog,
}: MachineryDashboardProps) {
  const [selectedMachineFilter, setSelectedMachineFilter] = useState<string>('all');
  const [logTypeFilter, setLogTypeFilter] = useState<'all' | MachineLogType>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');

  const [machineModalOpen, setMachineModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logModalDefaultMachineId, setLogModalDefaultMachineId] = useState<string | null>(
    null,
  );
  const [logModalDefaultType, setLogModalDefaultType] =
    useState<MachineLogType>('fuel');

  const [pendingDeleteMachine, setPendingDeleteMachine] = useState<Machine | null>(null);
  const [pendingDeleteLog, setPendingDeleteLog] = useState<MachineLog | null>(null);

  const machineById = useMemo(
    () => new Map(machines.map((m) => [m.id, m])),
    [machines],
  );
  const fieldById = useMemo(
    () => new Map(fields.map((f) => [f.id, f.customName])),
    [fields],
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const l of logs) {
      if (l.date && l.date.length >= 4) years.add(l.date.slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [logs]);

  const yearScopedLogs = useMemo(() => {
    if (yearFilter === 'all') return logs;
    return logs.filter((l) => l.date.startsWith(yearFilter));
  }, [logs, yearFilter]);

  const analytics = useMemo(
    () => computeMachineryAnalytics(machines, yearScopedLogs, fields),
    [machines, yearScopedLogs, fields],
  );

  const filteredLogs = useMemo(() => {
    return yearScopedLogs
      .filter((l) => {
        if (selectedMachineFilter !== 'all' && l.machineId !== selectedMachineFilter) {
          return false;
        }
        if (logTypeFilter !== 'all' && l.logType !== logTypeFilter) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
      );
  }, [yearScopedLogs, selectedMachineFilter, logTypeFilter]);

  const openLogModal = (machineId: string | null, type: MachineLogType) => {
    setLogModalDefaultMachineId(machineId);
    setLogModalDefaultType(type);
    setLogModalOpen(true);
  };

  return (
    <div data-testid="machinery-dashboard" className="mx-auto max-w-6xl space-y-5">
      {/* Üst Aksiyon Çubuğu */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
            <Tractor className="h-4 w-4 text-emerald-700" />
            Traktör &amp; Makine Bakım ve Yakıt Defteri
          </h2>
          <p className="text-xs text-stone-500">
            Çalışma saati, yağ-filtre bakım hatırlatıcısı, tamir masrafları ve dekar başına ortalama mazot tüketimi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="machinery-add-machine-btn"
            onClick={() => {
              setEditingMachine(null);
              setMachineModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4 text-amber-300" />
            Makine Ekle
          </button>
          <button
            type="button"
            data-testid="machinery-add-log-btn"
            disabled={machines.length === 0}
            onClick={() => openLogModal(machines[0]?.id ?? null, 'fuel')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100 disabled:opacity-45"
          >
            <Fuel className="h-4 w-4 text-amber-700" />
            Yakıt / Bakım Kaydet
          </button>
        </div>
      </div>

      {/* Bakım Uyarı Bandı */}
      {(analytics.overdueCount > 0 || analytics.dueSoonCount > 0) && (
        <div
          role="alert"
          data-testid="machinery-maintenance-alert"
          className={[
            'flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold',
            analytics.overdueCount > 0
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-amber-200 bg-amber-50 text-amber-950',
          ].join(' ')}
        >
          <AlertTriangle
            className={[
              'mt-0.5 h-4 w-4 shrink-0',
              analytics.overdueCount > 0 ? 'text-red-600' : 'text-amber-600',
            ].join(' ')}
          />
          <span>
            {analytics.overdueCount > 0 && (
              <>
                <strong>{analytics.overdueCount} makinenin</strong> yağ/filtre bakım
                zamanı geçti!{' '}
              </>
            )}
            {analytics.dueSoonCount > 0 && (
              <>
                <strong>{analytics.dueSoonCount} makinenin</strong> periyodik bakımı
                yaklaşıyor.
              </>
            )}
          </span>
        </div>
      )}

      {/* 4 Özet KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-amber-800">
            Toplam Mazot
          </span>
          <p
            data-testid="machinery-kpi-fuel"
            className="mt-1 text-xl font-extrabold text-amber-950"
          >
            {analytics.totalFuelLitres.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">L</span>
          </p>
          {analytics.avgFuelPricePerLitre !== null && (
            <p className="mt-0.5 text-[11px] text-amber-900">
              Ort. {analytics.avgFuelPricePerLitre.toLocaleString('tr-TR')} TL/L
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-emerald-700">
            Dekara Ort. Mazot
          </span>
          <p
            data-testid="machinery-kpi-l-per-da"
            className="mt-1 text-xl font-extrabold text-emerald-950"
          >
            {analytics.avgFuelLitresPerDekar !== null
              ? analytics.avgFuelLitresPerDekar.toLocaleString('tr-TR')
              : '—'}{' '}
            <span className="text-xs font-semibold">L/da</span>
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-800">
            {analytics.totalFarmDekar.toLocaleString('tr-TR')} dekar işlenen alan
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-stone-500">
            Toplam Makine Gideri
          </span>
          <p
            data-testid="machinery-kpi-cost"
            className="mt-1 text-xl font-extrabold text-stone-900"
          >
            {analytics.totalCostTry.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold text-stone-500">TL</span>
          </p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            Bakım/Tamir:{' '}
            {(
              analytics.totalMaintenanceCostTry + analytics.totalRepairCostTry
            ).toLocaleString('tr-TR')}{' '}
            TL
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-stone-500">
            Bakım Durumu
          </span>
          <p className="mt-1 text-xl font-extrabold text-stone-900">
            {machines.length}{' '}
            <span className="text-xs font-semibold text-stone-500">makine</span>
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-stone-600">
            {analytics.overdueCount > 0
              ? `${analytics.overdueCount} gecikmiş`
              : analytics.dueSoonCount > 0
                ? `${analytics.dueSoonCount} yaklaşıyor`
                : 'Tüm bakımlar güncel'}
          </p>
        </div>
      </div>

      {/* Makine Parkı Kartları */}
      {machines.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <Tractor className="mx-auto h-10 w-10 text-emerald-700/60" />
          <h3 className="mt-3 text-sm font-bold text-stone-900">
            Henüz kayıtlı traktör veya makineniz yok
          </h3>
          <p className="mt-1 text-xs text-stone-500">
            Traktör, biçerdöver veya sulama motorunuzu ekleyerek saat sayacını, yağ/filtre bakım aralığını ve mazot tüketimini kolayca takip edin.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingMachine(null);
              setMachineModalOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4 text-amber-300" />
            İlk Makinemi Ekle
          </button>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {analytics.perMachine.map((item) => {
              const { machine, maintenance } = item;
              const typeMeta = MACHINE_TYPE_META[machine.machineType];
              const tractorColor =
                machine.machineType === 'tractor' && machine.color
                  ? machine.color
                  : null;
              const tractorContrast = tractorColor
                ? getContrastTextColor(tractorColor)
                : null;
              const barColor =
                maintenance.status === 'overdue'
                  ? 'bg-red-600'
                  : maintenance.status === 'due_soon'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';

              return (
                <article
                  key={machine.id}
                  data-testid="machine-card"
                  data-tractor-color={tractorColor ?? undefined}
                  className={[
                    'relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 shadow-xs',
                    tractorColor ? '' : 'border-stone-200',
                  ].join(' ')}
                  style={tractorColor ? { borderColor: tractorColor } : undefined}
                >
                  {tractorColor && (
                    <>
                      <div
                        aria-hidden="true"
                        data-testid="machine-color-bar"
                        className="absolute inset-x-0 top-0 h-1.5"
                        style={{ backgroundColor: tractorColor }}
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-[0.07]"
                        style={{ backgroundColor: tractorColor }}
                      />
                    </>
                  )}

                  <div
                    className={[
                      'relative flex flex-1 flex-col',
                      tractorColor ? 'pt-1' : '',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {tractorColor && (
                          <span
                            data-testid="machine-tractor-color-badge"
                            aria-hidden="true"
                            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs"
                            style={{
                              backgroundColor: tractorColor,
                              color: tractorContrast ?? '#ffffff',
                            }}
                          >
                            <Tractor className="h-5 w-5" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={
                                tractorColor
                                  ? 'rounded-md px-2 py-0.5 text-[10px] font-bold shadow-2xs'
                                  : 'rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700'
                              }
                              style={
                                tractorColor
                                  ? {
                                      backgroundColor: tractorColor,
                                      color: tractorContrast ?? '#ffffff',
                                    }
                                  : undefined
                              }
                            >
                              {typeMeta.label}
                            </span>
                            <span
                              data-testid="machine-maintenance-badge"
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${maintenance.badgeClass}`}
                            >
                              {maintenance.label}
                            </span>
                          </div>
                          <h3 className="mt-1.5 truncate text-sm font-extrabold text-stone-900">
                            {machine.name}
                          </h3>
                          {(machine.brandModel || machine.plateOrSerial || machine.year) && (
                            <p className="text-[11px] text-stone-500">
                              {[machine.brandModel, machine.plateOrSerial, machine.year]
                                .filter(Boolean)
                                .join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 rounded-xl bg-stone-50 px-2.5 py-1.5 text-right ring-1 ring-stone-200">
                        <span className="flex items-center justify-end gap-1 text-[10px] font-semibold text-stone-500">
                          <Gauge className="h-3 w-3" />
                          Sayaç
                        </span>
                        <span className="text-sm font-extrabold text-stone-900">
                          {machine.currentMeter.toLocaleString('tr-TR')}{' '}
                          <span className="text-[10px] font-semibold text-stone-500">
                            {maintenance.unitLabel}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Bakım İlerleme Çubuğu */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11px] text-stone-600">
                        <span>
                          Son bakım: {machine.lastMaintenanceMeter.toLocaleString('tr-TR')}{' '}
                          {maintenance.unitLabel}
                        </span>
                        <span>
                          Hedef: {maintenance.nextDueMeter.toLocaleString('tr-TR')}{' '}
                          {maintenance.unitLabel} (periyot {machine.maintenanceInterval})
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.max(4, maintenance.progressPercent)}%` }}
                        />
                      </div>
                    </div>

                    {/* Özet Metrikler */}
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2.5 text-center text-[11px]">
                      <div>
                        <span className="block text-[10px] text-stone-500">Mazot</span>
                        <strong className="text-stone-900">
                          {item.totalFuelLitres.toLocaleString('tr-TR')} L
                        </strong>
                      </div>
                      <div className="border-x border-stone-200">
                        <span className="block text-[10px] text-stone-500">
                          {item.avgFuelPerHour !== null ? 'Ort. Tüketim' : 'Bakım/Tamir'}
                        </span>
                        <strong className="text-stone-900">
                          {item.avgFuelPerHour !== null
                            ? `${item.avgFuelPerHour} L/saat`
                            : `${(item.totalMaintenanceCostTry + item.totalRepairCostTry).toLocaleString('tr-TR')} TL`}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-stone-500">Toplam Gider</span>
                        <strong className="text-stone-900">
                          {item.totalCostTry.toLocaleString('tr-TR')} TL
                        </strong>
                      </div>
                    </div>

                    {/* Kart Aksiyonları */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openLogModal(machine.id, 'fuel')}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-emerald-950 hover:bg-amber-400"
                      >
                        <Fuel className="h-3.5 w-3.5" />+ Yakıt
                      </button>
                      <button
                        type="button"
                        onClick={() => openLogModal(machine.id, 'maintenance')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        <Wrench className="h-3.5 w-3.5 text-amber-300" />+ Bakım
                      </button>
                      <button
                        type="button"
                        onClick={() => openLogModal(machine.id, 'repair')}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Tamir
                      </button>

                      <div className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${machine.name} düzenle`}
                          onClick={() => {
                            setEditingMachine(machine);
                            setMachineModalOpen(true);
                          }}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-500 hover:bg-stone-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${machine.name} sil`}
                          onClick={() => setPendingDeleteMachine(machine)}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Tarla Bazlı Mazot Tüketimi (Tarlaya bağlı yakıt kaydı varsa) */}
          {analytics.perFieldFuel.length > 0 && (
            <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <Fuel className="h-4 w-4 text-amber-600" />
                Tarla Bazlı Dekara Mazot Tüketimi (L/da)
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {analytics.perFieldFuel.map((row) => (
                  <div
                    key={row.fieldId}
                    className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-stone-900">
                        {row.fieldName}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        {row.totalFuelLitres.toLocaleString('tr-TR')} L •{' '}
                        {row.areaDekar.toLocaleString('tr-TR')} da
                      </p>
                    </div>
                    <span className="shrink-0 font-extrabold text-amber-900">
                      {row.litresPerDekar.toLocaleString('tr-TR')} L/da
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Yakıt, Bakım ve Tamir Kayıt Geçmişi */}
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                Yakıt, Bakım ve Tamir Geçmişi ({filteredLogs.length})
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Makine filtresi"
                  value={selectedMachineFilter}
                  onChange={(e) => setSelectedMachineFilter(e.target.value)}
                  className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                >
                  <option value="all">Tüm Makineler</option>
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Kayıt türü filtresi"
                  value={logTypeFilter}
                  onChange={(e) =>
                    setLogTypeFilter(e.target.value as 'all' | MachineLogType)
                  }
                  className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                >
                  <option value="all">Tüm Türler</option>
                  {MACHINE_LOG_TYPE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>

                {availableYears.length > 0 && (
                  <select
                    aria-label="Makine kayıt yılı filtresi"
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                    className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                  >
                    <option value="all">Tüm Yıllar</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="mt-4 text-xs text-stone-500">
                Seçilen filtrede yakıt, bakım veya tamir kaydı bulunmuyor.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-stone-100">
                {filteredLogs.map((log) => {
                  const meta = MACHINE_LOG_TYPE_META[log.logType];
                  const machine = machineById.get(log.machineId);
                  const fieldName = log.fieldId ? fieldById.get(log.fieldId) : null;
                  const unit = machine ? METER_UNIT_LABEL[machine.meterUnit] : 'saat';

                  return (
                    <div
                      key={log.id}
                      data-testid="machine-log-item"
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                          {machine?.machineType === 'tractor' && machine.color && (
                            <span
                              aria-hidden="true"
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15"
                              style={{ backgroundColor: machine.color }}
                            />
                          )}
                          <span className="text-xs font-bold text-stone-900">
                            {machine?.name ?? 'Makine'}
                          </span>
                          <span className="text-[11px] text-stone-500">
                            • {new Date(log.date).toLocaleDateString('tr-TR')}
                          </span>
                          {log.linkedFinancialRecordId && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              <Wallet className="h-2.5 w-2.5" />
                              Finansta
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-stone-700">
                          {log.description}
                        </p>
                        <p className="mt-0.5 text-[11px] text-stone-500">
                          {[
                            log.fuelLitres
                              ? `${log.fuelLitres.toLocaleString('tr-TR')} L`
                              : null,
                            log.meterReading !== undefined
                              ? `Sayaç: ${log.meterReading.toLocaleString('tr-TR')} ${unit}`
                              : null,
                            fieldName ? `Tarla: ${fieldName}` : null,
                            log.serviceOrVendor,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        {log.costTry !== undefined && log.costTry > 0 ? (
                          <span className="text-sm font-extrabold text-red-700">
                            -{log.costTry.toLocaleString('tr-TR')} TL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Kayıtlı
                          </span>
                        )}

                        <button
                          type="button"
                          aria-label="Makine kaydını sil"
                          onClick={() => setPendingDeleteLog(log)}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <MachineFormModal
        open={machineModalOpen}
        editingMachine={editingMachine}
        onClose={() => {
          setMachineModalOpen(false);
          setEditingMachine(null);
        }}
        onSave={onSaveMachine}
      />

      <MachineLogModal
        open={logModalOpen}
        machines={machines}
        fields={fields}
        defaultMachineId={logModalDefaultMachineId}
        defaultLogType={logModalDefaultType}
        onClose={() => setLogModalOpen(false)}
        onSave={onSaveLog}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteMachine)}
        title="Makineyi Sil"
        message={
          pendingDeleteMachine
            ? `"${pendingDeleteMachine.name}" makinesini ve bağlı yakıt/bakım kayıtlarını silmek istediğinizden emin misiniz?`
            : ''
        }
        onCancel={() => setPendingDeleteMachine(null)}
        onConfirm={() => {
          if (pendingDeleteMachine) {
            void onDeleteMachine(pendingDeleteMachine.id);
          }
          setPendingDeleteMachine(null);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteLog)}
        title="Makine Kaydını Sil"
        message={
          pendingDeleteLog
            ? `"${pendingDeleteLog.description}" kaydını silmek istediğinizden emin misiniz?`
            : ''
        }
        onCancel={() => setPendingDeleteLog(null)}
        onConfirm={() => {
          if (pendingDeleteLog) {
            void onDeleteLog(pendingDeleteLog.id);
          }
          setPendingDeleteLog(null);
        }}
      />
    </div>
  );
}
