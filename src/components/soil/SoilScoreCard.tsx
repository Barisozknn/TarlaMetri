import {
  Calendar,
  Building2,
  Layers,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  FileText,
  Wallet,
  Sprout,
} from 'lucide-react';
import type { SoilAnalysis } from '../../types';
import {
  SOIL_DEPTH_CLASS_LABELS,
  SOIL_DRAINAGE_CLASS_LABELS,
  SOIL_SLOPE_CLASS_LABELS,
  evaluateMicroElement,
  evaluateSoilAnalysis,
  evaluateSulfur,
  evaluateTotalNitrogen,
  parseMicroElementKey,
  type SoilRatingLevel,
} from '../../utils/soilEvaluator';

interface SoilScoreCardProps {
  analysis: SoilAnalysis;
  fieldName: string;
  onOpenAdvisor?: (analysis: SoilAnalysis) => void;
  onEdit?: (analysis: SoilAnalysis) => void;
  onDelete: (id: string) => void;
}

const LEVEL_STYLES: Record<
  SoilRatingLevel,
  {
    cardClass: string;
    badgeClass: string;
    icon: typeof CheckCircle2;
  }
> = {
  ideal: {
    cardClass: 'border-emerald-200 bg-emerald-50/50',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  warning: {
    cardClass: 'border-amber-200 bg-amber-50/60',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    icon: AlertTriangle,
  },
  critical: {
    cardClass: 'border-red-200 bg-red-50/60',
    badgeClass: 'bg-red-100 text-red-800 border-red-200',
    icon: AlertOctagon,
  },
};

export function SoilScoreCard({
  analysis,
  fieldName,
  onOpenAdvisor,
  onEdit,
  onDelete,
}: SoilScoreCardProps) {
  const evaluations = evaluateSoilAnalysis(analysis);
  const criticalCount = evaluations.filter((e) => e.level === 'critical').length;
  const warningCount = evaluations.filter((e) => e.level === 'warning').length;

  const overallBadge =
    criticalCount > 0
      ? {
          label: `${criticalCount} Kritik Değer`,
          cls: 'bg-red-100 text-red-800 border-red-200',
        }
      : warningCount > 0
        ? {
            label: `${warningCount} Dikkat Gerektiren`,
            cls: 'bg-amber-100 text-amber-900 border-amber-300',
          }
        : {
            label: 'Genel Durum İdeal',
            cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          };

  return (
    <article
      data-testid="soil-score-card"
      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
    >
      {/* Üst Bilgi */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-stone-900 sm:text-base">
              {fieldName}
            </h3>
            {evaluations.length > 0 && (
              <span
                className={[
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                  overallBadge.cls,
                ].join(' ')}
              >
                {overallBadge.label}
              </span>
            )}
            {analysis.texture && (
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700">
                Bünye: {analysis.texture}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1 font-medium text-stone-700">
              <Calendar className="h-3.5 w-3.5 text-emerald-700" />
              {new Date(analysis.analysisDate).toLocaleDateString('tr-TR')}
            </span>
            {analysis.labName && (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                {analysis.labName}
              </span>
            )}
            {analysis.sampleDepthCm && (
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" />
                {analysis.sampleDepthCm}
              </span>
            )}
            {analysis.costTry !== undefined && analysis.costTry > 0 && (
              <span
                data-testid="soil-card-cost"
                className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-800"
              >
                <Wallet className="h-3 w-3" />
                {analysis.costTry.toLocaleString('tr-TR')} TL
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenAdvisor && (
            <button
              type="button"
              onClick={() => onOpenAdvisor(analysis)}
              aria-label="Ürün ve gübre danışmanında aç"
              title="Ürün & Gübre Danışmanında Aç"
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <Sprout className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Danışman</span>
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(analysis)}
              aria-label="Toprak analizini düzenle"
              title="Analizi düzenle"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-2 text-xs font-semibold text-stone-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Düzenle</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(analysis.id)}
            aria-label="Toprak analizini sil"
            title="Analizi sil"
            className="rounded-xl border border-stone-200 p-2 text-stone-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Parametre Değerlendirme Kartları */}
      {evaluations.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {evaluations.map((ev) => {
            const style = LEVEL_STYLES[ev.level];
            const Icon = style.icon;
            return (
              <div
                key={ev.key}
                data-testid={`soil-param-${ev.key}`}
                className={['rounded-xl border p-3', style.cardClass].join(' ')}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-600">
                    {ev.label}
                  </span>
                  <span
                    className={[
                      'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                      style.badgeClass,
                    ].join(' ')}
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {ev.statusLabel}
                  </span>
                </div>

                <p className="mt-1.5 text-lg font-extrabold text-stone-900">
                  {ev.value.toLocaleString('tr-TR')}{' '}
                  <span className="text-xs font-semibold text-stone-500">
                    {ev.unit}
                  </span>
                </p>

                <p className="mt-1 text-[11px] leading-snug text-stone-600">
                  {ev.advice}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Opsiyonel Azot, Kükürt, Mikro Elementler & Arazi Özellikleri */}
      {(analysis.nitrogenPercent !== undefined ||
        analysis.sulfurPpm !== undefined ||
        analysis.soilDepthClass ||
        analysis.drainageClass ||
        analysis.slopeClass ||
        (analysis.microElements && Object.keys(analysis.microElements).length > 0)) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 text-xs">
          {analysis.nitrogenPercent !== undefined && (() => {
            const nEval = evaluateTotalNitrogen(analysis.nitrogenPercent);
            const nBadge = LEVEL_STYLES[nEval.level].badgeClass;
            return (
              <span
                className={[
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold',
                  nBadge,
                ].join(' ')}
              >
                Toplam Azot (N): %{analysis.nitrogenPercent.toLocaleString('tr-TR')} ·{' '}
                {nEval.statusLabel}
              </span>
            );
          })()}
          {analysis.sulfurPpm !== undefined && (() => {
            const sEval = evaluateSulfur(analysis.sulfurPpm);
            const sBadge = LEVEL_STYLES[sEval.level].badgeClass;
            return (
              <span
                title={`${sEval.advice} (${sEval.source})`}
                className={[
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold',
                  sBadge,
                ].join(' ')}
              >
                Kükürt (S): {analysis.sulfurPpm.toLocaleString('tr-TR')} ppm ·{' '}
                {sEval.statusLabel}
              </span>
            );
          })()}
          {analysis.soilDepthClass && (
            <span className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-semibold text-stone-700">
              Derinlik: {SOIL_DEPTH_CLASS_LABELS[analysis.soilDepthClass]}
            </span>
          )}
          {analysis.drainageClass && (
            <span className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-semibold text-stone-700">
              Drenaj: {SOIL_DRAINAGE_CLASS_LABELS[analysis.drainageClass]}
            </span>
          )}
          {analysis.slopeClass && (
            <span className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-semibold text-stone-700">
              Eğim: {SOIL_SLOPE_CLASS_LABELS[analysis.slopeClass]}
            </span>
          )}
          {analysis.microElements &&
            Object.entries(analysis.microElements).map(([elem, val]) => {
              const normalizedKey = parseMicroElementKey(elem);
              const microEval = normalizedKey
                ? evaluateMicroElement(normalizedKey, val)
                : null;
              return (
                <span
                  key={elem}
                  title={microEval ? `${microEval.advice} (${microEval.source})` : undefined}
                  className={[
                    'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold',
                    microEval
                      ? LEVEL_STYLES[microEval.level].badgeClass
                      : 'border-stone-200 bg-stone-100 text-stone-700',
                  ].join(' ')}
                >
                  {elem}: {val.toLocaleString('tr-TR')} ppm
                  {microEval ? ` · ${microEval.statusLabel}` : ''}
                </span>
              );
            })}
        </div>
      )}

      {/* Laboratuvar Tavsiyesi */}
      {analysis.recommendations && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-3 py-2 text-xs text-stone-700">
          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <div>
            <span className="font-bold text-emerald-950">Laboratuvar Tavsiyesi: </span>
            <span>{analysis.recommendations}</span>
          </div>
        </div>
      )}
    </article>
  );
}
