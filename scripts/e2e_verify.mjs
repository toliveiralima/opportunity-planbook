/**
 * Reproducible Production E2E Suite — Opportunity Planbook (Protocol V3.2)
 *
 * Zero external npm dependencies: uses Node built-in HTTP server + native WebSocket CDP
 * against the real production build in `dist/` (including `/sw.js` and `/manifest.webmanifest`).
 *
 * Portable across machines:
 *   npm run build && npm run test:e2e
 *   (or set CHROME_BIN=/path/to/chromium if Chromium is installed in a custom path)
 */
import cp from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
if (!fs.existsSync(path.join(distDir, 'index.html')) || !fs.existsSync(path.join(distDir, 'sw.js'))) {
  console.error('FALHA: dist/index.html ou dist/sw.js ausentes. Execute `npm run build` antes de `npm run test:e2e`.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function resolveChromeBinary() {
  const fromEnv = process.env.CHROME_BIN || process.env.CHROMIUM_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    try {
      const found = cp
        .execFileSync('which', [bin], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        .trim();
      if (found && fs.existsSync(found)) return found;
    } catch {
      // continue
    }
  }

  for (const candidate of [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }

  for (const root of [path.join(os.homedir(), '.cache', 'ms-playwright'), '/ms-playwright']) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root).sort().reverse();
      for (const entry of entries) {
        for (const rel of [
          path.join(entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          path.join(entry, 'chrome-linux64', 'chrome'),
          path.join(entry, 'chrome-linux', 'chrome'),
        ]) {
          const full = path.join(root, rel);
          if (fs.existsSync(full)) return full;
        }
      }
    } catch {
      // ignore
    }
  }

  throw new Error('Chromium/Chrome não encontrado. Defina CHROME_BIN ou instale Chromium no ambiente.');
}

const server = http.createServer((req, res) => {
  const rawPath = (req.url || '/').split('?')[0];
  let filePath = path.join(distDir, rawPath === '/' ? 'index.html' : rawPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': rawPath === '/sw.js' ? 'no-cache' : 'public, max-age=0',
  });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const appUrl = `http://127.0.0.1:${port}`;

const chromeBin = resolveChromeBinary();
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'op-e2e-'));
const chrome = cp.spawn(
  chromeBin,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

const debugPort = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timeout iniciando Chromium CDP.')), 15000);
  const onData = (chunk) => {
    const match = chunk.toString().match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
    if (match) {
      clearTimeout(timer);
      resolve(Number(match[1]));
    }
  };
  chrome.stderr.on('data', onData);
  chrome.stdout.on('data', onData);
  chrome.on('exit', (code) => {
    clearTimeout(timer);
    reject(new Error(`Chromium encerrou prematuramente (código ${code}).`));
  });
});

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Page eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function openTab(url) {
  const res = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT',
  });
  const target = await res.json();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.ready;
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');
  return { id: target.id, client };
}

async function closeTab(tab) {
  tab.client.close();
  try {
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${tab.id}`);
  } catch {
    // ignore
  }
}

async function waitFor(fn, label, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timeout aguardando condição: ${label}`);
}

