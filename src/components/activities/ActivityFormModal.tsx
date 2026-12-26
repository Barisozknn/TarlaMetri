import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  X,
  Sprout,
  Droplets,
  ShieldAlert,
  Wheat,
  Tractor,
  Check,
  Sparkles,
  Calendar,
  AlertTriangle,
  CloudSun,
  Camera,
} from 'lucide-react';
import {
  ACTIVITY_TYPE_META,
  FERTILIZER_OPTIONS,
  FERTILIZER_STAGES,
  PESTICIDE_CATEGORIES,
  TILLAGE_EQUIPMENT_OPTIONS,
} from '../../constants/fertilizers';
import {
  hydrateActivityPhotos,
  type RecordActivityInput,
  type RecordHarvestInput,
  type UpdateActivityInput,
} from '../../db/database';
import {
  fetchFieldWeather,
  findCurrentHourIndex,
} from '../../services/weatherService';
import type { ActivityType, Field, FieldActivity, FieldPhoto } from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import {
  calculateAmountPerDekar,
  calculateHarvestRevenue,
  calculateHarvestYield,
  calculateTotalFromPerDekar,
} from '../../utils/activityCalculations';
import { calculateHarvestLeaseSplit } from '../../utils/leaseCalculator';
import { formatWeatherNoteSnippet } from '../../utils/sprayingAdvisor';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldMultiSelect,
} from '../common/SearchableFieldPicker';
import { PhotoPickerField } from './PhotoPickerField';

export type FormActivityKind =
  | 'fertilizer'
  | 'pesticide'
  | 'harvest'
  | 'irrigation'
  | 'tillage'
  | 'observation';

export interface FertilizerFormPrefill {
  fertilizerType?: string;
  applicationStage?: string;
  amountPerDekar?: number;
}

interface ActivityFormModalProps {
  open: boolean;
  fields: Field[];
  defaultFieldId?: string | null;
  defaultType?: FormActivityKind;
  defaultNote?: string;
  defaultFertilizerPrefill?: FertilizerFormPrefill | null;
  editingActivity?: FieldActivity | null;
  onClose: () => void;
  onSaveActivity: (input: RecordActivityInput) => Promise<void> | void;
  onSaveHarvest: (input: RecordHarvestInput) => Promise<void> | void;
  onUpdateActivity?: (input: UpdateActivityInput) => Promise<void> | void;
}

