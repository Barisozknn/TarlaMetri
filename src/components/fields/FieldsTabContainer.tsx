import { Suspense, lazy } from 'react';
import { Compass, Loader2, Sprout } from 'lucide-react';
import type { IrrigationMode } from '../../constants/agronomicStandards';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
  SoilAnalysis,
  SubsidyRecord,
} from '../../types';
import { FieldList } from './FieldList';

const CropProfitSimulatorPanel = lazy(() =>
  import('./CropProfitSimulatorPanel').then((m) => ({
    default: m.CropProfitSimulatorPanel,
  })),
);

export type FieldsSubTab = 'list' | 'simulator';

interface FieldsTabContainerProps {
  activeSubTab: FieldsSubTab;
  onChangeSubTab: (tab: FieldsSubTab) => void;
  fields: Field[];
  seasons: CropSeason[];
  activities: FieldActivity[];
  soilAnalyses: SoilAnalysis[];
  financialRecords: FinancialRecord[];
  subsidies?: SubsidyRecord[];
  simulatorPreset?: {
    fieldId?: string | null;
    cropId?: string | null;
    irrigationMode?: IrrigationMode;
  };
  onOpenImport: () => void;
  onStartDrawOnMap: () => void;
  onViewOnMap: (field: Field) => void;
  onAddActivity?: (field: Field) => void;
  onStartNewSeason?: (field: Field) => void;
  onMergeFields?: (fieldA: Field, fieldB: Field) => void;
  onDeleteField: (fieldId: string) => void;
}

export function FieldsTabContainer({
  activeSubTab,
  onChangeSubTab,
  fields,
  seasons,
  activities,
  soilAnalyses,
  financialRecords,
  subsidies = [],
  simulatorPreset,
  onOpenImport,
  onStartDrawOnMap,
  onViewOnMap,
  onAddActivity,
  onStartNewSeason,
  onMergeFields,
  onDeleteField,
}: FieldsTabContainerProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Alt-Sekme Geçişi: Tarlalarım | Ne Eksem? Simülatör */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          data-testid="fields-subtab-list"
          aria-pressed={activeSubTab === 'list'}
          onClick={() => onChangeSubTab('list')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm',
            activeSubTab === 'list'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <Sprout className="h-4 w-4" />
          <span>Tarlalarım</span>
          <span
            className={[
              'rounded-full px-2 py-0.5 text-[11px] font-extrabold',
              activeSubTab === 'list'
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-700',
            ].join(' ')}
          >
            {fields.length}
          </span>
        </button>

        <button
          type="button"
          data-testid="fields-subtab-simulator"
          aria-pressed={activeSubTab === 'simulator'}
          onClick={() => onChangeSubTab('simulator')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm',
            activeSubTab === 'simulator'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <Compass className="h-4 w-4" />
          <span>Ne Eksem? Simülatör</span>
        </button>
      </div>

      {activeSubTab === 'list' ? (
        <FieldList
          fields={fields}
          seasons={seasons}
          activities={activities}
          onOpenImport={onOpenImport}
          onStartDrawOnMap={onStartDrawOnMap}
          onViewOnMap={onViewOnMap}
          onAddActivity={onAddActivity}
          onStartNewSeason={onStartNewSeason}
          onMergeFields={onMergeFields}
          onDeleteField={onDeleteField}
        />
      ) : (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white px-6 py-12 text-xs font-semibold text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              Simülatör hazırlanıyor...
            </div>
          }
        >
          <CropProfitSimulatorPanel
            fields={fields}
            seasons={seasons}
            soilAnalyses={soilAnalyses}
            financialRecords={financialRecords}
            subsidies={subsidies}
            initialFieldId={simulatorPreset?.fieldId ?? null}
            initialCropId={simulatorPreset?.cropId ?? null}
            initialIrrigationMode={simulatorPreset?.irrigationMode}
          />
        </Suspense>
      )}
    </div>
  );
}
