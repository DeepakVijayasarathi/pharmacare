import { describe, expect, it } from 'vitest';

describe('dashboard formatting assumptions', () => {
  it('formats INR values for pharmacy reporting', () => {
    const formatter = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    });
    expect(formatter.format(12500)).toContain('12,500');
  });

  it('uses a thirty day alert boundary', () => {
    const today = new Date('2026-11-29T00:00:00.000Z');
    const boundary = new Date(today);
    boundary.setDate(boundary.getDate() + 30);
    expect(boundary.toISOString().slice(0, 10)).toBe('2026-12-29');
  });
});
