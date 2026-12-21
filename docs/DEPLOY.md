# Opportunity Planbook — Guia de Publicação Estática, Recuperação e Privacidade

Última atualização: 2026-12-20 (Protocolo V3.2 — Release Candidate)

> **Status de publicação e licença:** nenhuma publicação automática foi executada neste checkpoint. A escolha do arquivo `LICENSE` permanece **pendente de decisão do responsável** antes da distribuição pública.

---

## 1. Requisitos de Build e Artefatos

O **Opportunity Planbook** é uma aplicação estática **100% client-side** (SPA React + Vite + Tailwind CSS v4) sem backend obrigatório, sem variáveis de ambiente secretas e sem chamadas a APIs externas.

- **Node.js recomendado:** `22.x` LTS ou superior.
- **Instalação limpa:** `npm ci` (ou `npm install`, sem `--force` ou `--legacy-peer-deps`).
- **Comando de build:** `npm run build`
- **Diretório publicado:** `dist/`
- **Verificação pré-publicação recomendada:**
  ```bash
  npm run verify:production
  node scripts/accessibility_audit.mjs
  npm run test:e2e
  ```

### Artefatos obrigatórios em `dist/`
- `dist/index.html`
- `dist/manifest.webmanifest`
- `dist/sw.js` (Service Worker nativo versionado por hash SHA-256 de todos os ativos próprios)
- `dist/assets/*` (JS, CSS e chunks lazy, incluindo `DistributionChartCard`)
- `dist/brand/toliveiralima-wordmark-dark.svg` e `dist/brand/toliveiralima-wordmark-light.svg`
- *(Quando o pacote oficial de ícones for integrado: `dist/icons/*`, `dist/favicon.ico` e `dist/apple-touch-icon.png`)*

---

## 2. Opções de Hospedagem Estática Gratuita

A aplicação pode ser publicada em qualquer hospedagem estática HTTPS gratuita:

1. **Cloudflare Pages** (recomendado para SPA estática)
   - Build command: `npm run build`
   - Output directory: `dist`
   - Cabeçalho recomendado para `/sw.js`: `Cache-Control: no-cache, no-store, must-revalidate`
   - Cabeçalho recomendado para `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`
2. **Netlify**
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Fallback SPA (`/* /index.html 200`) preservando `/sw.js` e `/manifest.webmanifest` como arquivos diretos.
3. **Vercel (Static)**
   - Framework Preset: `Vite`
   - Build command: `npm run build`
   - Output directory: `dist`
4. **GitHub Pages**
   - Publicar a pasta `dist/` via workflow de Actions (ajustar `base` em `vite.config.ts` apenas se hospedado em subcaminho `/<repo>/`; em domínio raiz `/` nenhuma alteração é necessária).

> **HTTPS obrigatório:** Service Workers e instalabilidade PWA só funcionam em produção sobre **HTTPS** (ou `localhost` / `127.0.0.1` localmente).

---

## 3. Procedimento de Recuperação e Rollback

- **Rollback de versão:** restaurar o deploy estático anterior na plataforma de hospedagem. Como o `sw.js` usa hash do conteúdo (`CACHE_NAME = op-planbook-<hash>`), o navegador detecta a mudança do `sw.js`, instala a versão restaurada e limpa caches `op-planbook-*` antigos sem tocar no IndexedDB do usuário.
- **Recuperação de dados do usuário:** o usuário deve restaurar seu último arquivo `.json` (`opportunity-planbook-v1`) em **Configurações → Backup e Restauração** usando **Pré-visualizar diferenças → Confirmar restauração** (mesclagem não destrutiva e deduplicada por URL).

---

## 4. Aviso de Privacidade e Limitações (Local-First)

- **Armazenamento local exclusivo:** oportunidades, candidaturas, competências e perfil são gravados apenas no **IndexedDB** (`opportunity_planbook_db`) do navegador do usuário; preferências de tema, filtros salvos, lembrete de backup e biblioteca de documentos ficam em `localStorage`.
- **Sem backend obrigatório, conta ou telemetria:** nenhum dado pessoal ou registro é enviado a servidores externos. Não há anúncios, rastreadores nem fontes externas (Google Fonts removidas).
- **Sem sincronização em nuvem:** a sincronização automática ocorre apenas entre abas locais do mesmo navegador (`BroadcastChannel` + `localStorage` + validação otimista na transação IndexedDB). Para transferir dados entre dispositivos, utilize exportação/importação `.json`.
- **Risco ao limpar dados do navegador:** limpar apenas o cache de arquivos normalmente mantém o IndexedDB, mas **excluir dados do site / cookies / armazenamento local** ou usar **janela anônima** apaga os dados locais permanentemente.
- **Importância dos backups:** faça backups `.json` periódicos em **Configurações**.
- **Limitações do funcionamento offline:** navegação pelas 6 telas, criação/edição, filtros salvos, calendário e exportações `.json`, `.csv`, `.md` e `.ics` funcionam offline após o Service Worker controlar a página; abrir links externos de editais requer conexão e não há scraping automático de páginas externas.

---

## 5. Checklist Final Antes da Primeira Publicação Pública

- [ ] Integrar o pacote oficial `Opportunity-Planbook-PWA-icons-proposta.zip` (PNG `192×192`, `512×512`, `maskable 512×512`, Apple Touch Icon `180×180`, favicons SVG/ICO/16/32/48 e símbolo SVG em `BrandMark.tsx`).
- [ ] Atualizar `src/lib/pwa.ts` (`icons[]`), `index.html` (links de favicon/apple-touch-icon) e `tests/pwa.test.ts`.
- [ ] Definir e adicionar o arquivo `LICENSE` aprovado pelo responsável.
- [ ] Executar `npm run verify:production`, `node scripts/accessibility_audit.mjs` e `npm run test:e2e`.
- [ ] Após publicar em HTTPS, executar a validação offline real no domínio público publicado.
