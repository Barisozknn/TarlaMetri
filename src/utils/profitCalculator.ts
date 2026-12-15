import type { CropSeason, Field, FinancialRecord } from '../types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface SharedAmountDistribution {
  fieldId: string;
  amountTry: number;
  quantityShare?: number;
}

/**
 * Ortak bir gideri (örn. toplu mazot) veya geliri seçilen tarlalara dekar oranında
 * kuruş şaşmadan dağıtır.
 */
export function distributeSharedFinancialAmount(
  fields: Pick<Field, 'id' | 'calculatedAreaDekar'>[],
  totalAmountTry: number,
  totalQuantity?: number,
): SharedAmountDistribution[] {
  const validFields = fields.filter((f) => f.calculatedAreaDekar > 0);
  if (validFields.length === 0 || !Number.isFinite(totalAmountTry) || totalAmountTry <= 0) {
    return [];
  }

  const totalDekar = validFields.reduce((s, f) => s + f.calculatedAreaDekar, 0);
  if (totalDekar <= 0) return [];

  const hasQty =
    totalQuantity !== undefined && Number.isFinite(totalQuantity) && totalQuantity > 0;

  let remainingAmount = round2(totalAmountTry);
  let remainingQty = hasQty ? round2(totalQuantity!) : 0;

  return validFields.map((field, index) => {
    const isLast = index === validFields.length - 1;
    const ratio = field.calculatedAreaDekar / totalDekar;

    const amountTry = isLast
      ? round2(Math.max(0, remainingAmount))
      : round2(totalAmountTry * ratio);
    remainingAmount = round2(remainingAmount - amountTry);

    let quantityShare: number | undefined;
    if (hasQty) {
      quantityShare = isLast
        ? round2(Math.max(0, remainingQty))
        : round2(totalQuantity! * ratio);
      remainingQty = round2(remainingQty - quantityShare);
    }

    return {
      fieldId: field.id,
      amountTry,
      quantityShare,
    };
  });
}

export interface FieldProfitabilityRow {
  fieldId: string;
  fieldName: string;
  cropName?: string;
  areaDekar: number;
  totalIncomeTry: number;
  totalExpenseTry: number;
  netProfitTry: number;
  profitMarginPercent: number | null;
  incomePerDekarTry: number;
  expensePerDekarTry: number;
  netProfitPerDekarTry: number;
  totalHarvestKg: number;
  breakevenCostPerKgTry: number | null;
}

export interface CategoryBreakdownRow {
  category: string;
  totalTry: number;
  percent: number;
  count: number;
}

export interface ProfitabilityReport {
  totalIncomeTry: number;
  totalExpenseTry: number;
  netProfitTry: number;
  profitMarginPercent: number | null;
  totalTrackedDekar: number;
  avgNetProfitPerDekarTry: number;
  generalIncomeTry: number;
  generalExpenseTry: number;
  fieldRows: FieldProfitabilityRow[];
  expenseByCategory: CategoryBreakdownRow[];
  incomeByCategory: CategoryBreakdownRow[];
}

/**
 * Filtrelenmiş finans kayıtları, tarlalar ve hasat verilerinden kapsamlı
 * tarla/dekar kârlılık ve 1 kg başabaş üretim maliyeti analizini hesaplar.
 */