const results = [];
let failures = 0;

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail || '' });
    console.log(`PASS E2E: ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    failures++;
    results.push({ name, ok: false, detail: String(err?.message || err) });
    console.error(`FAIL E2E: ${name} — ${err?.message || err}`);
  }
}

let tab1;
let tab2;

try {
  tab1 = await openTab(appUrl);
  const consoleErrors = [];
  const externalRequests = [];
  tab1.client.on('Runtime.exceptionThrown', (p) => {
    consoleErrors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'Uncaught exception');
  });
  tab1.client.on('Network.requestWillBeSent', (p) => {
    const reqUrl = p.request?.url || '';
    if (reqUrl.startsWith('http') && !reqUrl.startsWith(appUrl)) {
      externalRequests.push(reqUrl);
    }
  });

  await tab1.client.send('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // 1. Inicialização, Manifesto PWA, SW instalação/ativação/controle e Zero chamadas externas
  await step('01. Inicialização, Service Worker ativo e zero requisições externas', async () => {
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('h1') && document.body.innerText.includes('Visão geral'))`),
      'H1 Visão geral',
    );
    const manifest = await tab1.client.eval(`
      fetch('/manifest.webmanifest').then(async (r) => ({ status: r.status, json: await r.json() }))
    `);
    if (manifest.status !== 200) throw new Error(`Manifesto retornou HTTP ${manifest.status}`);
    if (manifest.json.name !== 'Opportunity Planbook' || manifest.json.display !== 'standalone') {
      throw new Error('Campos obrigatórios do manifesto inválidos');
    }

    // Aguardar SW instalar, ativar e controlar a página
    await waitFor(
      () =>
        tab1.client.eval(`(async () => {
          if (!('serviceWorker' in navigator)) return false;
          const reg = await navigator.serviceWorker.ready;
          return Boolean(reg.active && navigator.serviceWorker.controller);
        })()`),
      'Service Worker controlando a página',
      15000,
    );

    const swReady = await tab1.client.eval(`(async () => {
      const ctrl = navigator.serviceWorker.controller;
      return new Promise((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data);
        ctrl.postMessage({ type: 'CHECK_OFFLINE_READY' }, [ch.port2]);
      });
    })()`);
    if (!swReady?.ready || swReady.cachedCount !== swReady.expectedCount) {
      throw new Error(`Cache offline incompleto: ${JSON.stringify(swReady)}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(`Requisições externas inesperadas detectadas: ${externalRequests.join(', ')}`);
    }
    return `SW ${swReady.version} (${swReady.cachedCount}/${swReady.expectedCount} ativos), 0 req externas`;
  });

  // 2. Temas (Claro e Escuro preto neutro) + Impressão A4 em PDF real
  await step('02. Temas Claro/Escuro e impressão A4 real (PDF gerado em ambos os temas)', async () => {
    // Garantir modo claro
    await tab1.client.eval(`(() => {
      localStorage.setItem('op_theme_pref_v1', 'light');
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    })()`);
    const lightPdf = await tab1.client.send('Page.printToPDF', {
      paperWidth: 8.27,
      paperHeight: 11.69,
      printBackground: true,
    });
    const lightBuf = Buffer.from(lightPdf.data, 'base64');
    if (!lightBuf.subarray(0, 5).toString('utf8').startsWith('%PDF-') || lightBuf.length < 8000) {
      throw new Error(`PDF claro inválido (${lightBuf.length} bytes)`);
    }

    // Garantir modo escuro preto neutro (#000000)
    await tab1.client.eval(`(() => {
      localStorage.setItem('op_theme_pref_v1', 'dark');
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    })()`);
    const darkBg = await tab1.client.eval(`getComputedStyle(document.body).backgroundColor`);
    if (darkBg !== 'rgb(0, 0, 0)') {
      throw new Error(`Fundo escuro esperado rgb(0, 0, 0), obtido ${darkBg}`);
    }

    // Conferir @media print no modo escuro
    await tab1.client.send('Emulation.setEmulatedMedia', { media: 'print' });
    const printStyles = await tab1.client.eval(`(() => ({
      bodyBg: getComputedStyle(document.body).backgroundColor,
      htmlBg: getComputedStyle(document.documentElement).backgroundColor,
      navDisplay: document.querySelector('nav') ? getComputedStyle(document.querySelector('nav')).display : 'none',
    }))()`);
    await tab1.client.send('Emulation.setEmulatedMedia', { media: 'screen' });
    if (printStyles.bodyBg !== 'rgb(255, 255, 255)' || printStyles.navDisplay !== 'none') {
      throw new Error(`Estilos de impressão no escuro incorretos: ${JSON.stringify(printStyles)}`);
    }

    const darkPdf = await tab1.client.send('Page.printToPDF', {
      paperWidth: 8.27,
      paperHeight: 11.69,
      printBackground: true,
    });
    const darkBuf = Buffer.from(darkPdf.data, 'base64');
    if (!darkBuf.subarray(0, 5).toString('utf8').startsWith('%PDF-') || darkBuf.length < 8000) {
      throw new Error(`PDF escuro inválido (${darkBuf.length} bytes)`);
    }
    return `PDF Claro ${Math.round(lightBuf.length / 1024)} KB, PDF Escuro ${Math.round(darkBuf.length / 1024)} KB, printBg branco`;
  });

  // 3. Validação OFFLINE completa em produção local (todos os passos da Seção 09)
  await step('03. Validação OFFLINE completa (recarregar, 6 telas, CRUD, candidatura, filtro salvo, calendário, exports JSON/CSV/MD/ICS, persistência)', async () => {
    await tab1.client.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    try {

    // Recarregar offline
    await tab1.client.send('Page.reload', { ignoreCache: false });
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('h1') && document.body.innerText.includes('Visão geral'))`),
      'Reload offline Visão geral',
      15000,
    );

    // Captura rápida de oportunidade fictícia offline (input único quick-capture-url)
    await tab1.client.eval(`(() => {
      const setNative = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const urlInput = document.getElementById('quick-capture-url');
      if (!urlInput) throw new Error('Campo quick-capture-url não encontrado');
      setNative(urlInput, 'https://edital-offline-rc.example.org/bolsa-2026');
      urlInput.closest('form').requestSubmit();
    })()`);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Link registrado na Caixa de entrada')`),
      'Toast de registro offline',
    );

    // Navegar para Oportunidades offline, editar oportunidade, criar filtro salvo e testar exports CSV + MD
    const clickNav = (label) =>
      tab1.client.eval(`(() => {
        const btns = Array.from(document.querySelectorAll('aside nav button, nav button'));
        const btn = btns.find((b) => b.textContent && b.textContent.trim().startsWith(${JSON.stringify(label)}));
        if (!btn) throw new Error('Botão de navegação não encontrado: ' + ${JSON.stringify(label)});
        btn.click();
      })()`);

    await clickNav('Todas');
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('edital-offline-rc.example.org')`),
      'Oportunidade criada visível em Oportunidades offline',
    );

    // Editar oportunidade offline
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button[aria-label^="Editar "]')).find((b) =>
        (b.getAttribute('aria-label') || '').includes('edital-offline-rc.example.org')
      );
      if (!btn) throw new Error('Botão editar da oportunidade offline não encontrado');
      btn.click();
    })()`);
    await waitFor(() => tab1.client.eval(`Boolean(document.getElementById('opp-form-title-input'))`), 'Modal de edição aberto');
    await tab1.client.eval(`(() => {
      const el = document.getElementById('opp-form-title-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Bolsa Offline RC Editada');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const saveBtn = document.querySelector('[role="dialog"] button[type="submit"]');
      if (!saveBtn) throw new Error('Botão salvar do modal não encontrado');
      saveBtn.click();
    })()`);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Bolsa Offline RC Editada')`),
      'Título editado offline refletido na lista',
    );

    // Criar e aplicar filtro salvo offline
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Salvar filtro');
      if (!btn) throw new Error('Botão Salvar filtro não encontrado');
      btn.click();
    })()`);
    await waitFor(() => tab1.client.eval(`Boolean(document.getElementById('saved-filter-name'))`), 'Input filtro salvo');
    await tab1.client.eval(`(() => {
      const el = document.getElementById('saved-filter-name');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Filtro Offline RC');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.closest('form').requestSubmit();
    })()`);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Filtro Offline RC')`),
      'Filtro salvo criado offline',
    );

    // Exportar CSV e Markdown offline (capturando clique em blob URL)
    const oppExports = await tab1.client.eval(`(() => {
      const downloads = [];
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) downloads.push(this.download);
        return origClick.apply(this, arguments);
      };
      try {
        const mdBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'MD');
        const csvBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'CSV');
        if (!mdBtn || !csvBtn) throw new Error('Botões MD/CSV ausentes');
        mdBtn.click();
        csvBtn.click();
      } finally {
        HTMLAnchorElement.prototype.click = origClick;
      }
      return downloads;
    })()`);
    if (!oppExports.some((d) => d.endsWith('.md')) || !oppExports.some((d) => d.endsWith('.csv'))) {
      throw new Error(`Exports MD/CSV offline não disparados: ${JSON.stringify(oppExports)}`);
    }

    // Navegar para Candidaturas e alterar uma candidatura offline (marcar tarefa)
    await clickNav('Candidaturas');
    await waitFor(
      () => tab1.client.eval(`document.querySelector('h1')?.textContent?.includes('Candidaturas')`),
      'Tela Candidaturas offline',
    );
    const appChanged = await tab1.client.eval(`(() => {
      const cb = document.querySelector('main input[type="checkbox"]');
      if (cb) {
        cb.click();
        return 'checkbox';
      }
      const advanceBtn = Array.from(document.querySelectorAll('main button')).find((b) => /Avançar/i.test(b.textContent || ''));
      if (advanceBtn) {
        advanceBtn.click();
        return 'advance';
      }
      return '';
    })()`);
    if (!appChanged) throw new Error('Nenhum controle de alteração de candidatura encontrado offline');

    // Navegar para Calendário offline e exportar ICS
    await clickNav('Calendário');
    await waitFor(
      () => tab1.client.eval(`document.querySelector('h1')?.textContent?.includes('Calendário')`),
      'Tela Calendário offline',
    );
    const icsExports = await tab1.client.eval(`(() => {
      const downloads = [];
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) downloads.push(this.download);
        return origClick.apply(this, arguments);
      };
      try {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => /Baixar \.ics/i.test(b.textContent || ''));
        if (!btn) throw new Error('Botão Baixar .ics ausente');
        btn.click();
      } finally {
        HTMLAnchorElement.prototype.click = origClick;
      }
      return downloads;
    })()`);
    if (!icsExports.some((d) => d.endsWith('.ics'))) {
      throw new Error(`Export .ics offline falhou: ${JSON.stringify(icsExports)}`);
    }

    // Navegar para Competências offline
    await clickNav('Competências');
    await waitFor(
      () => tab1.client.eval(`document.querySelector('h1')?.textContent?.includes('Competências')`),
      'Tela Competências offline',
    );

    // Navegar para Configurações offline e exportar JSON
    await clickNav('Configurações');
    await waitFor(
      () => tab1.client.eval(`document.querySelector('h1')?.textContent?.includes('Configurações')`),
      'Tela Configurações offline',
    );
    const jsonExports = await tab1.client.eval(`(() => {
      const downloads = [];
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) downloads.push(this.download);
        return origClick.apply(this, arguments);
      };
      try {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => /Baixar \.json/i.test(b.textContent || ''));
        if (!btn) throw new Error('Botão Baixar .json ausente');
        btn.click();
      } finally {
        HTMLAnchorElement.prototype.click = origClick;
      }
      return downloads;
    })()`);
    if (!jsonExports.some((d) => d.endsWith('.json'))) {
      throw new Error(`Export .json offline falhou: ${JSON.stringify(jsonExports)}`);
    }

    // Recarregar novamente AINDA offline e confirmar persistência
    await tab1.client.send('Page.reload', { ignoreCache: false });
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('h1') && document.body.innerText.includes('Visão geral'))`),
      'Segundo reload offline',
      15000,
    );
    await clickNav('Todas');
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('h1')?.textContent?.includes('Oportunidades'))`),
      'Tela Oportunidades aberta após 2º reload offline',
      15000,
    );
    const offlineState = await tab1.client.eval(`({
      hasOpp: document.body.innerText.includes('Bolsa Offline RC Editada'),
      hasFilter: document.body.innerText.includes('Filtro Offline RC'),
      lsFilters: localStorage.getItem('op_saved_filters_v1'),
      h1: document.querySelector('h1')?.textContent || '',
    })`);
    if (!offlineState.hasOpp || !offlineState.hasFilter) {
      throw new Error(`Persistência offline incompleta: ${JSON.stringify(offlineState)}`);
    }

    return '18/18 passos offline aprovados (2 reloads, 6 rotas, CRUD, filtro salvo, exports JSON/CSV/MD/ICS)';
    } finally {
      await tab1.client.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
    }
  });

  // 4. Segurança Multi-aba real (registros distintos, mesmo registro com conflito, cópia segura, exclusão externa)
  await step('04. Segurança Multi-aba (registros distintos, conflito no mesmo registro, cópia segura, exclusão externa)', async () => {
    tab2 = await openTab(appUrl);
    await waitFor(
      () => tab2.client.eval(`Boolean(document.querySelector('h1') && document.body.innerText.includes('Visão geral'))`),
      'Aba 2 carregada',
    );
    await tab2.client.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('aside nav button, nav button'));
      btns.find((b) => b.textContent?.trim().startsWith('Todas')).click();
    })()`);
    await waitFor(() => tab2.client.eval(`document.body.innerText.includes('Bolsa Offline RC Editada')`), 'Registro na Aba 2');

    // Cenário 0: Duas abas editam registros DIFERENTES sem perda
    await tab2.client.eval(`(() => {
      const otherBtn = Array.from(document.querySelectorAll('button[aria-label^="Editar "]')).find(
        (b) => !(b.getAttribute('aria-label') || '').includes('Bolsa Offline RC Editada'),
      );
      if (!otherBtn) throw new Error('Outro registro para teste concorrente não encontrado');
      otherBtn.click();
    })()`);
    await waitFor(() => tab2.client.eval(`Boolean(document.getElementById('opp-form-title-input'))`), 'Modal registro B na Aba 2');
    await tab2.client.eval(`(() => {
      const el = document.getElementById('opp-form-title-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Registro B Editado Aba 2');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[role="dialog"] button[type="submit"]').click();
    })()`);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Registro B Editado Aba 2')`),
      'Edição de registro distinto sincronizada para Aba 1',
    );

    // Cenário A: Aba 1 abre modal de edição de "Bolsa Offline RC Editada" e altera título sem salvar
    await tab1.client.eval(`(() => {
      const btn = document.querySelector('button[aria-label="Editar Bolsa Offline RC Editada"]');
      if (!btn) throw new Error('Botão editar não encontrado na Aba 1');
      btn.click();
    })()`);
    await waitFor(() => tab1.client.eval(`Boolean(document.getElementById('opp-form-title-input'))`), 'Modal Aba 1 aberto');
    await tab1.client.eval(`(() => {
      const el = document.getElementById('opp-form-title-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Versão da Aba 1');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

    // Aba 2 edita O MESMO registro primeiro e salva
    await tab2.client.eval(`(() => {
      document.querySelector('button[aria-label="Editar Bolsa Offline RC Editada"]').click();
    })()`);
    await waitFor(() => tab2.client.eval(`Boolean(document.getElementById('opp-form-title-input'))`), 'Modal Aba 2 aberto');
    await tab2.client.eval(`(() => {
      const el = document.getElementById('opp-form-title-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Versão da Aba 2');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[role="dialog"] button[type="submit"]').click();
    })()`);
    await waitFor(() => tab2.client.eval(`document.body.innerText.includes('Versão da Aba 2')`), 'Aba 2 salvou');

    // Confirmar que a Aba 1 NÃO perdeu seu rascunho aberto
    const tab1StillHasDraft = await tab1.client.eval(`document.getElementById('opp-form-title-input')?.value`);
    if (tab1StillHasDraft !== 'Versão da Aba 1') {
      throw new Error(`Rascunho aberto na Aba 1 foi sobrescrito: "${tab1StillHasDraft}"`);
    }

    // Aba 1 tenta salvar → deve abrir alertdialog de conflito!
    await tab1.client.eval(`document.querySelector('[role="dialog"] button[type="submit"]').click()`);
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('[role="alertdialog"]')?.textContent?.includes('Conflito de edição detectado'))`),
      'Diálogo de conflito na Aba 1',
    );

    // Aba 1 escolhe "Salvar como cópia" → ambas versões preservadas!
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('[role="alertdialog"] button')).find((b) => b.textContent?.includes('Salvar como cópia'));
      if (!btn) throw new Error('Botão Salvar como cópia ausente');
      btn.click();
    })()`);
    await waitFor(
      () =>
        tab1.client.eval(
          `document.body.innerText.includes('Versão da Aba 2') && document.body.innerText.includes('Versão da Aba 1 (cópia de conflito)')`,
        ),
      'Ambas versões preservadas após Salvar como cópia',
    );

    // Cenário B: Exclusão externa durante edição
    await tab1.client.eval(`(() => {
      const btn = document.querySelector('button[aria-label="Editar Versão da Aba 1 (cópia de conflito)"]');
      if (!btn) throw new Error('Botão editar cópia ausente na Aba 1');
      btn.click();
    })()`);
    await waitFor(() => tab1.client.eval(`Boolean(document.getElementById('opp-form-title-input'))`), 'Modal edição cópia Aba 1');

    // Aba 2 exclui a cópia de conflito
    await waitFor(
      () => tab2.client.eval(`Boolean(document.querySelector('button[aria-label="Excluir Versão da Aba 1 (cópia de conflito)"]'))`),
      'Botão excluir cópia na Aba 2',
    );
    await tab2.client.eval(`(() => {
      document.querySelector('button[aria-label="Excluir Versão da Aba 1 (cópia de conflito)"]').click();
    })()`);
    await waitFor(
      () => tab2.client.eval(`Boolean(document.querySelector('[role="dialog"]'))`),
      'Confirmação de exclusão na Aba 2',
    );
    await tab2.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) => b.textContent?.trim() === 'Excluir');
      if (!btn) throw new Error('Botão confirmar Excluir ausente na Aba 2');
      btn.click();
    })()`);
    await waitFor(
      () => tab2.client.eval(`!document.body.innerText.includes('Versão da Aba 1 (cópia de conflito)')`),
      'Exclusão concluída na Aba 2',
    );

    // Aba 1 tenta salvar registro já excluído na Aba 2 → conflito detecta remoção externa!
    await tab1.client.eval(`(() => {
      const el = document.getElementById('opp-form-title-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, 'Editando item removido externamente');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[role="dialog"] button[type="submit"]').click();
    })()`);
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('[role="alertdialog"]')?.textContent?.includes('Removida em outra aba'))`),
      'Conflito de exclusão externa detectado na Aba 1',
    );
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('[role="alertdialog"] button')).find((b) => b.textContent?.includes('Recarregar mais recente'));
      btn.click();
    })()`);
    await waitFor(() => tab1.client.eval(`!document.querySelector('[role="alertdialog"]')`), 'Conflito fechado');

    await closeTab(tab2);
    tab2 = null;
    return 'Registros distintos + conflito mesmo registro + Salvar como cópia + exclusão externa verificados';
  });

  // 5. Backup e Restauração (JSON malformado, estrutura incompatível, restauração repetida e persistência)
  await step('05. Backup e Restauração (JSON malformado, incompatível, restauração repetida sem duplicar)', async () => {
    await tab1.client.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('aside nav button, nav button'));
      btns.find((b) => b.textContent?.trim().startsWith('Configurações')).click();
    })()`);
    await waitFor(() => tab1.client.eval(`Boolean(document.getElementById('backup-json-textarea'))`), 'Textarea backup');

    const setBackupAndPreview = async (payloadText) => {
      await tab1.client.eval(`(() => {
        const ta = document.getElementById('backup-json-textarea');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, ${JSON.stringify(payloadText)});
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Pré-visualizar diferenças'));
        btn.click();
      })()`);
    };

    // Malformed JSON
    await setBackupAndPreview('{ json invalido');
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('JSON') && Boolean(document.querySelector('[role="alert"]'))`),
      'Erro de JSON malformado',
    );

    // Incompatible schema
    await setBackupAndPreview(JSON.stringify({ schema: 'incompativel-v99', schemaVersion: 99, data: {} }));
    await waitFor(
      () => tab1.client.eval(`Boolean(document.querySelector('[role="alert"]'))`),
      'Erro de schema incompatível',
    );

    // Valid backup containing 1 brand new fictional item → restore TWICE and verify zero duplicates
    const validBackup = JSON.stringify({
      schema: 'opportunity-planbook-v1',
      schemaVersion: 1,
      exportedAt: '2026-12-20T12:00:00.000Z',
      data: {
        opportunities: [
          {
            id: 'opp-backup-e2e-1',
            title: 'Edital Restaurado E2E',
            group: 'academico',
            url: 'https://backup-e2e.example.org/edital-1',
            normalizedUrl: 'https://backup-e2e.example.org/edital-1',
            sourceLabel: 'backup-e2e.example.org',
            deadline: '2027-02-15',
            remunerationText: 'Bolsa de estudo fictícia',
            remunerationStatus: 'estimada',
            isRemote: true,
            isFree: true,
            criteria: [
              { id: 'c-bk-1', label: 'Comprovar matrícula', required: true, status: 'desconhecido' },
            ],
            notes: 'Registro fictício de teste E2E.',
            verifiedAt: '2026-12-20',
            createdAt: '2026-12-20T12:00:00.000Z',
            updatedAt: '2026-12-20T12:00:00.000Z',
          },
        ],
        applications: [],
        competencies: [],
        profile: {
          requireRemote: true,
          preferFree: true,
          preferPaid: true,
          theme: 'dark',
          weights: { prazo: 30, compatibilidade: 25, valor: 20, esforco: 15, confianca: 10 },
        },
      },
    });

    await setBackupAndPreview(validBackup);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Edital Restaurado E2E')`),
      'Diff preview exibindo item novo',
    );
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirmar restauração'));
      if (!btn) throw new Error('Botão Confirmar restauração ausente');
      btn.click();
    })()`);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('Backup restaurado e mesclado')`),
      'Restauração 1 concluída',
    );

    // Repeat restore with identical backup → should skip duplicate URL
    await setBackupAndPreview(validBackup);
    await waitFor(
      () => tab1.client.eval(`document.body.innerText.includes('ignoradas') || document.body.innerText.includes('0 nova') || document.body.innerText.includes('Confirmar restauração')`),
      'Diff preview na 2ª restauração',
    );
    await tab1.client.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirmar restauração'));
      if (btn) btn.click();
    })()`);

    // Reload and verify exactly 1 copy of "Edital Restaurado E2E"
    await tab1.client.send('Page.reload', { ignoreCache: false });
    await waitFor(
      () => tab1.client.eval(`Boolean(document.body && document.body.innerText.includes('Visão geral'))`),
      'Reload pós-backup',
    );
    const restoredCount = await tab1.client.eval(`(async () => {
      const db = await new Promise((res, rej) => {
        const req = indexedDB.open('opportunity_planbook_db', 1);
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const tx = db.transaction('opportunities', 'readonly');
      const all = await new Promise((res, rej) => {
        const r = tx.objectStore('opportunities').getAll();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      return all.filter((o) => o.normalizedUrl === 'https://backup-e2e.example.org/edital-1').length;
    })()`);
    if (restoredCount !== 1) {
      throw new Error(`Esperado exatamente 1 registro deduplicado após restauração repetida, obtido ${restoredCount}`);
    }
    return 'JSON malformado/incompatível bloqueados; restauração repetida deduplicada e persistida';
  });

  // 6. Zero exceções não tratadas durante todo o ciclo
  await step('06. Integridade de runtime (zero exceções não tratadas durante toda a suíte)', async () => {
    if (consoleErrors.length > 0) {
      throw new Error(`Exceções capturadas: ${consoleErrors.join(' | ')}`);
    }
    return '0 exceções não tratadas';
  });
} finally {
  if (tab2) await closeTab(tab2);
  if (tab1) await closeTab(tab1);
  chrome.kill('SIGTERM');
  server.close();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

console.log(`\nResumo E2E: ${results.filter((r) => r.ok).length}/${results.length} blocos aprovados.`);
if (failures > 0) {
  process.exit(1);
}
