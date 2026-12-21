import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import type {
  ApplicationItem,
  ApplicationStage,
  Competency,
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
  clearAllData,
  loadPlanbookData,
  removeApplication,
  removeCompetency,
  removeOpportunity,
  resetToSeedData,
  saveAllPlanbookData,
  saveProfile,
  upsertApplication,
  upsertCompetency,
  upsertOpportunity,
} from './lib/db';
import {
  evaluateEligibility,
  extractDomainLabel,
  getTodayIso,
  isDuplicateUrl,
  resolveEffectiveTheme,
  validateUrlInput,
} from './lib/domain';
import {
  type OfflinePwaStatus,
  SW_PATH,
  verifyControllerOfflineCache,
} from './lib/pwa';
import { DEFAULT_PROFILE } from './lib/seedData';
import { AppShell } from './components/AppShell';
import { OpportunityDrawer } from './components/OpportunityDrawer';
import { OpportunityFormModal } from './components/OpportunityFormModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { DashboardView } from './views/DashboardView';
import { OpportunitiesView } from './views/OpportunitiesView';
import { ApplicationsView } from './views/ApplicationsView';
import { CalendarView } from './views/CalendarView';
import { CompetenciesView } from './views/CompetenciesView';
import { SettingsView } from './views/SettingsView';

interface ToastState {
  message: string;
  undo?: () => void;
}

