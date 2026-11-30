import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCities, fetchCitiesSeries, fetchCitySeries, fetchLabor, type ApiCity } from './api';

const month = (m: string, admissions: number, dismissals: number) =>
  ({ month: m, admissions, dismissals, balance: admissions - dismissals });

function mockApi(routes: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    const path = new URL(url).pathname;
    return path in routes
      ? { ok: true, status: 200, json: async () => routes[path] }
      : { ok: false, status: 422, json: async () => ({}) };
  }));
  return calls;
}

const compare = { series: [
  { code: 350950, name: 'Campinas', items: [month('2025-01', 10, 4), month('2025-02', 12, 6)], totals: { admissions: 22, dismissals: 10, balance: 12 } },
  { code: 355030, name: 'Sao Paulo', items: [month('2025-01', 100, 90), month('2025-02', 120, 80)], totals: { admissions: 220, dismissals: 170, balance: 50 } },
] };
const ranking = { items: [
  { code: 'SERV', name: 'Servicos', admissions: 500, dismissals: 400, balance: 100 },
  { code: 'IND', name: 'Industria geral', admissions: 300, dismissals: 310, balance: -10 },
] };
const sectors = { '/api/sectors': [
  { code: 'SERV', name: 'Servicos' }, { code: 'IND', name: 'Industria geral' },
] };
const campinas: ApiCity = { code: 350950, name: 'Campinas', state: 'SP' };
const saoPaulo: ApiCity = { code: 355030, name: 'Sao Paulo', state: 'SP' };

afterEach(() => vi.unstubAllGlobals());

