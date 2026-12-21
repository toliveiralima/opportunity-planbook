import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, X } from 'lucide-react';
import type {
  ApplicationItem,
  ApplicationStage,
  Competency,
  EligibilityCriterion,
  EligibilityProfile,
  Opportunity,
  OpportunityFilters,
  OpportunityGroup,
  OpportunitySort,
  PlanbookData,
  ThemePreference,
  ViewRoute,
} from './types';
import {
  bulkPatchOpportunities,
  clearAllData,
  deleteOpportunityCascade,
  loadPlanbookData,
  RecordConflictError,
  removeApplication,
  removeCompetency,
  resetToSeedData,
  restoreOpportunityCascade,
  saveAllPlanbookData,
  saveProfile,
  upsertApplication,
  upsertApplicationChecked,
  upsertCompetency,
  upsertCompetencyChecked,
  upsertOpportunity,
  upsertOpportunityChecked,
} from './lib/db';
import { broadcastPlanbookSync, mergeConcurrentLocalState, subscribePlanbookSync } from './lib/sync';
import {
  appendApplicationHistory,
  appendChangeHistory,
  APPLICATION_STAGE_LABELS,
  evaluateBackupReminder,
  evaluateEligibility,
  extractDomainLabel,
  formatDateBr,
  getTodayBrazilIso,
  isDuplicateUrl,
  normalizeTagInput,
  resolveEffectiveTheme,
  resolveThemeColor,
  validateUrlInput,
} from './lib/domain';
import {
  type OfflinePwaStatus,
  SW_PATH,
  verifyControllerOfflineCache,
} from './lib/pwa';
import type { BenefitTemplatePreset } from './lib/exports';
import { cloneCriteriaForDuplicate, type GlobalSearchItem } from './lib/workflows';
import { DEFAULT_PROFILE } from './lib/seedData';
import { AppShell } from './components/AppShell';
import { DashboardView } from './views/DashboardView';
import { useFocusTrap } from './lib/useFocusTrap';

const OpportunitiesView = lazy(() =>
  import('./views/OpportunitiesView').then((m) => ({ default: m.OpportunitiesView })),
);
const ApplicationsView = lazy(() =>
  import('./views/ApplicationsView').then((m) => ({ default: m.ApplicationsView })),
);
const CalendarView = lazy(() =>
  import('./views/CalendarView').then((m) => ({ default: m.CalendarView })),
);
const CompetenciesView = lazy(() =>
  import('./views/CompetenciesView').then((m) => ({ default: m.CompetenciesView })),
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const OpportunityDrawer = lazy(() =>
  import('./components/OpportunityDrawer').then((m) => ({ default: m.OpportunityDrawer })),
);
const OpportunityFormModal = lazy(() =>
  import('./components/OpportunityFormModal').then((m) => ({ default: m.OpportunityFormModal })),
);
const ShortcutsModal = lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })),
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })),
);
const WeeklyReviewModal = lazy(() =>
  import('./components/WeeklyReviewModal').then((m) => ({ default: m.WeeklyReviewModal })),
);

interface ToastState {
  message: string;
  undo?: () => void;
}

interface ConflictDialogState {
  storeName: 'opportunities' | 'applications' | 'competencies';
  title: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string | null;
  localRecord: Opportunity | ApplicationItem | Competency;
  remoteRecord: Opportunity | ApplicationItem | Competency | null;
}

const LAST_BACKUP_STORAGE_KEY = 'op_last_backup_at_v1';
const BACKUP_SNOOZE_STORAGE_KEY = 'op_backup_snooze_until_v1';

const DEFAULT_FILTERS: OpportunityFilters = {
  group: 'all',
  eligibility: 'all',
  stageBucket: 'all',
  deadline: 'all',
  query: '',
  onlyRemote: false,
  onlyFree: false,
  onlyFavorites: false,
  archivedMode: 'ativas',
  tag: '',
};

function ViewFallback() {
  return (
    <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4" aria-label="Carregando seção">
      <div className="h-[64px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
      <div className="h-[180px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
    </main>
  );
}

