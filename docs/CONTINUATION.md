# Opportunity Planbook — Continuidade (Protocolo V3.2 — Release Candidate)

Última atualização: 2026-12-20

## Estado Atual
- **Checkpoint anterior (`P01`–`P08` do Protocolo V3.1):** integralmente preservado e revalidado.
- **Protocolo V3.2 (Release Candidate):** todas as atividades tecnicamente executáveis no ambiente foram concluídas e testadas; restam exclusivamente as etapas dependentes de ativos externos não presentes no workspace (`Opportunity-Planbook-PWA-icons-proposta.zip`), escolha de licença (`LICENSE`) e validação offline após futura publicação em domínio público HTTPS.

## Correções e Melhorias Executadas no Ciclo V3.2
1. **Resolução de dependência `esbuild` vs `vite@8.4.4` (`package.json`):** removida a dependência direta não utilizada `esbuild@^0.25.0` que causava `ELSPROBLEMS` em `npm ls` contra `vite@8.4.4` (`^0.27.0 || ^0.28.0`). Agora `vite@8.4.4` e `tsx@4.23.16` compartilham `esbuild@0.28.2` deduped com `npm ls` 100% limpo (sem `--force` nem `--legacy-peer-deps`).
2. **Bug real corrigido em `src/views/OpportunitiesView.tsx`:** a barra **Filtros salvos** estava aninhada dentro do bloco `lg:hidden` (invisível em desktop `>= 1024px`); movida para sua própria seção `no-print` visível em desktop e mobile, além da inclusão do botão mobile de exportação **Markdown**.
3. **Bug real corrigido em `src/components/OpportunityFormModal.tsx`:** registros existentes com URL inalterada (como cópias criadas via **"Salvar como cópia"** no diálogo de conflito) eram bloqueados pela checagem de URL duplicada ao tentar editar/reconciliar; agora URL inalterada em registro existente é permitida mantendo o bloqueio de duplicatas para novos cadastros e trocas de URL.
4. **Endurecimento multi-aba (`src/lib/db.ts`, `src/lib/sync.ts`, `src/App.tsx`):**
   - Adicionada transação atômica read-modify-write `bulkPatchOpportunities` para evitar sobrescrita em operações em lote simultâneas entre abas.
   - Adicionado `mergeConcurrentLocalState` na restauração de backup (`handleApplyMergedBackup`) para preservar registros criados ou editados em outra aba enquanto o usuário pré-visualizava o diff.
   - Migrados `handlePromoteToApplication`, `handleMoveStage`, `handleToggleTask`, `handleAddTask`, `handleDeleteTask`, `handleDeleteApplication`, `handleDeleteCompetency` e `handleSaveProfile` para gravação verificada (`upsertApplicationChecked`) e/ou sincronização `broadcastPlanbookSync`.
5. **PWA, Metadados e Privacidade (`src/lib/pwaBuild.ts`, `index.html`, `src/views/SettingsView.tsx`):**
   - Incluída extensão `.ico` em `PRECACHE_EXTENSIONS` (`src/lib/pwaBuild.ts`) para precache automático do futuro `favicon.ico`.
   - Enriquecidos metadados Open Graph / Twitter / Web App em `index.html` (`og:locale`, `og:site_name`, `application-name`, `apple-mobile-web-app-title`) sem inventar domínio, URLs ou ícones.
   - Atualizado o aviso de privacidade em `SettingsView.tsx` (fontes nativas sem CDN, ausência de nuvem/backend, riscos de limpeza de dados do navegador, backups periódicos e exportações offline JSON/CSV/MD/ICS).
6. **Suíte E2E reproduzível e auditoria em 9 resoluções (`scripts/e2e_verify.mjs`, `scripts/accessibility_audit.mjs`):**
   - Criada suíte `npm run test:e2e` zero-dependência e portátil (descoberta automática de Chromium via `CHROME_BIN`/`which`/caminhos padrão/Playwright cache) rodando contra `dist/` real.
   - Ampliada `scripts/accessibility_audit.mjs` para cobrir todas as **9 resoluções**: `320, 360, 390, 412, 768, 1024, 1366, 1440, 1920px`.
7. **Limpeza e Preparação para Publicação (`.gitignore`, `docs/DEPLOY.md`):**
   - Adicionados `.playwright-cli/`, `.aistudio/` e `*.tsbuildinfo` ao `.gitignore` preservando os arquivos de trabalho locais.
   - Criado guia completo de publicação estática gratuita, recuperação e privacidade em `docs/DEPLOY.md`.

## Resultados Reais de Verificação
- `npm ls --depth=0` & `npm ls esbuild --all`: **0 problemas** (`esbuild@0.28.2` deduped).
- `npm run lint` (`tsc --noEmit`): **APROVADO (0 erros)**.
- `npm run verify:production`: **APROVADO — 65/65 testes aprovados** (60 domínio/sync/storage + 5 PWA/VM, `0` falhas).
- `node scripts/accessibility_audit.mjs`: **APROVADO** em todas as **9 resoluções** (`320`–`1920px`), contraste WCAG AA (claro H1 `16.61:1`, escuro H1 `20.12:1`, botão primário escuro `17.32:1`), zero resíduos azuis no escuro, ARIA/foco/teclado e manifesto PWA.
- `npm run test:e2e` (Chromium real sobre `dist/`): **APROVADO — 6/6 blocos**:
  1. SW `op-planbook-*` ativo controlando a página (`28/28` ativos em cache) e **0 requisições externas**.
  2. Temas claro/escuro (`#000000`) + **impressão A4 em PDF real** (Claro ~103 KB, Escuro ~151 KB, fundo branco em `@media print`).
  3. **Validação offline local completa (18/18 passos)**: 2 reloads offline, 6 telas, criação/edição de oportunidade, alteração de candidatura, filtro salvo, calendário, exports JSON/CSV/MD/ICS e persistência confirmada.
  4. **Segurança multi-aba real**: registros distintos, conflito no mesmo registro com `role="alertdialog"`, `Salvar como cópia` preservando ambas versões, e exclusão externa durante edição detectada (`Removida em outra aba`).
  5. **Backup e restauração**: JSON malformado e schema incompatível bloqueados; restauração repetida deduplicada e persistida.
  6. **0 exceções não tratadas** durante toda a execução.

## Bloqueios e Pendências Externas
1. **BLOQUEADO — Pacote de ícones oficiais (`Opportunity-Planbook-PWA-icons-proposta.zip`):** arquivo não encontrado no workspace. Seções 04 (arquivos em `public/icons/`), 05 (`icons[]` reais em `src/lib/pwa.ts` e atualização correspondente em `tests/pwa.test.ts`), 06 (símbolo oficial em `BrandMark.tsx`) e 07 (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png` em `index.html`) permanecem aguardando o fornecimento real do pacote (nenhum ícone foi inventado ou redesenhado).
2. **PENDENTE — Licença (`LICENSE`):** definição pendente do responsável.
3. **TESTE NÃO EXECUTADO — Validação offline em hospedagem pública HTTPS:** validada integralmente em servidor local de produção (`dist/`), aguardando futura publicação autorizada para validação no domínio público final.
4. **Limitação de acessibilidade:** testes automatizados cobrem contraste, nomes acessíveis, teclado e foco; validação manual complementar com leitor de tela real (NVDA/VoiceOver) permanece recomendada antes de declarar conformidade WCAG 2.2 AA integral.
