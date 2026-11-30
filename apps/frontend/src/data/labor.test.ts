import { describe, expect, it } from 'vitest';
import { compareCitiesMonthly, compareMonthlyBalances, comparePeriodTrend, defaultFilters, forecastMovingAverage, previousYearPeriod, toCsv } from './labor';

describe('helpers do painel', () => {
  it('desloca o intervalo exatamente um ano, inclusive entre anos, e respeita a cobertura', () => {
    expect(previousYearPeriod('2025-11', '2026-03', '2020-01', '2026-08'))
      .toEqual({ start: '2024-11', end: '2025-03' });
    expect(previousYearPeriod('2020-01', '2020-03', '2020-01', '2026-08')).toBeNull();
    expect(previousYearPeriod('2020-01', '2022-03', '2020-01', '2026-08'))
      .toEqual({ start: '2020-01', end: '2021-03' });
    expect(previousYearPeriod('2025-04', '2025-02', '2020-01', '2026-08')).toBeNull();
  });

  it('alinha meses ao ano anterior, incluindo virada de ano e meses ausentes', () => {
    const row = (name: string, balance: number) => ({ name, balance, admissions: 0, dismissals: 0 });
    expect(compareMonthlyBalances(
      [row('2025-12', 8), row('2026-01', -3), row('2026-02', 7)],
      [row('2024-12', 0), row('2025-01', 10)],
    )).toEqual([
      { name: '2025-12', current: 8, previous: 0 },
      { name: '2026-01', current: -3, previous: 10 },
      { name: '2026-02', current: 7, previous: null },
    ]);
  });

  it('mantem os saldos de cada municipio e periodo separados mes a mes', () => {
    const row = (name: string, balance: number) => ({ name, balance, admissions: 0, dismissals: 0 });
    const current = [
      { code: 1, items: [row('2025-01', 10), row('2025-02', -4)] },
      { code: 2, items: [row('2025-01', 20), row('2025-02', 0)] },
    ];
    const previous = [
      { code: 1, items: [row('2024-01', 3), row('2024-02', 7)] },
      { code: 2, items: [row('2024-01', -2)] },
    ];
    expect(compareCitiesMonthly(current, previous)).toEqual([
      { name: '2025-01', current_1: 10, previous_1: 3, current_2: 20, previous_2: -2 },
      { name: '2025-02', current_1: -4, previous_1: 7, current_2: 0, previous_2: null },
    ]);
  });

  it('usa o periodo real atual como fallback e inicia em Sao Paulo', () => {
    expect(defaultFilters).toEqual({
      start: '2020-01', end: '2026-08', state: 'SP', city: 'all', sector: 'all',
    });
  });

  it('compara a primeira e ultima competencia sem inventar uma base para periodos curtos', () => {
    const rows = [
      { name: '2025-01', admissions: 100, dismissals: 80, balance: 20 },
      { name: '2025-02', admissions: 120, dismissals: 90, balance: 30 },
      { name: '2025-03', admissions: 80, dismissals: 100, balance: -20 },
    ];

    expect(comparePeriodTrend(rows, 'admissions')).toEqual({
      direction: 'down', change: -20, percentage: 0.2, start: '2025-01', end: '2025-03',
    });
    expect(comparePeriodTrend(rows, 'balance')).toEqual({
      direction: 'down', change: -40, percentage: 2, start: '2025-01', end: '2025-03',
    });
    expect(comparePeriodTrend(rows.slice(0, 1), 'admissions')).toBeNull();
    expect(comparePeriodTrend([
      { name: '2025-01', admissions: 0, dismissals: 0, balance: 0 }, rows[1],
    ], 'admissions')).toBeNull();
  });

  it('projeta tres competencias por media movel sem quebrar a virada do ano', () => {
    const forecast = forecastMovingAverage([
      { name: '2025-11', admissions: 100, dismissals: 70, balance: 30 },
      { name: '2025-12', admissions: 200, dismissals: 150, balance: 50 },
      { name: '2026-01', admissions: 300, dismissals: 210, balance: 90 },
    ]);

    expect(forecast.map((row) => row.name)).toEqual(['2026-02', '2026-03', '2026-04']);
    expect(forecast[0]).toEqual({ name: '2026-02', admissions: 200, dismissals: 143, balance: 57 });
    expect(forecast[0].balance).toBe(forecast[0].admissions - forecast[0].dismissals);
    expect(forecastMovingAverage([], 3, 3)).toEqual([]);
  });

  it('exporta valores e escapa aspas no CSV', () => {
    const csv = toCsv([{ name: 'Local "A"', admissions: 20, dismissals: 12, balance: 8 }]);
    expect(csv).toContain('"Local ""A""";20;12;8');
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });
});