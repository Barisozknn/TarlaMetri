import { METER_UNIT_LABEL } from '../constants/machinery';
import type { Field, Machine, MachineLog } from '../types';

export type MaintenanceStatus = 'ok' | 'due_soon' | 'overdue';

export interface MachineMaintenanceStatus {
  status: MaintenanceStatus;
  unitLabel: string;
  nextDueMeter: number;
  usedSinceMaintenance: number;
  remainingToMaintenance: number; // negatifse gecikmiş
  progressPercent: number;
  label: string;
  badgeClass: string;
}

export interface PerMachineSummary {
  machine: Machine;
  maintenance: MachineMaintenanceStatus;
  totalFuelLitres: number;
  totalFuelCostTry: number;
  totalMaintenanceCostTry: number;
  totalRepairCostTry: number;
  totalCostTry: number;
  logCount: number;
  avgFuelPerHour: number | null;
}

export interface FieldFuelSummaryRow {
  fieldId: string;
  fieldName: string;
  areaDekar: number;
  totalFuelLitres: number;
  litresPerDekar: number;
  totalFuelCostTry: number;
}

export interface MachineryAnalytics {
  totalFuelLitres: number;
  totalFuelCostTry: number;
  totalMaintenanceCostTry: number;
  totalRepairCostTry: number;
  totalCostTry: number;
  totalFarmDekar: number;
  avgFuelLitresPerDekar: number | null;
  avgFuelPricePerLitre: number | null;
  overdueCount: number;
  dueSoonCount: number;
  perMachine: PerMachineSummary[];
  perFieldFuel: FieldFuelSummaryRow[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Bir makinenin güncel saat/km sayacına ve bakım periyoduna göre
 * yağ/filtre bakım durumunu ve kalan süreyi hesaplar.
 */
export function evaluateMachineMaintenance(
  machine: Machine,
): MachineMaintenanceStatus {
  const unitLabel = METER_UNIT_LABEL[machine.meterUnit] ?? 'saat';
  const interval = Math.max(1, Number.isFinite(machine.maintenanceInterval) ? machine.maintenanceInterval : 250);
  const current = Math.max(0, Number.isFinite(machine.currentMeter) ? machine.currentMeter : 0);
  const lastMaint = Math.max(
    0,
    Number.isFinite(machine.lastMaintenanceMeter) ? machine.lastMaintenanceMeter : 0,
  );
  const nextDueMeter = round1(lastMaint + interval);
  const usedSinceMaintenance = round1(Math.max(0, current - lastMaint));
  const remaining = round1(nextDueMeter - current);
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((usedSinceMaintenance / interval) * 100)),
  );

  const dueSoonThreshold =
    machine.meterUnit === 'years'
      ? round1(Math.max(0.2, Math.min(0.5, interval * 0.25)))
      : Math.max(30, interval * 0.15);

  if (remaining <= 0) {
    const overdueBy = round1(Math.abs(remaining));
    return {
      status: 'overdue',
      unitLabel,
      nextDueMeter,
      usedSinceMaintenance,
      remainingToMaintenance: remaining,
      progressPercent: 100,
      label:
        overdueBy === 0
          ? 'Bakım zamanı geldi!'
          : `Bakım ${overdueBy.toLocaleString('tr-TR')} ${unitLabel} gecikti!`,
      badgeClass: 'border-red-300 bg-red-100 text-red-900',
    };
  }

  if (remaining <= dueSoonThreshold) {
    return {
      status: 'due_soon',
      unitLabel,
      nextDueMeter,
      usedSinceMaintenance,
      remainingToMaintenance: remaining,
      progressPercent,
      label: `Bakıma ${remaining.toLocaleString('tr-TR')} ${unitLabel} kaldı`,
      badgeClass: 'border-amber-300 bg-amber-100 text-amber-950',
    };
  }

  return {
    status: 'ok',
    unitLabel,
    nextDueMeter,
    usedSinceMaintenance,
    remainingToMaintenance: remaining,
    progressPercent,
    label: `İyi (${remaining.toLocaleString('tr-TR')} ${unitLabel} kaldı)`,
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  };
}

/**
 * Makine parkı, yakıt/bakım/tamir kayıtları ve tarla alanlarından toplam mazot,
 * dekar başı ortalama yakıt (L/da), saat başı yakıt ve toplam işletme maliyetini hesaplar.
 */
