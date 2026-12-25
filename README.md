# Opportunity Planbook

Track applications, deadlines and eligibility in a local-first planner. The interface is in Brazilian Portuguese. Licensed under [Apache License 2.0](./LICENSE).

Planejador **local-first** em português brasileiro (`pt-BR`) para organizar oportunidades acadêmicas, de carreira e renda e benefícios, com verificação de elegibilidade baseada em evidência, acompanhamento de candidaturas, agenda com exportação `.ics`, matriz de competências e backup JSON versionado no navegador.

> **Licença:** Distribuído sob a [Apache License 2.0](./LICENSE) (`Copyright 2026 Thiago Oliveira Lima`).

## Propósito e escopo

O Opportunity Planbook ajuda a capturar links de oportunidades, validar critérios obrigatórios antes de investir tempo e acompanhar prazos distintos de candidaturas e benefícios diretamente no navegador, sem necessidade de conta, login, backend ou serviços pagos.

### Dentro do escopo atual
- **Gerenciamento:** captura rápida de URL com validação em `pt-BR` e detecção de duplicidade por URL normalizada, resumo de prazos críticos, candidaturas ativas, favoritas, alertas de verificação antiga (`>30d`), barras de progresso, ações recomendadas, fila semanal explicável e atalhos de teclado contextuais (`C`, `/`, `?`, `Esc`).
- **Oportunidades e Elegibilidade:** separação em três grupos (`Acadêmico`, `Carreira e renda`, `Benefícios`), filtros combináveis (grupo, elegibilidade, janela de prazo, favoritas, 100% remoto, gratuito, ativas/arquivadas, etiqueta e busca sem acentos), ordenação por prioridade/prazo/relevância/título/verificação, favoritos, duplicação, arquivamento, custos, documentos, etiquetas, histórico de alterações, aviso de possíveis duplicidades e **Modelos de benefícios** (sempre iniciando como `Desconhecido`).
- **Candidaturas:** quadro agrupado em 4 colunas e lista alternável (sem depender de arrastar), **10 etapas** (*Interesse*, *Em preparação*, *Documentação pendente*, *Candidatura enviada*, *Em análise*, *Entrevista*, *Aprovada*, *Reprovada*, *Cancelada*, *Arquivada*, mantendo compatibilidade com registros legados), busca sem acentos, filtro por etapa, documentos necessários, histórico e checklist com suporte a **Desfazer**.
- **Calendário e ICS:** modos **Proximidade**, **Mensal**, **Semanal** e **Lista** com referência civil `America/Sao_Paulo`, seção de oportunidades **Sem prazo definido**, filtros separando benefícios e candidaturas e exportação `.ics` compatível com RFC 5545.
- **Competências e Evidências:** registro de competências comprovadas/lacunas com nível de domínio, certificações, meta, data-alvo, progresso (`0–100%`), evidência textual/URL HTTP(S) e vínculos com oportunidades.
- **Configurações, Critérios e Backup:** alternância persistente de tema (`Claro`, `Escuro`, `Sistema`), pesos de prioridade explicável (soma obrigatória de `100%`), backup/restauração JSON versionado (`opportunity-planbook-v1`) sem duplicação, exportação segura **CSV** (RFC 4180 + proteção contra fórmulas) e botão **Verificar cache agora**.

### Fora do escopo (sem serviços pagos ou backend)
- Coleta automática de editais externos, feeds RSS, web scraping ou análise automatizada por IA em servidor.
- Autenticação de usuários, banco remoto ou sincronização automática em nuvem entre dispositivos.
- Dados iniciais embutidos são **explicitamente fictícios** (`[Exemplo]`, `isExample: true`) e usam apenas domínios `.exemplo.*` sem dados pessoais reais.

## Regras principais de domínio

### Critérios e elegibilidade (`src/lib/domain.ts`)
- Todo registro novo (via captura rápida ou formulário) inicia com verificação explícita de elegibilidade.
- **Trava de critério essencial desconhecido:** se qualquer critério obrigatório (`required: true`) estiver como `desconhecido`, a oportunidade **não** pode ser marcada como `confirmado`; o status geral permanece `desconhecido` (confiança `baixa`) e a pontuação de prioridade fica limitada (`score <= 64`, `blocked: true`).
- Critério obrigatório marcado como `incompativel` classifica a oportunidade como `incompativel` e limita a pontuação (`score <= 35`, `blocked: true`).
- A prioridade explicável pondera cinco critérios configuráveis cuja soma deve ser exatamente `100%`: `prazo` (padrão `30%`), `compatibilidade` (`25%`), `valor` (`20%`), `esforco` (`15%`) e `confianca` (`10%`).

