import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Field } from '../../types';
import { DEFAULT_HISTORY_FILTER } from '../../utils/historyFilter';
import { FilterBar } from '../reports/FilterBar';
import { SoilAnalysisView } from '../soil/SoilAnalysisView';
import {
  SearchableFieldMultiSelect,
  SearchableFieldSingleSelect,
} from './SearchableFieldPicker';

function makeManyFields(count: number): Field[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    return {
      id: `f-${num}`,
      customName: num === 12 ? 'Kışla Önü Tarla' : `Tarla ${num}`,
      ownershipType: 'own',
      currentCrop: num % 2 === 0 ? 'Buğday' : 'Ayçiçeği',
      color: '#eab308',
      calculatedAreaDekar: 10 + num,
      tkgmInfo: {
        mahalle: num <= 6 ? 'Hacıdanişment' : 'Veyseller',
        ada: String(100 + num),
        parsel: String(num),
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
      },
      center: [32.505, 37.875],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
  });
}

describe('SearchableFieldPicker — Hibrit (>10 Tarla) Aramalı ve Çoklu Seçici', () => {
  it('FilterBar ve SoilAnalysisView 10 tarlada hızlı görünüm, 11+ tarlada aramalı kompakt seçici açar', () => {
    const tenFields = makeManyFields(10);
    const twelveFields = makeManyFields(12);

    const { rerender } = render(
      <FilterBar
        fields={tenFields}
        seasons={[]}
        value={DEFAULT_HISTORY_FILTER}
        totalCount={10}
        matchedCount={10}
        onChange={vi.fn()}
      />,
    );

    // 10 tarlada hızlı butonlar görünür, kompakt seçici yok
    expect(screen.queryByTestId('filterbar-searchable-fields')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tarla 1' })).toBeInTheDocument();

    // 12 tarlada otomatik olarak aramalı kompakt seçiciye geçmeli
    rerender(
      <FilterBar
        fields={twelveFields}
        seasons={[]}
        value={DEFAULT_HISTORY_FILTER}
        totalCount={12}
        matchedCount={12}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByTestId('filterbar-searchable-fields')).toBeInTheDocument();

    // SoilAnalysisView 12 tarlada tekli aramalı seçici kullanmalı
    render(
      <SoilAnalysisView
        fields={twelveFields}
        analyses={[]}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );
    expect(screen.getByTestId('soil-searchable-field-select')).toBeInTheDocument();
  });

  it('çoklu seçicide isim/ada-parsel/köy araması ve ürüne göre toplu seçim çalışır', () => {
    const twelveFields = makeManyFields(12);
    const onChange = vi.fn();

    render(
      <SearchableFieldMultiSelect
        fields={twelveFields}
        selectedIds={[]}
        onChange={onChange}
      />,
    );

    // Pencereyi aç
    fireEvent.click(screen.getByRole('button', { name: 'Tarla seçiciyi aç' }));
    const searchInput = screen.getByLabelText('Tarla listesinde ara');

    // Ada/parsel ile arama (112/12 -> Kışla Önü Tarla)
    fireEvent.change(searchInput, { target: { value: '112/12' } });
    expect(screen.getByRole('checkbox', { name: /Kışla Önü Tarla/i })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Tarla 1\b/i })).not.toBeInTheDocument();

    // Seç
    fireEvent.click(screen.getByRole('checkbox', { name: /Kışla Önü Tarla/i }));
    expect(onChange).toHaveBeenCalledWith(['f-12']);

    // Aramayı temizleyip "Ürüne Göre -> Tüm Buğday (6)" ile toplu seçim
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ürüne Göre' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tüm Buğday (6)' }));
    expect(onChange).toHaveBeenCalledWith(['f-2', 'f-4', 'f-6', 'f-8', 'f-10', 'f-12']);
  });

  it('tekli seçicide arayıp tarla seçildiğinde değeri günceller ve pencereyi kapatır', () => {
    const twelveFields = makeManyFields(12);
    const onChange = vi.fn();

    render(
      <SearchableFieldSingleSelect
        fields={twelveFields}
        value="all"
        onChange={onChange}
        extraOptions={[{ value: 'all', label: 'Tüm Tarlalar (12)' }]}
        ariaLabel="Test tekli seçici"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Test tekli seçici' }));
    fireEvent.change(screen.getByLabelText('Tarla listesinde ara'), {
      target: { value: 'Kışla' },
    });
    fireEvent.click(screen.getByRole('option', { name: /Kışla Önü Tarla/i }));

    expect(onChange).toHaveBeenCalledWith('f-12');
    expect(screen.queryByTestId('searchable-field-picker-dialog')).not.toBeInTheDocument();
  });

  it('mobil klavye açıldığında tarla arama penceresini üstte sabitler ve 16px input ile zoom engeller', () => {
    const twelveFields = makeManyFields(12);
    render(
      <SearchableFieldMultiSelect
        fields={twelveFields}
        selectedIds={[]}
        onChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tarla seçiciyi aç' }));
    const dialog = screen.getByTestId('searchable-field-picker-dialog');
    expect(dialog.className).toContain('items-start');
    expect(dialog.className).not.toContain('items-end');
    expect(dialog.className).toContain('safe-area-modal-inset');

    const searchInput = screen.getByLabelText('Tarla listesinde ara');
    expect(searchInput.className).toContain('text-base');
  });

  it('tekli tarla arama penceresi de mobil durum çubuğu güvenli alan boşluğunu (safe-area-modal-inset) uygular', () => {
    const twelveFields = makeManyFields(12);
    render(
      <SearchableFieldSingleSelect
        fields={twelveFields}
        value="f-1"
        onChange={vi.fn()}
        ariaLabel="Tekli güvenli alan testi"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tekli güvenli alan testi' }));
    const dialog = screen.getByTestId('searchable-field-picker-dialog');
    expect(dialog.className).toContain('safe-area-modal-inset');
  });
});
