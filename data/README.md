# Dados

- `raw/`: planilhas originais recebidas da pessoa responsavel pelo CAGED.
- `processed/`: dados tratados, tabelas intermediarias e exportacoes Parquet.

Preserve os originais. Transformacoes devem gerar novos arquivos em `processed/`.
Registre a origem oficial, competencia, data de obtencao e descricao das colunas
quando um conjunto de dados for disponibilizado.

## Fonte CAGED Atual

`raw/3-tabelas_Agosto de 2026.xlsx` e a planilha oficial "Tabelas" do Novo CAGED,
obtida na [pagina do MTE](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/estatisticas-trabalho/novo-caged)
e mantida na [pasta oficial Tabelas](https://drive.google.com/drive/folders/1F89h6odTPGIGMb9eDiJKCute9W89QmqN).
A aba usada pela API e **Tabela 8** (municipio, sem ajustes), com competencias de
`2020-01` a `2026-08`. `RealData.from_xlsx` carrega as tabelas 6, 7 e 8 sem ajustes.

A Tabela 8 nao contem ocupacao/CBO nem cruza municipio com setor. Os nomes de
municipio sao mantidos conforme vieram da planilha; esta copia traz nomes sem
acentos, e o parser nao remove acentos. Restaurar grafia oficial exige uma tabela
auxiliar de municipios do IBGE, nao uma alteracao nos dados numericos do CAGED.

## Entrega dos Arquivos

`data/raw/*tabelas*.xlsx` e rastreado com Git LFS para que colaboradores recebam a
mesma fonte sem armazenar o binario diretamente no historico Git. Os demais
conteudos de `raw/` e `processed/` continuam ignorados por padrao.

Para adicionar uma nova planilha Tabelas:

1. Confirme a origem, permissao de redistribuicao e ausencia de dados restritos.
2. Use um nome que contenha `tabelas` e termine em `.xlsx`; o padrao ja esta
   rastreado em `.gitattributes`.
3. Adicione a planilha com Git LFS, nunca como blob normal do Git.
4. Atualize neste README o nome do arquivo e o intervalo de competencias.