export function calculateProfitability(
  fields: Field[],
  seasons: CropSeason[],
  records: FinancialRecord[],
): ProfitabilityReport {
  const actionableFields = fields.filter((f) => f.ownershipType !== 'neighbor');
  const fieldIdsSet = new Set(actionableFields.map((f) => f.id));

  let totalIncomeTry = 0;
  let totalExpenseTry = 0;
  let generalIncomeTry = 0;
  let generalExpenseTry = 0;

  const expenseCatMap = new Map<string, { total: number; count: number }>();
  const incomeCatMap = new Map<string, { total: number; count: number }>();
  const fieldFinanceMap = new Map<string, { income: number; expense: number }>();

  for (const rec of records) {
    if (!Number.isFinite(rec.amountTry) || rec.amountTry <= 0) continue;

    if (rec.recordType === 'income') {
      totalIncomeTry += rec.amountTry;
      const cat = incomeCatMap.get(rec.category) ?? { total: 0, count: 0 };
      cat.total += rec.amountTry;
      cat.count += 1;
      incomeCatMap.set(rec.category, cat);

      if (rec.fieldId && fieldIdsSet.has(rec.fieldId)) {
        const entry = fieldFinanceMap.get(rec.fieldId) ?? { income: 0, expense: 0 };
        entry.income += rec.amountTry;
        fieldFinanceMap.set(rec.fieldId, entry);
      } else {
        generalIncomeTry += rec.amountTry;
      }
    } else {
      totalExpenseTry += rec.amountTry;
      const cat = expenseCatMap.get(rec.category) ?? { total: 0, count: 0 };
      cat.total += rec.amountTry;
      cat.count += 1;
      expenseCatMap.set(rec.category, cat);

      if (rec.fieldId && fieldIdsSet.has(rec.fieldId)) {
        const entry = fieldFinanceMap.get(rec.fieldId) ?? { income: 0, expense: 0 };
        entry.expense += rec.amountTry;
        fieldFinanceMap.set(rec.fieldId, entry);
      } else {
        generalExpenseTry += rec.amountTry;
      }
    }
  }

  // Her tarla için toplam hasat miktarı (kg)
  const harvestKgByField = new Map<string, number>();
  for (const season of seasons) {
    if (season.totalYieldKg && season.totalYieldKg > 0) {
      harvestKgByField.set(
        season.fieldId,
        (harvestKgByField.get(season.fieldId) ?? 0) + season.totalYieldKg,
      );
    }
  }

  const fieldRows: FieldProfitabilityRow[] = actionableFields
    .map((field) => {
      const fin = fieldFinanceMap.get(field.id) ?? { income: 0, expense: 0 };
      const income = round2(fin.income);
      const expense = round2(fin.expense);
      const net = round2(income - expense);
      const area = field.calculatedAreaDekar > 0 ? field.calculatedAreaDekar : 0;
      const harvestKg = round2(harvestKgByField.get(field.id) ?? 0);

      return {
        fieldId: field.id,
        fieldName: field.customName,
        cropName: field.currentCrop,
        areaDekar: area,
        totalIncomeTry: income,
        totalExpenseTry: expense,
        netProfitTry: net,
        profitMarginPercent: income > 0 ? round2((net / income) * 100) : null,
        incomePerDekarTry: area > 0 ? round2(income / area) : 0,
        expensePerDekarTry: area > 0 ? round2(expense / area) : 0,
        netProfitPerDekarTry: area > 0 ? round2(net / area) : 0,
        totalHarvestKg: harvestKg,
        breakevenCostPerKgTry:
          harvestKg > 0 && expense > 0 ? round2(expense / harvestKg) : null,
      };
    })
    .filter((row) => row.totalIncomeTry > 0 || row.totalExpenseTry > 0)
    .sort((a, b) => b.netProfitPerDekarTry - a.netProfitPerDekarTry);

  const totalIncomeRounded = round2(totalIncomeTry);
  const totalExpenseRounded = round2(totalExpenseTry);
  const netProfitRounded = round2(totalIncomeRounded - totalExpenseRounded);
  const totalTrackedDekar = round2(
    actionableFields.reduce((s, f) => s + Math.max(f.calculatedAreaDekar, 0), 0),
  );

  const toCategoryRows = (
    map: Map<string, { total: number; count: number }>,
    grandTotal: number,
  ): CategoryBreakdownRow[] =>
    Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        totalTry: round2(info.total),
        percent: grandTotal > 0 ? round2((info.total / grandTotal) * 100) : 0,
        count: info.count,
      }))
      .sort((a, b) => b.totalTry - a.totalTry);

  return {
    totalIncomeTry: totalIncomeRounded,
    totalExpenseTry: totalExpenseRounded,
    netProfitTry: netProfitRounded,
    profitMarginPercent:
      totalIncomeRounded > 0
        ? round2((netProfitRounded / totalIncomeRounded) * 100)
        : null,
    totalTrackedDekar,
    avgNetProfitPerDekarTry:
      totalTrackedDekar > 0 ? round2(netProfitRounded / totalTrackedDekar) : 0,
    generalIncomeTry: round2(generalIncomeTry),
    generalExpenseTry: round2(generalExpenseTry),
    fieldRows,
    expenseByCategory: toCategoryRows(expenseCatMap, totalExpenseRounded),
    incomeByCategory: toCategoryRows(incomeCatMap, totalIncomeRounded),
  };
}
