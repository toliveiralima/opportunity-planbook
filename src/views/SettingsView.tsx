import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Copy, Trash2, RotateCcw, Sun, Moon, Monitor, CheckCircle2, RefreshCw } from 'lucide-react';
import type { EligibilityProfile, FormErrorItem, PlanbookData, PriorityWeights, ThemePreference } from '../types';
import { estimateLocalStorage } from '../lib/db';
import type { OfflinePwaStatus } from '../lib/pwa';
import {
  type BackupDiffPreview,
  buildBackupDiffPreview,
  buildBackupPayload,
  DEFAULT_WEIGHTS,
  getTodayBrazilIso,
  MAX_BACKUP_BYTES,
  PRIORITY_WEIGHT_PRESETS,
  validateWeightsSum,
} from '../lib/domain';
import { generateApplicationsCsv, generateOpportunitiesCsv } from '../lib/exports';
import { ErrorSummary } from '../components/ErrorSummary';
import { DeveloperSignature } from '../components/DeveloperSignature';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useFocusTrap } from '../lib/useFocusTrap';

interface SettingsViewProps {
  data: PlanbookData;
  theme: ThemePreference;
  pwaStatus: OfflinePwaStatus;
  hasActiveDraft?: boolean;
  onApplyPwaUpdate?: () => void;
  onVerifyCacheNow?: () => void;
  onSetTheme: (theme: ThemePreference) => void;
  onToggleTheme: () => void;
  onSaveProfile: (profile: EligibilityProfile) => void;
  onApplyMergedBackup: (merged: PlanbookData) => Promise<boolean> | boolean;
  onBackupExported?: () => void;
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
  onVerifyCacheNow,
  onSetTheme,
  onToggleTheme,
  onSaveProfile,
  onApplyMergedBackup,
  onBackupExported,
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
  const [diffPreview, setDiffPreview] = useState<BackupDiffPreview | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);

  useEffect(() => {
    let active = true;
    estimateLocalStorage().then((est) => {
      if (active) setStorageEstimate(est ?? null);
    }).catch(() => {
      if (active) setStorageEstimate(null);
    });
    return () => {
      active = false;
    };
  }, [data.opportunities.length, data.applications.length, data.competencies.length]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const firstWeightRef = useRef<HTMLInputElement | null>(null);
  const backupTextRef = useRef<HTMLTextAreaElement | null>(null);
  const clearDialogRef = useRef<HTMLDivElement | null>(null);
  const clearCancelRef = useRef<HTMLButtonElement | null>(null);
  const clearTriggerRef = useRef<HTMLElement | null>(null);

  useFocusTrap(confirmClearOpen, clearDialogRef, {
    onEscape: () => {
      setConfirmClearOpen(false);
      clearTriggerRef.current?.focus();
    },
    initialFocusRef: clearCancelRef,
    restoreFocus: true,
    returnFocusRef: clearTriggerRef,
  });

  const weightValidation = validateWeightsSum(weights);
  const weightError = weightErrors[0]?.message || '';
  const activePreset = PRIORITY_WEIGHT_PRESETS.find(
    (p) =>
      p.weights.prazo === weights.prazo &&
      p.weights.compatibilidade === weights.compatibilidade &&
      p.weights.valor === weights.valor &&
      p.weights.esforco === weights.esforco &&
      p.weights.confianca === weights.confianca,
  );

  const handleApplyPreset = (presetId: string) => {
    const preset = PRIORITY_WEIGHT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setWeights({ ...preset.weights });
    setWeightErrors([]);
    onNotify(`Perfil "${preset.label}" aplicado aos pesos. Clique em "Salvar perfil" para confirmar.`);
  };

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
      onBackupExported?.();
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

  const handleDownloadCsv = (kind: 'oportunidades' | 'candidaturas') => {
    const today = getTodayBrazilIso();
    if (kind === 'oportunidades') {
      if (data.opportunities.length === 0) {
        onNotify('Nenhuma oportunidade para exportar em CSV.');
        return;
      }
      const csv = generateOpportunitiesCsv(data.opportunities);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-oportunidades-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`CSV exportado (${data.opportunities.length} oportunidade(s)).`);
    } else {
      if (data.applications.length === 0) {
        onNotify('Nenhuma candidatura para exportar em CSV.');
        return;
      }
      const csv = generateApplicationsCsv(data.applications);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-candidaturas-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`CSV exportado (${data.applications.length} candidatura(s)).`);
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
      const previewRes = buildBackupDiffPreview(content, data);
      if (previewRes.ok && previewRes.preview) {
        setDiffPreview(previewRes.preview);
        onNotify(`Arquivo "${file.name}" carregado. Revise a prévia de diferenças antes de confirmar.`);
      } else {
        setDiffPreview(null);
        onNotify(`Arquivo "${file.name}" carregado. Clique em "Pré-visualizar diferenças" para ver o erro de validação.`);
      }
    };
    reader.onerror = () => {
      const msg = 'Falha ao ler o arquivo selecionado.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
      setDiffPreview(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePreviewRestore = () => {
    const res = buildBackupDiffPreview(backupText, data);
    if (!res.ok || !res.preview) {
      const msg = res.error || 'Backup inválido.';
      setDiffPreview(null);
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
      return;
    }
    setBackupErrors([]);
    setBackupFeedback(null);
    setDiffPreview(res.preview);
    onNotify('Prévia de diferenças gerada. Revise antes de confirmar a restauração.');
  };

  const handleConfirmRestore = async () => {
    const preview = diffPreview;
    if (!preview) return;
    setBackupErrors([]);
    const persisted = await onApplyMergedBackup(preview.merged);
    if (persisted === false) {
      const msg = 'Não foi possível gravar o backup no armazenamento local. Dados anteriores preservados.';
      setBackupErrors([{ fieldId: 'backup-json-textarea', message: msg }]);
      setBackupFeedback({ tone: 'error', message: msg });
      return;
    }
    const r = preview.report;
    const orphanNote = r.orphanRefsCleaned > 0 ? `, ${r.orphanRefsCleaned} vínculo(s) órfão(s) saneado(s)` : '';
    setDiffPreview(null);
    setBackupFeedback({
      tone: 'success',
      message: `Backup aplicado: +${r.opportunitiesAdded} oportunidade(s) (${r.opportunitiesSkippedDuplicates} duplicidade(s) ignorada(s), ${r.opportunitiesInvalid} inválida(s)), +${r.applicationsAdded} candidatura(s), +${r.competenciesAdded} competência(s)${orphanNote}.`,
    });
  };

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-4 items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="font-headline font-bold text-[28px] leading-[36px] tracking-[-0.5px]">
            Configurações, Critérios e Backup
          </h1>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Preferências de elegibilidade (sem dados pessoais reais), pesos de prioridade e backup JSON versionado sem duplicação.
          </p>
        </div>

        <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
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
                  className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                />
                <span className="text-sm">Exigir formato 100% remoto</span>
              </label>
              <label className="flex items-center gap-2.5 min-h-[42px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferFree}
                  onChange={(e) => setPreferFree(e.target.checked)}
                  className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                />
                <span className="text-sm">Priorizar inscrições gratuitas (R$ 0)</span>
              </label>
              <label className="flex items-center gap-2.5 min-h-[42px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferPaid}
                  onChange={(e) => setPreferPaid(e.target.checked)}
                  className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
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

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Perfis prontos (preenchem os pesos abaixo):
                </span>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Perfis prontos de pesos">
                  {PRIORITY_WEIGHT_PRESETS.map((preset) => {
                    const selected = activePreset?.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleApplyPreset(preset.id)}
                        className={`min-h-[34px] px-2.5 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                          selected
                            ? 'border-light-primary/40 dark:border-dark-primary/45 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                {activePreset && (
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {activePreset.description}
                  </p>
                )}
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
                if (diffPreview) setDiffPreview(null);
              }}
              aria-label="Conteúdo JSON de backup"
              className={`w-full p-3 rounded border bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-xs leading-relaxed ${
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

            {diffPreview && (
              <section
                aria-label="Prévia de diferenças do backup"
                className="rounded-md border border-light-primary/40 dark:border-dark-primary/45 bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col gap-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-headline font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface">
                    Prévia de diferenças (nenhum dado alterado ainda)
                  </h3>
                  <span className="font-mono tabular-nums font-semibold text-light-primary dark:text-dark-primary">
                    +{diffPreview.totalAdded} novo(s) · {diffPreview.totalSkipped} duplicidade(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-2.5">
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Oportunidades
                    </span>
                    <span className="font-bold text-sm">+{diffPreview.report.opportunitiesAdded}</span>
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.report.opportunitiesSkippedDuplicates} dup. · {diffPreview.report.opportunitiesInvalid} inv.
                    </span>
                  </div>
                  <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-2.5">
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Candidaturas
                    </span>
                    <span className="font-bold text-sm">+{diffPreview.report.applicationsAdded}</span>
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.report.applicationsSkippedDuplicates} dup.
                    </span>
                  </div>
                  <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-2.5">
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Competências
                    </span>
                    <span className="font-bold text-sm">+{diffPreview.report.competenciesAdded}</span>
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.report.competenciesSkippedDuplicates} dup.
                    </span>
                  </div>
                </div>

                {diffPreview.addedOpportunityTitles.length > 0 && (
                  <div>
                    <strong className="block mb-1">Novas oportunidades ({diffPreview.addedOpportunityTitles.length}):</strong>
                    <ul className="list-disc pl-4 space-y-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.addedOpportunityTitles.slice(0, 5).map((t, i) => (
                        <li key={`${t}-${i}`}>{t}</li>
                      ))}
                      {diffPreview.addedOpportunityTitles.length > 5 && (
                        <li>+{diffPreview.addedOpportunityTitles.length - 5} outra(s)...</li>
                      )}
                    </ul>
                  </div>
                )}

                {diffPreview.addedApplicationTitles.length > 0 && (
                  <div>
                    <strong className="block mb-1">Novas candidaturas ({diffPreview.addedApplicationTitles.length}):</strong>
                    <ul className="list-disc pl-4 space-y-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.addedApplicationTitles.slice(0, 5).map((t, i) => (
                        <li key={`${t}-${i}`}>{t}</li>
                      ))}
                      {diffPreview.addedApplicationTitles.length > 5 && (
                        <li>+{diffPreview.addedApplicationTitles.length - 5} outra(s)...</li>
                      )}
                    </ul>
                  </div>
                )}

                {diffPreview.addedCompetencyNames.length > 0 && (
                  <div>
                    <strong className="block mb-1">Novas competências ({diffPreview.addedCompetencyNames.length}):</strong>
                    <ul className="list-disc pl-4 space-y-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.addedCompetencyNames.slice(0, 5).map((n, i) => (
                        <li key={`${n}-${i}`}>{n}</li>
                      ))}
                      {diffPreview.addedCompetencyNames.length > 5 && (
                        <li>+{diffPreview.addedCompetencyNames.length - 5} outra(s)...</li>
                      )}
                    </ul>
                  </div>
                )}

                {diffPreview.skippedOpportunityUrls.length > 0 && (
                  <div>
                    <strong className="block mb-1">URLs duplicadas que serão ignoradas:</strong>
                    <ul className="list-disc pl-4 space-y-0.5 font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                      {diffPreview.skippedOpportunityUrls.slice(0, 4).map((u, i) => (
                        <li key={`${u}-${i}`}>{u}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {diffPreview.profileChanged && (
                  <div>
                    <strong className="block mb-1">Alterações no perfil e preferências:</strong>
                    <ul className="list-disc pl-4 space-y-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {diffPreview.profileChanges.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {diffPreview.report.orphanRefsCleaned > 0 && (
                  <p className="text-light-warning dark:text-dark-warning font-semibold">
                    {diffPreview.report.orphanRefsCleaned} vínculo(s) órfão(s) serão saneados automaticamente.
                  </p>
                )}

                {diffPreview.totalAdded === 0 && !diffPreview.profileChanged && diffPreview.report.orphanRefsCleaned === 0 && (
                  <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Nenhuma novidade detectada em relação aos dados atuais.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDiffPreview(null)}
                    className="min-h-[40px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                  >
                    Cancelar prévia
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRestore}
                    className="min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
                  >
                    Confirmar restauração
                  </button>
                </div>
              </section>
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
              <button
                type="button"
                onClick={() => handleDownloadCsv('oportunidades')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Oportunidades .csv</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCsv('candidaturas')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Candidaturas .csv</span>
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
                onClick={handlePreviewRestore}
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
              >
                Pré-visualizar diferenças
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

            {/* Limitations, Privacy & Local-First Scope */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-2">
              <h3 className="font-semibold text-[15px]">
                Privacidade, armazenamento local e limitações verificadas
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Todos os dados ficam armazenados exclusivamente neste navegador (IndexedDB e preferências em localStorage), sem backend obrigatório, login, rastreamento ou sincronização em nuvem. A sincronização automática ocorre apenas entre abas locais do mesmo navegador. Limpar apenas o cache de arquivos (imagens/scripts) normalmente preserva o banco local, mas excluir dados do site, armazenamento/cookies ou usar janela anônima apaga os registros do IndexedDB — exporte backups JSON periódicos. Oportunidades, candidaturas, competências, filtros salvos, calendário e exportações JSON, CSV, Markdown e ICS funcionam offline; abrir links externos exige conexão e não há captura automática de páginas externas.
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

                  <div className="flex flex-wrap items-center gap-2">
                    {onVerifyCacheNow && (
                      <button
                        type="button"
                        onClick={onVerifyCacheNow}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-semibold"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verificar cache agora</span>
                      </button>
                    )}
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
                </div>
                {storageEstimate && storageEstimate.quotaBytes > 0 && (
                  <p className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Armazenamento estimado do navegador:{' '}
                    {(storageEstimate.usageBytes / (1024 * 1024)).toFixed(2)} MB de{' '}
                    {(storageEstimate.quotaBytes / (1024 * 1024)).toFixed(0)} MB disponíveis.
                  </p>
                )}
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  A interface usa fontes nativas do sistema (sem requisições externas a Google Fonts ou CDNs). O manifesto nativo (<code className="font-mono text-xs">/manifest.webmanifest</code>) mantém ícones vazios até a entrega oficial do pacote de ícones PNG/SVG, o que pode impedir o prompt de instalação na tela inicial em alguns navegadores sem afetar o funcionamento offline.
                </p>
              </div>
            </div>
          </section>

          <DeveloperSignature />
        </div>
      </main>

      {/* Confirm Clear Modal */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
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
          <div
            ref={clearDialogRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-6 flex flex-col gap-4"
          >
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