export function computeMachineryAnalytics(
  machines: readonly Machine[],
  logs: readonly MachineLog[],
  fields: readonly Field[],
): MachineryAnalytics {
  const actionableFields = fields.filter((f) => f.ownershipType !== 'neighbor');
  const fieldById = new Map(actionableFields.map((f) => [f.id, f]));
  const totalFarmDekar = round2(
    actionableFields.reduce(
      (s, f) =>
        s + (Number.isFinite(f.calculatedAreaDekar) ? f.calculatedAreaDekar : 0),
      0,
    ),
  );

  let totalFuelLitres = 0;
  let totalFuelCostTry = 0;
  let totalMaintenanceCostTry = 0;
  let totalRepairCostTry = 0;

  const logsByMachine = new Map<string, MachineLog[]>();
  const fuelByField = new Map<string, { litres: number; costTry: number }>();

  for (const log of logs) {
    const list = logsByMachine.get(log.machineId) ?? [];
    list.push(log);
    logsByMachine.set(log.machineId, list);

    const cost =
      typeof log.costTry === 'number' && Number.isFinite(log.costTry) && log.costTry > 0
        ? log.costTry
        : 0;
    const litres =
      typeof log.fuelLitres === 'number' &&
      Number.isFinite(log.fuelLitres) &&
      log.fuelLitres > 0
        ? log.fuelLitres
        : 0;

    if (log.logType === 'fuel') {
      totalFuelLitres += litres;
      totalFuelCostTry += cost;
      if (log.fieldId && fieldById.has(log.fieldId) && litres > 0) {
        const prev = fuelByField.get(log.fieldId) ?? { litres: 0, costTry: 0 };
        prev.litres += litres;
        prev.costTry += cost;
        fuelByField.set(log.fieldId, prev);
      }
    } else if (log.logType === 'maintenance') {
      totalMaintenanceCostTry += cost;
    } else if (log.logType === 'repair') {
      totalRepairCostTry += cost;
    }
  }

  let overdueCount = 0;
  let dueSoonCount = 0;

  const perMachine: PerMachineSummary[] = machines.map((machine) => {
    const maintenance = evaluateMachineMaintenance(machine);
    if (maintenance.status === 'overdue') overdueCount += 1;
    else if (maintenance.status === 'due_soon') dueSoonCount += 1;

    const mLogs = logsByMachine.get(machine.id) ?? [];
    let mFuelLitres = 0;
    let mFuelCost = 0;
    let mMaintCost = 0;
    let mRepairCost = 0;
    const fuelReadings: number[] = [];

    for (const l of mLogs) {
      const c = typeof l.costTry === 'number' && Number.isFinite(l.costTry) ? l.costTry : 0;
      const f =
        typeof l.fuelLitres === 'number' && Number.isFinite(l.fuelLitres) ? l.fuelLitres : 0;
      if (l.logType === 'fuel') {
        mFuelLitres += f;
        mFuelCost += c;
        if (typeof l.meterReading === 'number' && Number.isFinite(l.meterReading)) {
          fuelReadings.push(l.meterReading);
        }
      } else if (l.logType === 'maintenance') {
        mMaintCost += c;
      } else if (l.logType === 'repair') {
        mRepairCost += c;
      }
    }

    let avgFuelPerHour: number | null = null;
    if (machine.meterUnit === 'hours' && fuelReadings.length >= 2 && mFuelLitres > 0) {
      const sorted = [...fuelReadings].sort((a, b) => a - b);
      const deltaHours = sorted[sorted.length - 1] - sorted[0];
      if (deltaHours > 0) {
        avgFuelPerHour = round2(mFuelLitres / deltaHours);
      }
    }

    return {
      machine,
      maintenance,
      totalFuelLitres: round1(mFuelLitres),
      totalFuelCostTry: round2(mFuelCost),
      totalMaintenanceCostTry: round2(mMaintCost),
      totalRepairCostTry: round2(mRepairCost),
      totalCostTry: round2(mFuelCost + mMaintCost + mRepairCost),
      logCount: mLogs.length,
      avgFuelPerHour,
    };
  });

  // Bakımı gecikenler ve yaklaşanlar üstte görünsün
  const statusWeight: Record<MaintenanceStatus, number> = {
    overdue: 0,
    due_soon: 1,
    ok: 2,
  };
  perMachine.sort(
    (a, b) =>
      statusWeight[a.maintenance.status] - statusWeight[b.maintenance.status] ||
      a.machine.name.localeCompare(b.machine.name, 'tr-TR'),
  );

  const perFieldFuel: FieldFuelSummaryRow[] = Array.from(fuelByField.entries())
    .map(([fid, val]) => {
      const f = fieldById.get(fid)!;
      const area = Math.max(0.01, f.calculatedAreaDekar);
      return {
        fieldId: fid,
        fieldName: f.customName,
        areaDekar: round2(f.calculatedAreaDekar),
        totalFuelLitres: round1(val.litres),
        litresPerDekar: round2(val.litres / area),
        totalFuelCostTry: round2(val.costTry),
      };
    })
    .sort((a, b) => b.litresPerDekar - a.litresPerDekar);

  totalFuelLitres = round1(totalFuelLitres);
  totalFuelCostTry = round2(totalFuelCostTry);
  totalMaintenanceCostTry = round2(totalMaintenanceCostTry);
  totalRepairCostTry = round2(totalRepairCostTry);

  return {
    totalFuelLitres,
    totalFuelCostTry,
    totalMaintenanceCostTry,
    totalRepairCostTry,
    totalCostTry: round2(
      totalFuelCostTry + totalMaintenanceCostTry + totalRepairCostTry,
    ),
    totalFarmDekar,
    avgFuelLitresPerDekar:
      totalFarmDekar > 0 && totalFuelLitres > 0
        ? round2(totalFuelLitres / totalFarmDekar)
        : null,
    avgFuelPricePerLitre:
      totalFuelLitres > 0 && totalFuelCostTry > 0
        ? round2(totalFuelCostTry / totalFuelLitres)
        : null,
    overdueCount,
    dueSoonCount,
    perMachine,
    perFieldFuel,
  };
}
