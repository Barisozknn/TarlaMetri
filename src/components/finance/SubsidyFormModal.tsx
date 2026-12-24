import { useEffect, useMemo, useState } from 'react';
import { X, Landmark, Layers, CheckCircle2 } from 'lucide-react';
import { getDefaultSeasonLabel } from '../../constants/crops';
import {
  SUBSIDY_STATUS_OPTIONS,
  SUBSIDY_TYPE_OPTIONS,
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
  SubsidyType,
} from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';

interface SubsidyFormModalProps {
  open: boolean;
  mode: 'single' | 'bulk';
  editingRecord?: SubsidyRecord | null;
  fields: Field[];
  seasons: CropSeason[];
  onClose: () => void;
  onSaveSingle: (input: SaveSubsidyRecordInput) => Promise<void>;
  onSaveBulk: (input: BulkSubsidyInput) => Promise<void>;
}

export function SubsidyFormModal({
  open,
  mode,
  editingRecord = null,
  fields,
  seasons,
  onClose,
  onSaveSingle,
  onSaveBulk,
}: SubsidyFormModalProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const currentYear = new Date().getFullYear();

  const [fieldId, setFieldId] = useState<string>('');
  const [selectedBulkFieldIds, setSelectedBulkFieldIds] = useState<string[]>([]);
  const [subsidyType, setSubsidyType] = useState<SubsidyType>('temel_mazot_gubre');
  const [subsidyYear, setSubsidyYear] = useState<string>(String(currentYear));
  const [seasonLabel, setSeasonLabel] = useState<string>(getDefaultSeasonLabel());
  const [cropName, setCropName] = useState<string>('');
  const [areaDekar, setAreaDekar] = useState<string>('');
  const [unitRate, setUnitRate] = useState<string>('');
  const [expectedAmount, setExpectedAmount] = useState<string>('');
  const [receivedAmount, setReceivedAmount] = useState<string>('');
  const [status, setStatus] = useState<SubsidyStatus>('planned');
  const [applicationDate, setApplicationDate] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (mode === 'bulk') {
      setSelectedBulkFieldIds(actionableFields.map((f) => f.id));
      setSubsidyType('temel_mazot_gubre');
      setSubsidyYear(String(currentYear));
      setSeasonLabel(getDefaultSeasonLabel());
      setUnitRate('244');
      setStatus('applied');
      setApplicationDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      return;
    }

    if (editingRecord) {
      setFieldId(editingRecord.fieldId ?? '');
      setSubsidyType(editingRecord.subsidyType);
      setSubsidyYear(String(editingRecord.subsidyYear));
      setSeasonLabel(editingRecord.seasonLabel);
      setCropName(editingRecord.cropName ?? '');
      setAreaDekar(
        editingRecord.areaDekar !== undefined ? String(editingRecord.areaDekar) : '',
      );
      setUnitRate(
        editingRecord.unitRateTryPerDekar !== undefined
          ? String(editingRecord.unitRateTryPerDekar)
          : '',
      );
      setExpectedAmount(String(editingRecord.expectedAmountTry));
      setReceivedAmount(
        editingRecord.receivedAmountTry !== undefined
          ? String(editingRecord.receivedAmountTry)
          : '',
      );
      setStatus(editingRecord.status);
      setApplicationDate(editingRecord.applicationDate ?? '');
      setPaymentDate(editingRecord.paymentDate ?? '');
      setNotes(editingRecord.notes ?? '');
    } else {
      const firstField = actionableFields[0];
      setFieldId(firstField?.id ?? '');
      setSubsidyType('temel_mazot_gubre');
      setSubsidyYear(String(currentYear));
      setSeasonLabel(getDefaultSeasonLabel());
      setCropName(firstField?.currentCrop ?? '');
      setAreaDekar(firstField ? String(firstField.calculatedAreaDekar) : '');
      setUnitRate('');
      setExpectedAmount('');
      setReceivedAmount('');
      setStatus('planned');
      setApplicationDate('');
      setPaymentDate('');
      setNotes('');
    }
  }, [open, mode, editingRecord, actionableFields, currentYear]);

  if (!open) return null;

  const handleFieldChange = (newFieldId: string) => {
    setFieldId(newFieldId);
    const match = actionableFields.find((f) => f.id === newFieldId);
    if (match) {
      setAreaDekar(String(match.calculatedAreaDekar));
      setCropName(match.currentCrop ?? '');
      const r = Number(unitRate);
      if (Number.isFinite(r) && r > 0) {
        setExpectedAmount(
          String(Math.round(match.calculatedAreaDekar * r * 100) / 100),
        );
      }
    }
  };

  const handleRateOrAreaChange = (nextArea: string, nextRate: string) => {
    setAreaDekar(nextArea);
    setUnitRate(nextRate);
    const a = Number(nextArea);
    const r = Number(nextRate);
    if (Number.isFinite(a) && a > 0 && Number.isFinite(r) && r > 0) {
      setExpectedAmount(String(Math.round(a * r * 100) / 100));
    }
  };

  const bulkSelectedFields = actionableFields.filter((f) =>
    selectedBulkFieldIds.includes(f.id),
  );
  const bulkTotalDekar = bulkSelectedFields.reduce(
    (s, f) => s + (Number.isFinite(f.calculatedAreaDekar) ? f.calculatedAreaDekar : 0),
    0,
  );
  const bulkRateNum = Number(unitRate);
  const bulkEstimatedTotal =
    Number.isFinite(bulkRateNum) && bulkRateNum > 0
      ? Math.round(bulkTotalDekar * bulkRateNum * 100) / 100
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const yearNum = Number(subsidyYear);
    if (!Number.isFinite(yearNum) || yearNum < 2000 || yearNum > 2100) {
      setError('Geçerli bir destek yılı girin (ör. 2026).');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'bulk') {
        if (bulkSelectedFields.length === 0) {
          setError('En az bir tarla seçmelisiniz.');
          setSaving(false);
          return;
        }
        if (!Number.isFinite(bulkRateNum) || bulkRateNum <= 0) {
          setError('Dekar başı birim destek tutarı 0’dan büyük olmalıdır.');
          setSaving(false);
          return;
        }
        await onSaveBulk({
          fields: bulkSelectedFields,
          seasons,
          seasonLabel: seasonLabel.trim() || getDefaultSeasonLabel(),
          subsidyYear: yearNum,
          subsidyType,
          unitRateTryPerDekar: bulkRateNum,
          status,
          applicationDate: applicationDate || undefined,
          notes: notes.trim() || undefined,
        });
      } else {
        const expNum = Number(expectedAmount);
        if (!Number.isFinite(expNum) || expNum <= 0) {
          setError('Beklenen destek tutarı 0’dan büyük olmalıdır.');
          setSaving(false);
          return;
        }
        const recNum = receivedAmount.trim() ? Number(receivedAmount) : undefined;
        await onSaveSingle({
          id: editingRecord?.id,
          fieldId: fieldId || undefined,
          seasonLabel: seasonLabel.trim() || getDefaultSeasonLabel(),
          subsidyYear: yearNum,
          subsidyType,
          cropName: cropName.trim() || undefined,
          areaDekar: areaDekar.trim() ? Number(areaDekar) : undefined,
          unitRateTryPerDekar: unitRate.trim() ? Number(unitRate) : undefined,
          expectedAmountTry: expNum,
          receivedAmountTry:
            recNum !== undefined && Number.isFinite(recNum) && recNum >= 0
              ? recNum
              : undefined,
          status,
          applicationDate: applicationDate || undefined,
          paymentDate: paymentDate || undefined,
          notes: notes.trim() || undefined,
        });
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Destek kaydı kaydedilemedi.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="subsidy-form-modal"
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-200 bg-emerald-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            {mode === 'bulk' ? (
              <Layers className="h-5 w-5 text-amber-300" />
            ) : (
              <Landmark className="h-5 w-5 text-amber-300" />
            )}
            <h2 className="text-sm font-bold">
              {mode === 'bulk'
                ? 'Toplu ÇKS Desteği Oluştur'
                : editingRecord
                  ? 'Tarım Desteği Kaydını Düzenle'
                  : 'Yeni Tarım Desteği (ÇKS) Kaydı'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1 text-emerald-100 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="font-bold text-stone-700">Destek Türü</span>
              <select
                aria-label="Destek türü"
                value={subsidyType}
                onChange={(e) => setSubsidyType(e.target.value as SubsidyType)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
              >
                {SUBSIDY_TYPE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Destek Yılı</span>
              <input
                type="number"
                aria-label="Destek yılı"
                min={2000}
                max={2100}
                value={subsidyYear}
                onChange={(e) => setSubsidyYear(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Sezon Etiketi</span>
              <input
                type="text"
                aria-label="Sezon etiketi"
                maxLength={CLOUD_SCHEMA_LIMITS.SEASON_LABEL_MAX}
                value={seasonLabel}
                onChange={(e) => setSeasonLabel(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
              />
            </label>
          </div>

          {mode === 'bulk' ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-bold text-stone-700">
                    Birim Destek Tutarı (TL / Dekar)
                  </span>
                  <input
                    type="number"
                    aria-label="Birim destek TL/dekar"
                    min={0}
                    step="any"
                    value={unitRate}
                    onChange={(e) => setUnitRate(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Durum</span>
                  <select
                    aria-label="Destek durumu"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SubsidyStatus)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                  >
                    {SUBSIDY_STATUS_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-700">
                    Tarlalar ({bulkSelectedFields.length}/{actionableFields.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBulkFieldIds(
                        bulkSelectedFields.length === actionableFields.length
                          ? []
                          : actionableFields.map((f) => f.id),
                      )
                    }
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    {bulkSelectedFields.length === actionableFields.length
                      ? 'Tümünü Kaldır'
                      : 'Tümünü Seç'}
                  </button>
                </div>
                <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2">
                  {actionableFields.map((f) => {
                    const checked = selectedBulkFieldIds.includes(f.id);
                    return (
                      <label
                        key={f.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-white"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedBulkFieldIds((prev) =>
                                e.target.checked
                                  ? [...prev, f.id]
                                  : prev.filter((id) => id !== f.id),
                              )
                            }
                            className="h-3.5 w-3.5 accent-emerald-700"
                          />
                          <span className="font-semibold text-stone-800">
                            {f.customName}
                          </span>
                          {f.currentCrop && (
                            <span className="text-[10px] text-stone-500">
                              ({f.currentCrop})
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] font-bold text-stone-600">
                          {f.calculatedAreaDekar.toLocaleString('tr-TR')} da
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div
                data-testid="bulk-subsidy-preview"
                className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-950"
              >
                <span className="font-semibold">
                  {bulkSelectedFields.length} tarla •{' '}
                  {Math.round(bulkTotalDekar * 100) / 100} da
                </span>
                <span className="text-sm font-extrabold">
                  {bulkEstimatedTotal.toLocaleString('tr-TR')} TL
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-bold text-stone-700">Tarla / Kapsam</span>
                  <select
                    aria-label="Destek tarlası"
                    value={fieldId}
                    onChange={(e) => handleFieldChange(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                  >
                    <option value="">Genel İşletme (Tüm ÇKS)</option>
                    {actionableFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.customName} ({f.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Ürün (İsteğe Bağlı)</span>
                  <input
                    type="text"
                    aria-label="Destek ürünü"
                    maxLength={CLOUD_SCHEMA_LIMITS.CROP_NAME_MAX}
                    placeholder="Örn: Buğday"
                    value={cropName}
                    onChange={(e) => setCropName(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Alan (Dekar)</span>
                  <input
                    type="number"
                    aria-label="Destek alanı dekar"
                    min={0}
                    step="0.01"
                    value={areaDekar}
                    onChange={(e) => handleRateOrAreaChange(e.target.value, unitRate)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Birim Destek (TL/da)</span>
                  <input
                    type="number"
                    aria-label="Birim destek TL/da"
                    min={0}
                    step="any"
                    placeholder="Örn: 244"
                    value={unitRate}
                    onChange={(e) => handleRateOrAreaChange(areaDekar, e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">
                    Beklenen Tutar (TL) *
                  </span>
                  <input
                    type="number"
                    aria-label="Beklenen destek tutarı TL"
                    min={0}
                    step="0.01"
                    required
                    value={expectedAmount}
                    onChange={(e) => setExpectedAmount(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-extrabold text-emerald-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Durum</span>
                  <select
                    aria-label="Destek durumu"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SubsidyStatus)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                  >
                    {SUBSIDY_STATUS_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                {status === 'paid' && (
                  <>
                    <label className="block">
                      <span className="font-bold text-stone-700">
                        Hesaba Yatan (TL)
                      </span>
                      <input
                        type="number"
                        aria-label="Hesaba yatan tutar TL"
                        min={0}
                        step="0.01"
                        placeholder={expectedAmount}
                        value={receivedAmount}
                        onChange={(e) => setReceivedAmount(e.target.value)}
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-emerald-800"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold text-stone-700">Ödeme Tarihi</span>
                      <input
                        type="date"
                        aria-label="Ödeme tarihi"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
                      />
                    </label>
                  </>
                )}
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-bold text-stone-700">
                Başvuru Tarihi (İsteğe Bağlı)
              </span>
              <input
                type="date"
                aria-label="Başvuru tarihi"
                value={applicationDate}
                onChange={(e) => setApplicationDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Not (İsteğe Bağlı)</span>
              <input
                type="text"
                aria-label="Destek notu"
                maxLength={500}
                placeholder="Örn: e-Devlet ÇKS başvurusu yapıldı"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-300" />
              {saving
                ? 'Kaydediliyor...'
                : mode === 'bulk'
                  ? `${bulkSelectedFields.length} Tarlaya Oluştur`
                  : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
