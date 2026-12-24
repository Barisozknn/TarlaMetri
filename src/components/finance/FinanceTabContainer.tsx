import { useState } from 'react';
import { Landmark, Wallet } from 'lucide-react';
import type {
  BulkSubsidyInput,
  SaveSubsidyRecordInput,
} from '../../db/database';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  FinancialRecordType,
  SubsidyRecord,
  SubsidyStatus,
} from '../../types';
import { FinanceDashboard } from './FinanceDashboard';
import { SubsidyDashboard } from './SubsidyDashboard';

type FinanceSubTab = 'ledger' | 'subsidies';

interface FinanceTabContainerProps {
  fields: Field[];
  seasons: CropSeason[];
  records: FinancialRecord[];
  subsidies: SubsidyRecord[];
  onOpenNewRecord: (type: FinancialRecordType, fieldId?: string) => void;
  onDeleteRecord: (id: string) => void;
  onUpdateRecordSeason?: (recordId: string, seasonId?: string) => void;
  onSaveSubsidy: (input: SaveSubsidyRecordInput) => Promise<void>;
  onCreateBulkSubsidies: (input: BulkSubsidyInput) => Promise<void>;
  onUpdateSubsidyStatus: (id: string, status: SubsidyStatus) => Promise<void>;
  onTransferSubsidyToFinance: (subsidyId: string) => Promise<void>;
  onDeleteSubsidy: (id: string) => Promise<void>;
}

export function FinanceTabContainer({
  fields,
  seasons,
  records,
  subsidies,
  onOpenNewRecord,
  onDeleteRecord,
  onUpdateRecordSeason,
  onSaveSubsidy,
  onCreateBulkSubsidies,
  onUpdateSubsidyStatus,
  onTransferSubsidyToFinance,
  onDeleteSubsidy,
}: FinanceTabContainerProps) {
  const [activeSubTab, setActiveSubTab] = useState<FinanceSubTab>('ledger');

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Alt Sekme Geçişi: Gelir & Gider | Tarım Destekleri (ÇKS) */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          data-testid="finance-subtab-ledger"
          aria-pressed={activeSubTab === 'ledger'}
          onClick={() => setActiveSubTab('ledger')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm',
            activeSubTab === 'ledger'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <Wallet className="h-4 w-4" />
          <span>Gelir &amp; Gider</span>
          <span
            className={[
              'rounded-full px-2 py-0.5 text-[11px] font-extrabold',
              activeSubTab === 'ledger'
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-700',
            ].join(' ')}
          >
            {records.length}
          </span>
        </button>

        <button
          type="button"
          data-testid="finance-subtab-subsidies"
          aria-pressed={activeSubTab === 'subsidies'}
          onClick={() => setActiveSubTab('subsidies')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm',
            activeSubTab === 'subsidies'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <Landmark className="h-4 w-4" />
          <span>Tarım Destekleri (ÇKS)</span>
          <span
            className={[
              'rounded-full px-2 py-0.5 text-[11px] font-extrabold',
              activeSubTab === 'subsidies'
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-700',
            ].join(' ')}
          >
            {subsidies.length}
          </span>
        </button>
      </div>

      {activeSubTab === 'ledger' ? (
        <FinanceDashboard
          fields={fields}
          seasons={seasons}
          records={records}
          onOpenNewRecord={onOpenNewRecord}
          onDeleteRecord={onDeleteRecord}
          onUpdateRecordSeason={onUpdateRecordSeason}
        />
      ) : (
        <SubsidyDashboard
          fields={fields}
          seasons={seasons}
          subsidies={subsidies}
          onSaveSubsidy={onSaveSubsidy}
          onCreateBulkSubsidies={onCreateBulkSubsidies}
          onUpdateStatus={onUpdateSubsidyStatus}
          onTransferToFinance={onTransferSubsidyToFinance}
          onDeleteSubsidy={onDeleteSubsidy}
        />
      )}
    </div>
  );
}
