import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoney, sumAmounts } from './money';

describe('money utilities', () => {
  it('parses and formats money', () => {
    expect(parseMoney('¥1,280.50')).toBe(1280.5);
    expect(formatMoney(1280.5)).toBe('¥1280.50');
  });

  it('sums amounts defensively', () => {
    expect(sumAmounts([{ amount: 10 }, { amount: 2.5 }])).toBe(12.5);
  });
});
