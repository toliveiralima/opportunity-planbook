# Opportunity Planbook

Planejador **local-first** em português brasileiro (`pt-BR`) para organizar oportunidades acadêmicas, de carreira e renda e benefícios, com verificação de elegibilidade baseada em evidência, acompanhamento de candidaturas, agenda com exportação `.ics`, matriz de competências e backup JSON versionado no navegador.

> **Aviso de licença:** Nenhuma licença de software foi definida neste repositório. A definição da licença permanece como decisão pendente antes de qualquer publicação ou distribuição pública.

## Propósito e escopo

O Opportunity Planbook ajuda a capturar links de oportunidades, validar critérios obrigatórios antes de investir tempo e acompanhar prazos distintos de candidaturas e benefícios diretamente no navegador, sem necessidade de conta, login, backend ou serviços pagos.

### Dentro do escopo atual
- **Gerenciamento:** captura rápida de URL com validação em `pt-BR` e detecção de duplicidade por URL normalizada, resumo de prazos críticos, fila semanal explicável e atalhos de teclado contextuais (`C`, `/`, `?`, `Esc`).
- **Oportunidades e Elegibilidade:** separação em três grupos (`Acadêmico`, `Carreira e renda`, `Benefícios`), filtros combináveis (grupo, elegibilidade, janela de prazo e busca textual), chips removíveis, ordenação determinística e painel lateral de inspeção.
- **Candidaturas:** visualização alternável entre quadro e lista (sem depender de arrastar), etapas (`Triagem`, `Em preparação`, `Submetida`, `Resultado`), prazo independente e checklist de tarefas com suporte a **Desfazer**.
- **Calendário e ICS:** agenda agrupada por proximidade (`Críticos`, `Próximos`, `Mais adiante`, `Encerrados`), filtros separando benefícios e candidaturas e exportação em formato iCalendar (`.ics`) compatível com RFC 5545.
- **Competências e Evidências:** registro de competências comprovadas (com evidência textual e URL HTTP/HTTPS) e lacunas vinculadas a oportunidades.
- **Configurações, Critérios e Backup:** alternância persistente de tema (`Claro`, `Escuro`, `Sistema`), configuração dos pesos de prioridade explicável (soma obrigatória de `100%`) e backup/restauração JSON versionado (`opportunity-planbook-v1`) sem duplicação.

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
  - **Fontes e links externos:** quando sem conexão, a interface usa as fontes locais do sistema em fallback (sem alegar que Google Fonts foram baixadas). Oportunidades, candidaturas, competências, prazos e exportações `.ics`/`.json` operam offline; abrir links externos exige conexão e não há captura automática de páginas externas.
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
- Testes automatizados (domínio, armazenamento e PWA com fixtures isoladas):
  ```bash
  npm test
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

## Estrutura do projeto

```text
├── index.html                  # Metadados pt-BR, fontes e inicialização anti-flash de tema
├── metadata.json               # Identidade do applet (Opportunity Planbook)
├── package.json                # Scripts e dependências
├── vite.config.ts              # Configuração Vite + Tailwind CSS v4
├── docs/
│   └── HANDOFF.md              # Guia técnico de continuidade para o Google Antigravity
├── src/
│   ├── App.tsx                 # Estado global, rotas client-side, atalhos e persistência IDB
│   ├── index.css               # Tokens semânticos claro/escuro, foco, impressão e reduced-motion
│   ├── types.ts                # Contratos TypeScript de domínio e backup
│   ├── lib/
│   │   ├── db.ts               # Camada IndexedDB com transação atômica e tratamento de cota
│   │   ├── domain.ts           # Regras puras (URL, elegibilidade, prioridade, ICS, backup v1)
│   │   ├── pwa.ts              # Manifesto nativo, allowlist de cache e verificação do SW
│   │   ├── pwaBuild.ts         # Gerador de precache por hash e emissão de manifest/sw no build
│   │   └── seedData.ts         # Exemplos fictícios ancorados relativamente à data atual
│   ├── components/
│   │   ├── AppShell.tsx        # Navegação, banner offline, atualização SW confirmada e contexto Voltar
│   │   ├── BrandMark.tsx       # Nome textual e slot sr-only reservado para futuro SVG oficial
│   │   ├── ErrorSummary.tsx    # Sumário acessível de erros com salto de foco para o campo
│   │   ├── OpportunityDrawer.tsx
│   │   ├── OpportunityFormModal.tsx
│   │   ├── ShortcutsModal.tsx
│   │   └── StatusBadge.tsx
│   └── views/
│       ├── DashboardView.tsx
│       ├── OpportunitiesView.tsx
│       ├── ApplicationsView.tsx
│       ├── CalendarView.tsx
│       ├── CompetenciesView.tsx
│       └── SettingsView.tsx
└── tests/
    ├── domain.test.ts          # Testes automatizados de domínio e erros IndexedDB (fixtures isoladas)
    └── pwa.test.ts             # Testes de manifesto, precache, versões, allowlist e dist/
```

Consulte [`docs/HANDOFF.md`](./docs/HANDOFF.md) para detalhes arquiteturais, limites de importação, riscos, roteiro de smoke test manual e checklist de continuidade no Google Antigravity.
