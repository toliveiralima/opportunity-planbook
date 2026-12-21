# Changelog — Opportunity Planbook

Todas as alterações relevantes do projeto são documentadas neste arquivo em português brasileiro (`pt-BR`).

## [Não lançado] — Continuação e consolidação local-first

### Adicionado
- **Painel Principal (`DashboardView`):**
  - Cartão **Candidaturas ativas** com contagem de tarefas pendentes.
  - Indicadores de **Favoritas ativas**, **Verificações antigas (>30d)** e **Progresso de revisão** (critérios obrigatórios e tarefas com barras de progresso).
  - Gráfico interativo com **Recharts** (`DistributionChartCard`, carregado via `React.lazy` + `Suspense`) exibindo a **distribuição de oportunidades ativas por etapa e status de elegibilidade** em barras empilhadas, com navegação direta para o filtro exato da etapa (`stageBucket`) ao clicar em qualquer barra, tooltip adaptado ao tema claro/preto real, rótulos compactos em telas estreitas e tabela de resumo acessível (`sr-only`).
  - Lembrete suave de backup local no painel (`evaluateBackupReminder`) quando não há backup registrado ou após 7 dias, com botões **Fazer backup** e **Lembrar depois** (adiamento de 3 dias via `localStorage`).
  - Bloco de **Ações recomendadas** priorizando prazos críticos, critérios pendentes e fontes desatualizadas.
  - Referência de data civil brasileira (`America/Sao_Paulo`) via `getTodayBrazilIso`.
- **Oportunidades e Modelos de Benefícios (`OpportunitiesView`, `OpportunityFormModal`, `OpportunityDrawer`):**
  - Novos campos opcionais preservados no backup v1: `costsText` (custos/condições), `requiredDocs` (documentos necessários), `tags` (etiquetas), `favorite` (favorita), `archived` (arquivada) e `changeHistory` (histórico limitado a 25 registros).
  - Filtros combinados por **Favoritas**, **100% remoto**, **Gratuito**, **Situação** (`Ativas`, `Arquivadas`, `Todas`), **Etiqueta** e **Etapa vinculada** (`stageBucket`, acionada pelo gráfico), além de ordenação por **Relevância**.
  - Barra de filtro rápido de elegibilidade integrada diretamente no topo da tabela (**Todas**, **Confirmada** e **Pendente**) com contagens dinâmicas, alternância por clique, sincronização com o seletor/chips ativos e visibilidade preservada no estado vazio filtrado.
  - **Cartões empilhados no celular** (`md:hidden`) com tabela preservada no desktop (`hidden md:block`), eliminando rolagem horizontal em telas estreitas (`320px`/`390px`).
  - **Seleção em lote** com ações reversíveis (`Desfazer`) para **Favoritar**, **Remover fav.**, **Arquivar** e **Reativar**.
  - Ações rápidas de favoritar, duplicar (com URL vazia para respeitar deduplicação), arquivar/reativar e confirmar revisão hoje.
  - Painel **Modelos de benefícios** (`src/lib/exports.ts`) para cadastro manual de *GitHub Education*, *Azure for Students*, *Microsoft Developer Program*, *JetBrains Educational License* e *Google Cloud for Education / Créditos* — sempre iniciando com status **Desconhecido** até comprovação oficial.
  - Aviso não bloqueante de possíveis duplicidades por título semelhante ou mesmo domínio (`findSimilarOpportunities`).
  - Desfazer ao remover critério no painel lateral de inspeção.
- **Candidaturas (`ApplicationsView`):**
  - Suporte completo às **10 etapas** atuais (*Interesse*, *Em preparação*, *Documentação pendente*, *Candidatura enviada*, *Em análise*, *Entrevista*, *Aprovada*, *Reprovada*, *Cancelada*, *Arquivada*), preservando compatibilidade com etapas legadas (`triagem`, `preparacao`, `submetida`, `resultado`).
  - Quadro agrupado em **4 colunas** responsivas sem rolagem horizontal, busca normalizada sem acentos, filtro por etapa, documentos necessários e histórico de transições (`history`).
