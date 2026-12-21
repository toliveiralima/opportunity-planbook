# Opportunity Planbook — Pendências e Limitações Conhecidas

Última atualização: 2026-12-20 (Protocolo V3.2 — Release Candidate)

## Pendências Externas / Bloqueios
1. **Pacote oficial de ícones PWA (`Opportunity-Planbook-PWA-icons-proposta.zip`)**
   - Status: **BLOQUEADO** (pacote ausente no workspace; política permanente proíbe inventar ou redesenhar ícones).
   - Impacto: `manifest.webmanifest` mantém `icons: []`, `BrandMark.tsx` mantém apenas o nome textual e `index.html` não declara links quebrados de favicon/apple-touch-icon. O carregamento offline funciona normalmente, mas navegadores podem não exibir o prompt automático de instalação até os PNGs oficiais (`192×192`, `512×512`, `maskable`) serem fornecidos.
2. **Validação offline em hospedagem pública HTTPS**
   - Status: **TESTE NÃO EXECUTADO** (nenhuma publicação automática foi realizada).
   - Observação: a validação offline completa de 18 passos **foi executada e aprovada** sobre o build real de produção (`dist/`) servido localmente em `npm run test:e2e`.
3. **Escolha de licença (`LICENSE`)**
   - Status: **PENDENTE** de aprovação do responsável antes de eventual distribuição pública.

## Limitações Arquiteturais e Técnicas Verificadas
4. **Captura de páginas externas (CORS / local-first)**
   - Status: limitação intencional. O aplicativo não envia URLs a servidores externos nem realiza scraping automático; links capturados são registrados localmente com critérios inicialmente marcados como `Desconhecido`.
5. **Armazenamento local no navegador (IndexedDB / `localStorage`)**
   - Status: comportamento padrão de apps local-first sem nuvem. Apagar dados do site/cookies ou usar aba anônima apaga os dados locais; a sincronização automática ocorre apenas entre abas do mesmo navegador. Backups `.json` periódicos são recomendados.
6. **Conformidade WCAG 2.2 AA com leitor de tela real**
   - Status: auditoria automatizada aprovada (`scripts/accessibility_audit.mjs` em 9 resoluções, contraste, foco, teclado e ARIA), mas não substitui validação manual complementar em leitores de tela reais (NVDA, VoiceOver, TalkBack).
