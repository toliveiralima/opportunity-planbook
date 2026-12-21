import { useEffect, useRef, useState } from 'react';
import { Contrast, Download, Upload, Copy, Trash2, RotateCcw, Sun, Moon, Monitor, CheckCircle2, RefreshCw } from 'lucide-react';
import type { EligibilityProfile, FormErrorItem, PlanbookData, PriorityWeights, ThemePreference } from '../types';
import type { OfflinePwaStatus } from '../lib/pwa';
import {
  buildBackupPayload,
  DEFAULT_WEIGHTS,
  MAX_BACKUP_BYTES,
  validateAndMergeBackup,
  validateWeightsSum,
} from '../lib/domain';
import { ErrorSummary } from '../components/ErrorSummary';

interface SettingsViewProps {
  data: PlanbookData;
  theme: ThemePreference;
  pwaStatus: OfflinePwaStatus;
  hasActiveDraft?: boolean;
  onApplyPwaUpdate?: () => void;
  onSetTheme: (theme: ThemePreference) => void;
  onToggleTheme: () => void;
  onSaveProfile: (profile: EligibilityProfile) => void;
  onApplyMergedBackup: (merged: PlanbookData) => Promise<boolean> | boolean;
  onClearAllData: () => void;
  onRestoreSeed: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  data,
  theme,
  pwaStatus,
  hasActiveDraft = false,
  onApplyPwaUpdate,
  onSetTheme,
  onToggleTheme,
  onSaveProfile,
  onApplyMergedBackup,
  onClearAllData,
  onRestoreSeed,
  onNotify,
}: SettingsViewProps) {
  const [requireRemote, setRequireRemote] = useState(data.profile.requireRemote);
  const [preferFree, setPreferFree] = useState(data.profile.preferFree);
  const [preferPaid, setPreferPaid] = useState(data.profile.preferPaid);
  const [weights, setWeights] = useState<PriorityWeights>({ ...data.profile.weights });
  const [weightErrors, setWeightErrors] = useState<FormErrorItem[]>([]);
  const [backupErrors, setBackupErrors] = useState<FormErrorItem[]>([]);

  const [backupText, setBackupText] = useState(() =>
    JSON.stringify(buildBackupPayload(data), null, 2),
  );
  const [backupFeedback, setBackupFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const firstWeightRef = useRef<HTMLInputElement | null>(null);
  const backupTextRef = useRef<HTMLTextAreaElement | null>(null);
  const clearCancelRef = useRef<HTMLButtonElement | null>(null);
  const clearTriggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!confirmClearOpen) return;
    window.setTimeout(() => clearCancelRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmClearOpen(false);
        clearTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClearOpen]);

  const weightValidation = validateWeightsSum(weights);
  const weightError = weightErrors[0]?.message || '';

  const handleWeightChange = (key: keyof PriorityWeights, value: string) => {
    const num = Math.max(0, Math.min(100, Number(value) || 0));
    setWeights((prev) => ({ ...prev, [key]: num }));
    if (weightErrors.length > 0) setWeightErrors([]);
  };

  const handleSaveProfile = () => {
    const check = validateWeightsSum(weights);
    if (!check.valid) {
      setWeightErrors([
        {
          fieldId: 'weight-input-prazo',
          message: `Os pesos devem somar exatamente 100% (soma atual: ${check.sum}%).`,
        },
      ]);
      return;
    }
    setWeightErrors([]);
    onSaveProfile({
      ...data.profile,
      requireRemote,
      preferFree,
      preferPaid,
      weights: { ...weights },
    });
  };

  const handleResetWeights = () => {
    setWeights({ ...DEFAULT_WEIGHTS });
    setRequireRemote(true);
    setPreferFree(true);
    setPreferPaid(true);
    setWeightErrors([]);
    onNotify('Valores padrão restaurados no formulário.');
  };

  const handleGenerateBackup = () => {
    const payload = buildBackupPayload(data);
    setBackupText(JSON.stringify(payload, null, 2));
    setBackupErrors([]);
    setBackupFeedback(null);
    onNotify('JSON de backup versionado gerado com os dados atuais.');
  };

  const hasAnyRecord =
    data.opportunities.length > 0 ||
    data.applications.length > 0 ||
    data.competencies.length > 0;

  const handleDownloadJson = () => {
    if (!hasAnyRecord) {
      const msg = 'Nenhum registro local para exportar no backup. Cadastre uma oportunidade ou restaure os exemplos antes de baixar.';
      setBackupFeedback({ tone: 'error', message: msg });
      onNotify(msg);
      return;
    }
    try {
      const text = JSON.stringify(buildBackupPayload(data), null, 2);
      setBackupText(text);
      setBackupErrors([]);
      setBackupFeedback(null);
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-backup-v1-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify('Backup .json baixado localmente.');
    } catch {
      const msg = 'Não foi possível gerar o download do arquivo .json neste navegador. Use "Copiar".';
      setBackupFeedback({ tone: 'error', message: msg });
      onNotify(msg);
    }
  };

  const handleCopyJson = async () => {
    if (!backupText.trim()) {
      const msg = 'O campo de backup está vazio. Gere ou carregue um JSON antes de copiar.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      onNotify(msg);
      return;
    }
    try {
      await navigator.clipboard.writeText(backupText);
      onNotify('Backup JSON copiado para a área de transferência.');
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione o texto no campo.');
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      const msg = `Arquivo "${file.name}" excede o limite de ${(MAX_BACKUP_BYTES / (1024 * 1024)).toFixed(0)} MB para importação local.`;
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setBackupText(content);
      setBackupErrors([]);
      setBackupFeedback(null);
      onNotify(`Arquivo "${file.name}" carregado. Clique em "Restaurar sem duplicar" para validar.`);
    };
    reader.onerror = () => {
      const msg = 'Falha ao ler o arquivo selecionado.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRestoreBackup = async () => {
    const res = validateAndMergeBackup(backupText, data);
    if (!res.ok || !res.merged || !res.report) {
      const msg = res.error || 'Backup inválido.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({
        tone: 'error',
        message: msg,
      });
      return;
    }
    setBackupErrors([]);
    const persisted = await onApplyMergedBackup(res.merged);
    if (persisted === false) {
      const msg = 'Não foi possível gravar o backup no armazenamento local. Dados anteriores preservados.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
      return;
    }
    const r = res.report;
    const orphanNote = r.orphanRefsCleaned > 0 ? `, ${r.orphanRefsCleaned} vínculo(s) órfão(s) saneado(s)` : '';
    setBackupFeedback({
      tone: 'success',
      message: `Backup validado: +${r.opportunitiesAdded} oportunidade(s) (${r.opportunitiesSkippedDuplicates} duplicidade(s) ignorada(s), ${r.opportunitiesInvalid} inválida(s)), +${r.applicationsAdded} candidatura(s), +${r.competenciesAdded} competência(s)${orphanNote}.`,
    });
  };

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest px-8 py-4 items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="font-headline font-bold text-[28px] leading-[36px] tracking-[-0.5px]">
            Configurações, Critérios e Backup
          </h1>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Preferências de elegibilidade (sem dados pessoais reais), pesos de prioridade e backup JSON versionado sem duplicação.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark'
              ? 'Alternar para modo claro'
              : theme === 'light'
                ? 'Alternar para modo escuro'
                : 'Alternar tema (atualmente seguindo o sistema)'
          }
          className="no-print inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container shrink-0"
        >
          <Contrast className="w-4 h-4" aria-hidden="true" />
          <span>Tema</span>
        </button>
      </header>

      <main className="p-4 lg:p-8 max-w-[1184px] w-full flex flex-col gap-6">
        <div className="lg:hidden">
          <h1 className="font-headline font-bold text-[24px] leading-tight">
            Configurações e Backup
          </h1>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Aparência, critérios operacionais e backup JSON local.
          </p>
        </div>

        {/* Appearance / Theme Preference (Claro / Escuro / Sistema) */}
        <section
          aria-label="Aparência e tema"
          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 lg:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex flex-col gap-1">
            <h2 className="font-headline font-semibold text-[18px] text-light-on-surface dark:text-dark-on-surface">
              Aparência
            </h2>
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Escolha entre modo claro, escuro ou acompanhar automaticamente a preferência do sistema. A troca preserva todos os seus dados.
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Selecionar tema da interface"
            className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-1 p-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low shrink-0"
          >
            {(
              [
                { value: 'light' as ThemePreference, label: 'Claro', icon: Sun },
                { value: 'dark' as ThemePreference, label: 'Escuro', icon: Moon },
                { value: 'system' as ThemePreference, label: 'Sistema', icon: Monitor },
              ]
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onSetTheme(opt.value)}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          {/* Profile & Priority Weights */}
          <section
            aria-label="Perfil e pesos"
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 lg:p-6 flex flex-col gap-4"
          >
            <div>
              <h2 className="font-headline font-semibold text-[18px]">
                Perfil de elegibilidade (editável)
              </h2>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                Não armazena CPF, RG, telefone ou e-mail. Apenas critérios operacionais de triagem salvos em IndexedDB.
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2.5 min-h-[42px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireRemote}
                  onChange={(e) => setRequireRemote(e.target.checked)}
                  className="rounded border-light-outline text-light-primary"
                />
                <span className="text-sm">Exigir formato 100% remoto</span>
              </label>
              <label className="flex items-center gap-2.5 min-h-[42px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferFree}
                  onChange={(e) => setPreferFree(e.target.checked)}
                  className="rounded border-light-outline text-light-primary"
                />
                <span className="text-sm">Priorizar inscrições gratuitas (R$ 0)</span>
              </label>
              <label className="flex items-center gap-2.5 min-h-[42px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferPaid}
                  onChange={(e) => setPreferPaid(e.target.checked)}
                  className="rounded border-light-outline text-light-primary"
                />
                <span className="text-sm">Remuneração ou bolsa desejável</span>
              </label>
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-[15px]">
                  Pesos da prioridade explicável
                </h3>
                <span
                  className={`font-mono text-xs tabular-nums font-semibold ${
                    weightValidation.valid
                      ? 'text-light-success dark:text-dark-success'
                      : 'text-light-error dark:text-dark-error'
                  }`}
                >
                  Soma: {weightValidation.sum}% / 100%
                </span>
              </div>

              <ErrorSummary
                errors={weightErrors}
                onJumpToField={() => firstWeightRef.current?.focus()}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ['prazo', 'Prazo (%)'],
                    ['compatibilidade', 'Compatibilidade (%)'],
                    ['valor', 'Valor (%)'],
                    ['esforco', 'Esforço (%)'],
                    ['confianca', 'Confiança (%)'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} htmlFor={`weight-input-${key}`} className="flex flex-col gap-1">
                    <span className="text-xs font-semibold">{label}</span>
                    <input
                      id={`weight-input-${key}`}
                      ref={key === 'prazo' ? firstWeightRef : undefined}
                      type="number"
                      min={0}
                      max={100}
                      value={weights[key]}
                      aria-invalid={Boolean(weightError)}
                      aria-describedby={weightError ? 'weight-error-msg' : undefined}
                      onChange={(e) => handleWeightChange(key, e.target.value)}
                      className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs tabular-nums ${
                        weightError
                          ? 'border-light-error dark:border-dark-error'
                          : 'border-light-outline-variant dark:border-dark-outline-variant'
                      }`}
                    />
                  </label>
                ))}
              </div>

              {weightError && (
                <p
                  id="weight-error-msg"
                  className="text-xs font-semibold text-light-error dark:text-dark-error"
                >
                  {weightError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleResetWeights}
                  className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container"
                >
                  Restaurar padrão
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
                >
                  Salvar perfil
                </button>
              </div>
            </div>
          </section>

          {/* Versioned JSON Backup & Restore */}
          <section
            aria-label="Backup e restauração"
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 lg:p-6 flex flex-col gap-4"
          >
            <div>
              <h2 className="font-headline font-semibold text-[18px]">
                Backup e Restauração JSON (v1)
              </h2>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                Esquema versionado (<code className="font-mono text-xs">opportunity-planbook-v1</code>). A restauração valida tipos, datas e URLs normalizadas para evitar duplicação.
              </p>
            </div>

            <ErrorSummary
              errors={backupErrors}
              onJumpToField={() => backupTextRef.current?.focus()}
            />

            <textarea
              id="backup-json-textarea"
              ref={backupTextRef}
              rows={8}
              value={backupText}
              aria-invalid={backupErrors.length > 0}
              aria-describedby={backupFeedback?.tone === 'success' ? 'backup-feedback-msg' : undefined}
              onChange={(e) => {
                setBackupText(e.target.value);
                if (backupFeedback) setBackupFeedback(null);
                if (backupErrors.length > 0) setBackupErrors([]);
              }}
              aria-label="Conteúdo JSON de backup"
              className={`w-full p-3 rounded border bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-[11px] leading-relaxed ${
                backupErrors.length > 0
                  ? 'border-light-error dark:border-dark-error'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            />

            {backupFeedback && backupFeedback.tone === 'success' && (
              <p
                id="backup-feedback-msg"
                role="status"
                className="text-xs font-semibold p-2.5 rounded border bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border-light-success dark:border-dark-success"
              >
                {backupFeedback.message}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateBackup}
                className="min-h-[42px] px-3.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold"
              >
                Atualizar JSON
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Baixar .json</span>
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copiar</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Carregar arquivo</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileImport}
                className="hidden"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRestoreBackup}
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
              >
                Restaurar sem duplicar
              </button>
              <button
                type="button"
                onClick={() => {
                  setBackupErrors([]);
                  setBackupFeedback(null);
                  onRestoreSeed();
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Restaurar exemplos</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearTriggerRef.current = document.activeElement as HTMLElement | null;
                  setConfirmClearOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded border border-light-error dark:border-dark-error text-light-error dark:text-dark-error text-xs font-semibold hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Limpar dados locais</span>
              </button>
            </div>

            {/* Limitations & Local-First Scope */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-2">
              <h3 className="font-semibold text-[15px]">
                Privacidade, modo offline e limitações verificadas
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Todos os dados ficam armazenados apenas neste navegador via IndexedDB, sem login, backend ou serviços pagos. Limpar apenas o cache de arquivos (imagens/scripts) normalmente preserva o banco local, mas excluir dados do site, armazenamento/cookies ou usar navegação anônima remove os registros do IndexedDB; faça backups JSON periódicos. Oportunidades, candidaturas, competências, prazos e exportações ICS/JSON funcionam offline; abrir links externos exige conexão e não há captura automática de páginas externas.
              </p>

              <div
                role="status"
                aria-live="polite"
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {pwaStatus.offlineReady && (
                      <CheckCircle2 className="w-4 h-4 text-light-success dark:text-dark-success shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {pwaStatus.offlineReady
                        ? `Offline pronto (${pwaStatus.cacheVersion} · ${pwaStatus.cachedCount}/${pwaStatus.expectedCount} ativos em cache)`
                        : pwaStatus.mode === 'dev'
                          ? 'Service Worker offline desativado em desenvolvimento (ativo apenas no build de produção).'
                          : pwaStatus.mode === 'checking'
                            ? 'Verificando Service Worker e integridade do cache offline...'
                            : pwaStatus.mode === 'error'
                              ? pwaStatus.errorMessage || 'Falha ao verificar carregamento offline.'
                              : pwaStatus.expectedCount > 0
                                ? `Cache offline incompleto (${pwaStatus.cachedCount}/${pwaStatus.expectedCount} ativos confirmados — offline não pronto).`
                                : 'Carregamento offline ainda não confirmado (requer build de produção controlando a página).'}
                    </span>
                  </span>

                  {pwaStatus.updateAvailable && onApplyPwaUpdate && (
                    <button
                      type="button"
                      onClick={onApplyPwaUpdate}
                      disabled={hasActiveDraft}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Atualizar agora</span>
                    </button>
                  )}
                </div>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Fontes externas utilizam fallback local do sistema quando sem conexão. O manifesto nativo (<code className="font-mono text-[11px]">/manifest.webmanifest</code>) mantém ícones vazios até a inclusão de PNGs oficiais (192x192 e 512x512), o que pode impedir o prompt de instalação na tela inicial em alguns navegadores.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Confirm Clear Modal */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-clear-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setConfirmClearOpen(false);
              clearTriggerRef.current?.focus();
            }
          }}
        >
          <div className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 flex flex-col gap-4">
            <h2 id="confirm-clear-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
              Confirmar limpeza dos dados locais?
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Esta ação apaga todas as oportunidades, candidaturas e competências salvas no IndexedDB deste navegador. Recomendamos baixar um backup JSON antes de continuar.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                ref={clearCancelRef}
                type="button"
                onClick={() => {
                  setConfirmClearOpen(false);
                  clearTriggerRef.current?.focus();
                }}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setBackupErrors([]);
                  setBackupFeedback(null);
                  onClearAllData();
                  setConfirmClearOpen(false);
                  clearTriggerRef.current?.focus();
                }}
                className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold hover:opacity-90"
              >
                Confirmar limpeza
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
