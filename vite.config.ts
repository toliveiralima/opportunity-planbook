import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import { execFileSync } from 'node:child_process';
import path from 'path';
import {defineConfig} from 'vite';
import {emitProductionPwaArtifacts} from './src/lib/pwaBuild.ts';

// Verifica a saída de produção sem executar o service worker no Node.
function verifyOfflineOutput(distDir: string): void {
  const readRequired = (name: string) => {
    const file = path.join(distDir, name);
    if (!fs.statSync(file, {throwIfNoEntry: false})?.isFile()) {
      throw new Error('[PWA] Arquivo obrigatório ausente em ' + file);
    }
    const source = fs.readFileSync(file, 'utf8');
    if (!source.trim()) throw new Error('[PWA] Arquivo vazio em ' + file);
    return source;
  };
  readRequired('index.html');
  const worker = readRequired('sw.js');
  execFileSync(process.execPath, ['--check', '--input-type=commonjs'], {
    input: worker,
    timeout: 10000,
  });
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'emit-production-pwa-sw',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          if (fs.existsSync(distDir)) {
            emitProductionPwaArtifacts(distDir);
            verifyOfflineOutput(distDir);
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
