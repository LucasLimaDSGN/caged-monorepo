import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Navigate, Route, Routes, useSearchParams } from 'react-router';
import {
  ArrowDownRight, ArrowDownToLine, ArrowRightLeft, ArrowUpRight, ChevronDown,
  ChevronRight, Database, ExternalLink, Info, LayoutDashboard, LogOut, Menu, Minus,
  SlidersHorizontal, RotateCcw, UserRound, X,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  compareCitiesMonthly, compareMonthlyBalances, comparePeriodTrend, defaultFilters, forecastMovingAverage, previousYearMonth, previousYearPeriod, toCsv,
  type Filters, type Summary,
} from './data/labor';
import {
  fetchCities, fetchCitiesSeries, fetchCitySeries, fetchLabor, fetchMeta, fetchSectors, fetchStates, sumTotals,
  type ApiCity, type ApiSector, type ApiState,
} from './data/api';
import styles from './App.module.css';

const number = new Intl.NumberFormat('pt-BR');
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const percentage = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const monthLabel = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`)).replace('.', '');
const monthYearLabel = (month: string) => `${monthLabel(month)}/${month.slice(2, 4)}`;
const chartLabel = (value: string) => value.length > 23 ? `${value.slice(0, 22)}…` : value;
function sectorLabel(value: string) {
  if (value.startsWith('Agricultura')) return 'Agricultura e pecuária';
  if (value.startsWith('Comércio')) return 'Comércio';
  return chartLabel(value);
}
const signed = (value: number) => `${value > 0 ? '+' : ''}${number.format(value)}`;
const signedCompact = (value: number) => `${value > 0 ? '+' : ''}${compact.format(value)}`;
const cityColors = ['#1a1a1a', '#006f73', '#a3432f', '#315ea5', '#806300'];

function PeriodSelector({ label, value, min, max, onChange }: {
  label: string; value: string; min: string; max: string; onChange: (value: string) => void;
}) {
  const [year, month] = value.split('-');
  const minYear = Number(min.slice(0, 4));
  const maxYear = Number(max.slice(0, 4));
  const years = Array.from({ length: Math.max(0, maxYear - minYear + 1) }, (_, index) => String(minYear + index));
  const months = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

  function changeYear(nextYear: string) {
    const next = `${nextYear}-${month}`;
    onChange(next < min ? min : next > max ? max : next);
  }

  return <div className={styles.periodSelector}>
    <span>{label}</span>
    <select aria-label={`Mes ${label === 'De' ? 'inicial' : 'final'}`} value={month} onChange={(event) => onChange(`${year}-${event.target.value}`)}>
      {months.map((item) => <option key={item} value={item} disabled={`${year}-${item}` < min || `${year}-${item}` > max}>{monthLabel(`${year}-${item}`)}</option>)}
    </select>
    <select aria-label={`Ano ${label === 'De' ? 'inicial' : 'final'}`} value={year} onChange={(event) => changeYear(event.target.value)}>
      {years.map((item) => <option key={item} value={item}>{item}</option>)}
    </select>
  </div>;
}

function exportRows(rows: Summary[]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'caged-demonstrativo.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Dashboard({ comparison = false }: { comparison?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountPanel, setAccountPanel] = useState<'profile' | 'logout' | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [metric, setMetric] = useState<'balance' | 'movement'>('balance');
  const [citySearch, setCitySearch] = useState('');
  const [citySuggestionsOpen, setCitySuggestionsOpen] = useState(false);
  const [selectedCities, setSelectedCities] = useState<ApiCity[]>([]);
  const [citySelectionInitialized, setCitySelectionInitialized] = useState(false);
  const [filterDraft, setFilterDraft] = useState<Filters>(defaultFilters);
  const [cityDraft, setCityDraft] = useState<ApiCity[]>([]);
  const filterDialogRef = useRef<HTMLDialogElement>(null);
  const cityMultiSelectRef = useRef<HTMLDetailsElement>(null);
  const metaQuery = useQuery({
    queryKey: ['meta'], queryFn: ({ signal }) => fetchMeta(signal), staleTime: 300_000,
  });
  const defaultStart = metaQuery.data?.period.start ?? defaultFilters.start;
  const defaultEnd = metaQuery.data?.period.end ?? defaultFilters.end;
  const filters: Filters = {
    start: params.get('start') || defaultStart,
    end: params.get('end') || defaultEnd,
    state: params.get('state') || defaultFilters.state,
    city: comparison ? 'all' : params.get('city') || 'all',
    sector: params.get('sector') || 'all',
  };
  const statesQuery = useQuery({
    queryKey: ['states'], queryFn: ({ signal }) => fetchStates(signal), staleTime: 3_600_000,
  });
  const sectorsQuery = useQuery({
    queryKey: ['sectors'], queryFn: ({ signal }) => fetchSectors(signal), staleTime: 3_600_000,
  });
  const cityCatalogState = filterOpen ? filterDraft.state : filters.state;
  const cityCatalogSearch = filterOpen ? citySearch : filters.city === 'all' ? '' : filters.city;
  const citiesQuery = useQuery({
    queryKey: ['cities', cityCatalogState, cityCatalogSearch],
    queryFn: ({ signal }) => fetchCities(cityCatalogState, cityCatalogSearch, signal),
    staleTime: 300_000,
  });
  const selectedCityQuery = useQuery({
    queryKey: ['cities', filters.state, filters.city],
    queryFn: ({ signal }) => fetchCities(filters.state, filters.city, signal),
    enabled: !comparison && filters.city !== 'all',
    staleTime: 300_000,
  });
  const states: ApiState[] = statesQuery.data ?? [];
  const sectors: ApiSector[] = sectorsQuery.data ?? [];
  const availableCities = citiesQuery.data ?? [];
  useEffect(() => {
    if (comparison && !citySelectionInitialized && !citiesQuery.isFetching && availableCities.length >= 2) {
      setSelectedCities(availableCities.slice(0, 2));
      setCitySelectionInitialized(true);
    }
  }, [comparison, citySelectionInitialized, citiesQuery.isFetching, availableCities]);
  const selectedCity = selectedCityQuery.data?.find((city) => String(city.code) === filters.city);
  const cityList = comparison ? selectedCities : selectedCity ? [selectedCity] : [];
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/;
  const invalidPeriod = !validMonth.test(filters.start) || !validMonth.test(filters.end)
    || filters.start > filters.end
    || (metaQuery.data !== undefined && (filters.start < defaultStart || filters.end > defaultEnd));
  const dataEnabled = !invalidPeriod && (comparison ? citySelectionInitialized : filters.city === 'all' || selectedCity !== undefined);
  const dataQuery = useQuery({
    queryKey: ['labor', filters.start, filters.end, filters.state, filters.city, filters.sector,
      cityList.map((city) => city.code)],
    queryFn: ({ signal }) => fetchLabor(filters, cityList, signal, comparison),
    enabled: dataEnabled,
    retry: false,
  });
  const isSingleCityOverview = !comparison && filters.city !== 'all';
  const previousPeriod = metaQuery.data
    ? previousYearPeriod(filters.start, filters.end, metaQuery.data.period.start, metaQuery.data.period.end)
    : null;
  const previousCityQuery = useQuery({
    queryKey: ['city-balance-previous', selectedCity?.code, previousPeriod?.start, previousPeriod?.end],
    queryFn: ({ signal }) => fetchCitySeries(selectedCity!.code, previousPeriod!.start, previousPeriod!.end, signal),
    enabled: isSingleCityOverview && selectedCity !== undefined && previousPeriod !== null && !invalidPeriod,
    retry: false,
  });
  const previousComparisonQuery = useQuery({
    queryKey: ['cities-previous', selectedCities.map((city) => city.code), previousPeriod?.start, previousPeriod?.end],
    queryFn: ({ signal }) => fetchCitiesSeries(selectedCities, previousPeriod!.start, previousPeriod!.end, signal),
    enabled: comparison && selectedCities.length > 0 && previousPeriod !== null && !invalidPeriod,
    retry: false,
  });
  const data = dataQuery.data;
  const isPending = metaQuery.isPending || statesQuery.isPending || sectorsQuery.isPending
    || citiesQuery.isPending || (dataEnabled && dataQuery.isPending) || (filters.city !== 'all' && selectedCityQuery.isLoading);
  const isError = metaQuery.isError || statesQuery.isError || sectorsQuery.isError
    || citiesQuery.isError || selectedCityQuery.isError || dataQuery.isError;
  const monthly = data?.monthly ?? [];
  const metricsAvailable = !isPending && !isError && !invalidPeriod && monthly.length > 0;
  const forecast = forecastMovingAverage(monthly);
  const lastObservedIndex = monthly.length - 1;
  const chartMonthly = [
    ...monthly.map((row, index) => ({
      ...row,
      balanceObserved: row.balance,
      balanceForecast: index === lastObservedIndex && forecast.length ? row.balance : null,
      admissionsObserved: row.admissions,
      admissionsForecast: index === lastObservedIndex && forecast.length ? row.admissions : null,
      dismissalsObserved: row.dismissals,
      dismissalsForecast: index === lastObservedIndex && forecast.length ? row.dismissals : null,
    })),
    ...forecast.map((row) => ({
      ...row,
      balanceObserved: null,
      balanceForecast: row.balance,
      admissionsObserved: null,
      admissionsForecast: row.admissions,
      dismissalsObserved: null,
      dismissalsForecast: row.dismissals,
    })),
  ];
  const total = sumTotals(monthly);
  const byCity = [...(data?.byCity ?? [])].sort((first, second) => second.balance - first.balance);
  const bySector = [...(data?.bySector ?? [])].sort((first, second) => second.balance - first.balance);
  const grouped = byCity;
  const geographicLabel = !comparison && filters.city === 'all' && filters.state === 'all' ? 'regiao' : 'municipio';
  const period = `${monthLabel(filters.start.match(validMonth) ? filters.start : defaultStart)}/${filters.start.slice(0, 4)} a ${monthLabel(filters.end.match(validMonth) ? filters.end : defaultEnd)}/${filters.end.slice(0, 4)}`;
  const cityMonthlyComparison = compareMonthlyBalances(data?.cityMonthly ?? [], previousCityQuery.data ?? []);
  const citiesMonthlyComparison = compareCitiesMonthly(data?.citySeries ?? [], previousComparisonQuery.data ?? []);
  const previousPeriodPartial = previousPeriod !== null && previousPeriod.start !== previousYearMonth(filters.start);
  const stateSummary = filters.state === 'all' ? 'Brasil' : states.find((state) => state.code === filters.state)?.name ?? filters.state;
  const citySummary = comparison
    ? `${selectedCities.length} municipios`
    : filters.city === 'all' ? filters.state === 'all' ? 'Brasil' : `Todos em ${stateSummary}` : selectedCity?.name ?? filters.city;
  const sectorSummary = sectors.find((sector) => sector.code === filters.sector)?.name ?? 'Todos os setores';

  function trendChip(metricName: 'balance' | 'admissions' | 'dismissals') {
    if (!metricsAvailable) return null;
    const trend = comparePeriodTrend(monthly, metricName);
    if (!trend) {
      return <span className={`${styles.trendChip} ${styles.trendUnavailable}`} title="Sem duas competencias comparaveis" aria-label="Sem duas competencias comparaveis">—</span>;
    }

    const changeLabel = metricName === 'balance'
      ? `${signed(trend.change)} no saldo de empregos`
      : percentage.format(trend.percentage);
    const label = `${trend.direction === 'up' ? 'Aumento' : trend.direction === 'down' ? 'Queda' : 'Sem variacao'} de ${changeLabel} entre ${monthLabel(trend.start)}/${trend.start.slice(0, 4)} e ${monthLabel(trend.end)}/${trend.end.slice(0, 4)}`;
    const TrendIcon = trend.direction === 'up' ? ArrowUpRight : trend.direction === 'down' ? ArrowDownRight : Minus;
    const tone = trend.direction === 'up' ? styles.trendUp : trend.direction === 'down' ? styles.trendDown : styles.trendFlat;
    const value = metricName === 'balance' ? signedCompact(trend.change) : percentage.format(trend.percentage);
    return <span className={`${styles.trendChip} ${tone}`} title={label} aria-label={label}><TrendIcon size={12} aria-hidden="true" />{value}</span>;
  }

  useEffect(() => {
    const dialog = filterDialogRef.current;
    if (filterOpen && dialog && !dialog.open) dialog.showModal();
  }, [filterOpen]);

  function openFilters() {
    setFilterDraft(filters);
    setCityDraft(selectedCities);
    setCitySearch(filters.city === 'all' ? '' : selectedCity?.name ?? filters.city);
    setCitySuggestionsOpen(false);
    setFilterOpen(true);
  }

  function applyFilters() {
    const next = new URLSearchParams(params);
    for (const key of ['start', 'end', 'state', 'city', 'sector'] as const) {
      const value = filterDraft[key];
      if (value && (value !== 'all' || key === 'state')) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
    if (comparison) setSelectedCities(cityDraft);
    else {
      const selected = availableCities.find((city) => String(city.code) === filterDraft.city);
      setCitySearch(filterDraft.city === 'all' ? '' : selected?.name ?? filterDraft.city);
    }
    setFilterOpen(false);
  }

  function resetFilters() {
    setFilterDraft({
      ...defaultFilters,
      start: metaQuery.data?.period.start ?? defaultFilters.start,
      end: metaQuery.data?.period.end ?? defaultFilters.end,
    });
    setCityDraft([]);
    setCitySearch('');
  }

  function retryFailedQueries() {
    const queries = [metaQuery, statesQuery, sectorsQuery, citiesQuery, selectedCityQuery, dataQuery];
    for (const query of queries) {
      if (query.isError) void query.refetch();
    }
  }

  return (
    <div className={styles.app}>
      {mobileMenu && <button className={styles.scrim} aria-label="Fechar navegacao" onClick={() => setMobileMenu(false)} />}
      <aside className={`${styles.sidebar} ${mobileMenu ? styles.sidebarOpen : ''}`}>
        <div className={styles.brand} aria-label="CAGED">CAGED</div>
        <nav className={styles.railNav} aria-label="Navegacao principal">
          <NavLink end title="Visao geral" aria-label="Visao geral" to={{ pathname: '/', search: params.toString() }} onClick={() => setMobileMenu(false)} className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}><LayoutDashboard size={19} /><span>Visao geral</span></NavLink>
          <NavLink title="Comparar municipios" aria-label="Comparar municipios" to={{ pathname: '/comparar', search: params.toString() }} onClick={() => setMobileMenu(false)} className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}><ArrowRightLeft size={19} /><span>Comparar municipios</span></NavLink>
          <a className={styles.navLink} title="Fonte oficial do CAGED" aria-label="Fonte oficial do CAGED" href="https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/estatisticas-trabalho/novo-caged" target="_blank" rel="noreferrer"><ExternalLink size={18} /><span>Fonte oficial</span></a>
          <button className={styles.navLink} type="button" title="Exportar CSV" aria-label="Exportar CSV" onClick={() => exportRows(grouped)} disabled={!grouped.length || invalidPeriod || isError}><ArrowDownToLine size={18} /><span>Exportar CSV</span></button>
        </nav>
        <div className={styles.sidebarBottom}>
          <button className={styles.navLink} title="Sair" aria-label="Sair" onClick={() => setAccountPanel('logout')}><LogOut size={18} /><span>Sair</span></button>
        </div>
      </aside>

      <div className={styles.page}>
        <header className={styles.topbar}>
          <button className={styles.menuButton} title="Abrir navegacao" aria-label="Abrir navegacao" onClick={() => setMobileMenu(true)}><Menu size={21} /></button>
          <div className={styles.breadcrumb}>Workspace<ChevronRight size={14} /><span>{comparison ? 'Comparacao' : 'Visao geral'}</span></div>
          <button className={styles.profileButton} title="Perfil" aria-label="Perfil" aria-expanded={accountPanel === 'profile'} onClick={() => setAccountPanel(accountPanel === 'profile' ? null : 'profile')}><UserRound size={19} /></button>
          {accountPanel && <div className={styles.accountPopover} role="status"><span>{accountPanel === 'profile' ? 'Autenticacao de perfil ainda nao configurada.' : 'Nenhuma sessao autenticada para encerrar.'}</span><button aria-label="Fechar aviso" onClick={() => setAccountPanel(null)}><X size={15} /></button></div>}
        </header>

        <main className={styles.main}>
          <div className={styles.dashboardHeader}>
            <div className={styles.heading}>
              <p className={styles.eyebrow}>EMPREGO FORMAL / {stateSummary.toLocaleUpperCase('pt-BR')}</p>
              <div className={styles.titleRow}><h1>{comparison ? 'Compare os municipios' : 'Mercado de trabalho'}</h1>{!comparison && <span className={styles.infoWrap}><button className={styles.infoButton} aria-label="Informacoes sobre a base de dados" aria-describedby="data-info-tooltip"><Info size={16} /></button><span id="data-info-tooltip" role="tooltip" className={styles.infoTooltip}>{metaQuery.data?.source ?? 'Informacoes da fonte indisponiveis.'}</span></span>}</div>
              <p className={styles.subtitle}>{comparison ? 'Diferentes localidades, um mesmo recorte.' : 'Um olhar sobre os movimentos do emprego formal.'}</p>
            </div>
          </div>

          {data?.notice && <p role="note" className={styles.subtitle}>{data.notice}</p>}

          <div className={styles.filterAnalyticsRow}>
            <button className={styles.filterTrigger} type="button" aria-haspopup="dialog" aria-expanded={filterOpen} onClick={openFilters}>
              <SlidersHorizontal size={18} /><span>Filtros</span><small>{period} / {citySummary} / {sectorSummary}</small><ChevronDown size={17} />
            </button>
            <section className={styles.metricStrip} aria-label="Indicadores do periodo">
              <article className={styles.metricSummary}><span>Saldo de empregos</span><div className={styles.metricValue}><strong>{metricsAvailable ? signed(total.balance) : '—'}</strong>{trendChip('balance')}</div></article>
              <article className={styles.metricSummary}><span>Admissoes</span><div className={styles.metricValue}><strong>{metricsAvailable ? number.format(total.admissions) : '—'}</strong>{trendChip('admissions')}</div></article>
              <article className={styles.metricSummary}><span>Desligamentos</span><div className={styles.metricValue}><strong>{metricsAvailable ? number.format(total.dismissals) : '—'}</strong>{trendChip('dismissals')}</div></article>
            </section>
          </div>

          {filterOpen && <dialog ref={filterDialogRef} className={styles.filterDialog} aria-labelledby="filter-dialog-title" onCancel={(event) => { event.preventDefault(); if (cityMultiSelectRef.current?.open) cityMultiSelectRef.current.open = false; else setFilterOpen(false); }} onClick={(event) => { const citySelect = cityMultiSelectRef.current; if (citySelect?.open && !citySelect.contains(event.target as Node)) citySelect.open = false; if (event.target === event.currentTarget) setFilterOpen(false); }}>
            <div className={styles.filterDialogHeader}><h2 id="filter-dialog-title">Filtros da consulta</h2><button type="button" aria-label="Fechar filtros" onClick={() => setFilterOpen(false)}><X size={18} /></button></div>
            <form className={styles.filterDialogForm} onSubmit={(event) => { event.preventDefault(); applyFilters(); }}>
              <div className={`${styles.filterFields} ${styles.dialogFields}`}>
                <div className={styles.dateFilters}>
                  <PeriodSelector label="De" value={filterDraft.start} min={defaultStart} max={defaultEnd} onChange={(value) => setFilterDraft((current) => ({ ...current, start: value }))} />
                  <PeriodSelector label="Ate" value={filterDraft.end} min={defaultStart} max={defaultEnd} onChange={(value) => setFilterDraft((current) => ({ ...current, end: value }))} />
                </div>
                <label className={styles.stateFilter}>Estado<select aria-label="Estado" value={filterDraft.state} onChange={(event) => { setFilterDraft((current) => ({ ...current, state: event.target.value, city: 'all' })); setCityDraft([]); setCitySearch(''); setCitySuggestionsOpen(false); }}><option value="all">Todos os estados</option>{states.map((state) => <option key={state.code} value={state.code}>{state.name} ({state.code})</option>)}</select></label>
                <div className={styles.citySearchField}>
                  <label htmlFor="city-search">Buscar municipio</label>
                  <div className={styles.citySearchControl}>
                    <input id="city-search" aria-label="Buscar municipio" type="search" value={citySearch} onFocus={() => setCitySuggestionsOpen(true)} onChange={(event) => { setCitySearch(event.target.value); setCitySuggestionsOpen(true); if (comparison && cityMultiSelectRef.current) cityMultiSelectRef.current.open = event.target.value.trim().length >= 2; if (!comparison) setFilterDraft((current) => ({ ...current, city: 'all' })); }} placeholder="Nome ou codigo IBGE" autoComplete="off" />
                    {!comparison && citySuggestionsOpen && citySearch.trim().length >= 2 && <div className={styles.citySuggestions} aria-label="Sugestoes de municipios">
                      {citiesQuery.isFetching ? <p>Buscando municipios...</p> : availableCities.length === 0 ? <p>Nenhum municipio encontrado.</p> : availableCities.map((city) => <button type="button" key={city.code} onClick={() => { setFilterDraft((current) => ({ ...current, city: String(city.code) })); setCitySearch(city.name); setCitySuggestionsOpen(false); }}>{city.name} <small>{city.state}</small></button>)}
                    </div>}
                  </div>
                </div>
                <div className={styles.categoryFilters}>
                  {comparison && <div className={styles.multiSelectField}><span>Municipios</span><details ref={cityMultiSelectRef} className={styles.cityMultiSelect}><summary aria-label="Selecionar municipios"><span>{cityDraft.length} de 5 municipios</span><ChevronDown size={16} /></summary><div className={styles.cityOptions} role="group" aria-label="Municipios disponiveis">{availableCities.map((city) => <label key={city.code}><input type="checkbox" checked={cityDraft.some((selected) => selected.code === city.code)} disabled={cityDraft.length >= 5 && !cityDraft.some((selected) => selected.code === city.code)} onChange={(event) => setCityDraft(event.target.checked ? [...cityDraft, city] : cityDraft.filter((selected) => selected.code !== city.code))} /><span>{city.name}</span></label>)}</div></details></div>}
                  <label>Atividade economica<select aria-label="Atividade economica" value={filterDraft.sector} onChange={(event) => setFilterDraft((current) => ({ ...current, sector: event.target.value }))}><option value="all">Todos os setores</option>{sectors.map((sector) => <option key={sector.code} value={sector.code}>{sector.name}</option>)}</select></label>
                </div>
              </div>
              <div className={styles.filterDialogActions}><button className={styles.filterReset} type="button" onClick={resetFilters}><RotateCcw size={14} />Limpar filtros</button><button type="button" onClick={() => setFilterOpen(false)}>Cancelar</button><button type="submit">Aplicar filtros</button></div>
            </form>
          </dialog>}

          {invalidPeriod ? <div role="alert" className={styles.empty}>Informe um periodo valido entre {defaultStart} e {defaultEnd}, com a data inicial anterior ou igual a final.</div>
            : isError ? <div role="alert" className={styles.empty}>Nao foi possivel carregar os dados. Verifique a conexao e se a planilha esta disponivel.<button onClick={retryFailedQueries}>Tentar novamente</button></div>
            : isPending ? <div role="status" className={styles.empty}>Carregando indicadores...</div>
            : !monthly.length ? <div className={styles.empty}><Database size={30} /><h2>Nenhum resultado neste recorte</h2><p>{comparison && !selectedCities.length ? 'Nenhum municipio selecionado.' : 'Nao ha dados para este recorte.'}</p><button onClick={() => { setParams({}); setSelectedCities([]); setCitySelectionInitialized(false); }}>Restaurar consulta</button></div>
            : <>
              <div className={styles.dashboardGrid}>
                <div className={styles.dashboardColumn}>
                  <section className={`${styles.chartSection} ${styles.panelCard}`} aria-labelledby="detail-chart-title">
                    <div className={styles.sectionHeading}><div><h2 id="detail-chart-title">Admissoes e desligamentos{geographicLabel !== 'regiao' && <span className={styles.count}>{grouped.length}</span>}</h2><p>Comparacao por municipio / {period}</p></div></div>
                    {geographicLabel === 'regiao' ? <p className={styles.chartMessage}>Selecione um estado ou municipio para visualizar os municipios.</p> : <div className={`${styles.chart} ${styles.detailChart}`} role="img" aria-label="Grafico comparando admissoes e desligamentos por municipio">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={grouped} layout="vertical" margin={{ top: 8, right: 12, left: 2, bottom: 0 }}><CartesianGrid horizontal={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis type="number" tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} /><YAxis type="category" dataKey="name" width={150} tickFormatter={chartLabel} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><Tooltip labelFormatter={(value) => String(value)} formatter={(value) => number.format(Number(value))} /><Legend iconType="circle" iconSize={7} /><Bar name="Admissoes" dataKey="admissions" fill="#1a1a1a" radius={[0, 4, 4, 0]} maxBarSize={14} /><Bar name="Desligamentos" dataKey="dismissals" fill="#a0a0a0" radius={[0, 4, 4, 0]} maxBarSize={14} /></BarChart></ResponsiveContainer>
                    </div>}
                  </section>

                  <section className={`${styles.chartSection} ${styles.panelCard}`} aria-labelledby="city-chart-title">
                    <div className={styles.sectionHeading}><div><h2 id="city-chart-title">{comparison ? `Saldo mensal por município (${period})` : isSingleCityOverview ? `Comparação mensal do saldo em ${selectedCity?.name ?? 'município'} (${period})` : `Saldo por ${geographicLabel}`}</h2><p>{comparison || isSingleCityOverview ? 'Periodo selecionado e mesmo periodo do ano anterior' : filters.city === 'all' && filters.state !== 'all' ? '10 maiores saldos na UF' : 'Comparacao no mesmo periodo'}</p></div></div>
                    {isSingleCityOverview && previousPeriod && previousCityQuery.isLoading && <p role="status" className={styles.chartMessage}>Carregando periodo anterior...</p>}
                    {isSingleCityOverview && previousPeriod && previousCityQuery.isError && <p role="alert" className={styles.chartMessage}>Nao foi possivel carregar o periodo anterior. <button type="button" onClick={() => void previousCityQuery.refetch()}>Tentar novamente</button></p>}
                    {isSingleCityOverview && (!previousPeriod || previousCityQuery.data?.length === 0) && <p className={styles.chartMessage}>Periodo anterior indisponivel na fonte de dados.</p>}
                    {isSingleCityOverview && previousPeriodPartial && previousCityQuery.data && previousCityQuery.data.length > 0 && <p className={styles.chartMessage}>Parte do periodo anterior nao esta disponivel na fonte de dados.</p>}
                    {comparison && previousPeriod && previousComparisonQuery.isLoading && <p role="status" className={styles.chartMessage}>Carregando periodo anterior...</p>}
                    {comparison && previousPeriod && previousComparisonQuery.isError && <p role="alert" className={styles.chartMessage}>Nao foi possivel carregar o periodo anterior. <button type="button" onClick={() => void previousComparisonQuery.refetch()}>Tentar novamente</button></p>}
                    {comparison && (!previousPeriod || (previousComparisonQuery.data && previousComparisonQuery.data.every((city) => city.items.length === 0))) && <p className={styles.chartMessage}>Periodo anterior indisponivel na fonte de dados.</p>}
                    {comparison && previousPeriodPartial && previousComparisonQuery.data?.some((city) => city.items.length > 0) && <p className={styles.chartMessage}>Parte do periodo anterior nao esta disponivel na fonte de dados.</p>}
                    <div className={styles.chart} role="img" aria-label={comparison ? 'Grafico mensal do saldo por municipio no periodo atual e no mesmo periodo do ano anterior' : isSingleCityOverview ? `Grafico mensal do saldo de ${selectedCity?.name ?? 'municipio'} no periodo atual e no mesmo periodo do ano anterior` : `Grafico de saldo por ${geographicLabel}`}>
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        {comparison ? <LineChart data={citiesMonthlyComparison} margin={{ top: 8, right: 18, left: 0, bottom: 4 }}><CartesianGrid vertical={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis dataKey="name" tickFormatter={monthYearLabel} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={18} /><YAxis tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={48} /><Tooltip labelFormatter={(value) => `${monthLabel(String(value))}/${String(value).slice(0, 4)}`} formatter={(value) => number.format(Number(value))} /><Legend itemSorter={null} iconType="line" iconSize={12} /><ReferenceLine y={0} stroke="#999" />{selectedCities.flatMap((city, index) => [<Line key={`current-${city.code}`} name={`${city.name} - atual`} dataKey={`current_${city.code}`} stroke={cityColors[index % cityColors.length]} strokeWidth={2.5} dot={citiesMonthlyComparison.length === 1 ? { r: 3 } : false} />, <Line key={`previous-${city.code}`} name={`${city.name} - anterior`} dataKey={`previous_${city.code}`} stroke={cityColors[index % cityColors.length]} strokeOpacity={0.55} strokeDasharray="5 4" strokeWidth={2} dot={citiesMonthlyComparison.length === 1 ? { r: 3 } : false} />])}</LineChart>
                          : isSingleCityOverview ? <LineChart data={cityMonthlyComparison} margin={{ top: 8, right: 18, left: 0, bottom: 4 }}><CartesianGrid vertical={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis dataKey="name" tickFormatter={monthYearLabel} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={18} /><YAxis tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={48} /><Tooltip labelFormatter={(value) => `${monthLabel(String(value))}/${String(value).slice(0, 4)}`} formatter={(value) => number.format(Number(value))} /><Legend itemSorter={null} iconType="circle" iconSize={7} /><ReferenceLine y={0} stroke="#999" /><Line name="Periodo atual" dataKey="current" stroke="#1a1a1a" strokeWidth={2.5} dot={{ r: 3 }} /><Line name="Periodo anterior" dataKey="previous" stroke="#b5b5b5" strokeWidth={2.5} dot={{ r: 3 }} /></LineChart>
                          : <BarChart data={byCity} layout="vertical" margin={{ top: 8, right: 18, left: 0, bottom: 4 }}><CartesianGrid horizontal={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis type="number" tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} /><YAxis type="category" dataKey="name" width={150} tickFormatter={chartLabel} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval={0} /><Tooltip formatter={(value) => number.format(Number(value))} /><ReferenceLine x={0} stroke="#999" /><Bar name="Saldo" dataKey="balance" fill="#1a1a1a" radius={[0, 4, 4, 0]} maxBarSize={24} /></BarChart>}
                      </ResponsiveContainer>
                    </div>
                  </section>
                </div>

                <div className={styles.dashboardColumn}>
                  <section className={`${styles.chartSection} ${styles.panelCard}`} aria-labelledby="monthly-chart-title">
                    <div className={styles.sectionHeading}><div><h2 id="monthly-chart-title">{comparison ? 'Evolucao mensal do saldo por municipio' : 'Evolucao mensal do emprego'}</h2><p>{comparison ? 'Saldo mensal das localidades selecionadas' : 'Movimentacao mensal no periodo'}</p></div>{!comparison && <div className={styles.segmented} aria-label="Indicador do grafico"><button aria-pressed={metric === 'balance'} onClick={() => setMetric('balance')}>Saldo</button><button aria-pressed={metric === 'movement'} onClick={() => setMetric('movement')}>Movimentacoes</button></div>}</div>
                    <div className={styles.chart} role="img" aria-label={comparison ? 'Grafico da evolucao mensal do saldo de cada municipio' : forecast.length ? 'Grafico mensal com valores observados e projecao demonstrativa por media movel de tres meses' : 'Grafico de movimentacao mensal'}>
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>{comparison ? <LineChart data={citiesMonthlyComparison} margin={{ top: 16, right: 12, left: 0, bottom: 4 }}><CartesianGrid vertical={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis dataKey="name" tickFormatter={monthYearLabel} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={18} /><YAxis tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={43} /><Tooltip labelFormatter={(value) => `${monthLabel(String(value))}/${String(value).slice(0, 4)}`} formatter={(value) => number.format(Number(value))} /><Legend itemSorter={null} iconType="circle" iconSize={7} /><ReferenceLine y={0} stroke="#999" />{selectedCities.map((city, index) => <Line key={city.code} name={city.name} dataKey={`current_${city.code}`} stroke={cityColors[index % cityColors.length]} strokeWidth={2.5} dot={citiesMonthlyComparison.length === 1 ? { r: 3 } : false} />)}</LineChart> : <LineChart data={chartMonthly} margin={{ top: 16, right: 12, left: 0, bottom: 4 }}><CartesianGrid vertical={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis dataKey="name" tickFormatter={monthYearLabel} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={18} /><YAxis tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={43} /><Tooltip labelFormatter={(value) => `${monthLabel(String(value))}/${String(value).slice(0, 4)}`} formatter={(value) => number.format(Number(value))} /><ReferenceLine y={0} stroke="#999" />{metric === 'balance' ? <><Line name="Saldo observado" dataKey="balanceObserved" stroke="#1a1a1a" strokeWidth={2.5} dot={{ r: 3, fill: '#fff', strokeWidth: 2 }} activeDot={{ r: 5 }} />{forecast.length > 0 && <><Legend iconType="circle" iconSize={7} /><Line name="Projecao (media movel 3m)" dataKey="balanceForecast" stroke="#777" strokeWidth={2} strokeDasharray="5 5" dot={false} /></>}</> : <><Legend iconType="circle" iconSize={7} /><Line name="Admissoes" dataKey="admissionsObserved" stroke="#1a1a1a" strokeWidth={2.5} dot={false} /><Line name="Desligamentos" dataKey="dismissalsObserved" stroke="#8a8a8a" strokeWidth={2.5} dot={false} />{forecast.length > 0 && <><Line name="Admissoes projetadas" dataKey="admissionsForecast" stroke="#1a1a1a" strokeWidth={2} strokeDasharray="5 5" dot={false} /><Line name="Desligamentos projetados" dataKey="dismissalsForecast" stroke="#8a8a8a" strokeWidth={2} strokeDasharray="5 5" dot={false} /></>}</>}</LineChart>}</ResponsiveContainer>
                    </div>
                    {!comparison && forecast.length > 0 && <p className={styles.forecastNote}>Projecao indicativa por media movel dos ultimos tres meses; nao e dado oficial.</p>}
                  </section>

                  <section className={`${styles.chartSection} ${styles.panelCard}`} aria-labelledby="sector-chart-title">
                    <div className={styles.sectionHeading}><div><h2 id="sector-chart-title">Movimentacoes por setor</h2><p>Brasil / admissoes e desligamentos acumulados</p></div></div>
                    {comparison && <p role="note" className={styles.chartMessage}>A planilha não cruza município e setor; a comparação por setor entre municípios não está disponível. Os valores abaixo são nacionais.</p>}
                    <div className={`${styles.chart} ${styles.sectorChart}`} role="img" aria-label="Grafico de movimentacoes por setor no Brasil">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={bySector} layout="vertical" margin={{ top: 10, right: 12, left: 2, bottom: 0 }}><CartesianGrid horizontal={false} stroke="#dedede" strokeDasharray="4 4" /><XAxis type="number" tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} /><YAxis type="category" dataKey="name" width={150} tickFormatter={sectorLabel} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><Tooltip formatter={(value) => number.format(Number(value))} /><Legend iconType="circle" iconSize={7} /><Bar name="Admissoes" dataKey="admissions" fill="#1a1a1a" radius={[0, 4, 4, 0]} maxBarSize={14} /><Bar name="Desligamentos" dataKey="dismissals" fill="#a0a0a0" radius={[0, 4, 4, 0]} maxBarSize={14} /></BarChart></ResponsiveContainer>
                    </div>
                  </section>
                </div>
              </div>
            </>}
          <footer className={styles.footer}><span>CAGED<span className={styles.metaDivider}>/</span>Observatorio do trabalho</span><span>Projeto academico<span className={styles.metaDivider}>/</span>2025</span></footer>
        </main>
      </div>
    </div>
  );
}

export function App() {
  return <Routes><Route path="/" element={<Dashboard />} /><Route path="/comparar" element={<Dashboard comparison />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>;
}