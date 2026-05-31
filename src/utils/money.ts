export function formatMoney(amount: number): string {
  return `¥${amount.toFixed(2)}`;
}

export function parseMoney(value: string): number {
  const normalized = value.trim().replace(/[¥,，\s]/g, '');
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

export function sumAmounts<T extends { amount: number }>(items: T[]): number {
  return items.reduce((total, item) => total + Number(item.amount || 0), 0);
}
