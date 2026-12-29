import { describe, it, expect } from 'vitest';
import type { Field, Machine, MachineLog } from '../types';
import {
  computeMachineryAnalytics,
  evaluateMachineMaintenance,
} from './machineryCalculator';

const fields: Field[] = [
  {
    id: 'f1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    color: '#eab308',
    calculatedAreaDekar: 60,
    geometry: {
      type: 'Polygon',
      coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
    },
    center: [26.555, 41.675],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f2',
    customName: 'Köy Önü Tarla',
    ownershipType: 'rented',
    color: '#38bdf8',
    calculatedAreaDekar: 40,
    geometry: {
      type: 'Polygon',
      coordinates: [[[26.57, 41.67], [26.58, 41.67], [26.58, 41.68], [26.57, 41.67]]],
    },
    center: [26.575, 41.675],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const tractorOk: Machine = {
  id: 'm1',
  name: 'New Holland TD100D',
  machineType: 'tractor',
  meterUnit: 'hours',
  currentMeter: 1100,
  maintenanceInterval: 250,
  lastMaintenanceMeter: 1000,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const tractorDueSoon: Machine = {
  ...tractorOk,
  id: 'm2',
  name: 'Tümosan 8095',
  currentMeter: 1225, // 1250'ye 25 saat kaldı -> due_soon
  lastMaintenanceMeter: 1000,
};

const tractorOverdue: Machine = {
  ...tractorOk,
  id: 'm3',
  name: 'Massey Ferguson 5455',
  currentMeter: 1270, // 20 saat gecikti -> overdue
  lastMaintenanceMeter: 1000,
};

describe('machineryCalculator — Bakım Hatırlatıcı ve Dekara Mazot (L/da) Testleri', () => {
  it('makine bakım durumlarını (iyi, yaklaşıyor, gecikmiş) doğru sınıflandırır', () => {
    const ok = evaluateMachineMaintenance(tractorOk);
    expect(ok.status).toBe('ok');
    expect(ok.remainingToMaintenance).toBe(150);
    expect(ok.progressPercent).toBe(40);

    const soon = evaluateMachineMaintenance(tractorDueSoon);
    expect(soon.status).toBe('due_soon');
    expect(soon.remainingToMaintenance).toBe(25);
    expect(soon.label).toContain('25 saat kaldı');

    const overdue = evaluateMachineMaintenance(tractorOverdue);
    expect(overdue.status).toBe('overdue');
    expect(overdue.remainingToMaintenance).toBe(-20);
    expect(overdue.label).toContain('20 saat gecikti');
  });

  it('toplam mazot, dekara ortalama mazot (L/da), saat başı tüketim ve tarla bazlı mazotu doğru hesaplar', () => {
    const logs: MachineLog[] = [
      {
        id: 'l1',
        machineId: 'm1',
        logType: 'fuel',
        date: '2026-03-01',
        meterReading: 1050,
        fuelLitres: 300,
        fuelPricePerLitre: 45,
        costTry: 13500,
        fieldId: 'f1',
        description: 'Sürüm mazotu',
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
      {
        id: 'l2',
        machineId: 'm1',
        logType: 'fuel',
        date: '2026-03-15',
        meterReading: 1100,
        fuelLitres: 200,
        fuelPricePerLitre: 45,
        costTry: 9000,
        fieldId: 'f2',
        description: 'Ekim mazotu',
        createdAt: '2026-03-15T00:00:00Z',
        updatedAt: '2026-03-15T00:00:00Z',
      },
      {
        id: 'l3',
        machineId: 'm1',
        logType: 'repair',
        date: '2026-03-20',
        costTry: 4500,
        description: 'Hidrolik hortum değişimi',
        createdAt: '2026-03-20T00:00:00Z',
        updatedAt: '2026-03-20T00:00:00Z',
      },
    ];

    const analytics = computeMachineryAnalytics(
      [tractorOk, tractorDueSoon, tractorOverdue],
      logs,
      fields,
    );

    expect(analytics.totalFarmDekar).toBe(100);
    expect(analytics.totalFuelLitres).toBe(500);
    expect(analytics.avgFuelLitresPerDekar).toBe(5); // 500 L / 100 da = 5 L/da
    expect(analytics.avgFuelPricePerLitre).toBe(45);
    expect(analytics.totalFuelCostTry).toBe(22500);
    expect(analytics.totalRepairCostTry).toBe(4500);
    expect(analytics.totalCostTry).toBe(27000);
    expect(analytics.overdueCount).toBe(1);
    expect(analytics.dueSoonCount).toBe(1);

    // Geciken makine sıralamada en üstte olmalı
    expect(analytics.perMachine[0].machine.id).toBe('m3');
    const m1Summary = analytics.perMachine.find((p) => p.machine.id === 'm1')!;
    // 500 L / (1100 - 1050 = 50 saat) = 10 L/saat
    expect(m1Summary.avgFuelPerHour).toBe(10);

    // Tarla bazlı mazot: f1 = 300/60 = 5 L/da, f2 = 200/40 = 5 L/da
    expect(analytics.perFieldFuel).toHaveLength(2);
    expect(analytics.perFieldFuel[0].litresPerDekar).toBe(5);
  });

  it('yıl sayaç birimli ekipmanların bakım durumlarını (iyi, yaklaşıyor, gecikmiş) doğru hesaplar', () => {
    const implementOk: Machine = {
      id: 'eq-1',
      name: '5li Pulluk',
      machineType: 'implement',
      meterUnit: 'years',
      currentMeter: 2026,
      maintenanceInterval: 1,
      lastMaintenanceMeter: 2026,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const sprayerDueSoon: Machine = {
      ...implementOk,
      id: 'eq-2',
      name: '1000 L Holder',
      machineType: 'sprayer',
      currentMeter: 1.8,
      maintenanceInterval: 2,
      lastMaintenanceMeter: 0,
    };

    const seederOverdue: Machine = {
      ...implementOk,
      id: 'eq-3',
      name: 'Havalı Mibzer',
      machineType: 'seeder',
      currentMeter: 2027,
      maintenanceInterval: 1,
      lastMaintenanceMeter: 2025,
    };

    const ok = evaluateMachineMaintenance(implementOk);
    expect(ok.status).toBe('ok');
    expect(ok.unitLabel).toBe('yıl');
    expect(ok.remainingToMaintenance).toBe(1);
    expect(ok.label).toContain('1 yıl kaldı');

    const soon = evaluateMachineMaintenance(sprayerDueSoon);
    expect(soon.status).toBe('due_soon');
    expect(soon.unitLabel).toBe('yıl');
    expect(soon.remainingToMaintenance).toBe(0.2);
    expect(soon.label).toContain('0,2 yıl kaldı');

    const overdue = evaluateMachineMaintenance(seederOverdue);
    expect(overdue.status).toBe('overdue');
    expect(overdue.unitLabel).toBe('yıl');
    expect(overdue.remainingToMaintenance).toBe(-1);
    expect(overdue.label).toContain('1 yıl gecikti');

    const analytics = computeMachineryAnalytics(
      [implementOk, sprayerDueSoon, seederOverdue],
      [],
      fields,
    );
    expect(analytics.overdueCount).toBe(1);
    expect(analytics.dueSoonCount).toBe(1);
    expect(analytics.perMachine.every((p) => p.avgFuelPerHour === null)).toBe(true);
  });
});
