import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  X,
  TrendingDown,
  TrendingUp,
  Check,
  Calculator,
  Calendar,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
} from '../../constants/finance';
import type { SaveFinancialRecordInput } from '../../db/database';
import type { CropSeason, Field, FinancialRecordType } from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import { distributeSharedFinancialAmount } from '../../utils/profitCalculator';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldMultiSelect,
} from '../common/SearchableFieldPicker';

interface FinanceFormModalProps {
  open: boolean;
  fields: Field[];
  seasons?: CropSeason[];
  defaultType?: FinancialRecordType;
  defaultFieldId?: string | null;
  onClose: () => void;
  onSave: (input: SaveFinancialRecordInput) => Promise<void> | void;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function FinanceFormModal({
  open,
  fields,
  seasons = [],
  defaultType = 'expense',
  defaultFieldId = null,
  onClose,
  onSave,
}: FinanceFormModalProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const [recordType, setRecordType] = useState<FinancialRecordType>(defaultType);
  const [category, setCategory] = useState(
    defaultType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
  );
  const [selectedFieldIds, setSelectedFieldIds] = useState<string[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [date, setDate] = useState(getTodayIso());
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [unitPrice, setUnitPrice] = useState('');
  const [amountTry, setAmountTry] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRecordType(defaultType);
    setCategory(
      defaultType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
    );
    setSelectedFieldIds(
      defaultFieldId
        ? [defaultFieldId]
        : actionableFields.length === 1
          ? [actionableFields[0].id]
          : [],
    );
    setDate(getTodayIso());
    setQuantity('');
    setUnit(defaultType === 'income' ? 'kg' : 'litre');
    setUnitPrice('');
    setAmountTry('');
    setCounterparty('');
    setNotes('');
    setErrorMsg(null);
    setSubmitting(false);
  }, [open, defaultType, defaultFieldId, actionableFields]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const selectedFields = useMemo(
    () => actionableFields.filter((f) => selectedFieldIds.includes(f.id)),
    [actionableFields, selectedFieldIds],
  );

  const singleFieldSeasons = useMemo(() => {
    if (selectedFieldIds.length !== 1) return [];
    const fid = selectedFieldIds[0];
    return seasons
      .filter((s) => s.fieldId === fid)
      .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));
  }, [selectedFieldIds, seasons]);

  // Tek tarla seçildiğinde aktif veya en güncel sezonu otomatik ön-seç
  useEffect(() => {
    if (!open) return;
    if (singleFieldSeasons.length === 0) {
      setSelectedSeasonId('');
      return;
    }
    setSelectedSeasonId((prev) => {
      if (prev && singleFieldSeasons.some((s) => s.id === prev)) return prev;
      const active = singleFieldSeasons.find((s) => s.status === 'active');
      return active?.id ?? singleFieldSeasons[0].id;
    });
  }, [open, singleFieldSeasons]);

  const parsedAmount = Number(amountTry.replace(',', '.'));
  const sharePreview = useMemo(() => {
    if (selectedFields.length <= 1 || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return [];
    }
    const fieldNameById = new Map(selectedFields.map((f) => [f.id, f.customName]));
    return distributeSharedFinancialAmount(selectedFields, parsedAmount).map((s) => ({
      ...s,
      fieldName: fieldNameById.get(s.fieldId) ?? '',
    }));
  }, [selectedFields, parsedAmount]);

  if (!open) return null;

  const categories =
    recordType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (nextType: FinancialRecordType) => {
    setRecordType(nextType);
    setCategory(
      nextType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
    );
    setUnit(nextType === 'income' ? 'kg' : 'litre');
  };

  const recalcTotalFromUnitPrice = (nextQty: string, nextPrice: string) => {
    const q = Number(nextQty.replace(',', '.'));
    const p = Number(nextPrice.replace(',', '.'));
    if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
      setAmountTry(String(Math.round(q * p * 100) / 100));
    }
  };

  const toggleField = (fieldId: string) => {
    setSelectedFieldIds((prev) =>
      prev.includes(fieldId) ? prev.filter((id) => id !== fieldId) : [...prev, fieldId],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Lütfen 0 TL’den büyük geçerli bir tutar girin.');
      return;
    }

    const qNum = quantity.trim() ? Number(quantity.replace(',', '.')) : undefined;
    const pNum = unitPrice.trim() ? Number(unitPrice.replace(',', '.')) : undefined;

    setSubmitting(true);
    try {
      await onSave({
        fieldIds: selectedFieldIds,
        seasonId:
          selectedFieldIds.length === 1 && singleFieldSeasons.length > 0
            ? selectedSeasonId || null
            : undefined,
        recordType,
        category,
        date,
        amountTry: parsedAmount,
        quantity: qNum && Number.isFinite(qNum) && qNum > 0 ? qNum : undefined,
        unit: qNum && Number.isFinite(qNum) && qNum > 0 ? unit : undefined,
        unitPriceTry: pNum && Number.isFinite(pNum) && pNum > 0 ? pNum : undefined,
        counterparty: counterparty.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Finans kaydı eklenirken hata oluştu.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="finance-form-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2
              id="finance-form-title"
              className="text-base font-bold text-stone-900 sm:text-lg"
            >
              Yeni Gelir / Gider Kaydı
            </h2>
            <p className="text-xs text-stone-500">
              Mazot, tohum, gübre, ilaç giderlerini veya ürün satış gelirlerini kaydedin
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Finans formunu kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Gider / Gelir Seçimi */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={recordType === 'expense'}
                onClick={() => handleTypeChange('expense')}
                className={[
                  'flex items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-bold transition',
                  recordType === 'expense'
                    ? 'border-red-600 bg-red-600 text-white shadow-xs'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100',
                ].join(' ')}
              >
                <TrendingDown className="h-4 w-4" />
                Gider (Harcama)
              </button>
              <button
                type="button"
                aria-pressed={recordType === 'income'}
                onClick={() => handleTypeChange('income')}
                className={[
                  'flex items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-bold transition',
                  recordType === 'income'
                    ? 'border-emerald-700 bg-emerald-700 text-white shadow-xs'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100',
                ].join(' ')}
              >
                <TrendingUp className="h-4 w-4" />
                Gelir (Satış / Destek)
              </button>
            </div>

            {/* Kategori ve Tarih */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Kategori
                </label>
                <select
                  aria-label="Finans kategorisi"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-stone-700">
                  <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                  Tarih
                </label>
                <input
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  aria-label="Finans işlem tarihi"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Miktar x Birim Fiyat -> Toplam Tutar */}
            <div className="rounded-2xl border border-stone-200 bg-stone-50/80 p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold text-stone-700">
                <Calculator className="h-3.5 w-3.5 text-emerald-700" />
                Tutar Hesaplama (İsterseniz Miktar × Birim Fiyat girin veya doğrudan Toplam yazın)
              </p>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600">
                    Miktar (Ops.)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label="Miktar"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      recalcTotalFromUnitPrice(e.target.value, unitPrice);
                    }}
                    placeholder="Örn: 18500"
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600">
                    Birim
                  </label>
                  <select
                    aria-label="Miktar birimi"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-2 text-sm"
                  >
                    <option value="kg">kg</option>
                    <option value="litre">litre</option>
                    <option value="ton">ton</option>
                    <option value="dekar">dekar</option>
                    <option value="adet">adet / çuval</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600">
                    Birim Fiyat (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label="Birim fiyat TL"
                    value={unitPrice}
                    onChange={(e) => {
                      setUnitPrice(e.target.value);
                      recalcTotalFromUnitPrice(quantity, e.target.value);
                    }}
                    placeholder="Örn: 11.20"
                    className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-900">
                    Toplam Tutar (TL) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={CLOUD_SCHEMA_LIMITS.MONEY_MAX}
                    required
                    aria-label="Toplam tutar TL"
                    value={amountTry}
                    onChange={(e) => setAmountTry(e.target.value)}
                    placeholder="Örn: 30000"
                    className="mt-1 h-10 w-full rounded-xl border-2 border-emerald-500 bg-white px-2.5 text-sm font-bold text-stone-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Tarla Seçimi & Çoklu Tarlaya Ortak Gider Paylaştırma */}
            <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-stone-800">
                  Tarla Seçimi{' '}
                  <span className="font-normal text-stone-500">
                    (Boş bırakılırsa Genel İşletme; 2+ tarlada dekar oranında bölünür)
                  </span>
                </p>
                {actionableFields.length > 1 &&
                  actionableFields.length <= COMPACT_FIELD_PICKER_THRESHOLD && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedFieldIds(
                        selectedFieldIds.length === actionableFields.length
                          ? []
                          : actionableFields.map((f) => f.id),
                      )
                    }
                    className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-200"
                  >
                    {selectedFieldIds.length === actionableFields.length
                      ? 'Genel İşletme Yap'
                      : 'Tüm Tarlalara Bölüştür'}
                  </button>
                )}
              </div>

              {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
                <div className="mt-2.5">
                  <SearchableFieldMultiSelect
                    fields={actionableFields}
                    selectedIds={selectedFieldIds}
                    onChange={setSelectedFieldIds}
                    title="Gelir / Gider Uygulanacak Tarlalar"
                    emptyLabel="Genel İşletme (Tarla Seçilmedi)"
                    emptyOptionLabel="Genel İşletme"
                    allowEmpty={true}
                    ariaLabel="Finans kaydı tarlalarını seç"
                    testId="finance-form-searchable-fields"
                  />
                </div>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFieldIds([])}
                    className={[
                      'rounded-xl border px-3 py-1.5 text-xs font-semibold transition',
                      selectedFieldIds.length === 0
                        ? 'border-amber-400 bg-amber-100 text-amber-950'
                        : 'border-stone-200 bg-stone-50 text-stone-600',
                    ].join(' ')}
                  >
                    Genel İşletme
                  </button>
                  {actionableFields.map((field) => {
                    const active = selectedFieldIds.includes(field.id);
                    return (
                      <button
                        key={field.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleField(field.id)}
                        className={[
                          'inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition',
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-emerald-400',
                        ].join(' ')}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        <span>{field.customName}</span>
                        <span className={active ? 'text-amber-300' : 'text-stone-400'}>
                          ({field.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {singleFieldSeasons.length > 0 && (
                <div className="mt-3 border-t border-stone-200/80 pt-3">
                  <label className="block text-[11px] font-semibold text-stone-700">
                    Ait Olduğu Sezon
                  </label>
                  <select
                    aria-label="Ait olduğu sezon"
                    value={selectedSeasonId}
                    onChange={(e) => setSelectedSeasonId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
                  >
                    {singleFieldSeasons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.seasonLabel} — {s.cropName}
                        {s.status === 'active' ? ' (Aktif)' : ' (Hasat Edildi)'}
                      </option>
                    ))}
                    <option value="">Sezon Bağımsız</option>
                  </select>
                </div>
              )}

              {sharePreview.length > 0 && (
                <div
                  data-testid="shared-expense-preview"
                  className="mt-3 rounded-xl bg-emerald-50 p-2.5 text-xs text-emerald-950"
                >
                  <p className="font-bold">Dekar Oranına Göre Paylaşım Önizlemesi:</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {sharePreview.map((s) => (
                      <span key={s.fieldId}>
                        {s.fieldName}: <strong>{s.amountTry.toLocaleString('tr-TR')} TL</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Karşı Taraf & Not */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Bayi / Tüccar / TMO / Kooperatif (Ops.)
                </label>
                <input
                  type="text"
                  maxLength={CLOUD_SCHEMA_LIMITS.COUNTERPARTY_MAX}
                  aria-label="Karşı taraf"
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="Örn: TMO, Tarım Kredi, Akaryakıt İstasyonu"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Açıklama / Fiş Notu (Ops.)
                </label>
                <input
                  type="text"
                  maxLength={CLOUD_SCHEMA_LIMITS.NOTES_MAX}
                  aria-label="Finans notu"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Örn: Bahar sürümü mazot alımı"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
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
              disabled={submitting}
              className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-45"
            >
              {submitting
                ? 'Kaydediliyor...'
                : selectedFields.length > 1
                  ? `${selectedFields.length} Tarlaya Paylaştır ve Kaydet`
                  : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