### Prazos e Calendário ICS
- Datas seguem estritamente `YYYY-MM-DD` validadas contra calendário real (por exemplo, rejeita `2026-02-30`). Diferenças em dias (`daysUntil`) usam datas civis em UTC sem deriva por fuso horário local.
- **Distinção entre benefício e candidatura:** prazos de benefício (`group === 'beneficios'` ou `benefitDeadline` / `benefitLabel`, como isenção de taxa) geram eventos `CATEGORIES:BENEFICIO` distintos dos prazos principais (`CATEGORIES:CANDIDATURA`) e de prazos independentes editados em `Candidaturas`.
- Prazos críticos (`<= 5 dias` ou `Vence hoje`) e vencidos exibem texto explícito e ícone sem depender apenas de cor.
- A exportação `.ics` segue RFC 5545 com quebras `CRLF` (`\r\n`), `DTSTART;VALUE=DATE`, `DTEND;VALUE=DATE` exclusivo (`+1 dia`), escape de `\`, `;`, `,`, quebras de linha e remoção de caracteres de controle ASCII.

### Armazenamento local, carregamento offline (SW/Manifest) e backup versionado
- **IndexedDB (`opportunity_planbook_db`, versão `1`):** armazena oportunidades, candidaturas, competências e perfil com gravação multi-store atômica em `saveAllPlanbookData` e tratamento de `QuotaExceededError`. O Service Worker **nunca** apaga ou altera o IndexedDB.
- **Service Worker e Manifesto nativos (exclusivos de produção):**
  - Em `npm run build`, o plugin em `vite.config.ts` (`src/lib/pwaBuild.ts`) gera `/dist/manifest.webmanifest` e `/dist/sw.js` com `CACHE_NAME` versionado por hash SHA-256 de todos os ativos próprios em `dist/` (incluindo chunks lazy).
  - Em desenvolvimento (`npm run dev`), o Service Worker **não** é registrado para não interferir no HMR.
  - O `install` busca e valida todos os ativos em `PRECACHE_URLS` antes de gravar no `CacheStorage` (com rollback caso `cache.put` falhe), preservando a versão anterior e demais caches se ocorrer falha parcial.
  - O cache aceita apenas `GET` same-origin de ativos próprios em `PRECACHE_URLS` e fallback de navegação HTML do app (`/index.html`, inclusive rotas com query string); **nunca** armazena rotas `/api` ou `/api/*`, URLs externas, fontes externas, registros privados, exports `.json`/`.ics` ou métodos não-GET.
  - **Atualizações seguras:** novas versões aguardam confirmação explícita do usuário (**"Atualizar agora"**) e não recarregam automaticamente se houver rascunho ou diálogo/formulário aberto (incluindo conferência ao vivo em `[role="dialog"]`).
  - **Indicador honesto de offline:** "Offline pronto" só é exibido quando o SW está controlando a página e confirma via `CHECK_OFFLINE_READY` que `CACHE_NAME` existe e todos os ativos indispensáveis estão válidos no cache (sem criar cache vazio fantasma nem acusar prontidão falsa se faltar recurso).
  - **Fontes e links externos:** a interface utiliza **fontes nativas locais do sistema** (zero requisições externas a Google Fonts/CDNs), garantindo carregamento instantâneo e privacidade offline. Oportunidades, candidaturas, competências, prazos, filtros salvos e exportações `.ics`/`.json`/`.csv`/`.md` operam offline; abrir links externos exige conexão e não há captura automática de páginas externas.
  - **Concorrência multi-aba:** gravações em oportunidades, candidaturas e competências validam `updatedAt` dentro da transação `readwrite` do IndexedDB (`RecordConflictError`) e avisam outras abas via `BroadcastChannel` + fallback `localStorage`, oferecendo diálogo de conflito (*Recarregar mais recente*, *Salvar como cópia* ou *Substituir pela minha versão*).
  - **Limitação de instalação:** como ainda não há ícones PNG oficiais aprovados, `manifest.webmanifest` mantém `"icons": []`; por isso navegadores podem não exibir o prompt de instalação na tela inicial sem afetar o carregamento offline.
- **Importante — Cache vs. Dados do site:** limpar apenas o **cache de arquivos** (imagens/scripts) normalmente preserva o IndexedDB; já **excluir dados do site / cookies e armazenamento local** ou utilizar navegação anônima apaga os registros locais. Faça backups `.json` periódicos.
- **Backup JSON (`opportunity-planbook-v1`):** `schemaVersion: 1`, limites de `2 MiB` (`MAX_BACKUP_BYTES`) e `2.000` itens (`MAX_BACKUP_ITEMS`), sanitização de URLs não-HTTP(S), deduplicação por URL normalizada, resolução de IDs colidentes e limpeza de referências órfãs.

## Requisitos e comandos

Verificado em `package.json`:

- **Node.js** com suporte a `npm` / `npx`.
- Instalação de dependências:
  ```bash
  npm install
  ```
- Desenvolvimento local (porta `3000`):
  ```bash
  npm run dev
  ```
- Checagem estrita de tipos (`tsc --noEmit`):
  ```bash
  npm run lint
  ```
- Testes automatizados (domínio, sincronização, filtros salvos, exportação Markdown, armazenamento e PWA):
  ```bash
  npm test
  ```
- Verificação completa de produção (`lint` + `build` + validação de artefatos + `REQUIRE_DIST_BUILD=1 npm test`):
  ```bash
  npm run verify:production
  ```
- Auditoria de acessibilidade e responsividade (9 viewports de `320px` a `1920px`, descoberta portátil de Chromium via `CHROME_BIN` ou sistema):
  ```bash
  node scripts/accessibility_audit.mjs
  ```
- Suíte E2E reproduzível em navegador real sobre `dist/` (Service Worker offline 18 passos, PDF A4 claro/escuro, multi-aba/conflitos e backup/restauração — requer `npm run build` antes; defina `CHROME_BIN` se Chromium estiver em caminho customizado):
  ```bash
  npm run build && npm run test:e2e
  ```
- Build de produção (`vite build`, emitindo `dist/manifest.webmanifest` e `dist/sw.js`):
  ```bash
  npm run build
  ```
- Pré-visualização local do build:
  ```bash
  npm run preview
  ```
- Limpeza de artefatos de build (`rm -rf dist server.js`):
  ```bash
  npm run clean
  ```

## Estrutura principal

- `index.html`, `package.json`, `vite.config.ts` — app estático Vite 8 / React 19 / Tailwind CSS v4 sem dependências de servidor, IA ou fontes externas em runtime.
- `src/lib/db.ts`, `src/lib/sync.ts` — IndexedDB v1 com transações atômicas multi-store (`bulkPatchOpportunities`, `deleteOpportunityCascade`), detecção otimista de conflito (`RecordConflictError`) e sincronização entre abas.
- `src/lib/domain.ts`, `src/lib/workflows.ts`, `src/lib/savedFilters.ts`, `src/lib/exports.ts` — regras puras, fluxos guiados, filtros salvos e exportações CSV/Markdown/ICS/JSON.
- `src/lib/pwa.ts`, `src/lib/pwaBuild.ts` — Service Worker e manifesto nativos gerados com hash SHA-256 por ativo.
- `scripts/accessibility_audit.mjs` — auditoria automatizada de responsividade (9 resoluções: `320`–`1920px`), contraste WCAG AA, foco/ARIA e zero azul no modo escuro.
- `scripts/e2e_verify.mjs` — suíte E2E reproduzível e portátil (`npm run test:e2e`, **6/6 blocos aprovados** sobre `dist/`).
- `tests/domain.test.ts` & `tests/pwa.test.ts` — **65 testes automatizados aprovados** no total (60 domínio/sync/storage + 5 PWA/VM).
- `docs/DEPLOY.md`, `docs/CONTINUATION.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/KNOWN_ISSUES.md`, `docs/HANDOFF.md` — guia de publicação estática/privacidade e documentação técnica de continuidade.

Consulte [`docs/DEPLOY.md`](./docs/DEPLOY.md) para preparação de publicação e aviso de privacidade, [`docs/CONTINUATION.md`](./docs/CONTINUATION.md) para o estado do Protocolo V3.2 e [`CHANGELOG.md`](./CHANGELOG.md) para o histórico de alterações.

## Protótipos avulsos

Mantenha `design/tailwind.config.js` junto dos HTMLs ao visualizar a pasta.
Para usar um HTML isolado no Stitch ou no AI Studio, execute na raiz com Python 3
`python scripts/exportar_html.py . ../opportunity-html` e use o arquivo gerado.
Escolha uma pasta de saída nova a cada exportação.

## Portfólio oficial e estudo de caso

- **Portfólio:** [toliveiralima.dev](https://toliveiralima.pages.dev/)
- **Estudo de caso (PT-BR):** [Opportunity Planbook — toliveiralima.dev](https://toliveiralima.pages.dev/projects/opportunity-planbook/)
- **Case study (EN):** [Opportunity Planbook — toliveiralima.dev](https://toliveiralima.pages.dev/en/projects/opportunity-planbook/)