export default function App() {
  const [data, setData] = useState<PlanbookData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const [route, setRoute] = useState<ViewRoute>('gerenciamento');
  const [oppFilters, setOppFilters] = useState<OpportunityFilters>(DEFAULT_FILTERS);
  const [oppSort, setOppSort] = useState<OpportunitySort>('prioridade');
  const [backFrom, setBackFrom] = useState<{ route: ViewRoute; label: string } | null>(null);

  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingOpp, setEditingOpp] = useState<Opportunity | null>(null);
  const [formPrefill, setFormPrefill] = useState<Partial<Opportunity> | null>(null);
  const [formPrefillNotice, setFormPrefillNotice] = useState<string>('');
  const [formDefaultGroup, setFormDefaultGroup] = useState<OpportunityGroup>('academico');
  const [deleteConfirmOpp, setDeleteConfirmOpp] = useState<Opportunity | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [weeklyReviewOpen, setWeeklyReviewOpen] = useState(false);
  const [quickCaptureDirty, setQuickCaptureDirty] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [conflictState, setConflictState] = useState<ConflictDialogState | null>(null);
  const conflictDialogRef = useRef<HTMLDivElement | null>(null);
  const conflictReloadBtnRef = useRef<HTMLButtonElement | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [backupSnoozeUntil, setBackupSnoozeUntil] = useState<string | null>(() => {
    try {
      return localStorage.getItem(BACKUP_SNOOZE_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [pwaStatus, setPwaStatus] = useState<OfflinePwaStatus>(() => ({
    mode: import.meta.env.PROD ? 'checking' : 'dev',
    offlineReady: false,
    updateAvailable: false,
    cacheVersion: '',
    cachedCount: 0,
    expectedCount: 0,
  }));

  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const userConfirmedUpdateRef = useRef(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const pendingFocusTargetRef = useRef<'capture' | 'search' | null>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const deleteDialogRef = useRef<HTMLDivElement | null>(null);
  const deleteCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const captureFocusOrigin = useCallback(() => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusRef.current = document.activeElement;
    }
  }, []);

  const restoreFocusOrigin = useCallback(() => {
    const target = lastFocusRef.current;
    lastFocusRef.current = null;
    if (focusFrameRef.current !== null) {
      window.cancelAnimationFrame(focusFrameRef.current);
    }
    if (target && target.isConnected) {
      focusFrameRef.current = window.requestAnimationFrame(() => {
        focusFrameRef.current = null;
        if (target.isConnected) target.focus();
      });
    }
  }, []);

  useEffect(() => {
    const pending = pendingFocusTargetRef.current;
    if (!pending) return;
    if (pending === 'capture' && route !== 'gerenciamento') return;
    if (pending === 'search' && route !== 'oportunidades') return;
    pendingFocusTargetRef.current = null;
    let attempts = 0;
    const tryFocus = () => {
      const el = pending === 'capture' ? captureInputRef.current : searchInputRef.current;
      if (el && el.isConnected) {
        el.focus();
        focusFrameRef.current = null;
        return;
      }
      if (attempts < 8) {
        attempts += 1;
        focusFrameRef.current = window.requestAnimationFrame(tryFocus);
      } else {
        focusFrameRef.current = null;
      }
    };
    focusFrameRef.current = window.requestAnimationFrame(tryFocus);
    return () => {
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
    };
  }, [route]);

  useFocusTrap(Boolean(deleteConfirmOpp), deleteDialogRef, {
    onEscape: () => {
      setDeleteConfirmOpp(null);
      restoreFocusOrigin();
    },
    initialFocusRef: deleteCancelBtnRef,
  });

  useFocusTrap(Boolean(conflictState), conflictDialogRef, {
    onEscape: () => {
      setConflictState(null);
      restoreFocusOrigin();
    },
    initialFocusRef: conflictReloadBtnRef,
  });

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
      }
    };
  }, []);

  const notify = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      undo ? 6000 : 3800,
    );
  }, []);

  const notifyStorageError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof Error && err.message ? err.message : fallback;
      notify(msg);
    },
    [notify],
  );

  const THEME_STORAGE_KEY = 'op_theme_pref_v1';

  const getSystemPrefersDark = useCallback(() => {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
    );
  }, []);

  const readStoredThemePref = useCallback((): ThemePreference | null => {
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    } catch {
      // ignore storage errors
    }
    return null;
  }, []);

  const applyThemeClass = useCallback(
    (preference: ThemePreference) => {
      const effective = resolveEffectiveTheme(preference, getSystemPrefersDark());
      if (effective === 'dark') {
        document.documentElement.classList.add('dark');
        document.documentElement.style.colorScheme = 'dark';
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.style.colorScheme = 'light';
      }
      const themeMeta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"][data-op-theme-color="true"]',
      );
      if (themeMeta) {
        themeMeta.setAttribute('content', resolveThemeColor(effective));
      }
      try {
        localStorage.setItem(THEME_STORAGE_KEY, preference);
      } catch {
        // ignore storage errors
      }
    },
    [getSystemPrefersDark],
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const loaded = await loadPlanbookData();
      const storedPref = readStoredThemePref();
      const resolvedPref: ThemePreference = storedPref || loaded.profile.theme || 'system';
      const syncedProfile = { ...loaded.profile, theme: resolvedPref };
      setData({ ...loaded, profile: syncedProfile });
      applyThemeClass(resolvedPref);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o armazenamento local IndexedDB.',
      );
    } finally {
      setLoading(false);
    }
  }, [applyThemeClass, readStoredThemePref]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      const currentPref = data?.profile.theme || readStoredThemePref() || 'system';
      if (currentPref === 'system') {
        applyThemeClass('system');
      }
    };
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, [data?.profile.theme, applyThemeClass, readStoredThemePref]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Synchronize theme preference, backup timestamp, and IndexedDB mutations across open tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark' || e.newValue === 'system')) {
        applyThemeClass(e.newValue);
        setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, theme: e.newValue as ThemePreference } } : prev));
      } else if (e.key === LAST_BACKUP_STORAGE_KEY) {
        setLastBackupAt(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyThemeClass]);

  const reloadSilentlyFromDb = useCallback(async () => {
    try {
      const loaded = await loadPlanbookData();
      const storedPref = readStoredThemePref();
      const resolvedPref: ThemePreference = storedPref || loaded.profile.theme || 'system';
      setData({ ...loaded, profile: { ...loaded.profile, theme: resolvedPref } });
    } catch {
      // Keep current in-memory state if background refresh fails transiently.
    }
  }, [readStoredThemePref]);

  useEffect(() => {
    return subscribePlanbookSync(() => {
      if (formDirty || formModalOpen) {
        notify('Outra aba alterou os dados locais. Seu rascunho aberto foi preservado.');
        return;
      }
      reloadSilentlyFromDb();
    });
  }, [formDirty, formModalOpen, notify, reloadSilentlyFromDb]);

  useEffect(() => {
    if (!quickCaptureDirty && !formDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [quickCaptureDirty, formDirty]);

  const openConflictDialog = useCallback(
    (err: RecordConflictError) => {
      const rec = err.localRecord as Opportunity | ApplicationItem | Competency;
      const remote = (err.remoteRecord as Opportunity | ApplicationItem | Competency | null) || null;
      const title =
        'title' in rec ? rec.title : rec.name;
      captureFocusOrigin();
      setConflictState({
        storeName: err.storeName,
        title,
        localUpdatedAt: rec.updatedAt,
        remoteUpdatedAt: remote?.updatedAt || null,
        localRecord: rec,
        remoteRecord: remote,
      });
    },
    [captureFocusOrigin],
  );

  const handleResolveConflictReload = useCallback(async () => {
    setConflictState(null);
    await reloadSilentlyFromDb();
    setFormModalOpen(false);
    setEditingOpp(null);
    setFormPrefill(null);
    setFormPrefillNotice('');
    restoreFocusOrigin();
    notify('Versão mais recente carregada do armazenamento local.');
  }, [notify, reloadSilentlyFromDb, restoreFocusOrigin]);

  const handleResolveConflictOverwrite = useCallback(async () => {
    if (!conflictState) return;
    const nowIso = new Date().toISOString();
    try {
      if (conflictState.storeName === 'opportunities') {
        const next = { ...(conflictState.localRecord as Opportunity), updatedAt: nowIso };
        await upsertOpportunityChecked(next, undefined, { force: true });
        setData((prev) => {
          if (!prev) return prev;
          const exists = prev.opportunities.some((o) => o.id === next.id);
          return {
            ...prev,
            opportunities: exists
              ? prev.opportunities.map((o) => (o.id === next.id ? next : o))
              : [next, ...prev.opportunities],
          };
        });
        broadcastPlanbookSync('opportunities', next.id, 'conflict-overwrite');
      } else if (conflictState.storeName === 'applications') {
        const next = { ...(conflictState.localRecord as ApplicationItem), updatedAt: nowIso };
        await upsertApplicationChecked(next, undefined, { force: true });
        setData((prev) => {
          if (!prev) return prev;
          const exists = prev.applications.some((a) => a.id === next.id);
          return {
            ...prev,
            applications: exists
              ? prev.applications.map((a) => (a.id === next.id ? next : a))
              : [next, ...prev.applications],
          };
        });
        broadcastPlanbookSync('applications', next.id, 'conflict-overwrite');
      } else {
        const next = { ...(conflictState.localRecord as Competency), updatedAt: nowIso };
        await upsertCompetencyChecked(next, undefined, { force: true });
        setData((prev) => {
          if (!prev) return prev;
          const exists = prev.competencies.some((c) => c.id === next.id);
          return {
            ...prev,
            competencies: exists
              ? prev.competencies.map((c) => (c.id === next.id ? next : c))
              : [next, ...prev.competencies],
          };
        });
        broadcastPlanbookSync('competencies', next.id, 'conflict-overwrite');
      }
      setConflictState(null);
      restoreFocusOrigin();
      notify('Sua versão foi salva localmente.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao salvar sua versão no IndexedDB.');
    }
  }, [conflictState, notify, notifyStorageError, restoreFocusOrigin]);

  const handleResolveConflictSaveCopy = useCallback(async () => {
    if (!conflictState) return;
    const nowIso = new Date().toISOString();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await reloadSilentlyFromDb();
      if (conflictState.storeName === 'opportunities') {
        const orig = conflictState.localRecord as Opportunity;
        const copy: Opportunity = {
          ...orig,
          id: `opp-copy-${suffix}`,
          title: `${orig.title} (cópia de conflito)`,
          changeHistory: appendChangeHistory(orig.changeHistory, 'Salva como cópia após conflito entre abas.', nowIso),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await upsertOpportunityChecked(copy, null);
        setData((prev) => (prev ? { ...prev, opportunities: [copy, ...prev.opportunities] } : prev));
        broadcastPlanbookSync('opportunities', copy.id, 'conflict-copy');
      } else if (conflictState.storeName === 'applications') {
        const orig = conflictState.localRecord as ApplicationItem;
        const copy: ApplicationItem = {
          ...orig,
          id: `app-copy-${suffix}`,
          title: `${orig.title} (cópia de conflito)`,
          history: appendApplicationHistory(orig.history, orig.stage, 'Salva como cópia após conflito entre abas.', nowIso),
          updatedAt: nowIso,
        };
        await upsertApplicationChecked(copy, null);
        setData((prev) => (prev ? { ...prev, applications: [copy, ...prev.applications] } : prev));
        broadcastPlanbookSync('applications', copy.id, 'conflict-copy');
      } else {
        const orig = conflictState.localRecord as Competency;
        const copy: Competency = {
          ...orig,
          id: `comp-copy-${suffix}`,
          name: `${orig.name} (cópia de conflito)`,
          updatedAt: nowIso,
        };
        await upsertCompetencyChecked(copy, null);
        setData((prev) => (prev ? { ...prev, competencies: [copy, ...prev.competencies] } : prev));
        broadcastPlanbookSync('competencies', copy.id, 'conflict-copy');
      }
      setConflictState(null);
      setFormModalOpen(false);
      setEditingOpp(null);
      setFormPrefill(null);
      setFormPrefillNotice('');
      restoreFocusOrigin();
      notify('Cópia de segurança salva localmente sem perder a versão da outra aba.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao salvar cópia no IndexedDB.');
    }
  }, [conflictState, notify, notifyStorageError, reloadSilentlyFromDb, restoreFocusOrigin]);

  const verifyCacheCheck = useCallback(async (showFeedback = false) => {
    if (!import.meta.env.PROD) {
      if (showFeedback) {
        notify('O Service Worker offline é ativado apenas no build de produção.');
      }
      return;
    }
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      if (showFeedback) {
        notify('Este navegador não oferece suporte a Service Worker offline.');
      }
      return;
    }
    const controller = navigator.serviceWorker.controller;
    if (!controller) {
      setPwaStatus((prev) => ({
        ...prev,
        mode: 'unconfirmed',
        offlineReady: false,
      }));
      if (showFeedback) {
        notify('Service Worker ainda não está controlando esta página. Recarregue após o primeiro acesso.');
      }
      return;
    }
    const check = await verifyControllerOfflineCache(controller);
    setPwaStatus((prev) => ({
      ...prev,
      mode: check.ready ? 'ready' : 'unconfirmed',
      offlineReady: check.ready,
      cacheVersion: check.version,
      cachedCount: check.cachedCount,
      expectedCount: check.expectedCount,
    }));
    if (showFeedback) {
      notify(
        check.ready
          ? `Cache offline verificado: ${check.cachedCount}/${check.expectedCount} arquivos prontos.`
          : `Cache offline incompleto (${check.cachedCount}/${check.expectedCount} arquivos confirmados).`,
      );
    }
  }, [notify]);

  // Native Service Worker registration strictly in production builds (never in dev/HMR)
  useEffect(() => {
    if (!import.meta.env.PROD) {
      setPwaStatus({
        mode: 'dev',
        offlineReady: false,
        updateAvailable: false,
        cacheVersion: '',
        cachedCount: 0,
        expectedCount: 0,
      });
      return;
    }

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      setPwaStatus({
        mode: 'unsupported',
        offlineReady: false,
        updateAvailable: false,
        cacheVersion: '',
        cachedCount: 0,
        expectedCount: 0,
      });
      return;
    }

    let cancelled = false;
    let activeReg: ServiceWorkerRegistration | null = null;
    let updateFoundHandler: (() => void) | null = null;

    const verifyControlAndCache = async () => {
      const controller = navigator.serviceWorker.controller;
      if (!controller) {
        if (!cancelled) {
          setPwaStatus((prev) => ({
            ...prev,
            mode: 'unconfirmed',
            offlineReady: false,
          }));
        }
        return;
      }

      const check = await verifyControllerOfflineCache(controller);
      if (cancelled) return;
      setPwaStatus((prev) => ({
        ...prev,
        mode: check.ready ? 'ready' : 'unconfirmed',
        offlineReady: check.ready,
        cacheVersion: check.version,
        cachedCount: check.cachedCount,
        expectedCount: check.expectedCount,
      }));
    };

    const onControllerChange = () => {
      if (userConfirmedUpdateRef.current) {
        window.location.reload();
        return;
      }
      void verifyControlAndCache();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register(SW_PATH, { scope: '/' })
      .then((reg) => {
        if (cancelled) return;
        activeReg = reg;

        if (reg.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = reg.waiting;
          setPwaStatus((prev) => ({ ...prev, updateAvailable: true }));
        }

        updateFoundHandler = () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (cancelled) return;
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = reg.waiting || installing;
              setPwaStatus((prev) => ({ ...prev, updateAvailable: true }));
            } else if (installing.state === 'activated') {
              void verifyControlAndCache();
            }
          });
        };

        reg.addEventListener('updatefound', updateFoundHandler);
        void verifyControlAndCache();
      })
      .catch((err) => {
        if (cancelled) return;
        setPwaStatus({
          mode: 'error',
          offlineReady: false,
          updateAvailable: false,
          cacheVersion: '',
          cachedCount: 0,
          expectedCount: 0,
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Falha ao registrar Service Worker offline.',
        });
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (activeReg && updateFoundHandler) {
        activeReg.removeEventListener('updatefound', updateFoundHandler);
      }
    };
  }, []);

  // Contextual keyboard shortcuts (Ctrl+K works anywhere; single-key shortcuts ignored inside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          restoreFocusOrigin();
        } else {
          captureFocusOrigin();
          setCommandPaletteOpen(true);
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          restoreFocusOrigin();
        } else {
          captureFocusOrigin();
          setShortcutsOpen(true);
        }
        return;
      }

      // Block navigation shortcuts if a modal/drawer is open
      if (
        formModalOpen ||
        deleteConfirmOpp ||
        inspectedId ||
        shortcutsOpen ||
        commandPaletteOpen ||
        weeklyReviewOpen
      ) {
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        if (route === 'gerenciamento' && captureInputRef.current) {
          captureInputRef.current.focus();
        } else {
          pendingFocusTargetRef.current = 'capture';
          setRoute('gerenciamento');
          setBackFrom(null);
        }
      } else if (e.key === '/') {
        e.preventDefault();
        if (route === 'oportunidades' && searchInputRef.current) {
          searchInputRef.current.focus();
        } else {
          pendingFocusTargetRef.current = 'search';
          setRoute('oportunidades');
          setBackFrom(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    formModalOpen,
    deleteConfirmOpp,
    inspectedId,
    shortcutsOpen,
    commandPaletteOpen,
    weeklyReviewOpen,
    captureFocusOrigin,
    restoreFocusOrigin,
    route,
  ]);

  const handleSetTheme = (nextTheme: ThemePreference) => {
    applyThemeClass(nextTheme);
    if (!data) return;
    const nextProfile: EligibilityProfile = { ...data.profile, theme: nextTheme };
    setData({ ...data, profile: nextProfile });
    saveProfile(nextProfile).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar preferência de tema no IndexedDB.'),
    );
    const label = nextTheme === 'light' ? 'Claro' : nextTheme === 'dark' ? 'Escuro' : 'Sistema';
    notify(`Tema alterado para ${label} (dados preservados).`);
  };

  const handleToggleTheme = () => {
    const currentPref = data?.profile.theme || 'system';
    const effective = resolveEffectiveTheme(currentPref, getSystemPrefersDark());
    handleSetTheme(effective === 'dark' ? 'light' : 'dark');
  };

  const handleSidebarNavigate = (
    nextRoute: ViewRoute,
    nextGroup?: 'all' | OpportunityGroup,
    options?: { onlyFavorites?: boolean },
  ) => {
    if (typeof window !== 'undefined') {
      scrollPositionsRef.current[route] = window.scrollY;
    }
    setRoute(nextRoute);
    setBackFrom(null);
    if (nextRoute === 'oportunidades' && options?.onlyFavorites) {
      setOppFilters({ ...DEFAULT_FILTERS, group: 'all', onlyFavorites: true });
    } else if (nextRoute === 'oportunidades' && nextGroup === 'all') {
      setOppFilters({ ...DEFAULT_FILTERS });
    } else if (nextGroup) {
      setOppFilters((prev) => ({ ...prev, group: nextGroup, onlyFavorites: false }));
    } else if (nextRoute === 'oportunidades') {
      setOppFilters({ ...DEFAULT_FILTERS });
    }
  };

  const handleOpenCreateOpportunity = (group?: OpportunityGroup) => {
    captureFocusOrigin();
    setEditingOpp(null);
    setFormPrefill(null);
    setFormPrefillNotice('');
    setFormDefaultGroup(group || (oppFilters.group === 'all' ? 'academico' : oppFilters.group));
    setFormModalOpen(true);
  };

  const handleContextualNavigate = (
    fromRoute: ViewRoute,
    fromLabel: string,
    nextRoute: ViewRoute,
    presetFilters?: Partial<OpportunityFilters>,
  ) => {
    setRoute(nextRoute);
    if (nextRoute !== fromRoute) {
      setBackFrom({ route: fromRoute, label: fromLabel });
    }
    if (presetFilters) {
      setOppFilters({
        ...DEFAULT_FILTERS,
        ...presetFilters,
      });
    }
  };

  const handleQuickCapture = (rawUrl: string): { ok: boolean; message: string } => {
    if (!data) return { ok: false, message: 'Armazenamento ainda não carregado.' };
    const trimmed = rawUrl.trim();
    const validation = validateUrlInput(trimmed);
    if (!validation.valid || !validation.normalized) {
      return {
        ok: false,
        message: validation.error || 'Informe uma URL válida iniciando com http:// ou https://.',
      };
    }
    const dup = isDuplicateUrl(trimmed, data.opportunities);
    if (dup.duplicate) {
      return {
        ok: false,
        message: 'Duplicidade detectada: esta URL normalizada já existe na Caixa de entrada.',
      };
    }
    const norm = validation.normalized;

    const today = getTodayBrazilIso();
    const nowIso = new Date().toISOString();
    const domain = extractDomainLabel(trimmed);
    const newOpp: Opportunity = {
      id: `opp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: `Link capturado — ${domain}`,
      group: 'academico',
      url: trimmed,
      normalizedUrl: norm,
      sourceLabel: domain,
      verifiedAt: today,
      deadline: '',
      isRemote: null,
      isFree: null,
      remunerationText: 'Não informada',
      remunerationStatus: 'desconhecida',
      effort: 'medio',
      valueLevel: 3,
      compatibilityLevel: 3,
      notes: 'Capturado pela Caixa de entrada rápida. Complete os dados e verifique critérios obrigatórios.',
      isExample: false,
      criteria: [
        {
          id: `crit-${Date.now()}-1`,
          label: 'Verificar elegibilidade e prazo oficial na fonte',
          required: true,
          status: 'desconhecido',
          evidence: 'Aguardando conferência manual.',
        },
      ],
      changeHistory: appendChangeHistory(undefined, 'Capturada via link rápido.', nowIso),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    upsertOpportunityChecked(newOpp, null)
      .then(() => {
        setData((prev) => (prev ? { ...prev, opportunities: [newOpp, ...prev.opportunities] } : prev));
        broadcastPlanbookSync('opportunities', newOpp.id, 'quick-capture');
        notify('Link registrado na Caixa de entrada com critério inicial Desconhecido.');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Erro ao gravar no IndexedDB.');
      });
    return { ok: true, message: 'Registrado.' };
  };

  const handleSaveOpportunity = (saved: Opportunity, isNew: boolean) => {
    if (!data) return;
    const expectedUpdatedAt = isNew ? null : editingOpp?.updatedAt ?? data.opportunities.find((o) => o.id === saved.id)?.updatedAt;
    upsertOpportunityChecked(saved, expectedUpdatedAt)
      .then(() => {
        setData((prev) => {
          if (!prev) return prev;
          const nextOpps = isNew
            ? [saved, ...prev.opportunities]
            : prev.opportunities.map((o) => (o.id === saved.id ? saved : o));
          return { ...prev, opportunities: nextOpps };
        });
        broadcastPlanbookSync('opportunities', saved.id, isNew ? 'create' : 'update');
        setFormModalOpen(false);
        setEditingOpp(null);
        setFormPrefill(null);
        setFormPrefillNotice('');
        setFormDirty(false);
        restoreFocusOrigin();
        notify(isNew ? 'Oportunidade salva com critério inicial Desconhecido.' : 'Oportunidade atualizada.');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao salvar oportunidade no IndexedDB.');
      });
  };

  const handleUpdateOpportunity = (updated: Opportunity) => {
    if (!data) return;
    const previous = data.opportunities.find((o) => o.id === updated.id);
    const expectedUpdatedAt = previous?.updatedAt;
    upsertOpportunityChecked(updated, expectedUpdatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                opportunities: prev.opportunities.map((o) => (o.id === updated.id ? updated : o)),
              }
            : prev,
        );
        broadcastPlanbookSync('opportunities', updated.id, 'update');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao atualizar oportunidade no IndexedDB.');
      });
  };

  const handleToggleFavorite = (opp: Opportunity) => {
    const nextFav = !opp.favorite;
    const updated: Opportunity = {
      ...opp,
      favorite: nextFav || undefined,
      updatedAt: new Date().toISOString(),
    };
    handleUpdateOpportunity(updated);
    notify(nextFav ? 'Adicionada às favoritas.' : 'Removida das favoritas.');
  };

  const handleToggleArchive = (opp: Opportunity) => {
    const nextArchived = !opp.archived;
    const nowIso = new Date().toISOString();
    const updated: Opportunity = {
      ...opp,
      archived: nextArchived || undefined,
      changeHistory: appendChangeHistory(
        opp.changeHistory,
        nextArchived ? 'Oportunidade arquivada.' : 'Oportunidade reativada (desarquivada).',
        nowIso,
      ),
      updatedAt: nowIso,
    };
    handleUpdateOpportunity(updated);
    notify(
      nextArchived ? 'Oportunidade arquivada (preservada nos dados locais).' : 'Oportunidade reativada.',
      () => {
        handleUpdateOpportunity({
          ...updated,
          archived: opp.archived,
          changeHistory: opp.changeHistory,
          updatedAt: new Date().toISOString(),
        });
        notify('Alteração de arquivamento desfeita.');
      },
    );
  };

  const handleBulkUpdateFavorite = (ids: string[], favorite: boolean) => {
    if (!data || ids.length === 0) return;
    const idSet = new Set(ids);
    const snapshot = new Map<string, Opportunity>();
    const nowIso = new Date().toISOString();
    const targetIds: string[] = [];
    for (const opp of data.opportunities) {
      if (!idSet.has(opp.id) || Boolean(opp.favorite) === favorite) continue;
      snapshot.set(opp.id, opp);
      targetIds.push(opp.id);
    }
    if (targetIds.length === 0) {
      notify(
        favorite
          ? 'As oportunidades selecionadas já estão nas favoritas.'
          : 'Nenhuma oportunidade selecionada estava marcada como favorita.',
      );
      return;
    }
    bulkPatchOpportunities(targetIds, (current) => {
      if (Boolean(current.favorite) === favorite) return null;
      return {
        ...current,
        favorite: favorite || undefined,
        updatedAt: nowIso,
      };
    })
      .then((patched) => {
        if (patched.length === 0) return;
        const patchedMap = new Map(patched.map((u) => [u.id, u]));
        setData((prev) =>
          prev
            ? {
                ...prev,
                opportunities: prev.opportunities.map((o) => patchedMap.get(o.id) || o),
              }
            : prev,
        );
        broadcastPlanbookSync('opportunities', undefined, 'bulk-favorite');
      })
      .catch((err) =>
        notifyStorageError(err, 'Falha ao atualizar favoritas em lote no IndexedDB.'),
      );
    const count = targetIds.length;
    notify(
      favorite
        ? `${count} ${count === 1 ? 'oportunidade adicionada' : 'oportunidades adicionadas'} às favoritas.`
        : `${count} ${count === 1 ? 'oportunidade removida' : 'oportunidades removidas'} das favoritas.`,
      () => {
        const undoIso = new Date().toISOString();
        bulkPatchOpportunities(targetIds, (current) => {
          const orig = snapshot.get(current.id);
          if (!orig) return null;
          return { ...current, favorite: orig.favorite, updatedAt: undoIso };
        })
          .then((reverted) => {
            const revertedMap = new Map(reverted.map((u) => [u.id, u]));
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    opportunities: prev.opportunities.map((o) => revertedMap.get(o.id) || o),
                  }
                : prev,
            );
            broadcastPlanbookSync('opportunities', undefined, 'bulk-favorite-undo');
            notify('Alteração de favoritas em lote desfeita.');
          })
          .catch((err) => notifyStorageError(err, 'Falha ao desfazer favoritas em lote.'));
      },
    );
  };

  const handleBulkUpdateArchive = (ids: string[], archived: boolean) => {
    if (!data || ids.length === 0) return;
    const idSet = new Set(ids);
    const snapshot = new Map<string, Opportunity>();
    const nowIso = new Date().toISOString();
    const targetIds: string[] = [];
    for (const opp of data.opportunities) {
      if (!idSet.has(opp.id) || Boolean(opp.archived) === archived) continue;
      snapshot.set(opp.id, opp);
      targetIds.push(opp.id);
    }
    if (targetIds.length === 0) {
      notify(
        archived
          ? 'As oportunidades selecionadas já estão arquivadas.'
          : 'Nenhuma oportunidade selecionada está arquivada.',
      );
      return;
    }
    bulkPatchOpportunities(targetIds, (current) => {
      if (Boolean(current.archived) === archived) return null;
      return {
        ...current,
        archived: archived || undefined,
        changeHistory: appendChangeHistory(
          current.changeHistory,
          archived ? 'Arquivada em lote.' : 'Reativada em lote.',
          nowIso,
        ),
        updatedAt: nowIso,
      };
    })
      .then((patched) => {
        if (patched.length === 0) return;
        const patchedMap = new Map(patched.map((u) => [u.id, u]));
        setData((prev) =>
          prev
            ? {
                ...prev,
                opportunities: prev.opportunities.map((o) => patchedMap.get(o.id) || o),
              }
            : prev,
        );
        broadcastPlanbookSync('opportunities', undefined, 'bulk-archive');
      })
      .catch((err) =>
        notifyStorageError(err, 'Falha ao arquivar/reativar em lote no IndexedDB.'),
      );
    const count = targetIds.length;
    notify(
      archived
        ? `${count} ${count === 1 ? 'oportunidade arquivada' : 'oportunidades arquivadas'} (preservadas localmente).`
        : `${count} ${count === 1 ? 'oportunidade reativada' : 'oportunidades reativadas'}.`,
      () => {
        const undoIso = new Date().toISOString();
        bulkPatchOpportunities(targetIds, (current) => {
          const orig = snapshot.get(current.id);
          if (!orig) return null;
          return {
            ...current,
            archived: orig.archived,
            changeHistory: orig.changeHistory,
            updatedAt: undoIso,
          };
        })
          .then((reverted) => {
            const revertedMap = new Map(reverted.map((u) => [u.id, u]));
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    opportunities: prev.opportunities.map((o) => revertedMap.get(o.id) || o),
                  }
                : prev,
            );
            broadcastPlanbookSync('opportunities', undefined, 'bulk-archive-undo');
            notify('Arquivamento em lote desfeito.');
          })
          .catch((err) => notifyStorageError(err, 'Falha ao desfazer arquivamento em lote.'));
      },
    );
  };

  const handleBulkAddTag = (ids: string[], rawTag: string) => {
    if (!data || ids.length === 0) return;
    const tag = normalizeTagInput(rawTag);
    if (!tag) return;
    const idSet = new Set(ids);
    const lowerTag = tag.toLowerCase();
    const snapshot = new Map<string, Opportunity>();
    const nowIso = new Date().toISOString();
    const targetIds: string[] = [];
    for (const opp of data.opportunities) {
      if (!idSet.has(opp.id)) continue;
      const existingTags = opp.tags || [];
      if (existingTags.some((t) => t.trim().toLowerCase() === lowerTag)) continue;
      snapshot.set(opp.id, opp);
      targetIds.push(opp.id);
    }
    if (targetIds.length === 0) {
      notify(`Todas as oportunidades selecionadas já possuem a etiqueta #${tag}.`);
      return;
    }
    bulkPatchOpportunities(targetIds, (current) => {
      const existingTags = current.tags || [];
      if (existingTags.some((t) => t.trim().toLowerCase() === lowerTag)) return null;
      return {
        ...current,
        tags: [...existingTags, tag],
        changeHistory: appendChangeHistory(current.changeHistory, `Etiqueta #${tag} aplicada em lote.`, nowIso),
        updatedAt: nowIso,
      };
    })
      .then((patched) => {
        if (patched.length === 0) return;
        const patchedMap = new Map(patched.map((u) => [u.id, u]));
        setData((prev) =>
          prev
            ? {
                ...prev,
                opportunities: prev.opportunities.map((o) => patchedMap.get(o.id) || o),
              }
            : prev,
        );
        broadcastPlanbookSync('opportunities', undefined, 'bulk-tag');
      })
      .catch((err) =>
        notifyStorageError(err, 'Falha ao aplicar etiqueta em lote no IndexedDB.'),
      );
    const count = targetIds.length;
    notify(
      `Etiqueta #${tag} aplicada em ${count} ${count === 1 ? 'oportunidade' : 'oportunidades'}.`,
      () => {
        const undoIso = new Date().toISOString();
        bulkPatchOpportunities(targetIds, (current) => {
          const orig = snapshot.get(current.id);
          if (!orig) return null;
          return {
            ...current,
            tags: (current.tags || []).filter((t) => t.trim().toLowerCase() !== lowerTag),
            updatedAt: undoIso,
          };
        })
          .then((reverted) => {
            const revertedMap = new Map(reverted.map((u) => [u.id, u]));
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    opportunities: prev.opportunities.map((o) => revertedMap.get(o.id) || o),
                  }
                : prev,
            );
            broadcastPlanbookSync('opportunities', undefined, 'bulk-tag-undo');
            notify('Aplicação de etiqueta em lote desfeita.');
          })
          .catch((err) => notifyStorageError(err, 'Falha ao desfazer etiquetas em lote.'));
      },
    );
  };

  const handleRecordBackup = useCallback(() => {
    const nowIso = new Date().toISOString();
    setLastBackupAt(nowIso);
    setBackupSnoozeUntil(null);
    try {
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, nowIso);
      localStorage.removeItem(BACKUP_SNOOZE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSnoozeBackupReminder = useCallback(() => {
    const snoozeIso = new Date(Date.now() + 3 * 86_400_000).toISOString();
    setBackupSnoozeUntil(snoozeIso);
    try {
      localStorage.setItem(BACKUP_SNOOZE_STORAGE_KEY, snoozeIso);
    } catch {
      // ignore storage errors
    }
    notify('Lembrete de backup adiado por 3 dias.');
  }, [notify]);

  const handleVerifyOpportunityToday = (opp: Opportunity) => {
    const today = getTodayBrazilIso();
    const nowIso = new Date().toISOString();
    const updated: Opportunity = {
      ...opp,
      verifiedAt: today,
      changeHistory: appendChangeHistory(
        opp.changeHistory,
        'Data de verificação confirmada manualmente hoje.',
        nowIso,
      ),
      updatedAt: nowIso,
    };
    handleUpdateOpportunity(updated);
    notify('Data de verificação atualizada para hoje.');
  };

  const handleQuickSetDeadline = (opp: Opportunity, isoDate: string) => {
    const prevDeadline = opp.deadline;
    const prevHistory = opp.changeHistory;
    const nowIso = new Date().toISOString();
    const updated: Opportunity = {
      ...opp,
      deadline: isoDate,
      changeHistory: appendChangeHistory(
        opp.changeHistory,
        `Prazo definido pelo calendário: ${formatDateBr(isoDate)}.`,
        nowIso,
      ),
      updatedAt: nowIso,
    };
    handleUpdateOpportunity(updated);
    notify(`Prazo salvo (${formatDateBr(isoDate)}) para "${opp.title}".`, () => {
      handleUpdateOpportunity({
        ...updated,
        deadline: prevDeadline,
        changeHistory: prevHistory,
        updatedAt: new Date().toISOString(),
      });
      notify('Definição de prazo desfeita.');
    });
  };

  const handleDuplicateOpportunity = (opp: Opportunity) => {
    captureFocusOrigin();
    setEditingOpp(null);
    setFormDefaultGroup(opp.group);
    const clonedCriteria = cloneCriteriaForDuplicate(opp.criteria);
    setFormPrefill({
      title: `${opp.title} (cópia)`,
      group: opp.group,
      url: '',
      deadline: opp.deadline,
      benefitDeadline: opp.benefitDeadline,
      benefitLabel: opp.benefitLabel,
      isRemote: opp.isRemote,
      isFree: opp.isFree,
      remunerationText: opp.remunerationText,
      remunerationStatus: 'desconhecida',
      costsText: opp.costsText,
      requiredDocs: opp.requiredDocs ? [...opp.requiredDocs] : undefined,
      tags: opp.tags ? [...opp.tags] : undefined,
      effort: opp.effort,
      compatibilityLevel: opp.compatibilityLevel,
      valueLevel: opp.valueLevel,
      notes: opp.notes,
      favorite: false,
      criteria: clonedCriteria,
    });
    setFormPrefillNotice(
      `Cópia preparada sem URL para evitar duplicidade, preservando ${clonedCriteria.length} critério(s) reiniciados como "Desconhecido" para revalidação na fonte oficial.`,
    );
    setFormModalOpen(true);
  };

  const handleApplyBenefitPreset = (preset: BenefitTemplatePreset) => {
    captureFocusOrigin();
    setEditingOpp(null);
    setFormDefaultGroup(preset.group);
    setFormPrefill({
      title: preset.title,
      group: preset.group,
      url: preset.suggestedUrl,
      benefitLabel: preset.benefitLabel,
      tags: [...preset.tags],
      requiredDocs: [...preset.requiredDocs],
      notes: preset.notes,
      remunerationStatus: 'desconhecida',
      isFree: null,
      isRemote: true,
    });
    setFormPrefillNotice(
      'Modelo não verificado: o benefício inicia como Desconhecido até você conferir a fonte oficial e registrar evidências.',
    );
    setFormModalOpen(true);
  };

  const handleCriterionRemovedWithUndo = (oppId: string, removed: EligibilityCriterion, index: number) => {
    notify(`Critério "${removed.label}" removido.`, () => {
      setData((prev) => {
        if (!prev) return prev;
        const target = prev.opportunities.find((o) => o.id === oppId);
        if (!target || target.criteria.some((c) => c.id === removed.id)) return prev;
        const nextCriteria = [...target.criteria];
        nextCriteria.splice(Math.min(index, nextCriteria.length), 0, removed);
        const restored: Opportunity = {
          ...target,
          criteria: nextCriteria,
          changeHistory: appendChangeHistory(
            target.changeHistory,
            `Critério restaurado: ${removed.label}`,
          ),
          updatedAt: new Date().toISOString(),
        };
        upsertOpportunity(restored).catch((err) =>
          notifyStorageError(err, 'Falha ao restaurar critério no IndexedDB.'),
        );
        return {
          ...prev,
          opportunities: prev.opportunities.map((o) => (o.id === oppId ? restored : o)),
        };
      });
      notify('Critério restaurado.');
    });
  };

  const handleConfirmDeleteOpp = () => {
    if (!data || !deleteConfirmOpp) return;
    const removedOpp = deleteConfirmOpp;
    const id = removedOpp.id;
    const linkedApps = data.applications.filter((a) => a.opportunityId === id);
    const affectedComps = data.competencies.filter((c) => c.linkedOpportunityIds.includes(id));

    const nextOpps = data.opportunities.filter((o) => o.id !== id);
    const nextApps = data.applications.filter((a) => a.opportunityId !== id);
    const nextComps = data.competencies.map((c) => ({
      ...c,
      linkedOpportunityIds: c.linkedOpportunityIds.filter((oid) => oid !== id),
    }));

    const affectedIds = new Set(affectedComps.map((c) => c.id));
    const updatedComps = nextComps.filter((c) => affectedIds.has(c.id));
    deleteOpportunityCascade(
      id,
      linkedApps.map((a) => a.id),
      updatedComps,
    )
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                opportunities: prev.opportunities.filter((o) => o.id !== id),
                applications: prev.applications.filter((a) => a.opportunityId !== id),
                competencies: prev.competencies.map((c) => ({
                  ...c,
                  linkedOpportunityIds: c.linkedOpportunityIds.filter((oid) => oid !== id),
                })),
              }
            : prev,
        );
        broadcastPlanbookSync('all', id, 'delete-cascade');
        if (inspectedId === id) setInspectedId(null);
        setDeleteConfirmOpp(null);
        restoreFocusOrigin();
        notify('Oportunidade removida.', () => {
          restoreOpportunityCascade(removedOpp, linkedApps, affectedComps)
            .then(() => {
              setData((prev) => {
                if (!prev) return prev;
                const oppExists = prev.opportunities.some((o) => o.id === removedOpp.id);
                const existingAppIds = new Set(prev.applications.map((a) => a.id));
                const restoredApps = linkedApps.filter((a) => !existingAppIds.has(a.id));
                const restoredComps = prev.competencies.map((c) => {
                  const prevLinked = affectedComps.find((ac) => ac.id === c.id);
                  if (!prevLinked) return c;
                  return c.linkedOpportunityIds.includes(id)
                    ? c
                    : { ...c, linkedOpportunityIds: [...c.linkedOpportunityIds, id] };
                });
                return {
                  ...prev,
                  opportunities: oppExists ? prev.opportunities : [removedOpp, ...prev.opportunities],
                  applications: [...restoredApps, ...prev.applications],
                  competencies: restoredComps,
                };
              });
              broadcastPlanbookSync('all', id, 'restore-cascade');
              notify('Exclusão desfeita.');
            })
            .catch((err) => notifyStorageError(err, 'Falha ao restaurar oportunidade no IndexedDB.'));
        });
      })
      .catch((err) => {
        notifyStorageError(err, 'Falha ao persistir remoção atômica no IndexedDB.');
      });
  };

  const handlePromoteToApplication = (opp: Opportunity) => {
    if (!data) return;
    if (data.applications.some((a) => a.opportunityId === opp.id)) {
      notify('Já existe uma candidatura vinculada a esta oportunidade.');
      return;
    }
    const nowIso = new Date().toISOString();
    const newApp: ApplicationItem = {
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      opportunityId: opp.id,
      title: opp.title,
      sourceLabel: opp.sourceLabel,
      deadline: opp.deadline,
      stage: 'interesse',
      nextStep: 'Conferir requisitos obrigatórios na fonte antes de preparar envio.',
      tasks: [
        {
          id: `t-${Date.now()}-1`,
          label: 'Conferir edital e critérios obrigatórios',
          done: false,
          category: 'Triagem',
        },
      ],
      requiredDocs: opp.requiredDocs ? [...opp.requiredDocs] : undefined,
      history: appendApplicationHistory(undefined, 'interesse', 'Criada a partir da oportunidade.', nowIso),
      notes: '',
      updatedAt: nowIso,
    };
    upsertApplicationChecked(newApp, null)
      .then(() => {
        setData((prev) => (prev ? { ...prev, applications: [newApp, ...prev.applications] } : prev));
        broadcastPlanbookSync('applications', newApp.id, 'promote');
        notify('Oportunidade promovida para Candidaturas (Interesse).');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao criar candidatura no IndexedDB.');
      });
  };

  const handleMoveStage = (appId: string, stage: ApplicationStage) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app || app.stage === stage) return;
    const previousStage = app.stage;
    const opp = data.opportunities.find((o) => o.id === app.opportunityId);
    const elig = opp ? evaluateEligibility(opp.criteria) : null;
    const nowIso = new Date().toISOString();
    const label = APPLICATION_STAGE_LABELS[stage] || stage;

    const updated: ApplicationItem = {
      ...app,
      stage,
      history: appendApplicationHistory(app.history, stage, `Movida de "${APPLICATION_STAGE_LABELS[previousStage] || previousStage}" para "${label}".`, nowIso),
      updatedAt: nowIso,
    };

    const undoStage = () => {
      const reverted: ApplicationItem = {
        ...updated,
        stage: previousStage,
        history: app.history,
        updatedAt: new Date().toISOString(),
      };
      upsertApplicationChecked(reverted, updated.updatedAt)
        .then(() => {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  applications: prev.applications.map((a) => (a.id === appId ? reverted : a)),
                }
              : prev,
          );
          broadcastPlanbookSync('applications', appId, 'undo-stage');
          notify('Mudança de etapa desfeita.');
        })
        .catch((err) => {
          if (err instanceof RecordConflictError) {
            openConflictDialog(err);
            return;
          }
          notifyStorageError(err, 'Falha ao desfazer etapa no IndexedDB.');
        });
    };

    upsertApplicationChecked(updated, app.updatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                applications: prev.applications.map((a) => (a.id === appId ? updated : a)),
              }
            : prev,
        );
        broadcastPlanbookSync('applications', appId, 'move-stage');
        if ((stage === 'submetida' || stage === 'enviada') && elig?.status === 'desconhecido') {
          notify('Atenção: há critério obrigatório Desconhecido pendente.', undoStage);
        } else {
          notify(`Status atualizado para "${label}".`, undoStage);
        }
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao atualizar etapa no IndexedDB.');
      });
  };

  const handleToggleTask = (appId: string, taskId: string) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app) return;
    const nextTasks = app.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
    const toggled = nextTasks.find((t) => t.id === taskId);
    const updated: ApplicationItem = { ...app, tasks: nextTasks, updatedAt: new Date().toISOString() };

    upsertApplicationChecked(updated, app.updatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                applications: prev.applications.map((a) => (a.id === appId ? updated : a)),
              }
            : prev,
        );
        broadcastPlanbookSync('applications', appId, 'toggle-task');
        notify(toggled?.done ? 'Tarefa marcada como concluída.' : 'Tarefa reaberta.', () => {
          const revertedApp: ApplicationItem = {
            ...updated,
            tasks: updated.tasks.map((t) =>
              t.id === taskId ? { ...t, done: !(toggled?.done ?? false) } : t,
            ),
            updatedAt: new Date().toISOString(),
          };
          upsertApplicationChecked(revertedApp, updated.updatedAt)
            .then(() => {
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      applications: prev.applications.map((a) => (a.id === appId ? revertedApp : a)),
                    }
                  : prev,
              );
              broadcastPlanbookSync('applications', appId, 'undo-task');
              notify('Alteração na tarefa desfeita.');
            })
            .catch((err) => {
              if (err instanceof RecordConflictError) {
                openConflictDialog(err);
                return;
              }
              notifyStorageError(err, 'Falha ao desfazer tarefa no IndexedDB.');
            });
        });
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao salvar tarefa no IndexedDB.');
      });
  };

  const handleAddTask = (appId: string, label: string, dueDate?: string) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app) return;
    const updated: ApplicationItem = {
      ...app,
      tasks: [
        ...app.tasks,
        { id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, label, done: false, dueDate },
      ],
      updatedAt: new Date().toISOString(),
    };
    upsertApplicationChecked(updated, app.updatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                applications: prev.applications.map((a) => (a.id === appId ? updated : a)),
              }
            : prev,
        );
        broadcastPlanbookSync('applications', appId, 'add-task');
        notify('Tarefa adicionada ao checklist.');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao salvar nova tarefa no IndexedDB.');
      });
  };

  const handleDeleteTask = (appId: string, taskId: string) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app) return;
    const removedIndex = app.tasks.findIndex((t) => t.id === taskId);
    const removedTask = removedIndex >= 0 ? app.tasks[removedIndex] : null;
    const updated: ApplicationItem = {
      ...app,
      tasks: app.tasks.filter((t) => t.id !== taskId),
      updatedAt: new Date().toISOString(),
    };
    upsertApplicationChecked(updated, app.updatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                applications: prev.applications.map((a) => (a.id === appId ? updated : a)),
              }
            : prev,
        );
        broadcastPlanbookSync('applications', appId, 'delete-task');
        if (removedTask) {
          notify('Tarefa removida.', () => {
            const nextTasks = [...updated.tasks];
            nextTasks.splice(Math.min(removedIndex, nextTasks.length), 0, removedTask);
            const restoredApp = { ...updated, tasks: nextTasks, updatedAt: new Date().toISOString() };
            upsertApplicationChecked(restoredApp, updated.updatedAt)
              .then(() => {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        applications: prev.applications.map((a) => (a.id === appId ? restoredApp : a)),
                      }
                    : prev,
                );
                broadcastPlanbookSync('applications', appId, 'restore-task');
                notify('Tarefa restaurada.');
              })
              .catch((err) => {
                if (err instanceof RecordConflictError) {
                  openConflictDialog(err);
                  return;
                }
                notifyStorageError(err, 'Falha ao restaurar tarefa no IndexedDB.');
              });
          });
        }
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao remover tarefa no IndexedDB.');
      });
  };

  const handleUpdateApplication = (updated: ApplicationItem) => {
    if (!data) return;
    const prev = data.applications.find((a) => a.id === updated.id);
    const nextHistory =
      prev && prev.stage !== updated.stage
        ? appendApplicationHistory(
            updated.history || prev.history,
            updated.stage,
            `Etapa atualizada para "${APPLICATION_STAGE_LABELS[updated.stage] || updated.stage}".`,
            updated.updatedAt,
          )
        : updated.history;
    const finalUpdated: ApplicationItem = { ...updated, history: nextHistory };
    upsertApplicationChecked(finalUpdated, prev?.updatedAt)
      .then(() => {
        setData((p) =>
          p
            ? {
                ...p,
                applications: p.applications.map((a) => (a.id === finalUpdated.id ? finalUpdated : a)),
              }
            : p,
        );
        broadcastPlanbookSync('applications', finalUpdated.id, 'update');
        notify('Candidatura atualizada.');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao atualizar candidatura no IndexedDB.');
      });
  };

  const handleDeleteApplication = (appId: string) => {
    if (!data) return;
    const removedApp = data.applications.find((a) => a.id === appId);
    removeApplication(appId)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                applications: prev.applications.filter((a) => a.id !== appId),
              }
            : prev,
        );
        broadcastPlanbookSync('applications', appId, 'delete');
        notify('Candidatura removida do quadro.', () => {
          if (!removedApp) return;
          upsertApplication(removedApp)
            .then(() => {
              setData((prev) => {
                if (!prev || prev.applications.some((a) => a.id === removedApp.id)) return prev;
                return { ...prev, applications: [removedApp, ...prev.applications] };
              });
              broadcastPlanbookSync('applications', removedApp.id, 'restore');
              notify('Candidatura restaurada.');
            })
            .catch((err) => notifyStorageError(err, 'Falha ao restaurar candidatura no IndexedDB.'));
        });
      })
      .catch((err) => notifyStorageError(err, 'Falha ao remover candidatura no IndexedDB.'));
  };

  const handleSaveCompetency = (comp: Competency, isNew: boolean) => {
    if (!data) return;
    const previous = isNew ? undefined : data.competencies.find((c) => c.id === comp.id);
    upsertCompetencyChecked(comp, isNew ? null : previous?.updatedAt)
      .then(() => {
        setData((prev) => {
          if (!prev) return prev;
          const next = isNew
            ? [comp, ...prev.competencies]
            : prev.competencies.map((c) => (c.id === comp.id ? comp : c));
          return { ...prev, competencies: next };
        });
        broadcastPlanbookSync('competencies', comp.id, isNew ? 'create' : 'update');
        notify(isNew ? 'Evidência registrada na matriz de competências.' : 'Competência atualizada.');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao salvar competência no IndexedDB.');
      });
  };

  const handleQuickUpdateCompetencyProgress = (comp: Competency, progress: number) => {
    if (!data) return;
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    const updated: Competency = {
      ...comp,
      planProgress: clamped,
      updatedAt: new Date().toISOString(),
    };
    upsertCompetencyChecked(updated, comp.updatedAt)
      .then(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                competencies: prev.competencies.map((c) => (c.id === updated.id ? updated : c)),
              }
            : prev,
        );
        broadcastPlanbookSync('competencies', updated.id, 'progress');
      })
      .catch((err) => {
        if (err instanceof RecordConflictError) {
          openConflictDialog(err);
          return;
        }
        notifyStorageError(err, 'Falha ao atualizar progresso no IndexedDB.');
      });
  };

  const handleDeleteCompetency = (id: string) => {
    if (!data) return;
    const removedComp = data.competencies.find((c) => c.id === id);
    removeCompetency(id)
      .then(() => {
        setData((prev) => (prev ? { ...prev, competencies: prev.competencies.filter((c) => c.id !== id) } : prev));
        broadcastPlanbookSync('competencies', id, 'delete');
        notify('Competência removida.', () => {
          if (!removedComp) return;
          upsertCompetency(removedComp)
            .then(() => {
              setData((prev) => {
                if (!prev || prev.competencies.some((c) => c.id === removedComp.id)) return prev;
                return { ...prev, competencies: [removedComp, ...prev.competencies] };
              });
              broadcastPlanbookSync('competencies', removedComp.id, 'restore');
              notify('Competência restaurada.');
            })
            .catch((err) => notifyStorageError(err, 'Falha ao restaurar competência no IndexedDB.'));
        });
      })
      .catch((err) => notifyStorageError(err, 'Falha ao remover competência no IndexedDB.'));
  };

  const handleSaveProfile = (profile: EligibilityProfile) => {
    if (!data) return;
    saveProfile(profile)
      .then(() => {
        setData((prev) => (prev ? { ...prev, profile } : prev));
        broadcastPlanbookSync('profile', undefined, 'update-profile');
        notify('Perfil e pesos salvos localmente.');
      })
      .catch((err) => notifyStorageError(err, 'Falha ao salvar perfil no IndexedDB.'));
  };

  const handleApplyMergedBackup = async (merged: PlanbookData): Promise<boolean> => {
    try {
      const latest = await loadPlanbookData();
      const safeMerged = mergeConcurrentLocalState(latest, data, merged);
      await saveAllPlanbookData(safeMerged);
      setData(safeMerged);
      applyThemeClass(safeMerged.profile.theme || 'system');
      broadcastPlanbookSync('all', undefined, 'restore-backup');
      notify('Backup restaurado e mesclado no IndexedDB sem duplicação.');
      return true;
    } catch (err) {
      notifyStorageError(
        err,
        'Falha ao gravar backup no IndexedDB. Dados anteriores foram mantidos.',
      );
      return false;
    }
  };

  const handleClearAllData = async () => {
    try {
      const currentTheme = data?.profile.theme || readStoredThemePref() || 'system';
      const empty = await clearAllData();
      const syncedProfile: EligibilityProfile = { ...empty.profile, theme: currentTheme };
      await saveProfile(syncedProfile);
      setData({ ...empty, profile: syncedProfile });
      applyThemeClass(currentTheme);
      setInspectedId(null);
      broadcastPlanbookSync('all', undefined, 'clear');
      notify('Dados locais removidos do IndexedDB.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao limpar dados locais.');
    }
  };

  const handleRestoreSeed = async () => {
    try {
      const currentTheme = data?.profile.theme || readStoredThemePref() || 'system';
      const seed = await resetToSeedData();
      const syncedProfile: EligibilityProfile = { ...seed.profile, theme: currentTheme };
      await saveProfile(syncedProfile);
      setData({ ...seed, profile: syncedProfile });
      applyThemeClass(currentTheme);
      broadcastPlanbookSync('all', undefined, 'seed');
      notify('Dados fictícios de demonstração restaurados.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao restaurar exemplos.');
    }
  };

  const profile = data?.profile || DEFAULT_PROFILE;

  const counts = useMemo(() => {
    if (!data) return { academico: 0, carreira: 0, beneficios: 0, favorites: 0 };
    let academico = 0;
    let carreira = 0;
    let beneficios = 0;
    let favorites = 0;
    for (const o of data.opportunities) {
      if (o.archived) continue;
      if (o.favorite) favorites++;
      if (o.group === 'academico') academico++;
      else if (o.group === 'carreira') carreira++;
      else if (o.group === 'beneficios') beneficios++;
    }
    return { academico, carreira, beneficios, favorites };
  }, [data]);

  const inspectedOpp = useMemo(
    () => data?.opportunities.find((o) => o.id === inspectedId) || null,
    [data, inspectedId],
  );

  const backupReminder = useMemo(() => {
    const totalRecords = data
      ? data.opportunities.length + data.applications.length + data.competencies.length
      : 0;
    return evaluateBackupReminder(lastBackupAt, backupSnoozeUntil, totalRecords);
  }, [data, lastBackupAt, backupSnoozeUntil]);

  const hasOpenDialog =
    formModalOpen ||
    Boolean(deleteConfirmOpp) ||
    (typeof document !== 'undefined' && Boolean(document.querySelector('[role="dialog"]')));
  const hasActiveDraft = quickCaptureDirty || hasOpenDialog;

  const handleApplyPwaUpdate = () => {
    const hasOpenDialogLive =
      formModalOpen ||
      Boolean(deleteConfirmOpp) ||
      (typeof document !== 'undefined' && Boolean(document.querySelector('[role="dialog"]')));
    if (quickCaptureDirty || hasOpenDialogLive) {
      notify('Conclua ou feche o rascunho/formulário aberto antes de atualizar a versão.');
      return;
    }
    const waiting = waitingWorkerRef.current;
    if (!waiting) {
      notify('Nenhuma atualização pendente para aplicar.');
      return;
    }
    userConfirmedUpdateRef.current = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <AppShell
      route={route}
      activeGroup={oppFilters.group}
      activeFavorites={Boolean(oppFilters.onlyFavorites)}
      onNavigate={handleSidebarNavigate}
      counts={counts}
      profile={profile}
      theme={profile.theme}
      onToggleTheme={handleToggleTheme}
      isOnline={isOnline}
      pwaStatus={pwaStatus}
      hasActiveDraft={hasActiveDraft}
      onApplyPwaUpdate={handleApplyPwaUpdate}
      onQuickCapture={() => {
        if (route === 'gerenciamento' && captureInputRef.current) {
          captureInputRef.current.focus();
        } else {
          pendingFocusTargetRef.current = 'capture';
          setRoute('gerenciamento');
          setBackFrom(null);
        }
      }}
      onOpenCreateOpportunity={() => handleOpenCreateOpportunity()}
      onOpenCommandPalette={() => {
        captureFocusOrigin();
        setCommandPaletteOpen(true);
      }}
      onOpenShortcuts={() => {
        captureFocusOrigin();
        setShortcutsOpen(true);
      }}
      backLabel={backFrom?.label}
      onBack={
        backFrom
          ? () => {
              const dest = backFrom.route;
              setRoute(dest);
              setBackFrom(null);
            }
          : undefined
      }
    >
      {loading ? (
        <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-5" aria-label="Carregando dados locais">
          <div className="h-[72px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container" />
          </div>
        </main>
      ) : loadError || !data ? (
        <main className="p-4 lg:p-8 max-w-[1184px] w-full">
          <section
            role="alert"
            className="rounded-md border border-light-error dark:border-dark-error bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-6 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h1 className="font-headline font-bold text-[18px]">
                  Falha ao ler armazenamento local
                </h1>
                <p className="text-sm mt-1">
                  {loadError || 'Os dados podem estar indisponíveis neste navegador. Tente recarregar o painel.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchData}
              className="min-h-[44px] px-4 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface text-xs font-semibold"
            >
              Tentar novamente
            </button>
          </section>
        </main>
      ) : (
        <>
          {route === 'gerenciamento' && (
            <DashboardView
              opportunities={data.opportunities}
              applications={data.applications}
              competencies={data.competencies}
              profile={data.profile}
              theme={data.profile.theme}
              onToggleTheme={handleToggleTheme}
              onQuickCaptureUrl={handleQuickCapture}
              onInspectOpportunity={(opp) => {
                captureFocusOrigin();
                setInspectedId(opp.id);
              }}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onRestoreSeed={handleRestoreSeed}
              backupReminder={backupReminder}
              onSnoozeBackupReminder={handleSnoozeBackupReminder}
              onNavigate={(r, preset) =>
                handleContextualNavigate('gerenciamento', 'Voltar para Gerenciamento', r, preset)
              }
              onOpenWeeklyReview={() => {
                captureFocusOrigin();
                setWeeklyReviewOpen(true);
              }}
              captureInputRef={captureInputRef}
              onQuickCaptureDraftChange={setQuickCaptureDirty}
              onNotify={(msg) => notify(msg)}
            />
          )}

          <Suspense fallback={<ViewFallback />}>
            {route === 'oportunidades' && (
              <OpportunitiesView
                opportunities={data.opportunities}
                applications={data.applications}
                competencies={data.competencies}
                profile={data.profile}
                filters={oppFilters}
                onChangeFilters={setOppFilters}
                sortBy={oppSort}
                onChangeSort={setOppSort}
                selectedId={inspectedId}
                searchInputRef={searchInputRef}
                theme={data.profile.theme}
                onToggleTheme={handleToggleTheme}
                onOpenCreate={(group) => handleOpenCreateOpportunity(group)}
                onOpenEdit={(opp) => {
                  captureFocusOrigin();
                  setEditingOpp(opp);
                  setFormPrefill(null);
                  setFormPrefillNotice('');
                  setFormDefaultGroup(opp.group);
                  setFormModalOpen(true);
                }}
                onDuplicate={handleDuplicateOpportunity}
                onToggleFavorite={handleToggleFavorite}
                onToggleArchive={handleToggleArchive}
                onBulkFavorite={handleBulkUpdateFavorite}
                onBulkArchive={handleBulkUpdateArchive}
                onBulkAddTag={handleBulkAddTag}
                onVerifyToday={handleVerifyOpportunityToday}
                onApplyBenefitPreset={handleApplyBenefitPreset}
                onInspect={(opp) => {
                  if (typeof window !== 'undefined') {
                    scrollPositionsRef.current[route] = window.scrollY;
                  }
                  captureFocusOrigin();
                  setInspectedId(opp.id);
                }}
                onDelete={(opp) => {
                  captureFocusOrigin();
                  setDeleteConfirmOpp(opp);
                }}
                onNotify={(msg) => notify(msg)}
              />
            )}

            {route === 'candidaturas' && (
              <ApplicationsView
                applications={data.applications}
                opportunities={data.opportunities}
                profile={data.profile}
                theme={data.profile.theme}
                onToggleTheme={handleToggleTheme}
                onMoveStage={handleMoveStage}
                onToggleTask={handleToggleTask}
                onAddTask={handleAddTask}
                onDeleteTask={handleDeleteTask}
                onUpdateApplication={handleUpdateApplication}
                onDeleteApplication={handleDeleteApplication}
                onCreateFromOpportunity={handlePromoteToApplication}
                onInspectOpportunity={(opp) => {
                  captureFocusOrigin();
                  setInspectedId(opp.id);
                }}
                onNavigate={(r) =>
                  handleContextualNavigate('candidaturas', 'Voltar para Candidaturas', r)
                }
                onNotify={(msg) => notify(msg)}
              />
            )}

            {route === 'calendario' && (
              <CalendarView
                opportunities={data.opportunities}
                applications={data.applications}
                competencies={data.competencies}
                theme={data.profile.theme}
                onToggleTheme={handleToggleTheme}
                onInspectOpportunity={(opp) => {
                  captureFocusOrigin();
                  setInspectedId(opp.id);
                }}
                onOpenCompetencies={() =>
                  handleContextualNavigate('calendario', 'Voltar para Calendário', 'competencias')
                }
                onQuickSetDeadline={handleQuickSetDeadline}
                onNotify={(msg) => notify(msg)}
              />
            )}

            {route === 'competencias' && (
              <CompetenciesView
                competencies={data.competencies}
                opportunities={data.opportunities}
                theme={data.profile.theme}
                onToggleTheme={handleToggleTheme}
                onSaveCompetency={handleSaveCompetency}
                onUpdateCompetencyProgress={handleQuickUpdateCompetencyProgress}
                onInspectOpportunity={(opp) => {
                  captureFocusOrigin();
                  setInspectedId(opp.id);
                }}
                onDeleteCompetency={handleDeleteCompetency}
              />
            )}

            {route === 'configuracoes' && (
              <SettingsView
                data={data}
                theme={data.profile.theme}
                pwaStatus={pwaStatus}
                hasActiveDraft={hasActiveDraft}
                onApplyPwaUpdate={handleApplyPwaUpdate}
                onVerifyCacheNow={() => verifyCacheCheck(true)}
                onSetTheme={handleSetTheme}
                onToggleTheme={handleToggleTheme}
                onSaveProfile={handleSaveProfile}
                onApplyMergedBackup={handleApplyMergedBackup}
                onBackupExported={handleRecordBackup}
                onClearAllData={handleClearAllData}
                onRestoreSeed={handleRestoreSeed}
                onNotify={(msg) => notify(msg)}
              />
            )}
          </Suspense>

          {/* Shared Inspection Drawer */}
          {inspectedOpp && (
            <Suspense fallback={null}>
              <OpportunityDrawer
                opportunity={inspectedOpp}
                profile={data.profile}
                linkedApp={data.applications.find((a) => a.opportunityId === inspectedOpp.id) || null}
                linkedAppExists={data.applications.some((a) => a.opportunityId === inspectedOpp.id)}
                onClose={() => {
                  const savedY = scrollPositionsRef.current[route];
                  setInspectedId(null);
                  restoreFocusOrigin();
                  if (typeof savedY === 'number' && typeof window !== 'undefined') {
                    window.requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'auto' }));
                  }
                }}
                onUpdateOpportunity={handleUpdateOpportunity}
                onCriterionRemoved={handleCriterionRemovedWithUndo}
                onEditOpportunity={(opp) => {
                  captureFocusOrigin();
                  setEditingOpp(opp);
                  setFormPrefill(null);
                  setFormPrefillNotice('');
                  setFormDefaultGroup(opp.group);
                  setFormModalOpen(true);
                }}
                onDuplicateOpportunity={handleDuplicateOpportunity}
                onToggleFavorite={handleToggleFavorite}
                onToggleArchive={handleToggleArchive}
                onVerifyToday={handleVerifyOpportunityToday}
                onPromoteToApplication={handlePromoteToApplication}
                onToggleTask={handleToggleTask}
                onOpenApplications={() => {
                  setInspectedId(null);
                  handleContextualNavigate(route, 'Voltar', 'candidaturas');
                }}
                onDeleteOpportunity={(opp) => {
                  captureFocusOrigin();
                  setDeleteConfirmOpp(opp);
                }}
                onNotify={(msg) => notify(msg)}
              />
            </Suspense>
          )}

          {/* Opportunity Create/Edit Modal */}
          {formModalOpen && (
            <Suspense fallback={null}>
              <OpportunityFormModal
                open={formModalOpen}
                editing={editingOpp}
                prefill={formPrefill}
                prefillNotice={formPrefillNotice}
                defaultGroup={formDefaultGroup}
                existingOpportunities={data.opportunities}
                onClose={() => {
                  setFormModalOpen(false);
                  setEditingOpp(null);
                  setFormPrefill(null);
                  setFormPrefillNotice('');
                  setFormDirty(false);
                  restoreFocusOrigin();
                }}
                onSave={handleSaveOpportunity}
                onDirtyChange={setFormDirty}
              />
            </Suspense>
          )}

          {/* Delete Opportunity Confirmation */}
          {deleteConfirmOpp && (
            <div
              className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="del-opp-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setDeleteConfirmOpp(null);
                  restoreFocusOrigin();
                }
              }}
            >
              <div
                ref={deleteDialogRef}
                tabIndex={-1}
                className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
              >
                <h2 id="del-opp-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
                  Excluir oportunidade?
                </h2>
                <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong>{deleteConfirmOpp.title}</strong> será removida juntamente com eventuais candidaturas vinculadas. Você poderá desfazer logo após pela notificação.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    ref={deleteCancelBtnRef}
                    type="button"
                    onClick={() => {
                      setDeleteConfirmOpp(null);
                      restoreFocusOrigin();
                    }}
                    className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteOpp}
                    className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold hover:opacity-90"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Cross-Tab Persistence Conflict Resolution Dialog */}
          {conflictState && (
            <div
              className="fixed inset-0 z-[60] bg-black/60 dark:bg-black/85 flex items-center justify-center p-4"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="conflict-dialog-title"
              aria-describedby="conflict-dialog-desc"
            >
              <div
                ref={conflictDialogRef}
                tabIndex={-1}
                className="w-full max-w-lg rounded-md border border-light-warning/40 dark:border-dark-warning/45 bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-light-warning dark:text-dark-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-1">
                    <h2 id="conflict-dialog-title" className="font-headline font-bold text-[18px]">
                      Conflito de edição detectado
                    </h2>
                    <p id="conflict-dialog-desc" className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      O registro <strong>{conflictState.title}</strong> foi {conflictState.remoteUpdatedAt ? 'alterado' : 'removido'} em outra aba antes desta gravação. Nenhuma alteração foi perdida automaticamente.
                    </p>
                  </div>
                </div>
                <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input p-3 text-xs flex flex-col gap-1 font-mono">
                  <span>
                    Sua edição: {new Date(conflictState.localUpdatedAt).toLocaleString('pt-BR')}
                  </span>
                  <span>
                    Versão salva:{' '}
                    {conflictState.remoteUpdatedAt
                      ? new Date(conflictState.remoteUpdatedAt).toLocaleString('pt-BR')
                      : 'Removida em outra aba'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-end gap-2">
                  <button
                    ref={conflictReloadBtnRef}
                    type="button"
                    onClick={handleResolveConflictReload}
                    className="min-h-[40px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
                  >
                    Recarregar mais recente
                  </button>
                  <button
                    type="button"
                    onClick={handleResolveConflictSaveCopy}
                    className="min-h-[40px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
                  >
                    Salvar como cópia
                  </button>
                  <button
                    type="button"
                    onClick={handleResolveConflictOverwrite}
                    className="min-h-[40px] px-3.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
                  >
                    Substituir pela minha versão
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Global Command Palette Modal (Ctrl+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            open={commandPaletteOpen}
            opportunities={data?.opportunities ?? []}
            applications={data?.applications ?? []}
            competencies={data?.competencies ?? []}
            onClose={() => {
              setCommandPaletteOpen(false);
              restoreFocusOrigin();
            }}
            onSelect={(item: GlobalSearchItem) => {
              setCommandPaletteOpen(false);
              if (item.kind === 'action') {
                if (item.actionId === 'create-opportunity') {
                  handleOpenCreateOpportunity();
                } else if (item.actionId === 'weekly-review') {
                  setWeeklyReviewOpen(true);
                } else if (item.actionId === 'open-backup') {
                  handleSidebarNavigate('configuracoes');
                } else if (item.actionId === 'toggle-theme') {
                  handleToggleTheme();
                  restoreFocusOrigin();
                } else if (item.actionId === 'open-shortcuts') {
                  setShortcutsOpen(true);
                }
                return;
              }
              if (item.kind === 'route' && item.route) {
                handleSidebarNavigate(item.route);
                return;
              }
              if (item.kind === 'opportunity' && item.opportunityId) {
                setInspectedId(item.opportunityId);
                return;
              }
              if (item.kind === 'application' || item.kind === 'task') {
                handleSidebarNavigate('candidaturas');
                return;
              }
              if (item.kind === 'competency') {
                handleSidebarNavigate('competencias');
              }
            }}
          />
        </Suspense>
      )}

      {/* Guided Weekly Review Modal */}
      {weeklyReviewOpen && data && (
        <Suspense fallback={null}>
          <WeeklyReviewModal
            open={weeklyReviewOpen}
            opportunities={data.opportunities}
            applications={data.applications}
            competencies={data.competencies}
            onClose={() => {
              setWeeklyReviewOpen(false);
              restoreFocusOrigin();
            }}
            onInspectOpportunity={(opp) => {
              setWeeklyReviewOpen(false);
              setInspectedId(opp.id);
            }}
            onVerifyToday={(opp) => {
              handleVerifyOpportunityToday(opp);
            }}
            onToggleTask={handleToggleTask}
            onNavigate={(dest) => {
              setWeeklyReviewOpen(false);
              handleSidebarNavigate(dest);
            }}
          />
        </Suspense>
      )}

      {/* Shortcuts & Help Modal */}
      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal
            open={shortcutsOpen}
            onClose={() => {
              setShortcutsOpen(false);
              restoreFocusOrigin();
            }}
          />
        </Suspense>
      )}

      {/* Toast Notification with Reversible Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-[calc(72px+env(safe-area-inset-bottom))] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 lg:max-w-md z-50 rounded-md border border-light-outline-variant dark:border-dark-outline bg-light-inverse-surface dark:bg-dark-modal text-light-inverse-on-surface dark:text-dark-on-surface px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center justify-between gap-2.5"
        >
          <span className="flex-1 min-w-0">{toast.message}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.undo;
                  setToast(null);
                  fn?.();
                }}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-current/30 font-bold hover:opacity-85 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Desfazer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Fechar notificação"
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