- **Calendário e Prazos (`CalendarView`):**
  - Modos de visualização **Proximidade**, **Mensal**, **Semanal** e **Lista** com navegação `Anterior / Hoje / Próximo` ancorada em `America/Sao_Paulo`.
  - Seção dedicada para oportunidades **Sem prazo definido** com abertura direta do painel lateral.
  - Oportunidades arquivadas e candidaturas canceladas/arquivadas deixam de poluir o calendário e o `.ics`.
- **Competências (`CompetenciesView`):**
  - Níveis de domínio (*Iniciante*, *Intermediário*, *Avançado*, *Especialista*), certificações, meta de desenvolvimento, data-alvo e progresso (`0–100%`) com indicador **Progresso médio**.
- **Exportação CSV segura (`src/lib/exports.ts`):**
  - Exportação **Oportunidades .csv** e **Candidaturas .csv** (UTF-8 com BOM para abertura correta no Excel/LibreOffice no Windows) com escape RFC 4180 e neutralização de injeção de fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`).
- **Configurações (`SettingsView`):**
  - Botões de exportação CSV e botão **Verificar cache agora** conectado à verificação real do Service Worker.
  - Download `.json` e restauração bem-sucedida atualizam o carimbo `op_last_backup_at_v1` usado pelo lembrete do painel.

### Melhorado
- **Desempenho (foco em máquinas modestas como Intel Celeron J4125 / 8 GB RAM):**
  - Carregamento sob demanda (`React.lazy` + `Suspense`) para `DistributionChartCard` (Recharts), `OpportunitiesView`, `ApplicationsView`, `CalendarView`, `CompetenciesView`, `SettingsView`, `OpportunityDrawer`, `OpportunityFormModal` e `ShortcutsModal` (mantendo apenas o Painel leve no bundle inicial).
  - Uso de `Map` em `DashboardView` e `buildCalendarEvents` para evitar buscas lineares repetidas.
- **Acessibilidade e interface:**
  - `useFocusTrap` aplicado ao diálogo de confirmação de exclusão de oportunidade (`App.tsx`) e ao modal de limpeza de dados locais (`SettingsView`).
  - Correção visual no seletor de etapa dos cartões do quadro em `ApplicationsView` (largura total para evitar truncamento de rótulos em `pt-BR`).
  - Divisores responsivos uniformes (`gap-px`) nos KPIs de `DashboardView` para celular, tablet e desktop.
- **Modo escuro em preto real (OLED/grafite neutro) e melhorias de interação:**
  - Paleta escura (`src/index.css` e `meta theme-color` em `index.html`) convertida de azul-ardósia para preto real (`#000000` de fundo, `#0A0A0A`–`#2B2B2B` em superfícies, `#262626` em bordas, `#F5F5F5`/`#A3A3A3` em textos, `#333333` em seleção/scrollbar e overlays `dark:bg-black/80` em todos os modais e drawers), mantendo cor de destaque apenas em ações primárias, links e indicador ativo da navegação.
  - Novo componente reutilizável `ThemeToggleButton` exibindo o ícone e o rótulo do modo atual (`Claro`, `Escuro`, `Sistema`) com dicas de tela e `aria-label` claros no cabeçalho de todas as telas e no topo mobile.
  - Notificações toast em `App.tsx` ganharam botão explícito de fechar (`X`) e maior contraste no modo escuro.
  - Barra lateral desktop ganhou indicador lateral discreto no item ativo para facilitar localização no fundo preto.
  - Corrigido o aviso nativo do Vite 8 em `src/lib/pwaBuild.ts` (extensão explícita `./pwa.ts`), zerando avisos no `npm run build`.
- **Confiabilidade e testes:**
  - Limpeza de temporizador de toast no unmount em `App.tsx`.
  - Suíte ampliada para **38 testes** em `tests/domain.test.ts` + **5 testes** em `tests/pwa.test.ts` (todos aprovados).
  - Validação visual e funcional em Chromium headless via `playwright-cli` servindo o build real de produção (`dist/`), incluindo lembrete de backup, filtro exato por etapa a partir do gráfico, seleção em lote com desfazer e cartões empilhados em `390×844` / `320×568` sem rolagem horizontal.

