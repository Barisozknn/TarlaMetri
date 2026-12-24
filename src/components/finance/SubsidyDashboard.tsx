import { useMemo, useState } from 'react';
import {
  Landmark,
  Plus,
  Layers,
  ArrowRightCircle,
  CheckCircle2,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  SUBSIDY_STATUS_META,
  SUBSIDY_STATUS_OPTIONS,
  SUBSIDY_TYPE_META,
} from '../../constants/subsidies';
import type {
  BulkSubsidyInput,
  SaveSubsidyRecordInput,
} from '../../db/database';
import type {
  CropSeason,
  Field,
  SubsidyRecord,
  SubsidyStatus,
} from '../../types';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import { SubsidyFormModal } from './SubsidyFormModal';

interface SubsidyDashboardProps {
  fields: Field[];
  seasons: CropSeason[];
  subsidies: SubsidyRecord[];
  onSaveSubsidy: (input: SaveSubsidyRecordInput) => Promise<void>;
  onCreateBulkSubsidies: (input: BulkSubsidyInput) => Promise<void>;
  onUpdateStatus: (id: string, status: SubsidyStatus) => Promise<void>;
  onTransferToFinance: (subsidyId: string) => Promise<void>;
  onDeleteSubsidy: (id: string) => Promise<void>;
}

