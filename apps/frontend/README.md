# Frontend

Painel React + TypeScript + Vite para consultas e comparacoes do CAGED.
Os dados vem da API do backend, carregada da planilha oficial do Novo CAGED na
aba Tabela 8 (sem ajustes), atualmente `2020-01` a `2026-08`. Estados, municipios
e setores sao obtidos do catalogo da API; o filtro de municipio e precedido pela
UF e permite busca por nome ou codigo IBGE. A API precisa estar em execucao: veja
o README da raiz. Endereco em `VITE_API_URL` (`.env.example`).

## Execucao

Use Node.js 24 LTS. Na raiz do monorepo:

```powershell
npm ci
npm run dev
npm test
npm run build
```

O servidor local fica em http://127.0.0.1:5173, usando outra porta automaticamente
se necessario. Para escolher uma porta explicitamente:

```powershell
npm run dev --workspace @caged/frontend -- --port 5174
```

## Organizacao

- `src/main.tsx`: providers do TanStack Query e React Router.
- `src/App.tsx`: rotas `/` e `/comparar`, filtros, indicadores, graficos e tabelas.
- `src/App.module.css`: estilos responsivos e fontes locais.
- `src/data/api.ts`: cliente e tipos da API (`fetchMeta`, catalogos e `fetchLabor`).
- `src/data/api.test.ts`: testes do cliente com `fetch` simulado.
- `src/data/labor.ts`: tipos do painel, CSV e comparacao de tendencias.
- `src/data/labor.test.ts`: testes de tendencia, periodo e CSV.

Os filtros de periodo, municipio e setor ficam na URL. A selecao dos municipios
na comparacao, o estado de busca do catalogo, a pesquisa na tabela e o modo dos
graficos ficam em memoria.
A exportacao CSV respeita os filtros e a pesquisa da tabela, com codificacao
UTF-8 e separador ponto e virgula.

## Integracao com a API

A Tabela 8 nao cruza municipio com setor, entao o painel faz consultas
separadas: municipios via `/api/compare` (ou `/api/movements` para um so) e setores
via `/api/ranking?level=sector` (Brasil inteiro). Com um setor escolhido, indicadores
e evolucao mensal passam a ser do setor no Brasil, e o painel avisa isso na tela.
O ranking estadual apresenta os 10 municipios com maior valor para o indicador; o
catalogo completo e pesquisavel por estado e texto. A planilha nao contem ocupacao
ou CBO. Os chips de tendencia comparam a primeira e ultima competencia do periodo;
para saldo exibem a variacao absoluta para evitar percentuais extremos. O grafico
mensal projeta os tres meses seguintes por media movel recursiva dos ultimos tres
meses observados. A linha tracejada e uma estimativa didatica, nao um dado oficial
nem uma previsao publicada pelo MTE.

A interface nao le as planilhas diretamente. Processamento e regras de negocio
ficam em `packages/analytics`, expostas pela API em `apps/backend`.

## Publicacao

O build gera `apps/frontend/dist`. Configure a hospedagem para servir
`index.html` nas rotas do cliente, incluindo `/comparar`. As fontes sao
empacotadas localmente; nao ha dependencia de servicos externos de fontes.