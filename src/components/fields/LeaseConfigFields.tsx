import type { FieldLeaseInfo, LeaseType } from '../../types';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import { getEffectiveAnnualRentTry } from '../../utils/leaseCalculator';

interface LeaseConfigFieldsProps {
  value: FieldLeaseInfo | undefined;
  areaDekar: number;
  onChange: (next: FieldLeaseInfo | undefined) => void;
}

const SHARE_PRESETS = [25, 33.3, 50];

export function LeaseConfigFields({
  value,
  areaDekar,
  onChange,
}: LeaseConfigFieldsProps) {
  const leaseType: LeaseType = value?.leaseType ?? 'crop_share';
  const effectiveAnnualRent = getEffectiveAnnualRentTry(value, areaDekar);

  const handleTypeSwitch = (nextType: LeaseType) => {
    onChange({
      leaseType: nextType,
      landlordName: value?.landlordName,
      landlordSharePercent:
        nextType === 'crop_share' ? value?.landlordSharePercent ?? 33.3 : undefined,
      annualRentTry: nextType === 'fixed_cash' ? value?.annualRentTry : undefined,
      rentPerDekarTry: nextType === 'fixed_cash' ? value?.rentPerDekarTry : undefined,
    });
  };

  return (
    <div
      data-testid="lease-config-panel"
      className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/60 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase text-sky-900">
          İcar / Ortaklık Anlaşması (Opsiyonel)
        </span>
        <div className="inline-flex overflow-hidden rounded-lg border border-sky-200 bg-white p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => handleTypeSwitch('crop_share')}
            className={[
              'rounded-md px-2 py-1 transition',
              leaseType === 'crop_share'
                ? 'bg-sky-700 text-white'
                : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            Ortaklık (% Pay)
          </button>
          <button
            type="button"
            onClick={() => handleTypeSwitch('fixed_cash')}
            className={[
              'rounded-md px-2 py-1 transition',
              leaseType === 'fixed_cash'
                ? 'bg-sky-700 text-white'
                : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            Sabit İcar (TL)
          </button>
        </div>
      </div>

      {leaseType === 'crop_share' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-stone-600">
              Tarla Sahibi Payı:
            </span>
            {SHARE_PRESETS.map((pct) => {
              const active = value?.landlordSharePercent === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      leaseType: 'crop_share',
                      landlordSharePercent: pct,
                    })
                  }
                  className={[
                    'rounded-lg border px-2 py-0.5 text-[11px] font-bold transition',
                    active
                      ? 'border-sky-700 bg-sky-700 text-white'
                      : 'border-sky-200 bg-white text-sky-900 hover:bg-sky-100',
                  ].join(' ')}
                >
                  %{pct.toLocaleString('tr-TR')}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Tarla Sahibi Payı (%)
              </label>
              <input
                type="number"
                min="0"
                max="99"
                step="0.1"
                aria-label="Tarla sahibi ortaklık payı yüzde"
                value={value?.landlordSharePercent ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const num = raw ? Number(raw.replace(',', '.')) : undefined;
                  onChange({
                    ...value,
                    leaseType: 'crop_share',
                    landlordSharePercent:
                      num !== undefined && Number.isFinite(num) && num > 0 && num < 100
                        ? num
                        : undefined,
                  });
                }}
                placeholder="Örn: 33.3"
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Tarla Sahibi Adı (Opsiyonel)
              </label>
              <input
                type="text"
                maxLength={CLOUD_SCHEMA_LIMITS.LANDLORD_NAME_MAX}
                aria-label="Tarla sahibi adı"
                value={value?.landlordName ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    leaseType: 'crop_share',
                    landlordName: e.target.value || undefined,
                  })
                }
                placeholder="Örn: Ahmet Yılmaz"
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Yıllık Kira (TL)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                aria-label="Yıllık sabit kira TL"
                value={value?.annualRentTry ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const num = raw ? Number(raw.replace(',', '.')) : undefined;
                  onChange({
                    ...value,
                    leaseType: 'fixed_cash',
                    annualRentTry:
                      num !== undefined && Number.isFinite(num) && num > 0
                        ? num
                        : undefined,
                    rentPerDekarTry: undefined,
                  });
                }}
                placeholder="Örn: 15000"
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                veya Dekara (TL/da)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                aria-label="Dekara sabit kira TL"
                value={value?.rentPerDekarTry ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const num = raw ? Number(raw.replace(',', '.')) : undefined;
                  onChange({
                    ...value,
                    leaseType: 'fixed_cash',
                    rentPerDekarTry:
                      num !== undefined && Number.isFinite(num) && num > 0
                        ? num
                        : undefined,
                    annualRentTry: undefined,
                  });
                }}
                placeholder="Örn: 750"
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Tarla Sahibi
              </label>
              <input
                type="text"
                maxLength={CLOUD_SCHEMA_LIMITS.LANDLORD_NAME_MAX}
                aria-label="Tarla sahibi adı"
                value={value?.landlordName ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    leaseType: 'fixed_cash',
                    landlordName: e.target.value || undefined,
                  })
                }
                placeholder="Örn: Mehmet Bey"
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          {effectiveAnnualRent !== undefined && (
            <p className="text-[11px] font-semibold text-sky-900">
              Hesaplanan yıllık icar: {effectiveAnnualRent.toLocaleString('tr-TR')} TL
              {areaDekar > 0
                ? ` (${(Math.round((effectiveAnnualRent / areaDekar) * 100) / 100).toLocaleString('tr-TR')} TL/da)`
                : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
