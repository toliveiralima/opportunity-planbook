# Handoff Técnico — Opportunity Planbook (Google Antigravity)

Documento de passagem de contexto técnico para continuidade no Google Antigravity, preservando integralmente o checkpoint atual, identidade visual, temas, dados locais e regras de negócio.

> **Status de publicação e licença:** Aplicação mantida **sem publicação** neste checkpoint. Não há licença escolhida no repositório; a escolha da licença permanece **decisão pendente**. Não há backend, autenticação, serviços pagos ou cobrança.

---

## 1. Arquitetura real e pilha tecnológica

- **Frontend:** SPA em **React 19** + **TypeScript** + **Vite 8** (`@vitejs/plugin-react`), estilizado com **Tailwind CSS v4** (`@tailwindcss/vite`, tokens em `src/index.css`).
- **Ícones:** `lucide-react` (SVGs tree-shaken; nenhuma imagem raster no bundle).
- **Persistência local e offline:** IndexedDB nativo do navegador (`src/lib/db.ts`, com verificação otimista `RecordConflictError`, `bulkPatchOpportunities` e transações atômicas multi-store), sincronização entre abas (`src/lib/sync.ts` via `BroadcastChannel` + fallback `localStorage` + `mergeConcurrentLocalState`), preferências locais em `localStorage` (`op_theme_pref_v1` sem flash no `<head>`, `op_saved_filters_v1` em `src/lib/savedFilters.ts`, lembrete de backup e biblioteca de documentos), além de **Service Worker (`/sw.js`)** e **Web App Manifest (`/manifest.webmanifest`)** nativos gerados exclusivamente no build de produção (`vite.config.ts` + `src/lib/pwaBuild.ts`, zero dependências externas).
- **Estado, navegação e exportações:** `src/App.tsx` gerencia as seis vistas (`gerenciamento`, `oportunidades`, `candidaturas`, `calendario`, `competencias`, `configuracoes`), filtros salvos visíveis em desktop e mobile, restauração da posição de rolagem ao abrir/fechar detalhes (`OpportunityDrawer`), diálogo de resolução de conflito multi-aba (`role="alertdialog"`), proteção `beforeunload` para rascunhos não salvos, atalhos (`Ctrl+K`, `C`, `/`, `?`, `Esc`) desativados dentro de campos editáveis, notificações `aria-live` com desfazer (`undo`), exportações `.json`/`.ics`/`.csv`/`.md`, impressão A4 branca forçada (`@media print`) e fontes nativas de sistema (zero chamadas externas a Google Fonts).
- **Dependências enxutas e verificações (Protocolo V3.2 — Release Candidate):** dependências não utilizadas (`@google/genai`, `express`, `dotenv`, `@types/express` e `esbuild@^0.25.0` conflitante com Vite 8) foram removidas (`npm ls` 100% limpo com `esbuild@0.28.2` deduped); auditoria portátil em `scripts/accessibility_audit.mjs` cobre 9 resoluções (`320px`–`1920px`), a suíte unitária/PWA soma **65/65 testes aprovados** e `npm run test:e2e` valida **6/6 blocos** em Chromium real sobre `dist/`. Consulte [`docs/DEPLOY.md`](./DEPLOY.md), [`docs/CONTINUATION.md`](./CONTINUATION.md) e [`docs/IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md).

### Revisão de desempenho aplicada (foco em Intel Celeron J4125 / 8 GB RAM)
- Sem imagens pesadas ou bibliotecas externas de estado/roteamento/UI adicionadas.
- Carregamento sob demanda (`React.lazy` + `Suspense`) em `src/App.tsx` para `OpportunitiesView`, `ApplicationsView`, `CalendarView`, `CompetenciesView`, `SettingsView`, `OpportunityDrawer`, `OpportunityFormModal` e `ShortcutsModal` (apenas `DashboardView` entra no carregamento inicial).
- Listas, painel e calendário (`DashboardView`, `OpportunitiesView`, `ApplicationsView`, `CompetenciesView`, `buildCalendarEvents`) utilizam `useMemo` e mapas indexados por ID (`Map`), evitando buscas lineares $O(N \times M)$ dentro de renderizações por linha/cartão.
- Escopo atual de uso esperado (`MAX_BACKUP_ITEMS = 2000`) opera em memória sem virtualização complexa; se o limite futuro crescer acima de ~2.000 itens, considerar paginação ou virtualização de tabela.

---

## 2. Armazenamento local, schema e limites de importação

### 2.1 IndexedDB (`opportunity_planbook_db`, versão `1`)
Definido em `src/lib/db.ts` com quatro object stores:

| Store | `keyPath` | Índices | Conteúdo |
| :--- | :--- | :--- | :--- |
| `opportunities` | `id` | `normalizedUrl`, `group` | Oportunidades, critérios de elegibilidade, prazo principal e `benefitDeadline` opcional |
| `applications` | `id` | — | Candidaturas vinculadas (ou independentes após limpeza), etapa, prazo próprio e tarefas |
| `competencies` | `id` | — | Competências comprovadas/lacunas, URL de evidência validada e vínculos |
| `meta` | `key` | — | `{ key: 'initialized', value: true }` e `{ key: 'profile', value: EligibilityProfile }` |

**Confiabilidade de escrita e falhas:**
- `saveAllPlanbookData` executa `clear()` e `put()` nos 4 stores em uma **única transação `readwrite` atômica**, evitando apagamento parcial em caso de erro no meio da gravação.
- `txPromise` monitora `req.onerror`, `tx.onerror` e `tx.onabort`; `openDb` limpa o cache da conexão em `onversionchange` e `onclose`.
- `formatStorageError` traduz `QuotaExceededError`, `AbortError`, `InvalidStateError` e indisponibilidade de `indexedDB` para mensagens acionáveis em `pt-BR`.
- `App.tsx` só atualiza o estado React em restauração de backup (`handleApplyMergedBackup`) após `saveAllPlanbookData` concluir sem erro, mantendo os dados anteriores em caso de falha de cota.

> **Distinção operacional importante para suporte e avisos ao usuário:**
> **Limpar apenas o cache do navegador** (arquivos temporários, imagens e scripts) normalmente **não** apaga os registros salvos no IndexedDB. Já **excluir dados do site / armazenamento / cookies** para a origem, limpar explicitamente via *"Limpar dados locais"* ou usar janela anônima **apaga** os dados locais. Recomendar backup `.json` antes de qualquer limpeza de dados do site.

### 2.2 `localStorage` (tema sem flash)
- Chave: `op_theme_pref_v1` com valores `'light' | 'dark' | 'system'`.
- `index.html` lê a chave de forma síncrona no `<head>` antes do CSS/React para evitar *flash* de tema claro/escuro, respeitando `prefers-color-scheme`.

### 2.3 Schema JSON versionado e limites de importação (`src/lib/domain.ts`)
- **Schema:** `schema: "opportunity-planbook-v1"`, `schemaVersion: 1`, `exportedAt` (ISO UTC) e `data` (`PlanbookData`).
- **Limites rígidos antes e durante o parse (`validateAndMergeBackup` e `SettingsView`):**
  - `MAX_BACKUP_BYTES = 2 * 1024 * 1024` (**2 MiB**), verificado tanto em `file.size` antes do `FileReader` quanto em bytes UTF-8 antes do `JSON.parse`.
  - `MAX_BACKUP_ITEMS = 2000` itens máximos em `opportunities` (e teto equivalente ao iterar `applications` e `competencies`).
- **Validações estruturais e segurança contra dados não confiáveis:**
  - Rejeita string vazia, JSON malformado, raiz em formato array (`[]`), `schema` diferente de `opportunity-planbook-v1`, `schemaVersion !== 1` e campo `data` não-objeto.
  - Exige protocolo `http://` ou `https://` com domínio válido para `opportunities[].url` (rejeita `javascript:`, `ftp:`, `data:`, `localhost`) e sanitiza `competencies[].evidenceUrl` (descarta URLs inválidas em vez de renderizá-las).
  - Remove caracteres de controle ASCII (`cleanText`) e limita comprimentos de campos textuais.
  - Valida explicitamente todas as 5 chaves de `profile.weights` (`prazo`, `compatibilidade`, `valor`, `esforco`, `confianca`) com números finitos `0..100` somando exatamente `100` (objetos parciais como `{ prazo: 100 }` são rejeitados com fallback seguro para evitar `NaN`).
- **Merge não destrutivo, IDs colidentes e órfãos:**
  - Oportunidades com a mesma `normalizedUrl` de um registro existente são ignoradas (`opportunitiesSkippedDuplicates`) e seu `id` original é remapeado (`oppIdRemap`) para o `id` sobrevivente.
  - Oportunidades, candidaturas ou competências inéditas cujo `id` colide com um registro local recebem um novo `id` único sem sobrescrever os dados locais; critérios e tarefas aninhados também têm IDs deduplicados.
  - Referências `application.opportunityId` e `competencies[].linkedOpportunityIds` que apontam para oportunidades inexistentes são saneadas (`''` / removidas) e contabilizadas em `report.orphanRefsCleaned`.

### 2.4 Service Worker e Web App Manifest nativos (`src/lib/pwa.ts` e `src/lib/pwaBuild.ts`)
- **Somente produção:** o registro em `src/App.tsx` ocorre apenas quando `import.meta.env.PROD === true`. Em `npm run dev`, o SW não é registrado para não interferir com dev/HMR.
- **Precache versionado por hash:** `emitProductionPwaArtifacts(distDir)` em `vite.config.ts` (`apply: 'build'`) varre todos os arquivos próprios gerados em `dist/` (incluindo `index.html`, `manifest.webmanifest`, CSS e todos os chunks JS principais e lazy, excluindo `sw.js` e `*.map`) e gera `CACHE_NAME = "op-planbook-<sha256_16>"` (no build atual verificado: `op-planbook-0783e1e61dfc2a59`).
- **Instalação atômica em falha parcial:** `install` baixa e valida (`response.ok && response.type === 'basic'`) todos os itens de `PRECACHE_URLS` antes de gravar no cache e executa rollback caso `cache.put` falhe (ex.: `QuotaExceededError`), preservando integralmente versões anteriores `op-planbook-*` e quaisquer outros caches não relacionados.
- **Allowlist estrita de cache (`classifyCacheRequest` / `classifyRequest`):**
  - Intercepta apenas `GET` na mesma origem (`self.location.origin`).
  - **Nunca** cacheia rotas `/api` ou `/api/*`, URLs externas (como links de oportunidades ou `fonts.googleapis.com` / `fonts.gstatic.com`), requisições não-GET (`POST`, `PUT`, `DELETE`, `HEAD`), chunks não pré-cacheados ou caminhos com extensão não-HTML (`.json`, `.ics`).
  - Fallback de navegação (`request.mode === 'navigate'`) restrito a rotas same-origin da própria SPA (inclusive com query string, como `/?utm_source=...` ou `/oportunidades?grupo=academico&busca=bolsa`) respondendo com `/index.html` em cache.
  - Em `activate`, limpa exclusivamente caches antigos com prefixo `op-planbook-` diferentes do `CACHE_NAME` ativo; **nunca** toca no IndexedDB nem em caches de terceiros.
- **Atualização controlada e verificação honesta:**
  - `install` não chama `self.skipWaiting()`. Quando há um worker em `waiting`, a UI exibe **"Atualizar agora"** e bloqueia o reload enquanto houver rascunho na captura rápida ou diálogo/formulário aberto (incluindo verificação ao vivo de `[role="dialog"]` em `handleApplyPwaUpdate`).
  - Tanto `CHECK_OFFLINE_READY` quanto `fetch` verificam `caches.has(CACHE_NAME)` antes de `caches.open`, evitando criação de cache vazio fantasma; `CHECK_OFFLINE_READY` só retorna `ready: true` quando todos os recursos de `PRECACHE_URLS` existem com resposta válida (exibindo contagem parcial em Configurações quando incompleto).
- **Manifesto e ícones:** `/dist/manifest.webmanifest` mantém `icons: []` e `index.html` / `BrandMark.tsx` não inventam ícones nem logotipos provisórios.

---

## 3. Regras de critérios, prazos, calendário ICS e backup

1. **Critérios de elegibilidade (`evaluateEligibility` / `calculatePriority`):**
   - Qualquer critério com `required: true` e `status: 'desconhecido'` impede elegibilidade `confirmado`, gera confiança `baixa` e bloqueia o ranqueamento (`blocked: true`, `score <= 64`).
   - Qualquer critério `required: true` com `status: 'incompativel'` força `incompativel` (`score <= 35`).
   - O registro de exemplo `[Exemplo] Mentoria LFX — Genérico A` em `src/lib/seedData.ts` demonstra intencionalmente essa trava.
2. **Prazos e separação Benefício vs. Candidatura:**
   - Datas válidas (`isValidIsoDate`) verificam dia/mês/ano reais (ex.: `2024-02-29` válido, `2026-02-29` e `2026-04-31` inválidos).
   - `buildCalendarEvents` gera eventos distintos para `benefitDeadline` / grupo `beneficios` (`kind: 'beneficio'`, `CATEGORIES:BENEFICIO`), para o prazo principal da oportunidade e para prazos independentes editados na candidatura (`app:<id>:<data>`) quando diferentes do prazo da oportunidade vinculada.
3. **Exportação ICS (`generateIcsContent` + `CalendarView`):**
   - Formato `VCALENDAR 2.0`, `PRODID:-//Opportunity Planbook//Local-First//PT-BR`, quebras `CRLF` (`\r\n`), eventos de dia inteiro (`DTSTART;VALUE=DATE` e `DTEND;VALUE=DATE` no dia seguinte via `addDaysIso`), escape RFC 5545 via `escapeIcsText` com limpeza de caracteres de controle.
   - Botões **Baixar .ics** e **Copiar** ficam desabilitados e exibem feedback em `pt-BR` quando a lista filtrada está vazia; falhas de Blob/Clipboard informam alternativa sem quebrar a tela.
4. **Backup UI (`SettingsView.tsx`):**
   - **Atualizar JSON** regenera o payload atual e limpa erros/feedbacks obsoletos de validações anteriores.
   - Editar o campo JSON limpa avisos obsoletos; clicar em **Restaurar sem duplicar** revalida e mantém erros reais caso o conteúdo continue inválido ou a gravação no IndexedDB falhe.
   - **Baixar .json** bloqueia exportação quando todas as coleções estão vazias, orientando o usuário em `pt-BR`.

---

## 4. Comandos verificados (`package.json`)

| Comando | Ação real | Observação |
| :--- | :--- | :--- |
| `npm install` | Instala dependências listadas em `package.json` | — |
| `npm run dev` | `vite --port=3000 --host=0.0.0.0` | Servidor dev na porta 3000 (SW desativado) |
| `npm run lint` | `tsc --noEmit` | Verificação estrita TypeScript |
| `npm test` | `tsx tests/domain.test.ts && tsx tests/pwa.test.ts` | Suíte completa de domínio, IndexedDB simulado e PWA |
| `npm run build` | `vite build` | Gera `dist/` com `manifest.webmanifest` e `sw.js` |
| `npm run preview` | `vite preview` | Testa o conteúdo de `dist/` localmente (inclui SW) |
| `npm run clean` | `rm -rf dist server.js` | Limpeza de build |

---

## 5. Riscos conhecidos e limitações

1. **Dependência de fontes externas (`index.html`):** As fontes `Manrope`, `Instrument Sans` e `Fragment Mono` são carregadas via Google Fonts `<link>` e **não** entram no cache do Service Worker. Em uso offline, o navegador usa as fontes locais de fallback (`system-ui`, `sans-serif`, `ui-monospace`) sem alegar que as fontes externas foram baixadas.
2. **Persistência restrita ao navegador/origem e uso offline de links externos:** Oportunidades, candidaturas, competências, prazos e exportações `.ics`/`.json` funcionam offline localmente no IndexedDB, mas abrir links externos exige internet e não há captura automática de dados externos. Trocar de navegador ou excluir dados do site apaga o IndexedDB se não houver backup `.json`.
3. **Cobertura de navegador real vs. simulação:** As regras puras, mocks de IndexedDB e ciclo de vida do `/dist/sw.js` são testados de forma isolada em Node/`node:vm`. Além disso, as telas principais e fluxos críticos foram verificados em **Chromium headless real** via `playwright-cli` servindo `dist/`. Ainda permanecem recomendados testes manuais em rede offline real via DevTools, atualização com rascunho aberto, impressão (`@media print`) e validação em `320px`.
4. **Identidade visual da marca e instalação PWA (`BrandMark.tsx` e `manifest.webmanifest`):** O cabeçalho usa texto *"Opportunity Planbook"* com slot `sr-only` (`data-brand-slot`) e `manifest.webmanifest` mantém `icons: []`. Sem ícones PNG oficiais (`192x192` e `512x512`), navegadores podem não exibir o prompt de instalação na tela inicial.
5. **Licença e metadados de publicação:** Sem arquivo `LICENSE` e sem escolha de licença; `index.html` não define ícone favicon customizado nem imagem `og:image`.

---

## 6. Testes realizados vs. testes pendentes

### Já executados e aprovados após o último ajuste
- **`npm run verify:production` aprovado (`tsc --noEmit` + `vite build` + validação `dist/` + `npm test`):**
  - **`tests/domain.test.ts` (38/38 — Node/mocks):** datas civis e `America/Sao_Paulo`, verificação antiga (`>30d`), normalização/validação de URL, `searchKey`, detecção de duplicidades semelhantes, histórico limitado, 10 etapas de candidaturas, elegibilidade com bloqueio por critério essencial desconhecido, prioridade explicável, filtros combinados (incluindo favoritas, arquivadas, etiquetas, `stageBucket` exato, custos e documentos), ordenação por `relevancia`, grades mensal/semanal do calendário, `.ics` RFC 5545, CSV seguro (RFC 4180 + proteção contra fórmulas), 5 modelos de benefícios não verificados, agrupamento do gráfico de distribuição por etapa e elegibilidade (`buildOpportunityDistributionByStage`), lembrete suave de backup (`evaluateBackupReminder`), backup v1 round-trip (incluindo campos estendidos e compatibilidade legada), `useFocusTrap` e erros simulados de `indexedDB`/`QuotaExceededError`.
  - **`tests/pwa.test.ts` (5/5 — Node/`node:vm`):** manifesto `pt-BR` com `icons: []`, precache SHA-256 incluindo chunks lazy (inclusive o chunk lazy do Recharts), allowlist estrita de cache e execução isolada em `node:vm` tanto da fixture multi-chunk quanto do `/dist/sw.js` real.
  - **`vite build` (`dist/`):** `DistributionChartCard` (Recharts) separado em chunk lazy próprio para manter o bundle inicial enxuto, com `tsc --noEmit` e build sem avisos.
- **Verificação em navegador real (Chromium headless via `playwright-cli` servindo `dist/`):**
  - Desktop `1440×900`, tablet `768×1024`, mobile `390×844` e mobile estreito `320×568` sem erros/avisos de console e sem rolagem horizontal (`scrollWidth === innerWidth`).
  - Todas as 6 vistas, o painel lateral `OpportunityDrawer`, o gráfico Recharts (barras empilhadas por etapa e elegibilidade, tooltip, clique de navegação, rótulos compactos mobile e tabela `sr-only`) e o fluxo de **Modelos de benefícios** (*GitHub Education* abrindo como `Desconhecido`) conferidos visualmente no modo escuro em **preto real** (`rgb(0, 0, 0)` / `rgb(10, 10, 10)`) e no modo claro, com `Offline pronto (cache verificado)` ativo via Service Worker real.
  - `npm run build` concluído sem avisos após ajuste da extensão explícita `./pwa.ts` em `src/lib/pwaBuild.ts`.

### Pendentes (executar manualmente em navegador real)
- Teste interativo de modo offline no DevTools (aba Network > Offline) editando registros com persistência em IndexedDB e confirmação manual de atualização de SW com rascunho/modal aberto.
- Saída de impressão (`@media print`).
- Suíte E2E persistente no repositório (ex.: Playwright configurado no CI) cobrindo CRUD completo.

---

## 7. Roteiro de Smoke Test Manual Técnico

Execute em `npm run dev` ou `npm run preview` utilizando dados fictícios:

1. **Carga inicial e estado fictício:**
   - Abrir o app em janela limpa e confirmar registros marcados com `[Exemplo]` em Gerenciamento, Oportunidades e Candidaturas.
2. **Captura rápida e validação de URL:**
   - Em Gerenciamento, tentar enviar campo vazio -> confirmar erro inline em `pt-BR` e foco no campo.
   - Tentar `ftp://exemplo.org/edital` ou `exemplo.org/edital` -> confirmar rejeição sem criar item.
   - Capturar `https://teste.exemplo.org/edital?utm_source=smoke` -> confirmar criação com critério inicial `Desconhecido`; tentar capturar `https://www.teste.exemplo.org/edital/` -> confirmar bloqueio de duplicidade.
3. **Critério essencial desconhecido e elegibilidade:**
   - Abrir uma oportunidade no painel lateral (`OpportunityDrawer`) e verificar que, havendo critério obrigatório `Desconhecido`, o status não fica `Confirmado` e o ranking indica bloqueio explicável.
4. **Oportunidades, filtros e retorno com contexto:**
   - Filtrar por grupo, elegibilidade, janela de prazo e busca; testar chips removíveis e botão *Limpar filtros*; abrir detalhes sem perder a seleção da linha.
5. **Candidaturas (Quadro e Lista):**
   - Alternar entre **Quadro** e **Lista**, mover uma etapa pelo `<select>`, marcar/desmarcar uma tarefa e clicar em **Desfazer** na notificação. Editar prazo próprio e verificar se ele aparece no Calendário.
6. **Calendário e exportação `.ics`:**
   - Alternar filtros (`Todos`, `Benefícios`, `Candidaturas`), conferir distinção visual + textual de prazos críticos e testar **Copiar** e **Baixar .ics**.
7. **Configurações, tema e fluxo completo de backup JSON:**
   - Alternar entre `Claro`, `Escuro` e `Sistema` e confirmar que os registros permanecem intactos após recarregar a página (`F5`).
   - Em **Backup e Restauração JSON (v1)**, digitar `{malformado` e clicar em **Restaurar sem duplicar** -> confirmar sumário de erro em `pt-BR`.
   - Clicar em **Atualizar JSON** -> confirmar que o JSON válido é regenerado e **o erro antigo de sintaxe desaparece imediatamente**.
   - Editar o JSON mantendo erro proposital e clicar em **Restaurar sem duplicar** -> confirmar que o erro real volta a ser exibido e bloqueia a restauração.
   - Baixar `.json`, clicar em **Limpar dados locais** (confirmar diálogo e `Esc`), e restaurar o `.json` salvo verificando contagem sem duplicidades.
8. **Carregamento offline real (em `npm run preview`):**
   - Confirmar em `npm run dev` que nenhum Service Worker é registrado (`Modo dev (SW apenas no build)`).
   - Executar `npm run build && npm run preview`, abrir o app, recarregar uma vez para o SW assumir controle e verificar `"Offline pronto"` na barra lateral e em Configurações.
   - Ativar modo Offline no DevTools, recarregar `/`, navegar entre rotas, editar um registro e exportar `.ics`/`.json` verificando que tudo funciona e o IndexedDB permanece intacto (enquanto links externos exigem conexão).
9. **Responsividade e teclado:**
   - Testar `320px`, `390px`, `768px` e `1440px` sem scroll horizontal na página; testar atalhos `C`, `/`, `?`, `Esc` fora e dentro de inputs.

---

## 8. Próximos passos e checklist pré-publicação

### Próximos passos recomendados
1. Validar em navegador real com `npm run preview` o ciclo completo do Service Worker (instalação, controle da página, navegação offline e confirmação manual de atualização).
2. Adicionar suíte E2E leve (ex.: Playwright) cobrindo captura rápida, backup UI, troca de tema, modo offline e persistência real em IndexedDB.
3. Decidir sobre os ícones PNG oficiais (`192x192`, `512x512`, `180x180`) e o SVG da marca em `BrandMark.tsx` (`data-brand-slot`), além de manter ou remover dependências não utilizadas do template (`@google/genai`, `express`, `dotenv`).

### Checklist antes de publicar
- [ ] Definir e adicionar arquivo `LICENSE` apropriado (decisão pendente com o responsável).
- [ ] Confirmar ausência de dados pessoais reais, chaves, tokens ou credenciais em `.env*` e no código.
- [ ] Executar e confirmar aprovação de `npm run lint`, `npm test` e `npm run build`.
- [ ] Validar ciclo offline completo e smoke test manual em `npm run preview` (desktop e mobile `320px`/`390px`, claro e escuro).
- [ ] Inserir logo SVG oficial em `src/components/BrandMark.tsx` e ícones PNG oficiais em `manifest.webmanifest` (se houver aprovação para instalabilidade PWA).
- [ ] Validar aviso de privacidade local-first (limpar cache vs. excluir dados do site/IndexedDB) e comportamento de fallback de fontes offline.