const DEFAULT_FILTERS: OpportunityFilters = {
  group: 'all',
  eligibility: 'all',
  deadline: 'all',
  query: '',
};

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
  const [formDefaultGroup, setFormDefaultGroup] = useState<OpportunityGroup>('academico');
  const [deleteConfirmOpp, setDeleteConfirmOpp] = useState<Opportunity | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickCaptureDirty, setQuickCaptureDirty] = useState(false);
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

  const captureFocusOrigin = useCallback(() => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusRef.current = document.activeElement;
    }
  }, []);

  const restoreFocusOrigin = useCallback(() => {
    const target = lastFocusRef.current;
    lastFocusRef.current = null;
    if (target && target.isConnected) {
      window.setTimeout(() => target.focus(), 20);
    }
  }, []);

  const notify = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      undo ? 5500 : 3800,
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
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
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

  // Contextual keyboard shortcuts (ignored inside form inputs / editable targets)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (formModalOpen || deleteConfirmOpp || inspectedId || shortcutsOpen) {
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setRoute('gerenciamento');
        setBackFrom(null);
        window.setTimeout(() => captureInputRef.current?.focus(), 40);
      } else if (e.key === '/') {
        e.preventDefault();
        setRoute('oportunidades');
        setBackFrom(null);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    formModalOpen,
    deleteConfirmOpp,
    inspectedId,
    shortcutsOpen,
    captureFocusOrigin,
    restoreFocusOrigin,
  ]);

  useEffect(() => {
    if (!deleteConfirmOpp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeleteConfirmOpp(null);
        restoreFocusOrigin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmOpp, restoreFocusOrigin]);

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

  const handleSidebarNavigate = (nextRoute: ViewRoute, nextGroup?: 'all' | OpportunityGroup) => {
    setRoute(nextRoute);
    setBackFrom(null);
    if (nextGroup) {
      setOppFilters((prev) => ({ ...prev, group: nextGroup }));
    } else if (nextRoute === 'oportunidades') {
      setOppFilters((prev) => ({ ...prev, group: 'all' }));
    }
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

    const today = getTodayIso();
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
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setData({ ...data, opportunities: [newOpp, ...data.opportunities] });
    upsertOpportunity(newOpp).catch((err) =>
      notifyStorageError(err, 'Erro ao gravar no IndexedDB.'),
    );
    notify('Link registrado na Caixa de entrada com critério inicial Desconhecido.');
    return { ok: true, message: 'Registrado.' };
  };

  const handleSaveOpportunity = (saved: Opportunity, isNew: boolean) => {
    if (!data) return;
    const nextOpps = isNew
      ? [saved, ...data.opportunities]
      : data.opportunities.map((o) => (o.id === saved.id ? saved : o));
    setData({ ...data, opportunities: nextOpps });
    upsertOpportunity(saved).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar oportunidade no IndexedDB.'),
    );
    setFormModalOpen(false);
    setEditingOpp(null);
    restoreFocusOrigin();
    notify(isNew ? 'Oportunidade salva com critério inicial Desconhecido.' : 'Oportunidade atualizada.');
  };

  const handleUpdateOpportunity = (updated: Opportunity) => {
    if (!data) return;
    setData({
      ...data,
      opportunities: data.opportunities.map((o) => (o.id === updated.id ? updated : o)),
    });
    upsertOpportunity(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao atualizar oportunidade no IndexedDB.'),
    );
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

    setData({
      ...data,
      opportunities: nextOpps,
      applications: nextApps,
      competencies: nextComps,
    });
    Promise.all([
      removeOpportunity(id),
      ...linkedApps.map((a) => removeApplication(a.id)),
      ...nextComps.map((c) => upsertCompetency(c)),
    ]).catch((err) =>
      notifyStorageError(err, 'Falha ao persistir remoção no IndexedDB.'),
    );

    if (inspectedId === id) setInspectedId(null);
    setDeleteConfirmOpp(null);
    restoreFocusOrigin();

    notify('Oportunidade removida.', () => {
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
      Promise.all([
        upsertOpportunity(removedOpp),
        ...linkedApps.map((a) => upsertApplication(a)),
        ...affectedComps.map((c) => upsertCompetency(c)),
      ]).catch((err) =>
        notifyStorageError(err, 'Falha ao restaurar oportunidade no IndexedDB.'),
      );
      notify('Exclusão desfeita.');
    });
  };

  const handlePromoteToApplication = (opp: Opportunity) => {
    if (!data) return;
    if (data.applications.some((a) => a.opportunityId === opp.id)) {
      notify('Já existe uma candidatura vinculada a esta oportunidade.');
      return;
    }
    const newApp: ApplicationItem = {
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      opportunityId: opp.id,
      title: opp.title,
      sourceLabel: opp.sourceLabel,
      deadline: opp.deadline,
      stage: 'triagem',
      nextStep: 'Conferir requisitos obrigatórios na fonte antes de preparar envio.',
      tasks: [
        {
          id: `t-${Date.now()}-1`,
          label: 'Conferir edital e critérios obrigatórios',
          done: false,
          category: 'Triagem',
        },
      ],
      notes: '',
      updatedAt: new Date().toISOString(),
    };
    setData({ ...data, applications: [newApp, ...data.applications] });
    upsertApplication(newApp).catch((err) =>
      notifyStorageError(err, 'Falha ao criar candidatura no IndexedDB.'),
    );
    notify('Oportunidade promovida para Candidaturas (Triagem).');
  };

  const handleMoveStage = (appId: string, stage: ApplicationStage) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app || app.stage === stage) return;
    const previousStage = app.stage;
    const opp = data.opportunities.find((o) => o.id === app.opportunityId);
    const elig = opp ? evaluateEligibility(opp.criteria) : null;

    const updated: ApplicationItem = { ...app, stage, updatedAt: new Date().toISOString() };
    setData({
      ...data,
      applications: data.applications.map((a) => (a.id === appId ? updated : a)),
    });
    upsertApplication(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao atualizar etapa no IndexedDB.'),
    );

    const undoStage = () => {
      const reverted: ApplicationItem = {
        ...updated,
        stage: previousStage,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) =>
        prev
          ? {
              ...prev,
              applications: prev.applications.map((a) => (a.id === appId ? reverted : a)),
            }
          : prev,
      );
      upsertApplication(reverted).catch((err) =>
        notifyStorageError(err, 'Falha ao desfazer etapa no IndexedDB.'),
      );
      notify('Mudança de etapa desfeita.');
    };

    if (stage === 'submetida' && elig?.status === 'desconhecido') {
      notify('Atenção: há critério obrigatório Desconhecido pendente.', undoStage);
    } else {
      const label = {
        triagem: 'Triagem',
        preparacao: 'Em preparação',
        submetida: 'Submetida',
        resultado: 'Resultado',
      }[stage];
      notify(`Status atualizado para "${label}".`, undoStage);
    }
  };

  const handleToggleTask = (appId: string, taskId: string) => {
    if (!data) return;
    const app = data.applications.find((a) => a.id === appId);
    if (!app) return;
    const nextTasks = app.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
    const toggled = nextTasks.find((t) => t.id === taskId);
    const updated: ApplicationItem = { ...app, tasks: nextTasks, updatedAt: new Date().toISOString() };
    setData({
      ...data,
      applications: data.applications.map((a) => (a.id === appId ? updated : a)),
    });
    upsertApplication(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar tarefa no IndexedDB.'),
    );

    notify(toggled?.done ? 'Tarefa marcada como concluída.' : 'Tarefa reaberta.', () => {
      setData((prev) => {
        if (!prev) return prev;
        const targetApp = prev.applications.find((a) => a.id === appId);
        if (!targetApp) return prev;
        const revertedApp: ApplicationItem = {
          ...targetApp,
          tasks: targetApp.tasks.map((t) =>
            t.id === taskId ? { ...t, done: !(toggled?.done ?? false) } : t,
          ),
          updatedAt: new Date().toISOString(),
        };
        upsertApplication(revertedApp).catch((err) =>
          notifyStorageError(err, 'Falha ao desfazer tarefa no IndexedDB.'),
        );
        return {
          ...prev,
          applications: prev.applications.map((a) => (a.id === appId ? revertedApp : a)),
        };
      });
      notify('Alteração na tarefa desfeita.');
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
    setData({
      ...data,
      applications: data.applications.map((a) => (a.id === appId ? updated : a)),
    });
    upsertApplication(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar nova tarefa no IndexedDB.'),
    );
    notify('Tarefa adicionada ao checklist.');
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
    setData({
      ...data,
      applications: data.applications.map((a) => (a.id === appId ? updated : a)),
    });
    upsertApplication(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao remover tarefa no IndexedDB.'),
    );

    if (removedTask) {
      notify('Tarefa removida.', () => {
        setData((prev) => {
          if (!prev) return prev;
          const targetApp = prev.applications.find((a) => a.id === appId);
          if (!targetApp || targetApp.tasks.some((t) => t.id === removedTask.id)) return prev;
          const nextTasks = [...targetApp.tasks];
          nextTasks.splice(Math.min(removedIndex, nextTasks.length), 0, removedTask);
          const restoredApp = { ...targetApp, tasks: nextTasks, updatedAt: new Date().toISOString() };
          upsertApplication(restoredApp).catch((err) =>
            notifyStorageError(err, 'Falha ao restaurar tarefa no IndexedDB.'),
          );
          return {
            ...prev,
            applications: prev.applications.map((a) => (a.id === appId ? restoredApp : a)),
          };
        });
        notify('Tarefa restaurada.');
      });
    }
  };

  const handleUpdateApplication = (updated: ApplicationItem) => {
    if (!data) return;
    setData({
      ...data,
      applications: data.applications.map((a) => (a.id === updated.id ? updated : a)),
    });
    upsertApplication(updated).catch((err) =>
      notifyStorageError(err, 'Falha ao atualizar candidatura no IndexedDB.'),
    );
    notify('Prazo e próximo passo atualizados.');
  };

  const handleDeleteApplication = (appId: string) => {
    if (!data) return;
    const removedApp = data.applications.find((a) => a.id === appId);
    setData({
      ...data,
      applications: data.applications.filter((a) => a.id !== appId),
    });
    removeApplication(appId).catch((err) =>
      notifyStorageError(err, 'Falha ao remover candidatura no IndexedDB.'),
    );
    notify('Candidatura removida do quadro.', () => {
      if (!removedApp) return;
      setData((prev) => {
        if (!prev || prev.applications.some((a) => a.id === removedApp.id)) return prev;
        return { ...prev, applications: [removedApp, ...prev.applications] };
      });
      upsertApplication(removedApp).catch((err) =>
        notifyStorageError(err, 'Falha ao restaurar candidatura no IndexedDB.'),
      );
      notify('Candidatura restaurada.');
    });
  };

  const handleSaveCompetency = (comp: Competency, isNew: boolean) => {
    if (!data) return;
    const next = isNew
      ? [comp, ...data.competencies]
      : data.competencies.map((c) => (c.id === comp.id ? comp : c));
    setData({ ...data, competencies: next });
    upsertCompetency(comp).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar competência no IndexedDB.'),
    );
    notify(isNew ? 'Evidência registrada na matriz de competências.' : 'Competência atualizada.');
  };

  const handleDeleteCompetency = (id: string) => {
    if (!data) return;
    const removedComp = data.competencies.find((c) => c.id === id);
    setData({ ...data, competencies: data.competencies.filter((c) => c.id !== id) });
    removeCompetency(id).catch((err) =>
      notifyStorageError(err, 'Falha ao remover competência no IndexedDB.'),
    );
    notify('Competência removida.', () => {
      if (!removedComp) return;
      setData((prev) => {
        if (!prev || prev.competencies.some((c) => c.id === removedComp.id)) return prev;
        return { ...prev, competencies: [removedComp, ...prev.competencies] };
      });
      upsertCompetency(removedComp).catch((err) =>
        notifyStorageError(err, 'Falha ao restaurar competência no IndexedDB.'),
      );
      notify('Competência restaurada.');
    });
  };

  const handleSaveProfile = (profile: EligibilityProfile) => {
    if (!data) return;
    setData({ ...data, profile });
    saveProfile(profile).catch((err) =>
      notifyStorageError(err, 'Falha ao salvar perfil no IndexedDB.'),
    );
    notify('Perfil e pesos salvos localmente.');
  };

  const handleApplyMergedBackup = async (merged: PlanbookData): Promise<boolean> => {
    try {
      await saveAllPlanbookData(merged);
      setData(merged);
      applyThemeClass(merged.profile.theme || 'system');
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
      const empty = await clearAllData();
      setData(empty);
      applyThemeClass(empty.profile.theme);
      setInspectedId(null);
      notify('Dados locais removidos do IndexedDB.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao limpar dados locais.');
    }
  };

  const handleRestoreSeed = async () => {
    try {
      const seed = await resetToSeedData();
      setData(seed);
      applyThemeClass(seed.profile.theme);
      notify('Dados fictícios de demonstração restaurados.');
    } catch (err) {
      notifyStorageError(err, 'Falha ao restaurar exemplos.');
    }
  };

  const profile = data?.profile || DEFAULT_PROFILE;
  const counts = {
    academico: data ? data.opportunities.filter((o) => o.group === 'academico').length : 0,
    carreira: data ? data.opportunities.filter((o) => o.group === 'carreira').length : 0,
    beneficios: data ? data.opportunities.filter((o) => o.group === 'beneficios').length : 0,
  };
  const inspectedOpp = data?.opportunities.find((o) => o.id === inspectedId) || null;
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
        setRoute('gerenciamento');
        setBackFrom(null);
        window.setTimeout(() => captureInputRef.current?.focus(), 60);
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
          <div className="h-[72px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
            <div className="h-[112px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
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
              onRestoreSeed={handleRestoreSeed}
              onNavigate={(r, preset) =>
                handleContextualNavigate('gerenciamento', 'Voltar para Gerenciamento', r, preset)
              }
              captureInputRef={captureInputRef}
              onQuickCaptureDraftChange={setQuickCaptureDirty}
            />
          )}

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
              onOpenCreate={(group) => {
                captureFocusOrigin();
                setEditingOpp(null);
                setFormDefaultGroup(group || 'academico');
                setFormModalOpen(true);
              }}
              onOpenEdit={(opp) => {
                captureFocusOrigin();
                setEditingOpp(opp);
                setFormDefaultGroup(opp.group);
                setFormModalOpen(true);
              }}
              onInspect={(opp) => {
                captureFocusOrigin();
                setInspectedId(opp.id);
              }}
              onDelete={(opp) => {
                captureFocusOrigin();
                setDeleteConfirmOpp(opp);
              }}
            />
          )}

          {route === 'candidaturas' && (
            <ApplicationsView
              applications={data.applications}
              opportunities={data.opportunities}
              theme={data.profile.theme}
              onToggleTheme={handleToggleTheme}
              onMoveStage={handleMoveStage}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onDeleteTask={handleDeleteTask}
              onUpdateApplication={handleUpdateApplication}
              onDeleteApplication={handleDeleteApplication}
              onCreateFromOpportunity={handlePromoteToApplication}
              onNavigate={(r) =>
                handleContextualNavigate('candidaturas', 'Voltar para Candidaturas', r)
              }
            />
          )}

          {route === 'calendario' && (
            <CalendarView
              opportunities={data.opportunities}
              applications={data.applications}
              theme={data.profile.theme}
              onToggleTheme={handleToggleTheme}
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
              onSetTheme={handleSetTheme}
              onToggleTheme={handleToggleTheme}
              onSaveProfile={handleSaveProfile}
              onApplyMergedBackup={handleApplyMergedBackup}
              onClearAllData={handleClearAllData}
              onRestoreSeed={handleRestoreSeed}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {/* Shared Inspection Drawer */}
          <OpportunityDrawer
            opportunity={inspectedOpp}
            profile={data.profile}
            linkedAppExists={Boolean(
              inspectedOpp && data.applications.some((a) => a.opportunityId === inspectedOpp.id),
            )}
            onClose={() => {
              setInspectedId(null);
              restoreFocusOrigin();
            }}
            onUpdateOpportunity={handleUpdateOpportunity}
            onEditOpportunity={(opp) => {
              captureFocusOrigin();
              setEditingOpp(opp);
              setFormDefaultGroup(opp.group);
              setFormModalOpen(true);
            }}
            onPromoteToApplication={handlePromoteToApplication}
            onDeleteOpportunity={(opp) => {
              captureFocusOrigin();
              setDeleteConfirmOpp(opp);
            }}
          />

          {/* Opportunity Create/Edit Modal */}
          <OpportunityFormModal
            open={formModalOpen}
            editing={editingOpp}
            defaultGroup={formDefaultGroup}
            existingOpportunities={data.opportunities}
            onClose={() => {
              setFormModalOpen(false);
              setEditingOpp(null);
              restoreFocusOrigin();
            }}
            onSave={handleSaveOpportunity}
          />

          {/* Delete Opportunity Confirmation */}
          {deleteConfirmOpp && (
            <div
              className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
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
              <div className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4">
                <h2 id="del-opp-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
                  Excluir oportunidade?
                </h2>
                <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong>{deleteConfirmOpp.title}</strong> será removida juntamente com eventuais candidaturas vinculadas. Você poderá desfazer logo após pela notificação.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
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
        </>
      )}

      {/* Shortcuts & Help Modal */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => {
          setShortcutsOpen(false);
          restoreFocusOrigin();
        }}
      />

      {/* Toast Notification with Reversible Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-[76px] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 lg:max-w-md z-50 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface px-4 py-2.5 text-xs font-semibold shadow-sm flex items-center justify-between gap-3"
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.undo;
                setToast(null);
                fn?.();
              }}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-current/25 font-bold hover:opacity-85 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Desfazer</span>
            </button>
          )}
        </div>
      )}
    </AppShell>
  );
}
