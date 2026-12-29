import { useEffect, useMemo, useState } from 'react';
import { X, Fuel, Wrench, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  MACHINE_LOG_TYPE_OPTIONS,
  METER_UNIT_LABEL,
} from '../../constants/machinery';
import type { SaveMachineLogInput } from '../../db/database';
import type { Field, Machine, MachineLogType } from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';

interface MachineLogModalProps {
  open: boolean;
  machines: Machine[];
  fields: Field[];
  defaultMachineId?: string | null;
  defaultLogType?: MachineLogType;
  onClose: () => void;
  onSave: (input: SaveMachineLogInput) => Promise<void>;
}

export function MachineLogModal({
  open,
  machines,
  fields,
  defaultMachineId = null,
  defaultLogType = 'fuel',
  onClose,
  onSave,
}: MachineLogModalProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const [machineId, setMachineId] = useState<string>('');
  const [logType, setLogType] = useState<MachineLogType>('fuel');
  const [date, setDate] = useState<string>('');
  const [meterReading, setMeterReading] = useState<string>('');
  const [fuelLitres, setFuelLitres] = useState<string>('');
  const [fuelPrice, setFuelPrice] = useState<string>('');
  const [costTry, setCostTry] = useState<string>('');
  const [fieldId, setFieldId] = useState<string>('');
  const [serviceOrVendor, setServiceOrVendor] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [recordInFinance, setRecordInFinance] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    const targetId =
      defaultMachineId && machines.some((m) => m.id === defaultMachineId)
        ? defaultMachineId
        : (machines[0]?.id ?? '');
    const targetMachine = machines.find((m) => m.id === targetId);

    setMachineId(targetId);
    setLogType(defaultLogType);
    setDate(new Date().toISOString().slice(0, 10));
    setMeterReading(targetMachine ? String(targetMachine.currentMeter) : '');
    setFuelLitres('');
    setFuelPrice('');
    setCostTry('');
    setFieldId('');
    setServiceOrVendor('');
    setDescription('');
    setRecordInFinance(true);
  }, [open, machines, defaultMachineId, defaultLogType]);

  if (!open) return null;

  const selectedMachine = machines.find((m) => m.id === machineId);
  const unitLabel = selectedMachine
    ? METER_UNIT_LABEL[selectedMachine.meterUnit]
    : 'saat';

  const handleFuelCalc = (nextLitres: string, nextPrice: string) => {
    setFuelLitres(nextLitres);
    setFuelPrice(nextPrice);
    const l = Number(nextLitres);
    const p = Number(nextPrice);
    if (Number.isFinite(l) && l > 0 && Number.isFinite(p) && p > 0) {
      setCostTry(String(Math.round(l * p * 100) / 100));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!machineId) {
      setError('Lütfen bir makine seçin.');
      return;
    }

    const litresNum = fuelLitres.trim() ? Number(fuelLitres) : undefined;
    const priceNum = fuelPrice.trim() ? Number(fuelPrice) : undefined;
    const costNum = costTry.trim() ? Number(costTry) : undefined;
    const meterNum = meterReading.trim() ? Number(meterReading) : undefined;

    if (logType === 'fuel' && (!litresNum || litresNum <= 0)) {
      setError('Yakıt kaydı için litre miktarı 0’dan büyük olmalıdır.');
      return;
    }

    const finalDesc =
      description.trim() ||
      (logType === 'fuel'
        ? `${litresNum ?? ''} L mazot ikmali`.trim()
        : logType === 'maintenance'
          ? 'Motor yağı ve filtre bakımı'
          : 'Arıza / tamir işlemi');

    setSaving(true);
    try {
      await onSave({
        machineId,
        logType,
        date: date || new Date().toISOString().slice(0, 10),
        meterReading:
          meterNum !== undefined && Number.isFinite(meterNum) && meterNum >= 0
            ? meterNum
            : undefined,
        fuelLitres:
          logType === 'fuel' && litresNum && Number.isFinite(litresNum)
            ? litresNum
            : undefined,
        fuelPricePerLitre:
          logType === 'fuel' && priceNum && Number.isFinite(priceNum)
            ? priceNum
            : undefined,
        costTry:
          costNum !== undefined && Number.isFinite(costNum) && costNum > 0
            ? costNum
            : undefined,
        fieldId: fieldId || undefined,
        serviceOrVendor: serviceOrVendor.trim() || undefined,
        description: finalDesc,
        recordInFinance: Boolean(recordInFinance && costNum && costNum > 0),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kayıt eklenemedi.');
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
        data-testid="machine-log-modal"
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-200 bg-emerald-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            {logType === 'fuel' ? (
              <Fuel className="h-5 w-5 text-amber-300" />
            ) : logType === 'maintenance' ? (
              <Wrench className="h-5 w-5 text-amber-300" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-300" />
            )}
            <h2 className="text-sm font-bold">Yakıt / Bakım / Tamir Kaydı Ekle</h2>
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
          {/* Kayıt Türü Sekmeleri */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-stone-200 bg-stone-100 p-1">
            {MACHINE_LOG_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={logType === opt.id}
                onClick={() => setLogType(opt.id)}
                className={[
                  'rounded-lg px-2.5 py-2 text-xs font-bold transition',
                  logType === opt.id
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900',
                ].join(' ')}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="font-bold text-stone-700">Traktör / Makine</span>
              <select
                aria-label="Kayıt makinesi"
                value={machineId}
                onChange={(e) => {
                  setMachineId(e.target.value);
                  const m = machines.find((x) => x.id === e.target.value);
                  if (m) setMeterReading(String(m.currentMeter));
                }}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.currentMeter.toLocaleString('tr-TR')}{' '}
                    {METER_UNIT_LABEL[m.meterUnit]})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Tarih</span>
              <input
                type="date"
                aria-label="Kayıt tarihi"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">
                Sayaç ({unitLabel})
              </span>
              <input
                type="number"
                aria-label="Kayıt sayacı"
                min={0}
                step={selectedMachine?.meterUnit === 'years' ? 'any' : '1'}
                value={meterReading}
                onChange={(e) => setMeterReading(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-900"
              />
            </label>

            {logType === 'fuel' && (
              <>
                <label className="block">
                  <span className="font-bold text-stone-700">Mazot Miktarı (Litre) *</span>
                  <input
                    type="number"
                    aria-label="Mazot litre"
                    min={0}
                    step="any"
                    placeholder="Örn: 120"
                    value={fuelLitres}
                    onChange={(e) => handleFuelCalc(e.target.value, fuelPrice)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-900"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-stone-700">Litre Fiyatı (TL/L)</span>
                  <input
                    type="number"
                    aria-label="Mazot litre fiyatı TL"
                    min={0}
                    step="any"
                    placeholder="Örn: 46"
                    value={fuelPrice}
                    onChange={(e) => handleFuelCalc(fuelLitres, e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
                  />
                </label>
              </>
            )}

            <label className="block">
              <span className="font-bold text-stone-700">Toplam Tutar (TL)</span>
              <input
                type="number"
                aria-label="Toplam tutar TL"
                min={0}
                step="any"
                placeholder="Örn: 5520"
                value={costTry}
                onChange={(e) => setCostTry(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-extrabold text-emerald-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">
                İlgili Tarla (İsteğe Bağlı)
              </span>
              <select
                aria-label="İlgili tarla"
                value={fieldId}
                onChange={(e) => setFieldId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
              >
                <option value="">Genel İşletme</option>
                {actionableFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.customName} ({f.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                  </option>
                ))}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="font-bold text-stone-700">
                İstasyon / Servis / Usta (İsteğe Bağlı)
              </span>
              <input
                type="text"
                aria-label="Servis veya istasyon"
                maxLength={CLOUD_SCHEMA_LIMITS.COUNTERPARTY_MAX}
                placeholder={
                  logType === 'fuel'
                    ? 'Örn: OPET / Petrol Ofisi'
                    : 'Örn: Yetkili Servis / Ahmet Usta'
                }
                value={serviceOrVendor}
                onChange={(e) => setServiceOrVendor(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="font-bold text-stone-700">Açıklama / Yapılan İşlem</span>
              <input
                type="text"
                aria-label="Kayıt açıklaması"
                maxLength={CLOUD_SCHEMA_LIMITS.MACHINE_LOG_DESC_MAX}
                placeholder={
                  logType === 'fuel'
                    ? 'Örn: Pulluk sürümü mazot dolumu'
                    : logType === 'maintenance'
                      ? 'Örn: 15W-40 motor yağı + yağ/yakıt/hava filtresi değişti'
                      : 'Örn: Hidrolik hortum ve kayış değişimi'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>
          </div>

          {logType === 'maintenance' && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
              Bu bakım kaydedildiğinde makinenin <strong>son bakım sayacı</strong> otomatik
              olarak güncellenir ve bakım sayacı sıfırlanır.
            </p>
          )}

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
            <input
              type="checkbox"
              checked={recordInFinance}
              onChange={(e) => setRecordInFinance(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
            <span className="text-[11px] font-semibold text-stone-700">
              Tutarı <strong>Gelir &amp; Gider</strong> defterine otomatik gider olarak da işle
            </span>
          </label>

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
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
