import { useEffect, useState } from 'react';
import { X, Tractor, CheckCircle2, Check, Palette } from 'lucide-react';
import {
  getContrastTextColor,
  MACHINE_TYPE_META,
  MACHINE_TYPE_OPTIONS,
  METER_UNIT_LABEL,
  supportsYearMeterUnit,
  TRACTOR_COLOR_PRESETS,
} from '../../constants/machinery';
import type { SaveMachineInput } from '../../db/database';
import type { Machine, MachineMeterUnit, MachineType } from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';

interface MachineFormModalProps {
  open: boolean;
  editingMachine?: Machine | null;
  onClose: () => void;
  onSave: (input: SaveMachineInput) => Promise<void>;
}

export function MachineFormModal({
  open,
  editingMachine = null,
  onClose,
  onSave,
}: MachineFormModalProps) {
  const [name, setName] = useState('');
  const [machineType, setMachineType] = useState<MachineType>('tractor');
  const [color, setColor] = useState<string>('');
  const [brandModel, setBrandModel] = useState('');
  const [plateOrSerial, setPlateOrSerial] = useState('');
  const [year, setYear] = useState('');
  const [meterUnit, setMeterUnit] = useState<MachineMeterUnit>('hours');
  const [currentMeter, setCurrentMeter] = useState('0');
  const [maintenanceInterval, setMaintenanceInterval] = useState('250');
  const [lastMaintenanceMeter, setLastMaintenanceMeter] = useState('0');
  const [lastMaintenanceDate, setLastMaintenanceDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingMachine) {
      setName(editingMachine.name);
      setMachineType(editingMachine.machineType);
      setColor(
        editingMachine.machineType === 'tractor'
          ? (editingMachine.color ?? '')
          : '',
      );
      setBrandModel(editingMachine.brandModel ?? '');
      setPlateOrSerial(editingMachine.plateOrSerial ?? '');
      setYear(editingMachine.year ? String(editingMachine.year) : '');
      const initialUnit =
        !supportsYearMeterUnit(editingMachine.machineType) &&
        editingMachine.meterUnit === 'years'
          ? 'hours'
          : editingMachine.meterUnit;
      setMeterUnit(initialUnit);
      setCurrentMeter(String(editingMachine.currentMeter));
      setMaintenanceInterval(String(editingMachine.maintenanceInterval));
      setLastMaintenanceMeter(String(editingMachine.lastMaintenanceMeter));
      setLastMaintenanceDate(editingMachine.lastMaintenanceDate ?? '');
      setNotes(editingMachine.notes ?? '');
    } else {
      setName('');
      setMachineType('tractor');
      setColor('');
      setBrandModel('');
      setPlateOrSerial('');
      setYear('');
      setMeterUnit('hours');
      setCurrentMeter('0');
      setMaintenanceInterval('250');
      setLastMaintenanceMeter('0');
      setLastMaintenanceDate('');
      setNotes('');
    }
  }, [open, editingMachine]);

  if (!open) return null;

  const canUseYearUnit = supportsYearMeterUnit(machineType);
  const unitLabel = METER_UNIT_LABEL[meterUnit];
  const meterStep = meterUnit === 'years' ? 'any' : '1';

  const handleTypeChange = (nextType: MachineType) => {
    setMachineType(nextType);
    const nextSupportsYears = supportsYearMeterUnit(nextType);
    if (!editingMachine) {
      const meta = MACHINE_TYPE_META[nextType];
      setMaintenanceInterval(String(meta.defaultInterval));
      setMeterUnit(meta.defaultUnit);
    } else if (!nextSupportsYears && meterUnit === 'years') {
      setMeterUnit('hours');
      if (Number(maintenanceInterval) <= 10) {
        setMaintenanceInterval(String(MACHINE_TYPE_META[nextType].defaultInterval));
      }
    }
  };

  const handleMeterUnitChange = (nextUnit: MachineMeterUnit) => {
    setMeterUnit(nextUnit);
    if (!editingMachine) {
      const currentInterval = Number(maintenanceInterval);
      if (
        nextUnit === 'years' &&
        (!Number.isFinite(currentInterval) || currentInterval >= 50)
      ) {
        setMaintenanceInterval('1');
      } else if (
        nextUnit !== 'years' &&
        meterUnit === 'years' &&
        (!Number.isFinite(currentInterval) || currentInterval <= 10)
      ) {
        setMaintenanceInterval(String(MACHINE_TYPE_META[machineType].defaultInterval));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Makine / traktör adı zorunludur.');
      return;
    }
    const cur = Number(currentMeter);
    const interval = Number(maintenanceInterval);
    const lastM = Number(lastMaintenanceMeter);
    if (!Number.isFinite(cur) || cur < 0) {
      setError('Geçerli bir güncel sayaç değeri girin.');
      return;
    }
    if (!Number.isFinite(interval) || interval < 1) {
      setError('Bakım periyodu en az 1 olmalıdır.');
      return;
    }

    const effectiveMeterUnit: MachineMeterUnit =
      !canUseYearUnit && meterUnit === 'years' ? 'hours' : meterUnit;

    setSaving(true);
    try {
      await onSave({
        id: editingMachine?.id,
        name: name.trim(),
        machineType,
        color: machineType === 'tractor' && color ? color : undefined,
        brandModel: brandModel.trim() || undefined,
        plateOrSerial: plateOrSerial.trim() || undefined,
        year: year.trim() ? Number(year) : undefined,
        meterUnit: effectiveMeterUnit,
        currentMeter: cur,
        maintenanceInterval: interval,
        lastMaintenanceMeter: Number.isFinite(lastM) && lastM >= 0 ? lastM : 0,
        lastMaintenanceDate: lastMaintenanceDate || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Makine kaydedilemedi.');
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
        data-testid="machine-form-modal"
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-200 bg-emerald-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <Tractor className="h-5 w-5 text-amber-300" />
            <h2 className="text-sm font-bold">
              {editingMachine ? 'Makine Bilgilerini Düzenle' : 'Yeni Traktör / Makine Ekle'}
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
              <span className="font-bold text-stone-700">Traktör / Makine Adı *</span>
              <input
                type="text"
                aria-label="Makine adı"
                required
                maxLength={CLOUD_SCHEMA_LIMITS.MACHINE_NAME_MAX}
                placeholder="Örn: New Holland TD100D veya Tümosan 8095"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Makine Türü</span>
              <select
                aria-label="Makine türü"
                value={machineType}
                onChange={(e) => handleTypeChange(e.target.value as MachineType)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
              >
                {MACHINE_TYPE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Sayaç Birimi</span>
              <select
                aria-label="Sayaç birimi"
                value={meterUnit}
                onChange={(e) =>
                  handleMeterUnitChange(e.target.value as MachineMeterUnit)
                }
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
              >
                <option value="hours">Çalışma Saati (saat)</option>
                <option value="km">Kilometre (km)</option>
                {canUseYearUnit && <option value="years">Yıl (yıl)</option>}
              </select>
            </label>

            {machineType === 'tractor' && (
              <div
                data-testid="tractor-color-picker"
                className="rounded-xl border border-stone-200 bg-stone-50 p-3 sm:col-span-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-bold text-stone-700">
                    <Palette className="h-3.5 w-3.5 text-emerald-700" />
                    Traktör Rengi (İsteğe Bağlı)
                  </span>
                  {color ? (
                    <button
                      type="button"
                      onClick={() => setColor('')}
                      className="rounded-lg border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                    >
                      Varsayılana Dön
                    </button>
                  ) : (
                    <span className="text-[11px] text-stone-500">
                      Seçilmezse varsayılan görünüm
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {TRACTOR_COLOR_PRESETS.map((preset) => {
                    const selected =
                      color.toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.label}
                        aria-label={`Traktör rengi: ${preset.label}`}
                        aria-pressed={selected}
                        onClick={() => setColor(selected ? '' : preset.hex)}
                        className={[
                          'flex h-7 w-7 items-center justify-center rounded-full border-2 transition',
                          selected
                            ? 'scale-110 border-stone-900 shadow-sm ring-2 ring-emerald-500/40'
                            : 'border-white shadow-xs hover:scale-105',
                        ].join(' ')}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 drop-shadow-xs"
                            style={{ color: getContrastTextColor(preset.hex) }}
                          />
                        )}
                      </button>
                    );
                  })}

                  <label
                    title="Özel renk seç"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <input
                      type="color"
                      aria-label="Özel traktör rengi"
                      value={color || '#1d4ed8'}
                      onChange={(e) => setColor(e.target.value)}
                      className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                    />
                    Özel Renk
                  </label>
                </div>

                {color && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5">
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 items-center justify-center rounded-lg shadow-2xs"
                      style={{
                        backgroundColor: color,
                        color: getContrastTextColor(color),
                      }}
                    >
                      <Tractor className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-[11px] font-semibold text-stone-700">
                      Seçilen renk:{' '}
                      <span className="font-mono uppercase">{color}</span>
                    </span>
                  </div>
                )}
              </div>
            )}

            <label className="block">
              <span className="font-bold text-stone-700">Marka / Model</span>
              <input
                type="text"
                aria-label="Marka model"
                maxLength={CLOUD_SCHEMA_LIMITS.MACHINE_MODEL_MAX}
                placeholder="Örn: 4WD Kabinli"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Plaka / Seri No</span>
              <input
                type="text"
                aria-label="Plaka seri no"
                maxLength={CLOUD_SCHEMA_LIMITS.PLATE_MAX}
                placeholder="Örn: 22 AB 123"
                value={plateOrSerial}
                onChange={(e) => setPlateOrSerial(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">
                Güncel Sayaç ({unitLabel})
              </span>
              <input
                type="number"
                aria-label="Güncel sayaç"
                min={0}
                step={meterStep}
                value={currentMeter}
                onChange={(e) => setCurrentMeter(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">
                Bakım Periyodu ({unitLabel})
              </span>
              <input
                type="number"
                aria-label="Bakım periyodu"
                min={1}
                step={meterStep}
                value={maintenanceInterval}
                onChange={(e) => setMaintenanceInterval(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">
                Son Bakım Sayacı ({unitLabel})
              </span>
              <input
                type="number"
                aria-label="Son bakım sayacı"
                min={0}
                step={meterStep}
                value={lastMaintenanceMeter}
                onChange={(e) => setLastMaintenanceMeter(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900"
              />
            </label>

            <label className="block">
              <span className="font-bold text-stone-700">Model Yılı</span>
              <input
                type="number"
                aria-label="Model yılı"
                min={1950}
                max={2100}
                placeholder="Örn: 2021"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="font-bold text-stone-700">Not (İsteğe Bağlı)</span>
              <input
                type="text"
                aria-label="Makine notu"
                maxLength={500}
                placeholder="Örn: 15W-40 motor yağı, hidrolik filtre kodu..."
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
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
