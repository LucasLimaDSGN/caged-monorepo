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