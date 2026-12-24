import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Field, Machine, MachineLog } from '../../types';
import { MachineryDashboard } from './MachineryDashboard';

const sampleFields: Field[] = [
  {
    id: 'f1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    color: '#eab308',
    calculatedAreaDekar: 50,
    geometry: {
      type: 'Polygon',
      coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
    },
    center: [26.555, 41.675],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const sampleMachines: Machine[] = [
  {
    id: 'm1',
    name: 'New Holland TD100D',
    machineType: 'tractor',
    brandModel: 'TD100D',
    meterUnit: 'hours',
    currentMeter: 1265,
    maintenanceInterval: 250,
    lastMaintenanceMeter: 1000,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const sampleLogs: MachineLog[] = [
  {
    id: 'log-1',
    machineId: 'm1',
    logType: 'fuel',
    date: '2026-04-05',
    meterReading: 1260,
    fuelLitres: 250,
    fuelPricePerLitre: 46,
    costTry: 11500,
    fieldId: 'f1',
    description: 'Pulluk sürümü mazotu',
    linkedFinancialRecordId: 'fin-1',
    createdAt: '2026-04-05T00:00:00Z',
    updatedAt: '2026-04-05T00:00:00Z',
  },
];

describe('MachineryDashboard — Faz 5 Traktör & Makine Bakım / Yakıt Arayüzü', () => {
  it('gecikmiş bakım uyarısını, dekara mazotu (L/da) gösterir ve yeni yakıt/makine kaydını kaydeder', async () => {
    const onSaveMachine = vi.fn().mockResolvedValue(undefined);
    const onDeleteMachine = vi.fn().mockResolvedValue(undefined);
    const onSaveLog = vi.fn().mockResolvedValue(undefined);
    const onDeleteLog = vi.fn().mockResolvedValue(undefined);

    render(
      <MachineryDashboard
        machines={sampleMachines}
        logs={sampleLogs}
        fields={sampleFields}
        onSaveMachine={onSaveMachine}
        onDeleteMachine={onDeleteMachine}
        onSaveLog={onSaveLog}
        onDeleteLog={onDeleteLog}
      />,
    );

    // 1265 >= 1000+250 -> 15 saat gecikmiş bakım uyarısı görünmeli
    expect(screen.getByTestId('machinery-maintenance-alert')).toHaveTextContent(
      /1 makinenin/i,
    );
    expect(screen.getByTestId('machine-maintenance-badge')).toHaveTextContent(
      /15 saat gecikti/i,
    );
    expect(screen.getByTestId('machinery-kpi-fuel')).toHaveTextContent('250');
    expect(screen.getByTestId('machinery-kpi-l-per-da')).toHaveTextContent('5');

    // Yakıt kaydı modalını aç, 100 L × 48 TL = 4800 TL otomatik hesapla ve kaydet
    fireEvent.click(screen.getByTestId('machinery-add-log-btn'));
    fireEvent.change(screen.getByLabelText('Mazot litre'), {
      target: { value: '100' },
    });
    fireEvent.change(screen.getByLabelText('Mazot litre fiyatı TL'), {
      target: { value: '48' },
    });
    expect(screen.getByLabelText('Toplam tutar TL')).toHaveValue(4800);

    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => {
      expect(onSaveLog).toHaveBeenCalledWith(
        expect.objectContaining({
          machineId: 'm1',
          logType: 'fuel',
          fuelLitres: 100,
          fuelPricePerLitre: 48,
          costTry: 4800,
          recordInFinance: true,
        }),
      );
    });

    // Yeni makine ekleme modalı
    fireEvent.click(screen.getByTestId('machinery-add-machine-btn'));
    fireEvent.change(screen.getByLabelText('Makine adı'), {
      target: { value: 'Tümosan 8095' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => {
      expect(onSaveMachine).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Tümosan 8095',
          machineType: 'tractor',
        }),
      );
    });
  });
});