export function SubsidyDashboard({
  fields,
  seasons,
  subsidies,
  onSaveSubsidy,
  onCreateBulkSubsidies,
  onUpdateStatus,
  onTransferToFinance,
  onDeleteSubsidy,
}: SubsidyDashboardProps) {
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SubsidyStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'single' | 'bulk'>('single');
  const [editingRecord, setEditingRecord] = useState<SubsidyRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SubsidyRecord | null>(null);
  const [transferBusyId, setTransferBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const fieldMap = useMemo(
    () => new Map(fields.map((f) => [f.id, f.customName])),
    [fields],
  );
  const actionableFieldsCount = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor').length,
    [fields],
  );

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const s of subsidies) set.add(s.subsidyYear);
    return Array.from(set).sort((a, b) => b - a);
  }, [subsidies]);

  const filtered = useMemo(() => {
    return subsidies
      .filter((s) => {
        if (yearFilter !== 'all' && String(s.subsidyYear) !== yearFilter) {
          return false;
        }
        if (statusFilter !== 'all' && s.status !== statusFilter) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.subsidyYear - a.subsidyYear ||
          b.updatedAt.localeCompare(a.updatedAt),
      );
  }, [subsidies, yearFilter, statusFilter]);

  const kpis = useMemo(() => {
    let expected = 0;
    let paid = 0;
    let pending = 0;
    let transferredCount = 0;
    for (const s of filtered) {
      expected += s.expectedAmountTry;
      if (s.status === 'paid') {
        paid += s.receivedAmountTry ?? s.expectedAmountTry;
      } else {
        pending += s.expectedAmountTry;
      }
      if (s.linkedFinancialRecordId) transferredCount += 1;
    }
    return {
      expected: Math.round(expected * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      transferredCount,
    };
  }, [filtered]);

  const handleTransferClick = async (sub: SubsidyRecord) => {
    if (transferBusyId) return;
    setTransferBusyId(sub.id);
    setToastMsg(null);
    try {
      await onTransferToFinance(sub.id);
      setToastMsg(
        `"${SUBSIDY_TYPE_META[sub.subsidyType].shortLabel}" desteği Gelir & Gider defterine aktarıldı.`,
      );
    } finally {
      setTransferBusyId(null);
    }
  };

  return (
    <div data-testid="subsidy-dashboard" className="space-y-5">
      {/* Üst Başlık ve Eylem Butonları */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
            <Landmark className="h-4 w-4 text-emerald-700" />
            Tarım Destekleri (ÇKS) Takibi
          </h2>
          <p className="text-xs text-stone-500">
            Temel destek (mazot-gübre), planlı üretim, fark ödemesi ve sertifikalı tohum desteklerini takip edin, tek tıkla gelirlere aktarın
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="subsidy-add-btn"
            onClick={() => {
              setEditingRecord(null);
              setModalMode('single');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4 text-amber-300" />
            Destek Ekle
          </button>
          <button
            type="button"
            data-testid="subsidy-bulk-btn"
            disabled={actionableFieldsCount === 0}
            onClick={() => {
              setEditingRecord(null);
              setModalMode('bulk');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-45"
          >
            <Layers className="h-4 w-4 text-emerald-700" />
            Toplu ÇKS Oluştur
          </button>
        </div>
      </div>

      {toastMsg && (
        <div
          role="status"
          data-testid="subsidy-transfer-toast"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-950"
        >
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            {toastMsg}
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-[11px] font-bold text-emerald-800 hover:underline"
          >
            Kapat
          </button>
        </div>
      )}

      {/* 4 Özet KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-stone-500">
            Toplam Beklenen
          </span>
          <p
            data-testid="subsidy-kpi-expected"
            className="mt-1 text-xl font-extrabold text-stone-900"
          >
            {kpis.expected.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold text-stone-500">TL</span>
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-emerald-700">
            Hesaba Yatan (Ödenen)
          </span>
          <p
            data-testid="subsidy-kpi-paid"
            className="mt-1 text-xl font-extrabold text-emerald-900"
          >
            {kpis.paid.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">TL</span>
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-amber-800">
            Bekleyen / Askıda
          </span>
          <p
            data-testid="subsidy-kpi-pending"
            className="mt-1 text-xl font-extrabold text-amber-950"
          >
            {kpis.pending.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold">TL</span>
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-sky-800">
            Gelirlere Aktarılan
          </span>
          <p className="mt-1 text-xl font-extrabold text-sky-950">
            {kpis.transferredCount}{' '}
            <span className="text-xs font-semibold text-stone-500">
              / {filtered.length} kayıt
            </span>
          </p>
        </div>
      </div>

      {/* Filtre Şeridi */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tümü (${subsidies.length})` },
              ...SUBSIDY_STATUS_OPTIONS.map((s) => ({ id: s.id, label: s.label })),
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={[
                'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                statusFilter === pill.id
                  ? 'bg-emerald-800 text-white shadow-2xs'
                  : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
              ].join(' ')}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {availableYears.length > 0 && (
          <select
            aria-label="Destek yılı filtresi"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-8 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700"
          >
            <option value="all">Tüm Yıllar</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y} Yılı
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Kayıt Listesi */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <Landmark className="mx-auto h-10 w-10 text-emerald-700/60" />
          <h3 className="mt-3 text-sm font-bold text-stone-900">
            {subsidies.length === 0
              ? 'Henüz tarım desteği (ÇKS) kaydınız yok'
              : 'Seçili filtrede destek kaydı bulunamadı'}
          </h3>
          <p className="mt-1 text-xs text-stone-500">
            Tek tek destek ekleyebilir ya da tüm ekili tarlalarınız için tek tıkla Toplu ÇKS Desteği oluşturabilirsiniz.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((sub) => {
            const typeMeta = SUBSIDY_TYPE_META[sub.subsidyType];
            const statusMeta = SUBSIDY_STATUS_META[sub.status];
            const fieldLabel = sub.fieldId
              ? (fieldMap.get(sub.fieldId) ?? 'Silinmiş Tarla')
              : 'Genel İşletme';
            const displayAmount =
              sub.status === 'paid'
                ? (sub.receivedAmountTry ?? sub.expectedAmountTry)
                : sub.expectedAmountTry;
            const isTransferred = Boolean(sub.linkedFinancialRecordId);

            return (
              <article
                key={sub.id}
                data-testid="subsidy-list-item"
                className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                      {sub.subsidyYear} • {typeMeta.shortLabel}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                    {isTransferred && (
                      <span
                        data-testid="subsidy-transferred-badge"
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-950"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Gelirlere Aktarıldı
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-sm font-bold text-stone-900">
                    {fieldLabel}
                    {sub.cropName && (
                      <span className="ml-1.5 font-normal text-stone-500">
                        • {sub.cropName}
                      </span>
                    )}
                  </p>

                  <p className="mt-0.5 text-[11px] text-stone-500">
                    {[
                      sub.seasonLabel,
                      sub.areaDekar ? `${sub.areaDekar.toLocaleString('tr-TR')} da` : null,
                      sub.unitRateTryPerDekar
                        ? `${sub.unitRateTryPerDekar.toLocaleString('tr-TR')} TL/da`
                        : null,
                      sub.paymentDate
                        ? `Ödeme: ${new Date(sub.paymentDate).toLocaleDateString('tr-TR')}`
                        : sub.applicationDate
                          ? `Başvuru: ${new Date(sub.applicationDate).toLocaleDateString('tr-TR')}`
                          : null,
                      sub.notes,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span className="mr-1 text-base font-extrabold text-emerald-900">
                    {displayAmount.toLocaleString('tr-TR')} TL
                  </span>

                  <select
                    aria-label={`${fieldLabel} destek durumu`}
                    value={sub.status}
                    onChange={(e) =>
                      void onUpdateStatus(sub.id, e.target.value as SubsidyStatus)
                    }
                    className="h-8 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-semibold text-stone-700"
                  >
                    {SUBSIDY_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-testid="subsidy-transfer-btn"
                    disabled={transferBusyId === sub.id}
                    onClick={() => void handleTransferClick(sub)}
                    className={[
                      'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50',
                      isTransferred
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800',
                    ].join(' ')}
                  >
                    <ArrowRightCircle className="h-3.5 w-3.5" />
                    {isTransferred ? 'Geliri Güncelle' : 'Gelirlere Aktar'}
                  </button>

                  <button
                    type="button"
                    aria-label="Desteği düzenle"
                    onClick={() => {
                      setEditingRecord(sub);
                      setModalMode('single');
                      setModalOpen(true);
                    }}
                    className="rounded-lg border border-stone-200 p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    aria-label="Desteği sil"
                    onClick={() => setPendingDelete(sub)}
                    className="rounded-lg border border-stone-200 p-1.5 text-stone-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <SubsidyFormModal
        open={modalOpen}
        mode={modalMode}
        editingRecord={editingRecord}
        fields={fields}
        seasons={seasons}
        onClose={() => {
          setModalOpen(false);
          setEditingRecord(null);
        }}
        onSaveSingle={onSaveSubsidy}
        onSaveBulk={onCreateBulkSubsidies}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        title="Tarım Desteği Kaydını Sil"
        message={
          pendingDelete
            ? `${pendingDelete.subsidyYear} ${SUBSIDY_TYPE_META[pendingDelete.subsidyType].shortLabel} (${pendingDelete.expectedAmountTry.toLocaleString('tr-TR')} TL) destek kaydını silmek istediğinizden emin misiniz?`
            : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            void onDeleteSubsidy(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
