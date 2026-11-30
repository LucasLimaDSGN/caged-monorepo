export interface Filters {
  start: string;
  end: string;
  state: string;
  city: string;
  sector: string;
}

export interface Summary {
  name: string;
  admissions: number;
  dismissals: number;
  balance: number;
}

export interface CitySeriesInput {
  code: number;
  items: Summary[];
}

export interface PeriodTrend {
  direction: 'up' | 'down' | 'flat';
  change: number;
  percentage: number;
  start: string;
  end: string;
}

export const defaultFilters: Filters = {
  start: '2020-01', end: '2026-08', state: 'SP', city: 'all', sector: 'all',
};

export function previousYearMonth(month: string): string {
  return `${String(Number(month.slice(0, 4)) - 1).padStart(4, '0')}${month.slice(4)}`;
}

export function previousYearPeriod(start: string, end: string, availableStart: string, availableEnd: string): { start: string; end: string } | null {
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!validMonth.test(start) || !validMonth.test(end) || start > end) return null;
  const previousStart = previousYearMonth(start);
  const previousEnd = previousYearMonth(end);
  if (previousEnd < availableStart || previousStart > availableEnd) return null;
  return {
    start: previousStart < availableStart ? availableStart : previousStart,
    end: previousEnd > availableEnd ? availableEnd : previousEnd,
  };
}

export function compareMonthlyBalances(current: Summary[], previous: Summary[]): { name: string; current: number; previous: number | null }[] {
  const previousBalances = new Map(previous.map((row) => [row.name, row.balance]));
  return current.map((row) => ({
    name: row.name,
    current: row.balance,
    previous: previousBalances.get(previousYearMonth(row.name)) ?? null,
  }));
}

export function compareCitiesMonthly(current: CitySeriesInput[], previous: CitySeriesInput[]): Record<string, string | number | null>[] {
  const months = [...new Set(current.flatMap((city) => city.items.map((item) => item.name)))].sort();
  const previousByCity = new Map(previous.map((city) => [city.code, new Map(city.items.map((item) => [item.name, item.balance]))]));
  const currentByCity = new Map(current.map((city) => [city.code, new Map(city.items.map((item) => [item.name, item.balance]))]));
  return months.map((month) => {
    const row: Record<string, string | number | null> = { name: month };
    for (const city of current) {
      row[`current_${city.code}`] = currentByCity.get(city.code)?.get(month) ?? null;
      row[`previous_${city.code}`] = previousByCity.get(city.code)?.get(previousYearMonth(month)) ?? null;
    }
    return row;
  });
}

export function comparePeriodTrend(
  rows: Summary[],
  metric: keyof Omit<Summary, 'name'>,
): PeriodTrend | null {
  if (rows.length < 2) return null;

  const first = rows[0];
  const last = rows[rows.length - 1];
  if (first[metric] === 0) return null;

  const difference = last[metric] - first[metric];
  return {
    direction: difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat',
    change: difference,
    percentage: Math.abs(difference / Math.abs(first[metric])),
    start: first.name,
    end: last.name,
  };
}

export function forecastMovingAverage(
  rows: Summary[],
  horizon = 3,
  windowSize = 3,
): Summary[] {
  if (rows.length < windowSize || horizon < 1 || windowSize < 1) return [];

  const admissionsWindow = rows.slice(-windowSize).map((row) => row.admissions);
  const dismissalsWindow = rows.slice(-windowSize).map((row) => row.dismissals);
  const [lastYear, lastMonth] = rows[rows.length - 1].name.split('-').map(Number);
  const forecast: Summary[] = [];

  for (let offset = 1; offset <= horizon; offset += 1) {
    const monthIndex = lastYear * 12 + lastMonth - 1 + offset;
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex % 12 + 1;
    const admissions = Math.round(admissionsWindow.reduce((sum, value) => sum + value, 0) / admissionsWindow.length);
    const dismissals = Math.round(dismissalsWindow.reduce((sum, value) => sum + value, 0) / dismissalsWindow.length);
    forecast.push({
      name: `${year}-${String(month).padStart(2, '0')}`,
      admissions,
      dismissals,
      balance: admissions - dismissals,
    });
    admissionsWindow.push(admissions);
    dismissalsWindow.push(dismissals);
    admissionsWindow.shift();
    dismissalsWindow.shift();
  }

  return forecast;
}

export function toCsv(rows: Summary[]): string {
  const header = 'Localidade;Admissoes;Desligamentos;Saldo';
  return '\uFEFF' + [header, ...rows.map((row) =>
    `"${row.name.replaceAll('"', '""')}";${row.admissions};${row.dismissals};${row.balance}`,
  )].join('\r\n');
}