describe('fetchLabor', () => {
  it('consulta o saldo do municipio no periodo anterior sem aplicar setor', async () => {
    const calls = mockApi({
      '/api/movements': { items: [month('2024-01', 20, 25)], totals: { admissions: 20, dismissals: 25, balance: -5 } },
    });
    await expect(fetchCitySeries(350950, '2024-01', '2024-03')).resolves.toEqual([
      { name: '2024-01', admissions: 20, dismissals: 25, balance: -5 },
    ]);
    const url = new URL(calls[0]);
    expect(url.searchParams.get('city')).toBe('350950');
    expect(url.searchParams.get('start')).toBe('2024-01');
    expect(url.searchParams.get('end')).toBe('2024-03');
    expect(url.searchParams.has('sector')).toBe(false);
  });

  it('nao transforma um periodo anterior sem dados em saldo zero', async () => {
    mockApi({ '/api/movements': { items: [], totals: { admissions: 0, dismissals: 0, balance: 0 } } });
    await expect(fetchCitySeries(350950, '2024-01', '2024-03')).resolves.toEqual([]);
  });

  it('soma os municipios por mes e usa nomes de setor do front', async () => {
    mockApi({ ...sectors, '/api/compare': compare, '/api/ranking': ranking });
    const data = await fetchLabor({ start: '2025-01', end: '2025-02', state: 'SP', sector: 'all' }, [campinas, saoPaulo]);
    expect(data.monthly).toEqual([
      { name: '2025-01', admissions: 110, dismissals: 94, balance: 16 },
      { name: '2025-02', admissions: 132, dismissals: 86, balance: 46 },
    ]);
    expect(data.byCity.map((row) => row.name)).toEqual(['Campinas', 'Sao Paulo']);
    expect(data.citySeries.map((city) => [city.code, city.items[0].balance])).toEqual([[350950, 6], [355030, 10]]);
    expect(data.bySector.map((row) => row.name)).toEqual(['Servicos', 'Industria geral']);
  });

  it('com um municipio usa /movements (o /compare exige dois ou mais)', async () => {
    const calls = mockApi({
      ...sectors,
      '/api/movements': { items: [month('2025-01', 10, 4)], totals: { admissions: 10, dismissals: 4, balance: 6 } },
      '/api/ranking': ranking,
    });
    const data = await fetchLabor({ start: '2025-01', end: '2025-01', state: 'SP', sector: 'all' }, [campinas]);
    expect(calls.some((url) => url.includes('/api/movements') && url.includes('city=350950'))).toBe(true);
    expect(data.byCity).toEqual([{ name: 'Campinas', admissions: 10, dismissals: 4, balance: 6 }]);
    expect(data.citySeries[0].items[0].balance).toBe(6);
  });

  it('consulta as séries anteriores de cada município sem somá-las', async () => {
    const calls = mockApi({ '/api/compare': compare });
    const result = await fetchCitiesSeries([campinas, saoPaulo], '2024-01', '2024-02');
    expect(result.map((city) => [city.code, city.items[0].balance])).toEqual([[350950, 6], [355030, 10]]);
    const url = new URL(calls[0]);
    expect(url.searchParams.get('cities')).toBe('350950,355030');
    expect(url.searchParams.get('start')).toBe('2024-01');
    expect(url.searchParams.has('sector')).toBe(false);
  });

  it('consulta o ano anterior de um município sem usar a rota de comparação', async () => {
    const calls = mockApi({
      '/api/movements': { items: [month('2024-01', 10, 4)], totals: { admissions: 10, dismissals: 4, balance: 6 } },
    });
    const result = await fetchCitiesSeries([campinas], '2024-01', '2024-01');
    expect(result[0].items[0].balance).toBe(6);
    expect(calls.some((url) => url.includes('/api/movements') && url.includes('city=350950'))).toBe(true);
    expect(calls.some((url) => url.includes('/api/compare'))).toBe(false);
  });

  it('com setor escolhido, os indicadores passam a ser do setor e avisa', async () => {
    mockApi({
      ...sectors,
      '/api/compare': compare, '/api/ranking': ranking,
      '/api/movements': { items: [month('2025-01', 300, 310)], totals: { admissions: 300, dismissals: 310, balance: -10 } },
    });
    const data = await fetchLabor({ start: '2025-01', end: '2025-01', state: 'SP', sector: 'IND' }, [campinas, saoPaulo]);
    expect(data.monthly).toEqual([{ name: '2025-01', admissions: 300, dismissals: 310, balance: -10 }]);
    expect(data.cityMonthly).toEqual([
      { name: '2025-01', admissions: 110, dismissals: 94, balance: 16 },
      { name: '2025-02', admissions: 132, dismissals: 86, balance: 46 },
    ]);
    expect(data.bySector.map((row) => row.name)).toEqual(['Industria geral']);
    expect(data.notice).toContain('nao cruza');
  });

  it('sem municipios selecionados nao chama a API de municipios', async () => {
    const calls = mockApi({ ...sectors, '/api/ranking': ranking });
    const data = await fetchLabor({ start: '2025-01', end: '2025-02', state: 'SP', sector: 'all' }, [], undefined, true);
    expect(data.monthly).toEqual([]);
    expect(calls.some((url) => url.includes('/api/compare') || url.includes('/api/movements'))).toBe(false);
  });

  it('propaga erro da API (ex.: 422)', async () => {
    mockApi({ ...sectors });
    await expect(fetchLabor({ start: '2019-01', end: '2019-02', state: 'SP', sector: 'all' }, [campinas, saoPaulo])).rejects.toThrow('422');
  });

  it('combina a busca do municipio com a UF no catalogo', async () => {
    const calls = mockApi({ '/api/cities': [campinas] });
    await expect(fetchCities('SP', 'Camp', new AbortController().signal)).resolves.toEqual([campinas]);
    expect(calls[0]).toContain('state=SP');
    expect(calls[0]).toContain('q=Camp');
    expect(calls[0]).toContain('limit=200');
  });

  it('usa o filtro de estado quando nenhum municipio esta escolhido', async () => {
    const calls = mockApi({
      ...sectors,
      '/api/movements': { items: [month('2025-01', 40, 30)], totals: { admissions: 40, dismissals: 30, balance: 10 } },
      '/api/ranking': { items: [{ code: 310620, name: 'Belo Horizonte', admissions: 40, dismissals: 30, balance: 10 }] },
    });
    await fetchLabor({ start: '2025-01', end: '2025-01', state: 'MG', sector: 'all' }, []);
    expect(calls.some((url) => url.includes('/api/movements') && url.includes('state=MG'))).toBe(true);
    expect(calls.some((url) => url.includes('/api/ranking') && url.includes('level=city') && url.includes('state=MG'))).toBe(true);
  });

  it('consulta o Brasil e o ranking de regioes ao selecionar todos os estados', async () => {
    const calls = mockApi({
      '/api/movements': { items: [month('2025-01', 40, 30)], totals: { admissions: 40, dismissals: 30, balance: 10 } },
      '/api/ranking': ranking,
    });
    await fetchLabor({ start: '2025-01', end: '2025-01', state: 'all', sector: 'all' }, []);
    const movements = new URL(calls.find((url) => url.includes('/api/movements'))!);
    const regions = new URL(calls.find((url) => url.includes('level=region'))!);
    expect(movements.searchParams.has('state')).toBe(false);
    expect(regions.searchParams.has('state')).toBe(false);
  });
});
