import type { Filters, Summary } from './labor';

// Endereco da API. Em outro PC/porta: crie apps/frontend/.env.local com VITE_API_URL=...
const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000';

export interface ApiMeta {
  period: { start: string; end: string };
  series: 'adjusted' | 'unadjusted';
  source: string;
}

export interface ApiState { code: string; name: string; region: string }
export interface ApiCity { code: number; name: string; state: string }
export interface ApiSector { code: string; name: string }

interface Totals { admissions: number; dismissals: number; balance: number }
interface MonthlyItem extends Totals { month: string }
interface Movements { items: MonthlyItem[]; totals: Totals }
interface Compare { series: { code: number; name: string; items: MonthlyItem[]; totals: Totals }[] }
interface Ranking { items: (Totals & { code: string | number; name: string })[] }

export interface LaborData {
  monthly: Summary[]; // name = mes (YYYY-MM)
  byCity: Summary[];
  bySector: Summary[];
  notice: string | null;
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, { signal });
  if (!response.ok) throw new Error(`API ${response.status} em ${path}`);
  return response.json() as Promise<T>;
}

export function fetchMeta(signal?: AbortSignal): Promise<ApiMeta> {
  return get('/api/meta', {}, signal);
}

export function fetchStates(signal?: AbortSignal): Promise<ApiState[]> {
  return get('/api/states', {}, signal);
}

export function fetchCities(state: string, query: string, signal?: AbortSignal): Promise<ApiCity[]> {
  const params: Record<string, string> = { limit: '200' };
  if (state !== 'all') params.state = state;
  if (query.trim().length >= 2) params.q = query.trim();
  return get('/api/cities', params, signal);
}

export function fetchSectors(signal?: AbortSignal): Promise<ApiSector[]> {
  return get('/api/sectors', {}, signal);
}

const summary = (name: string, value: Totals): Summary => ({
  name, admissions: value.admissions, dismissals: value.dismissals, balance: value.balance,
});

export function sumTotals(rows: Summary[]): Omit<Summary, 'name'> {
  return rows.reduce((sum, row) => ({
    admissions: sum.admissions + row.admissions,
    dismissals: sum.dismissals + row.dismissals,
    balance: sum.balance + row.balance,
  }), { admissions: 0, dismissals: 0, balance: 0 });
}

function sumByMonth(series: MonthlyItem[][]): Summary[] {
  const months = new Map<string, Summary>();
  for (const item of series.flat()) {
    const row = months.get(item.month) ?? summary(item.month, { admissions: 0, dismissals: 0, balance: 0 });
    row.admissions += item.admissions;
    row.dismissals += item.dismissals;
    row.balance += item.balance;
    months.set(item.month, row);
  }
  return [...months.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Busca tudo que o painel precisa. A planilha do CAGED NAO cruza municipio com setor,
 * entao os dados por municipio e por setor vem de consultas separadas.
 */
export async function fetchLabor(
  filters: Pick<Filters, 'start' | 'end' | 'state' | 'sector'>,
  cities: ApiCity[],
  signal?: AbortSignal,
  comparison = false,
): Promise<LaborData> {
  const period = { start: filters.start, end: filters.end };

  const cityData = async (): Promise<{ monthly: Summary[]; byCity: Summary[] }> => {
    if (comparison && cities.length === 0) return { monthly: [], byCity: [] };
    if (cities.length === 1) {
      const one = await get<Movements>('/api/movements', { ...period, city: String(cities[0].code) }, signal);
      return { monthly: one.items.map((i) => summary(i.month, i)), byCity: [summary(cities[0].name, one.totals)] };
    }
    if (cities.length > 1) {
      const many = await get<Compare>('/api/compare', { ...period, cities: cities.map((city) => city.code).join(',') }, signal);
      return {
        monthly: sumByMonth(many.series.map((s) => s.items)),
        byCity: many.series.map((s) => summary(s.name, s.totals)),
      };
    }

    const stateFilter: Record<string, string> = filters.state === 'all' ? {} : { state: filters.state };
    const level = filters.state === 'all' ? 'region' : 'city';
    const [movements, ranking] = await Promise.all([
      get<Movements>('/api/movements', { ...period, ...stateFilter }, signal),
      get<Ranking>('/api/ranking', { ...period, level, ...stateFilter, metric: 'balance', limit: '10' }, signal),
    ]);
    return {
      monthly: movements.items.map((item) => summary(item.month, item)),
      byCity: ranking.items.map((item) => summary(item.name, item)),
    };
  };

  const ranking = get<Ranking>('/api/ranking', { ...period, level: 'sector', limit: '10' }, signal);
  const [byCityResult, sectorRanking] = await Promise.all([cityData(), ranking]);

  let bySector = sectorRanking.items.map((item) => summary(item.name, item));
  if (filters.sector === 'all') {
    return { ...byCityResult, bySector, notice: bySector.length ? 'Os setores mostram o Brasil inteiro: a planilha do CAGED nao cruza municipio com setor.' : null };
  }

  // Setor escolhido: totais e serie mensal passam a ser do setor, no Brasil.
  const only = await get<Movements>('/api/movements', { ...period, sector: filters.sector }, signal);
  const sectorName = sectorRanking.items.find((sector) => sector.code === filters.sector)?.name;
  bySector = bySector.filter((row) => row.name === sectorName);
  return {
    monthly: only.items.map((i) => summary(i.month, i)),
    byCity: byCityResult.byCity,
    bySector,
    notice: 'Com um setor escolhido, indicadores e evolucao mensal sao do setor no Brasil inteiro (a planilha nao cruza municipio com setor). O grafico de municipios segue sem o filtro de setor.',
  };
}
