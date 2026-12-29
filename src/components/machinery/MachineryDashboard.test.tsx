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
          color: undefined,
        }),
      );
    });
  });

  it('traktör seçildiğinde opsiyonel renk seçiciyi gösterir, seçilen renkle kaydeder ve kartı o renkte gösterir', async () => {
    const onSaveMachine = vi.fn().mockResolvedValue(undefined);
    const coloredTractor: Machine = {
      ...sampleMachines[0],
      color: '#1d4ed8',
    };

    render(
      <MachineryDashboard
        machines={[coloredTractor]}
        logs={sampleLogs}
        fields={sampleFields}
        onSaveMachine={onSaveMachine}
        onDeleteMachine={vi.fn().mockResolvedValue(undefined)}
        onSaveLog={vi.fn().mockResolvedValue(undefined)}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Eklenen traktör kartı seçilen renkle görüntülenmeli
    const card = screen.getByTestId('machine-card');
    expect(card).toHaveAttribute('data-tractor-color', '#1d4ed8');
    expect(screen.getByTestId('machine-color-bar')).toHaveStyle({
      backgroundColor: '#1d4ed8',
    });
    expect(screen.getByTestId('machine-tractor-color-badge')).toHaveStyle({
      backgroundColor: '#1d4ed8',
    });

    // Yeni traktör ekle modalında renk seçici açık olmalı, yıl seçeneği olmamalı
    fireEvent.click(screen.getByTestId('machinery-add-machine-btn'));
    expect(screen.getByTestId('tractor-color-picker')).toBeInTheDocument();

    const unitSelect = screen.getByLabelText('Sayaç birimi');
    expect(unitSelect).not.toHaveTextContent('Yıl (yıl)');

    fireEvent.change(screen.getByLabelText('Makine adı'), {
      target: { value: 'Massey Ferguson 5455' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: /Traktör rengi: Kırmızı/i,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(onSaveMachine).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Massey Ferguson 5455',
          machineType: 'tractor',
          color: '#dc2626',
          meterUnit: 'hours',
        }),
      );
    });
  });

  it('traktör ve biçerdöver dışındaki ekipmanlarda yıl sayaç birimini sunar ve renk seçiciyi gizler', async () => {
    const onSaveMachine = vi.fn().mockResolvedValue(undefined);

    render(
      <MachineryDashboard
        machines={sampleMachines}
        logs={[]}
        fields={sampleFields}
        onSaveMachine={onSaveMachine}
        onDeleteMachine={vi.fn().mockResolvedValue(undefined)}
        onSaveLog={vi.fn().mockResolvedValue(undefined)}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    fireEvent.click(screen.getByTestId('machinery-add-machine-btn'));

    // Biçerdöver seçilince renk seçici gizlenmeli ve yıl seçeneği çıkmamalı
    fireEvent.change(screen.getByLabelText('Makine türü'), {
      target: { value: 'harvester' },
    });
    expect(screen.queryByTestId('tractor-color-picker')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Sayaç birimi')).not.toHaveTextContent(
      'Yıl (yıl)',
    );

    // Toprak işleme ekipmanı seçilince yıl seçeneği görünmeli
    fireEvent.change(screen.getByLabelText('Makine türü'), {
      target: { value: 'implement' },
    });
    expect(screen.queryByTestId('tractor-color-picker')).not.toBeInTheDocument();
    const unitSelect = screen.getByLabelText('Sayaç birimi');
    expect(unitSelect).toHaveTextContent('Yıl (yıl)');

    fireEvent.change(unitSelect, { target: { value: 'years' } });
    expect(screen.getByLabelText('Bakım periyodu')).toHaveValue(1);

    fireEvent.change(screen.getByLabelText('Makine adı'), {
      target: { value: '5li Pulluk' },
    });
    fireEvent.change(screen.getByLabelText('Güncel sayaç'), {
      target: { value: '2026' },
    });
    fireEvent.change(screen.getByLabelText('Son bakım sayacı'), {
      target: { value: '2025' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(onSaveMachine).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '5li Pulluk',
          machineType: 'implement',
          color: undefined,
          meterUnit: 'years',
          currentMeter: 2026,
          lastMaintenanceMeter: 2025,
          maintenanceInterval: 1,
        }),
      );
    });
  });
});
