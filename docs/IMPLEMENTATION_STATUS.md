# Opportunity Planbook — Status de Implementação (Protocolo V3.2 — Release Candidate)

Última atualização: 2026-12-20

- **Base V3.1 (`P01`–`P08`)**: preservada e revalidada.
- **Verificações V3.2**: `npm run lint` (`0` erros), `npm run verify:production` (**65/65 testes aprovados**), `node scripts/accessibility_audit.mjs` (**9/9 resoluções**), `npm run test:e2e` (**6/6 blocos em Chromium real sobre `dist/`**), `compile_applet` e `lint_applet` aprovados.

## Matriz de Status — Protocolo V3.2 (Release Candidate)

| Seção / Lote | Escopo | Status |
|---|---|---|
| `P01`–`P08` (V3.1) | Dashboard, filtros salvos, UX, multi-aba, impressão A4, Markdown, limpeza de deps, fontes nativas, docs. | CONCLUÍDO E TESTADO |
| `V3.2 — 03` | Auditoria inicial, linha de base e correção do conflito `esbuild@^0.25.0` vs `vite@8.4.4` (`npm ls` limpo). | CONCLUÍDO E TESTADO |
| `V3.2 — 04` | Integração física do pacote `Opportunity-Planbook-PWA-icons-proposta.zip` em `public/icons/`. | BLOQUEADO *(pacote `.zip` ausente no workspace)* |
| `V3.2 — 05` | Manifesto PWA com `icons[]` reais e testes de integridade/dimensões dos ícones. | BLOQUEADO *(depende do pacote oficial; estrutura e campos obrigatórios validados com `icons: []`)* |
| `V3.2 — 06` | Símbolo oficial do produto em `src/components/BrandMark.tsx`. | BLOQUEADO *(depende do SVG oficial do pacote)* |
| `V3.2 — 07` | Metadados Open Graph/Twitter revisados em `index.html`; links de favicon/Apple Touch Icon aguardam pacote oficial. | IMPLEMENTADO, AGUARDANDO VALIDAÇÃO *(metadados concluídos; links de ícones bloqueados pelo pacote)* |
| `V3.2 — 08` | Auditoria `pwaBuild.ts` / `build.mjs`, inclusão de `.ico` no precache, política restritiva de cache e ciclo SW validado. | CONCLUÍDO E TESTADO |
| `V3.2 — 09` | Validação offline completa (18/18 passos) sobre `dist/` em servidor local. Validação em hospedagem pública: `TESTE NÃO EXECUTADO`. | CONCLUÍDO E TESTADO *(local)* / PENDENTE *(produção publicada)* |
| `V3.2 — 10` | Segurança multi-aba endurecida (`bulkPatchOpportunities`, `mergeConcurrentLocalState`, conflito em edição/exclusão externa e cópia editável). | CONCLUÍDO E TESTADO |
| `V3.2 — 11` | Backup e restauração testados em navegador real (malformado, incompatível, deduplicação repetida, persistência). | CONCLUÍDO E TESTADO |
| `V3.2 — 12` | UX, modo escuro preto neutro, correção de visibilidade dos Filtros Salvos em desktop e validação em 9 resoluções (`320`–`1920px`). | CONCLUÍDO E TESTADO |
| `V3.2 — 13` | Auditoria automatizada WCAG 2.2 AA (`scripts/accessibility_audit.mjs`); teste manual com leitor de tela real recomendado. | CONCLUÍDO E TESTADO *(automatizado)* |
| `V3.2 — 14` | Impressão A4 em PDF real (claro e escuro com fundo branco) e exportações locais JSON/CSV/MD/ICS verificadas. | CONCLUÍDO E TESTADO |
| `V3.2 — 15` | Desempenho: lazy Recharts preservado, 0 requisições externas, bundle principal 118 kB gzip, build em ~0,7s. | CONCLUÍDO E TESTADO |
| `V3.2 — 16` | Suíte E2E reproduzível e portátil `scripts/e2e_verify.mjs` (`npm run test:e2e`, 6/6 blocos aprovados). | CONCLUÍDO E TESTADO |
| `V3.2 — 17` | Revisão de `.gitignore` (`.aistudio/`, `.playwright-cli/`, `*.tsbuildinfo`), limpeza de temporários e conferência de ausência de credenciais. | CONCLUÍDO E TESTADO |
| `V3.2 — 18–19` | Documentação alinhada (`README`, `CHANGELOG`, `docs/*`) + guia de publicação, recuperação e aviso de privacidade (`docs/DEPLOY.md` e `SettingsView`). | CONCLUÍDO E TESTADO |

## Pendências Externas
1. Fornecer o pacote `Opportunity-Planbook-PWA-icons-proposta.zip` para desbloquear Seções 04, 05, 06 e links de favicon da Seção 07.
2. Definir e aprovar a licença (`LICENSE`).
3. Executar validação offline final após publicação autorizada em domínio HTTPS público (`TESTE NÃO EXECUTADO`).