const KIND_TABS: {
  id: FormActivityKind;
  label: string;
  icon: typeof Sprout;
  activeClass: string;
}[] = [
  {
    id: 'fertilizer',
    label: 'Gübreleme',
    icon: Sprout,
    activeClass: 'bg-emerald-700 text-white border-emerald-700',
  },
  {
    id: 'pesticide',
    label: 'İlaçlama',
    icon: ShieldAlert,
    activeClass: 'bg-rose-600 text-white border-rose-600',
  },
  {
    id: 'harvest',
    label: 'Hasat & Verim',
    icon: Wheat,
    activeClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    id: 'irrigation',
    label: 'Sulama',
    icon: Droplets,
    activeClass: 'bg-sky-600 text-white border-sky-600',
  },
  {
    id: 'tillage',
    label: 'İşleme',
    icon: Tractor,
    activeClass: 'bg-stone-700 text-white border-stone-700',
  },
  {
    id: 'observation',
    label: 'Gözlem',
    icon: Camera,
    activeClass: 'bg-teal-700 text-white border-teal-700',
  },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ActivityFormModal({
  open,
  fields,
  defaultFieldId = null,
  defaultType = 'fertilizer',
  defaultNote = '',
  defaultFertilizerPrefill = null,
  editingActivity = null,
  onClose,
  onSaveActivity,
  onSaveHarvest,
  onUpdateActivity,
}: ActivityFormModalProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const actionableFieldsRef = useRef(actionableFields);
  actionableFieldsRef.current = actionableFields;

  const isEditMode = Boolean(editingActivity);
  const [kind, setKind] = useState<ActivityType>(defaultType);
  const [selectedFieldIds, setSelectedFieldIds] = useState<string[]>([]);
  const [date, setDate] = useState(getTodayIso());
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<FieldPhoto[]>([]);

  // Gübreleme alanları
  const [fertilizerPreset, setFertilizerPreset] = useState(FERTILIZER_OPTIONS[0]);
  const [isCustomFertilizer, setIsCustomFertilizer] = useState(false);
  const [customFertilizerName, setCustomFertilizerName] = useState('');
  const [applicationStage, setApplicationStage] = useState(FERTILIZER_STAGES[1]);
  const [amountMode, setAmountMode] = useState<'total' | 'perDekar'>('perDekar');
  const [fertAmount, setFertAmount] = useState('');
  const [fertUnit, setFertUnit] = useState<'kg' | 'litre' | 'ton'>('kg');

  // İlaçlama alanları
  const [pesticideName, setPesticideName] = useState('');
  const [pesticideCategory, setPesticideCategory] = useState(PESTICIDE_CATEGORIES[0]);
  const [targetPest, setTargetPest] = useState('');
  const [dosagePerDekar, setDosagePerDekar] = useState('');
  const [totalWaterLitre, setTotalWaterLitre] = useState('');
  const [phiDays, setPhiDays] = useState('');

  // Hasat alanları
  const [harvestAmount, setHarvestAmount] = useState('');
  const [harvestUnit, setHarvestUnit] = useState<'kg' | 'ton'>('kg');
  const [moistureOrQuality, setMoistureOrQuality] = useState('');
  const [salePricePerKg, setSalePricePerKg] = useState('');
  const [recordLeaseExpense, setRecordLeaseExpense] = useState(true);

  // Toprak işleme alanları
  const [tillageEquipment, setTillageEquipment] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fetchingWeatherNote, setFetchingWeatherNote] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Düzenleme modunda `activity_photos` tablosuna ayrıştırılmış fotoğraf verilerini tembel yükle
  useEffect(() => {
    if (!open || !editingActivity?.photos || editingActivity.photos.length === 0) return;
    if (!editingActivity.photos.some((p) => !p.dataUrl)) return;
    let active = true;
    void hydrateActivityPhotos([editingActivity]).then(([hydrated]) => {
      if (active && hydrated?.photos) {
        setPhotos(hydrated.photos);
      }
    });
    return () => {
      active = false;
    };
  }, [open, editingActivity]);

  useEffect(() => {
    if (!open) return;

    const currentFields = actionableFieldsRef.current;

    if (editingActivity) {
      setKind(editingActivity.activityType);
      setSelectedFieldIds([editingActivity.fieldId]);
      setDate(editingActivity.date.slice(0, 10));
      setCost(editingActivity.cost !== undefined ? String(editingActivity.cost) : '');
      setNotes(editingActivity.notes ?? '');
      setPhotos(editingActivity.photos ?? []);

      if (editingActivity.fertilizerDetails) {
        const fert = editingActivity.fertilizerDetails;
        const inPreset = FERTILIZER_OPTIONS.includes(fert.fertilizerType);
        setIsCustomFertilizer(!inPreset);
        setFertilizerPreset(inPreset ? fert.fertilizerType : FERTILIZER_OPTIONS[0]);
        setCustomFertilizerName(inPreset ? '' : fert.fertilizerType);
        setApplicationStage(
          fert.applicationStage && FERTILIZER_STAGES.includes(fert.applicationStage)
            ? fert.applicationStage
            : FERTILIZER_STAGES[1],
        );
        const field = currentFields.find((f) => f.id === editingActivity.fieldId);
        const recomputedTotal =
          field && fert.amountPerDekar > 0
            ? calculateTotalFromPerDekar(fert.amountPerDekar, field.calculatedAreaDekar)
            : -1;
        if (fert.amountPerDekar > 0 && Math.abs(recomputedTotal - fert.totalAmount) <= 0.05) {
          setAmountMode('perDekar');
          setFertAmount(String(fert.amountPerDekar));
        } else {
          setAmountMode('total');
          setFertAmount(String(fert.totalAmount));
        }
        setFertUnit(fert.unit);
      } else {
        setFertilizerPreset(FERTILIZER_OPTIONS[0]);
        setIsCustomFertilizer(false);
        setCustomFertilizerName('');
        setApplicationStage(FERTILIZER_STAGES[1]);
        setAmountMode('perDekar');
        setFertAmount('');
        setFertUnit('kg');
      }

      if (editingActivity.pesticideDetails) {
        const pest = editingActivity.pesticideDetails;
        setPesticideName(pest.productName);
        setPesticideCategory(
          PESTICIDE_CATEGORIES.includes(pest.category)
            ? pest.category
            : PESTICIDE_CATEGORIES[0],
        );
        setTargetPest(pest.targetPest ?? '');
        setDosagePerDekar(pest.dosagePerDekar ?? '');
        setTotalWaterLitre(
          pest.totalWaterLitre !== undefined ? String(pest.totalWaterLitre) : '',
        );
        setPhiDays(pest.phiDays !== undefined ? String(pest.phiDays) : '');
      } else {
        setPesticideName('');
        setPesticideCategory(PESTICIDE_CATEGORIES[0]);
        setTargetPest('');
        setDosagePerDekar('');
        setTotalWaterLitre('');
        setPhiDays('');
      }

      if (editingActivity.harvestDetails) {
        const harv = editingActivity.harvestDetails;
        setHarvestAmount(String(harv.totalYieldKg));
        setHarvestUnit('kg');
        setMoistureOrQuality(harv.moistureOrQuality ?? '');
        setSalePricePerKg(
          harv.salePricePerKgTry !== undefined ? String(harv.salePricePerKgTry) : '',
        );
        setRecordLeaseExpense(true);
      } else {
        setHarvestAmount('');
        setHarvestUnit('kg');
        setMoistureOrQuality('');
        setSalePricePerKg('');
        setRecordLeaseExpense(true);
      }

      setTillageEquipment(editingActivity.tillageDetails?.equipment ?? '');

      setErrorMsg(null);
      setSubmitting(false);
      return;
    }

    setKind(defaultType);
    const initialIds = defaultFieldId
      ? [defaultFieldId]
      : currentFields.length > 0
        ? [currentFields[0].id]
        : [];
    setSelectedFieldIds(initialIds);
    setDate(getTodayIso());
    setCost('');
    setNotes(defaultNote);
    setPhotos([]);
    if (defaultFertilizerPrefill?.fertilizerType) {
      if (FERTILIZER_OPTIONS.includes(defaultFertilizerPrefill.fertilizerType)) {
        setFertilizerPreset(defaultFertilizerPrefill.fertilizerType);
        setIsCustomFertilizer(false);
        setCustomFertilizerName('');
      } else {
        setFertilizerPreset(FERTILIZER_OPTIONS[0]);
        setIsCustomFertilizer(true);
        setCustomFertilizerName(defaultFertilizerPrefill.fertilizerType);
      }
    } else {
      setFertilizerPreset(FERTILIZER_OPTIONS[0]);
      setIsCustomFertilizer(false);
      setCustomFertilizerName('');
    }
    setApplicationStage(
      defaultFertilizerPrefill?.applicationStage &&
        FERTILIZER_STAGES.includes(defaultFertilizerPrefill.applicationStage)
        ? defaultFertilizerPrefill.applicationStage
        : FERTILIZER_STAGES[1],
    );
    setAmountMode('perDekar');
    setFertAmount(
      defaultFertilizerPrefill?.amountPerDekar &&
        Number.isFinite(defaultFertilizerPrefill.amountPerDekar) &&
        defaultFertilizerPrefill.amountPerDekar > 0
        ? String(defaultFertilizerPrefill.amountPerDekar)
        : '',
    );
    setFertUnit('kg');
    setPesticideName('');
    setPesticideCategory(PESTICIDE_CATEGORIES[0]);
    setTargetPest('');
    setDosagePerDekar('');
    setTotalWaterLitre('');
    setPhiDays('');
    setHarvestAmount('');
    setHarvestUnit('kg');
    setMoistureOrQuality('');
    setSalePricePerKg('');
    setRecordLeaseExpense(true);
    setTillageEquipment('');
    setErrorMsg(null);
    setSubmitting(false);
  }, [open, defaultFieldId, defaultType, defaultNote, defaultFertilizerPrefill, editingActivity]);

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

  const selectedTotalDekar = useMemo(
    () =>
      Math.round(
        selectedFields.reduce((sum, f) => sum + f.calculatedAreaDekar, 0) * 100,
      ) / 100,
    [selectedFields],
  );

  // Aynı ürüne sahip tarlaları tek tıkla seçmek için grup listesi
  const cropGroups = useMemo(() => {
    const counts = new Map<string, string[]>();
    for (const f of actionableFields) {
      if (!f.currentCrop) continue;
      const list = counts.get(f.currentCrop) ?? [];
      list.push(f.id);
      counts.set(f.currentCrop, list);
    }
    return Array.from(counts.entries()).filter(([, ids]) => ids.length >= 2);
  }, [actionableFields]);

  if (!open) return null;

  const isHarvest = kind === 'harvest';
  const isSingleFieldMode = isHarvest || isEditMode;

  const handleKindChange = (nextKind: FormActivityKind) => {
    if (isEditMode) return;
    setKind(nextKind);
    setErrorMsg(null);
    if (nextKind === 'harvest' && selectedFieldIds.length > 1) {
      setSelectedFieldIds([selectedFieldIds[0]]);
    }
  };

  const toggleFieldSelection = (fieldId: string) => {
    if (isSingleFieldMode) {
      setSelectedFieldIds([fieldId]);
      return;
    }
    setSelectedFieldIds((prev) =>
      prev.includes(fieldId) ? prev.filter((id) => id !== fieldId) : [...prev, fieldId],
    );
  };

  // Canlı çift yönlü gübre önizlemesi
  const parsedFertAmount = Number(fertAmount.replace(',', '.'));
  const fertPreview =
    kind === 'fertilizer' &&
    Number.isFinite(parsedFertAmount) &&
    parsedFertAmount > 0 &&
    selectedTotalDekar > 0
      ? amountMode === 'total'
        ? {
            label: 'Dekara düşen miktar',
            value: `${calculateAmountPerDekar(parsedFertAmount, selectedTotalDekar).toLocaleString('tr-TR')} ${fertUnit}/da`,
          }
        : {
            label:
              selectedFields.length > 1
                ? `${selectedFields.length} tarla toplamı`
                : 'Toplam gübre miktarı',
            value: `${calculateTotalFromPerDekar(parsedFertAmount, selectedTotalDekar).toLocaleString('tr-TR')} ${fertUnit}`,
          }
      : null;

  // Canlı hasat verim ve gelir önizlemesi
  const parsedHarvestAmount = Number(harvestAmount.replace(',', '.'));
  const parsedSalePricePerKg = salePricePerKg.trim()
    ? Number(salePricePerKg.replace(',', '.'))
    : undefined;
  const validSalePricePerKg =
    parsedSalePricePerKg !== undefined &&
    Number.isFinite(parsedSalePricePerKg) &&
    parsedSalePricePerKg > 0
      ? parsedSalePricePerKg
      : undefined;

  const harvestPreview =
    isHarvest &&
    Number.isFinite(parsedHarvestAmount) &&
    parsedHarvestAmount > 0 &&
    selectedFields[0]
      ? calculateHarvestYield(
          parsedHarvestAmount,
          harvestUnit,
          selectedFields[0].calculatedAreaDekar,
        )
      : null;

  const harvestRevenuePreview =
    harvestPreview && validSalePricePerKg
      ? calculateHarvestRevenue(harvestPreview.totalYieldKg, validSalePricePerKg)
      : undefined;

  const harvestRevenuePerDekar =
    harvestRevenuePreview && selectedFields[0] && selectedFields[0].calculatedAreaDekar > 0
      ? Math.round((harvestRevenuePreview / selectedFields[0].calculatedAreaDekar) * 100) / 100
      : undefined;

  const harvestLeasePreview =
    harvestPreview && selectedFields[0]
      ? calculateHarvestLeaseSplit(
          selectedFields[0],
          harvestPreview.totalYieldKg,
          harvestRevenuePreview,
        )
      : null;

  // Canlı PHI hasat bekleme tarihi önizlemesi
  const parsedPhiDays = Number(phiDays);
  const phiSafeDateText =
    kind === 'pesticide' && Number.isFinite(parsedPhiDays) && parsedPhiDays > 0 && date
      ? (() => {
          const [y, m, d] = date.split('-').map(Number);
          if (!y || !m || !d) return null;
          const safe = new Date(y, m - 1, d);
          safe.setDate(safe.getDate() + Math.ceil(parsedPhiDays));
          return safe.toLocaleDateString('tr-TR');
        })()
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedFields.length === 0) {
      setErrorMsg('Lütfen en az bir tarla seçin.');
      return;
    }

    const parsedCost = cost.trim() ? Number(cost.replace(',', '.')) : undefined;
    const validCost =
      parsedCost !== undefined && Number.isFinite(parsedCost) && parsedCost > 0
        ? parsedCost
        : undefined;

    if (isEditMode && editingActivity && onUpdateActivity) {
      if (isHarvest) {
        if (!Number.isFinite(parsedHarvestAmount) || parsedHarvestAmount <= 0) {
          setErrorMsg('Lütfen geçerli bir hasat verim miktarı girin.');
          return;
        }
        setSubmitting(true);
        try {
          await onUpdateActivity({
            id: editingActivity.id,
            fieldId: selectedFields[0].id,
            activityType: 'harvest',
            date,
            cost: validCost,
            notes: notes.trim() || undefined,
            photos,
            harvest: {
              amount: parsedHarvestAmount,
              unit: harvestUnit,
              moistureOrQuality: moistureOrQuality.trim() || undefined,
              salePricePerKgTry: validSalePricePerKg,
              recordLeaseExpense,
            },
          });
          onClose();
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Hasat güncellenirken hata oluştu.',
          );
        } finally {
          setSubmitting(false);
        }
        return;
      }

      if (kind === 'fertilizer') {
        const fertName = isCustomFertilizer
          ? customFertilizerName.trim()
          : fertilizerPreset;
        if (!fertName) {
          setErrorMsg('Lütfen gübre çeşidini seçin veya yazın.');
          return;
        }
        if (!Number.isFinite(parsedFertAmount) || parsedFertAmount <= 0) {
          setErrorMsg('Lütfen geçerli bir gübre miktarı girin.');
          return;
        }
        setSubmitting(true);
        try {
          await onUpdateActivity({
            id: editingActivity.id,
            fieldId: selectedFields[0].id,
            activityType: 'fertilizer',
            date,
            cost: validCost,
            notes: notes.trim() || undefined,
            photos,
            fertilizer: {
              fertilizerType: fertName,
              applicationStage,
              amount: parsedFertAmount,
              amountMode,
              unit: fertUnit,
            },
          });
          onClose();
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Gübreleme güncellenirken hata oluştu.',
          );
        } finally {
          setSubmitting(false);
        }
        return;
      }

      if (kind === 'pesticide') {
        if (!pesticideName.trim()) {
          setErrorMsg('Lütfen uygulanan ilacın adını girin.');
          return;
        }
        const parsedWater = totalWaterLitre.trim()
          ? Number(totalWaterLitre.replace(',', '.'))
          : undefined;
        setSubmitting(true);
        try {
          await onUpdateActivity({
            id: editingActivity.id,
            fieldId: selectedFields[0].id,
            activityType: 'pesticide',
            date,
            cost: validCost,
            notes: notes.trim() || undefined,
            photos,
            pesticide: {
              productName: pesticideName.trim(),
              category: pesticideCategory,
              targetPest: targetPest.trim() || undefined,
              dosagePerDekar: dosagePerDekar.trim() || undefined,
              totalWaterLitre:
                parsedWater && Number.isFinite(parsedWater) && parsedWater > 0
                  ? parsedWater
                  : undefined,
              phiDays:
                Number.isFinite(parsedPhiDays) && parsedPhiDays > 0
                  ? Math.ceil(parsedPhiDays)
                  : undefined,
            },
          });
          onClose();
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'İlaçlama güncellenirken hata oluştu.',
          );
        } finally {
          setSubmitting(false);
        }
        return;
      }

      // Sulama, Toprak İşleme, Gözlem veya Ekim
      setSubmitting(true);
      try {
        await onUpdateActivity({
          id: editingActivity.id,
          fieldId: selectedFields[0].id,
          activityType: kind,
          date,
          cost: validCost,
          notes: notes.trim() || undefined,
          photos,
          tillage:
            kind === 'tillage' && tillageEquipment.trim()
              ? { equipment: tillageEquipment.trim() }
              : undefined,
        });
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'İşlem güncellenirken hata oluştu.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (isHarvest) {
      if (!Number.isFinite(parsedHarvestAmount) || parsedHarvestAmount <= 0) {
        setErrorMsg('Lütfen geçerli bir hasat verim miktarı girin.');
        return;
      }
      setSubmitting(true);
      try {
        await onSaveHarvest({
          fieldId: selectedFields[0].id,
          harvestDate: date,
          amount: parsedHarvestAmount,
          unit: harvestUnit,
          moistureOrQuality: moistureOrQuality.trim() || undefined,
          salePricePerKgTry: validSalePricePerKg,
          recordLeaseExpense,
          cost: validCost,
          notes: notes.trim() || undefined,
          photos: photos.length > 0 ? photos : undefined,
        });
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Hasat kaydedilirken hata oluştu.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (kind === 'fertilizer') {
      const fertName = isCustomFertilizer
        ? customFertilizerName.trim()
        : fertilizerPreset;
      if (!fertName) {
        setErrorMsg('Lütfen gübre çeşidini seçin veya yazın.');
        return;
      }
      if (!Number.isFinite(parsedFertAmount) || parsedFertAmount <= 0) {
        setErrorMsg('Lütfen geçerli bir gübre miktarı girin.');
        return;
      }

      setSubmitting(true);
      try {
        await onSaveActivity({
          fieldIds: selectedFields.map((f) => f.id),
          activityType: 'fertilizer',
          date,
          cost: validCost,
          notes: notes.trim() || undefined,
          photos: photos.length > 0 ? photos : undefined,
          fertilizer: {
            fertilizerType: fertName,
            applicationStage,
            amount: parsedFertAmount,
            amountMode,
            unit: fertUnit,
          },
        });
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Gübreleme kaydedilirken hata oluştu.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (kind === 'pesticide') {
      if (!pesticideName.trim()) {
        setErrorMsg('Lütfen uygulanan ilacın adını girin.');
        return;
      }
      const parsedWater = totalWaterLitre.trim()
        ? Number(totalWaterLitre.replace(',', '.'))
        : undefined;

      setSubmitting(true);
      try {
        await onSaveActivity({
          fieldIds: selectedFields.map((f) => f.id),
          activityType: 'pesticide',
          date,
          cost: validCost,
          notes: notes.trim() || undefined,
          photos: photos.length > 0 ? photos : undefined,
          pesticide: {
            productName: pesticideName.trim(),
            category: pesticideCategory,
            targetPest: targetPest.trim() || undefined,
            dosagePerDekar: dosagePerDekar.trim() || undefined,
            totalWaterLitre:
              parsedWater && Number.isFinite(parsedWater) && parsedWater > 0
                ? parsedWater
                : undefined,
            phiDays:
              Number.isFinite(parsedPhiDays) && parsedPhiDays > 0
                ? Math.ceil(parsedPhiDays)
                : undefined,
          },
        });
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'İlaçlama kaydedilirken hata oluştu.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Sulama, Toprak İşleme veya Gözlem/Fotoğraf
    if (kind === 'irrigation' || kind === 'tillage' || kind === 'observation') {
      if (kind === 'observation' && photos.length === 0 && !notes.trim()) {
        setErrorMsg('Gözlem kaydı için en az bir fotoğraf ekleyin veya gözlem notu yazın.');
        return;
      }
      setSubmitting(true);
      try {
        await onSaveActivity({
          fieldIds: selectedFields.map((f) => f.id),
          activityType: kind,
          date,
          cost: validCost,
          notes: notes.trim() || undefined,
          photos: photos.length > 0 ? photos : undefined,
          tillage:
            kind === 'tillage' && tillageEquipment.trim()
              ? { equipment: tillageEquipment.trim() }
              : undefined,
        });
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'İşlem kaydedilirken hata oluştu.',
        );
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-form-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2
              id="activity-form-title"
              className="text-base font-bold text-stone-900 sm:text-lg"
            >
              {isEditMode ? 'Tarımsal İşlemi Düzenle' : 'Yeni Tarımsal İşlem Kaydet'}
            </h2>
            <p className="text-xs text-stone-500">
              {isEditMode
                ? 'İşlem bilgilerini, maliyetini, satış fiyatını veya notunu güncelleyebilirsiniz'
                : 'Tek tarlaya veya birden fazla tarlaya toplu işlem girebilirsiniz'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="İşlem formunu kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Büyük İşlem Türü Seçicisi (Yeni kayıtta seçilebilir, düzenlemede bilgi rozeti) */}
            {isEditMode ? (
              <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-stone-500">İşlem Türü:</span>
                <span
                  className={[
                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold',
                    ACTIVITY_TYPE_META[kind].badgeClass,
                  ].join(' ')}
                >
                  {ACTIVITY_TYPE_META[kind].label}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {KIND_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = kind === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleKindChange(tab.id)}
                      aria-pressed={active}
                      className={[
                        'flex flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2.5 text-xs font-bold transition',
                        active
                          ? `${tab.activeClass} shadow-xs`
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tarla Seçimi (Tekli / Çoklu Toplu İşlem) */}
            <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-stone-800">
                  {isHarvest
                    ? 'Hasat Edilen Tarla'
                    : isEditMode
                      ? 'İşlem Yapılan Tarla'
                      : `Tarla Seçimi (${selectedFields.length} tarla • ${selectedTotalDekar.toLocaleString('tr-TR')} Dekar)`}
                </p>

                {!isSingleFieldMode &&
                  actionableFields.length > 1 &&
                  actionableFields.length <= COMPACT_FIELD_PICKER_THRESHOLD && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedFieldIds(
                          selectedFieldIds.length === actionableFields.length
                            ? [actionableFields[0].id]
                            : actionableFields.map((f) => f.id),
                        )
                      }
                      className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-200"
                    >
                      {selectedFieldIds.length === actionableFields.length
                        ? 'Tek Tarlaya Dön'
                        : 'Tümünü Seç (Toplu)'}
                    </button>
                    {cropGroups.map(([cropName, ids]) => (
                      <button
                        key={cropName}
                        type="button"
                        onClick={() => setSelectedFieldIds(ids)}
                        className="rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
                      >
                        Tüm {cropName} ({ids.length})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {actionableFields.length === 0 ? (
                <p className="mt-2 text-xs text-amber-800">
                  İşlem girebilmek için önce &quot;Tarlalarım&quot; veya &quot;Harita&quot;
                  sekmesinden en az bir tarla ekleyin.
                </p>
              ) : actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
                <div className="mt-2.5">
                  <SearchableFieldMultiSelect
                    fields={actionableFields}
                    selectedIds={selectedFieldIds}
                    onChange={setSelectedFieldIds}
                    title={
                      isHarvest
                        ? 'Hasat Edilen Tarlayı Seçin'
                        : isEditMode
                          ? 'İşlem Yapılan Tarlayı Seçin'
                          : 'İşlem Yapılacak Tarlaları Seçin'
                    }
                    emptyLabel="Tarla seçin..."
                    singleSelect={isSingleFieldMode}
                    allowEmpty={false}
                    ariaLabel="İşlem yapılacak tarlaları seç"
                    testId="activity-searchable-fields"
                  />
                </div>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {actionableFields.map((field) => {
                    const checked = selectedFieldIds.includes(field.id);
                    return (
                      <button
                        key={field.id}
                        type="button"
                        onClick={() => toggleFieldSelection(field.id)}
                        aria-pressed={checked}
                        className={[
                          'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition',
                          checked
                            ? 'border-emerald-700 bg-emerald-700 text-white shadow-xs'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-emerald-400',
                        ].join(' ')}
                      >
                        {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>{field.customName}</span>
                        <span
                          className={
                            checked ? 'text-amber-300' : 'text-stone-400'
                          }
                        >
                          ({field.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* GÜBRELEME ALANLARI */}
            {kind === 'fertilizer' && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-stone-700">
                        Gübre Çeşidi
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsCustomFertilizer((p) => !p)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        <Sparkles className="h-3 w-3" />
                        {isCustomFertilizer ? 'Listeden Seç' : '+ Özel Gübre'}
                      </button>
                    </div>
                    {!isCustomFertilizer ? (
                      <select
                        aria-label="Gübre çeşidi"
                        value={fertilizerPreset}
                        onChange={(e) => setFertilizerPreset(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                      >
                        {FERTILIZER_OPTIONS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        maxLength={CLOUD_SCHEMA_LIMITS.FERTILIZER_TYPE_MAX}
                        aria-label="Özel gübre adı"
                        value={customFertilizerName}
                        onChange={(e) => setCustomFertilizerName(e.target.value)}
                        placeholder="Örn: Çinko Sülfat, 18-18-18"
                        className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Uygulama Şekli
                    </label>
                    <select
                      aria-label="Uygulama şekli"
                      value={applicationStage}
                      onChange={(e) => setApplicationStage(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      {FERTILIZER_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Çift Yönlü Miktar Modu */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Giriş Şekli
                    </label>
                    <div className="mt-1 grid grid-cols-2 overflow-hidden rounded-xl border border-stone-300 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => setAmountMode('perDekar')}
                        className={[
                          'rounded-lg py-1.5 text-[11px] font-bold transition',
                          amountMode === 'perDekar'
                            ? 'bg-emerald-700 text-white'
                            : 'text-stone-600 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        Dekara
                      </button>
                      <button
                        type="button"
                        onClick={() => setAmountMode('total')}
                        className={[
                          'rounded-lg py-1.5 text-[11px] font-bold transition',
                          amountMode === 'total'
                            ? 'bg-emerald-700 text-white'
                            : 'text-stone-600 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        Toplam
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      {amountMode === 'perDekar'
                        ? 'Dekara Miktar'
                        : 'Toplam Atılan Miktar'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      aria-label="Gübre miktarı"
                      value={fertAmount}
                      onChange={(e) => setFertAmount(e.target.value)}
                      placeholder={amountMode === 'perDekar' ? 'Örn: 25' : 'Örn: 1200'}
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Birim
                    </label>
                    <select
                      aria-label="Gübre birimi"
                      value={fertUnit}
                      onChange={(e) =>
                        setFertUnit(e.target.value as 'kg' | 'litre' | 'ton')
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="kg">Kilogram (kg)</option>
                      <option value="litre">Litre (lt)</option>
                      <option value="ton">Ton</option>
                    </select>
                  </div>
                </div>

                {fertPreview && (
                  <div
                    data-testid="fertilizer-live-calc"
                    className="flex items-center justify-between rounded-xl bg-emerald-800 px-3.5 py-2 text-xs text-white"
                  >
                    <span className="text-emerald-100">{fertPreview.label}:</span>
                    <strong className="text-sm font-bold text-amber-300">
                      {fertPreview.value}
                    </strong>
                  </div>
                )}
              </div>
            )}

            {/* İLAÇLAMA ALANLARI */}
            {kind === 'pesticide' && (
              <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      İlaç Adı
                    </label>
                    <input
                      type="text"
                      maxLength={CLOUD_SCHEMA_LIMITS.PESTICIDE_PRODUCT_MAX}
                      aria-label="İlaç adı"
                      value={pesticideName}
                      onChange={(e) => setPesticideName(e.target.value)}
                      placeholder="Örn: Mustang, Tilt, Decis"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      İlaç Kategorisi
                    </label>
                    <select
                      aria-label="İlaç kategorisi"
                      value={pesticideCategory}
                      onChange={(e) => setPesticideCategory(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    >
                      {PESTICIDE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Hedef Zararlı / Hastalık
                    </label>
                    <input
                      type="text"
                      maxLength={CLOUD_SCHEMA_LIMITS.TARGET_PEST_MAX}
                      aria-label="Hedef zararlı veya hastalık"
                      value={targetPest}
                      onChange={(e) => setTargetPest(e.target.value)}
                      placeholder="Örn: Süne, Sarı Pas"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Dekara Doz
                    </label>
                    <input
                      type="text"
                      maxLength={CLOUD_SCHEMA_LIMITS.DOSAGE_MAX}
                      aria-label="Dekara ilaç dozu"
                      value={dosagePerDekar}
                      onChange={(e) => setDosagePerDekar(e.target.value)}
                      placeholder="Örn: 100 ml/da"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Hasat Bekleme (PHI - Gün)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="180"
                      aria-label="Hasat bekleme süresi gün"
                      value={phiDays}
                      onChange={(e) => setPhiDays(e.target.value)}
                      placeholder="Örn: 14"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Toplam Kullanılan Su (Litre - Opsiyonel)
                    </label>
                    <input
                      type="number"
                      min="0"
                      aria-label="Toplam su miktarı litre"
                      value={totalWaterLitre}
                      onChange={(e) => setTotalWaterLitre(e.target.value)}
                      placeholder="Örn: 800"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  {phiSafeDateText && (
                    <div className="flex items-center gap-2 self-end rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        En erken güvenli hasat: <strong>{phiSafeDateText}</strong>
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* HASAT & VERİM ALANLARI */}
            {isHarvest && (
              <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Toplam Alınan Ürün
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Toplam hasat miktarı"
                      value={harvestAmount}
                      onChange={(e) => setHarvestAmount(e.target.value)}
                      placeholder={harvestUnit === 'ton' ? 'Örn: 24.5' : 'Örn: 24500'}
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-amber-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Birim
                    </label>
                    <select
                      aria-label="Hasat birimi"
                      value={harvestUnit}
                      onChange={(e) =>
                        setHarvestUnit(e.target.value as 'kg' | 'ton')
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-amber-600 focus:outline-none"
                    >
                      <option value="kg">Kilogram (kg)</option>
                      <option value="ton">Ton (1.000 kg)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Ürün Kg Satış Fiyatı (TL/kg - Opsiyonel)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Ürün kg satış fiyatı TL"
                      value={salePricePerKg}
                      onChange={(e) => setSalePricePerKg(e.target.value)}
                      placeholder="Örn: 11.50"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Nem / Kalite Notu
                    </label>
                    <input
                      type="text"
                      maxLength={CLOUD_SCHEMA_LIMITS.MOISTURE_MAX}
                      aria-label="Nem veya kalite notu"
                      value={moistureOrQuality}
                      onChange={(e) => setMoistureOrQuality(e.target.value)}
                      placeholder="Örn: %12.5 nem, 13 protein"
                      className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-amber-600 focus:outline-none"
                    />
                  </div>
                </div>

                {harvestPreview && (
                  <div
                    data-testid="harvest-live-calc"
                    className="space-y-1.5 rounded-xl bg-amber-700 px-3.5 py-2.5 text-xs text-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Toplam: <strong>{harvestPreview.totalYieldKg.toLocaleString('tr-TR')} kg</strong>
                      </span>
                      <span className="text-sm font-bold text-amber-200">
                        Dekara Ortalama Verim: {harvestPreview.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da
                      </span>
                    </div>
                    {harvestRevenuePreview !== undefined && (
                      <div
                        data-testid="harvest-live-revenue"
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/50 pt-1.5"
                      >
                        <span className="text-emerald-200">
                          Hesaplanan Gelir ({validSalePricePerKg?.toLocaleString('tr-TR')} TL/kg):
                        </span>
                        <span className="text-sm font-extrabold text-emerald-200">
                          {harvestRevenuePreview.toLocaleString('tr-TR')} TL
                          {harvestRevenuePerDekar !== undefined && (
                            <span className="ml-1.5 text-[11px] font-semibold text-amber-100">
                              ({harvestRevenuePerDekar.toLocaleString('tr-TR')} TL/da)
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                    {harvestLeasePreview && (
                      <div
                        data-testid="harvest-lease-preview"
                        className="space-y-1 border-t border-amber-500/50 pt-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sky-100">
                          <span>
                            {harvestLeasePreview.leaseType === 'crop_share'
                              ? `Tarla Sahibi Payı (%${harvestLeasePreview.landlordSharePercent}${harvestLeasePreview.landlordName ? ` • ${harvestLeasePreview.landlordName}` : ''}):`
                              : `Sabit İcar Kirası${harvestLeasePreview.landlordName ? ` (${harvestLeasePreview.landlordName})` : ''}:`}
                          </span>
                          <span className="font-bold text-white">
                            {harvestLeasePreview.landlordShareKg !== undefined
                              ? `${harvestLeasePreview.landlordShareKg.toLocaleString('tr-TR')} kg`
                              : ''}
                            {harvestLeasePreview.landlordShareKg !== undefined &&
                            harvestLeasePreview.landlordShareTry !== undefined
                              ? ' • '
                              : ''}
                            {harvestLeasePreview.landlordShareTry !== undefined
                              ? `${harvestLeasePreview.landlordShareTry.toLocaleString('tr-TR')} TL`
                              : ''}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-amber-100">
                          <span>Çiftçiye Kalan Net Pay:</span>
                          <span className="font-extrabold text-amber-200">
                            {harvestLeasePreview.farmerNetYieldKg.toLocaleString('tr-TR')} kg
                            {harvestLeasePreview.farmerNetRevenueTry !== undefined
                              ? ` • ${harvestLeasePreview.farmerNetRevenueTry.toLocaleString('tr-TR')} TL`
                              : ''}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {harvestLeasePreview?.landlordShareTry &&
                  harvestLeasePreview.landlordShareTry > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-950">
                      <input
                        type="checkbox"
                        checked={recordLeaseExpense}
                        onChange={(e) => setRecordLeaseExpense(e.target.checked)}
                        className="h-4 w-4 rounded border-sky-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>
                        Tarla sahibi kira / ortaklık payını (
                        <strong>
                          {harvestLeasePreview.landlordShareTry.toLocaleString('tr-TR')} TL
                        </strong>
                        ) Gelir &amp; Gider&apos;e otomatik gider olarak işle
                      </span>
                    </label>
                  )}

                <p className="text-[11px] text-amber-900/80">
                  {isEditMode
                    ? 'Hasat bilgileri ve varsa otomatik ürün satışı gelir kaydı güncellenecektir.'
                    : 'Hasat kaydedildiğinde aktif ekim sezonu arşivlenir; kg satış fiyatı girilirse Gelir & Gider sekmesine otomatik ürün satışı geliri eklenir.'}
                </p>
              </div>
            )}

            {/* TOPRAK İŞLEME ÖZEL ALANLARI */}
            {kind === 'tillage' && (
              <div className="space-y-2.5 rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                    <Tractor className="h-3.5 w-3.5 text-stone-600" aria-hidden="true" />
                    Kullanılan Alet / Ekipman (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    maxLength={CLOUD_SCHEMA_LIMITS.EQUIPMENT_MAX}
                    aria-label="Kullanılan alet veya ekipman"
                    value={tillageEquipment}
                    onChange={(e) => setTillageEquipment(e.target.value)}
                    placeholder="Örn: Pulluk, Kazayağı, 24'lü Diskaro, Rotovatör..."
                    className="mt-1.5 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TILLAGE_EQUIPMENT_OPTIONS.map((equip) => {
                    const selected =
                      tillageEquipment.trim().toLocaleLowerCase('tr-TR') ===
                      equip.toLocaleLowerCase('tr-TR');
                    return (
                      <button
                        key={equip}
                        type="button"
                        onClick={() =>
                          setTillageEquipment(selected ? '' : equip)
                        }
                        className={[
                          'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                          selected
                            ? 'border-stone-800 bg-stone-800 text-white shadow-xs'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        {equip}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ortak Alanlar: Tarih, Maliyet, Not */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-stone-700">
                  <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                  İşlem Tarihi
                </label>
                <input
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  aria-label="İşlem tarihi"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Maliyet (TL - Opsiyonel)
                </label>
                <input
                  type="number"
                  min="0"
                  max={CLOUD_SCHEMA_LIMITS.COST_MAX}
                  step="0.01"
                  aria-label="İşlem maliyeti TL"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="Örn: 18500"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-xs font-semibold text-stone-700">
                    Not / Hava Durumu (Opsiyonel)
                  </label>
                  {kind === 'pesticide' && selectedFields[0] && (
                    <button
                      type="button"
                      disabled={fetchingWeatherNote}
                      onClick={async () => {
                        const target = selectedFields[0];
                        if (!target) return;
                        setFetchingWeatherNote(true);
                        try {
                          const [lng, lat] = target.center;
                          const res = await fetchFieldWeather(target.id, lat, lng);
                          const idx = findCurrentHourIndex(res.forecast.hourly);
                          const pt = res.forecast.hourly[idx];
                          if (pt) {
                            const snippet = formatWeatherNoteSnippet(pt);
                            setNotes((prev) =>
                              prev.trim() ? `${prev.trim()} • ${snippet}` : snippet,
                            );
                          }
                        } catch {
                          setErrorMsg('Anlık hava durumu alınamadı.');
                        } finally {
                          setFetchingWeatherNote(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                    >
                      <CloudSun className="h-3 w-3" />
                      {fetchingWeatherNote ? 'Alınıyor...' : 'Hava Ekle'}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={CLOUD_SCHEMA_LIMITS.NOTES_MAX}
                  aria-label="İşlem notu"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Örn: Sabah rüzgarsız havada atıldı"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Tarla Fotoğrafı / Gözlem Görseli Ekleme */}
            <PhotoPickerField
              activityId={editingActivity?.id}
              photos={photos}
              onChange={setPhotos}
              defaultTag={
                kind === 'harvest'
                  ? 'Hasat'
                  : kind === 'pesticide'
                    ? 'Hastalık / Zararlı'
                    : 'Genel Gözlem'
              }
            />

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
              className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting
                ? isEditMode
                  ? 'Güncelleniyor...'
                  : 'Kaydediliyor...'
                : isEditMode
                  ? 'Değişiklikleri Kaydet'
                  : !isHarvest && selectedFields.length > 1
                    ? `${selectedFields.length} Tarlaya Toplu Kaydet`
                    : 'İşlemi Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