- **Protocolo V3.1 (lotes `P01`, `P02`, `P03`, `P04`, `P05`, `P06`, `P07`, `P08`):**
  - **Segurança e persistência (`P04`):** `src/lib/sync.ts` com `hasVersionConflict` e `BroadcastChannel` persistente (+ fallback `localStorage`), validação de versão dentro de transações `readwrite` no IndexedDB (`RecordConflictError`), diálogo de resolução de conflito (`role="alertdialog"` com *Recarregar mais recente*, *Salvar como cópia* e *Substituir pela minha versão*), operações atômicas multi-store (`bulkUpsertOpportunities`, `deleteOpportunityCascade`, `restoreOpportunityCascade`) e aviso `beforeunload` para rascunhos não salvos.
  - **Filtros salvos e navegação (`P02`):** `src/lib/savedFilters.ts` + barra completa em `OpportunitiesView` (criar, aplicar, editar/renomear, duplicar, excluir com confirmação inline, validação de nomes/duplicidades, persistência local `op_saved_filters_v1`) e restauração da rolagem ao fechar detalhes/voltar.
  - **Dashboard (`P01`) e UX/responsividade (`P03`):** título unificado `Visão geral`, seção **Hoje e próximas ações** em duas colunas, empilhamento mobile `320px`, `type="text"` padronizado nas buscas e ajuste da tabela de Oportunidades evitando corte dos botões de ação em `1366px`.
  - **Impressão A4 e exportação Markdown (`P05`):** `@page { size: A4; margin: 14mm; }`, fundo branco sólido garantido inclusive no modo escuro e `generateOpportunitiesMarkdown` com botão **MD** em `OpportunitiesView`.
  - **Desempenho e privacidade (`P06`):** remoção de dependências não utilizadas (`@google/genai`, `dotenv`, `express`, `@types/express`) e remoção das requisições externas ao Google Fonts em favor de fontes nativas de sistema.
  - **Testes, acessibilidade e docs (`P07`/`P08`):** descoberta portátil do Chromium em `scripts/accessibility_audit.mjs` com 8 resoluções (`320px`–`1920px`), **64/64 testes aprovados** e documentação atualizada (`docs/CONTINUATION.md`, `docs/IMPLEMENTATION_STATUS.md`, `README.md`).

- **Protocolo V3.2 — Release Candidate:**
  - **Dependências limpas:** removida `esbuild@^0.25.0` direta que gerava `ELSPROBLEMS` contra `vite@8.4.4`; árvore `npm ls` 100% limpa (`esbuild@0.28.2` deduped entre `vite` e `tsx`).
  - **Correções de bugs encontradas em E2E:** barra **Filtros salvos** movida para fora do bloco `lg:hidden` em `OpportunitiesView.tsx` (agora visível em desktop e mobile) + botão mobile de exportação Markdown; `OpportunityFormModal.tsx` permite editar/salvar cópias de conflito cuja URL normalizada não foi alterada.
  - **Endurecimento multi-aba:** `bulkPatchOpportunities` (read-modify-write atômico), `mergeConcurrentLocalState` na restauração de backup e gravações verificadas + `broadcastPlanbookSync` em todas as mutações de candidaturas, competências e perfil.
  - **PWA, metadados e privacidade:** suporte a `.ico` em `PRECACHE_EXTENSIONS` (`pwaBuild.ts`), metadados Open Graph/Twitter enriquecidos em `index.html`, aviso de privacidade atualizado em `SettingsView.tsx`, exclusão de `.aistudio/` e `.playwright-cli/` em `.gitignore` e novo guia de publicação/recuperação em `docs/DEPLOY.md`.
  - **Testes e validação real:** **65/65 testes unitários/PWA**, auditoria de acessibilidade em **9 resoluções** (`320`–`1920px`) e nova suíte E2E reproduzível `npm run test:e2e` (**6/6 blocos aprovados** sobre `dist/`, incluindo validação offline local de 18 passos e PDFs A4 reais em claro e escuro).

### Pendente / Bloqueado (decisões e ativos externos)
- **BLOQUEADO:** pacote de ícones oficiais `Opportunity-Planbook-PWA-icons-proposta.zip` (PNG `192×192`, `512×512`, `maskable`, Apple Touch Icon `180×180`, favicons SVG/ICO/16/32/48 e símbolo SVG) ausente no workspace (`manifest.webmanifest` mantém `icons: []`).
- **TESTE NÃO EXECUTADO:** validação offline em hospedagem pública HTTPS (validada integralmente em servidor local de produção `dist/`).
- **PENDENTE:** definição do arquivo `LICENSE` antes de eventual publicação.
