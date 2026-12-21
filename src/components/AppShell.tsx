import { useRef, useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  GraduationCap,
  Briefcase,
  BadgeCheck,
  Brain,
  KanbanSquare,
  CalendarDays,
  Settings,
  Link2,
  Menu,
  X,
  WifiOff,
  ListChecks,
  ArrowLeft,
  Keyboard,
  CheckCircle2,
  RefreshCw,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Star,
} from 'lucide-react';
import type { EligibilityProfile, OpportunityGroup, ThemePreference, ViewRoute } from '../types';
import type { OfflinePwaStatus } from '../lib/pwa';
import { BrandMark } from './BrandMark';
import { DeveloperSignature } from './DeveloperSignature';
import { ThemeToggleButton } from './ThemeToggleButton';
import { useFocusTrap } from '../lib/useFocusTrap';

interface AppShellProps {
  route: ViewRoute;
  activeGroup: 'all' | OpportunityGroup;
  activeFavorites?: boolean;
  onNavigate: (
    route: ViewRoute,
    group?: 'all' | OpportunityGroup,
    options?: { onlyFavorites?: boolean },
  ) => void;
  counts: {
    academico: number;
    carreira: number;
    beneficios: number;
    favorites?: number;
  };
  profile: EligibilityProfile;
  theme: ThemePreference;
  onToggleTheme: () => void;
  isOnline: boolean;
  pwaStatus: OfflinePwaStatus;
  hasActiveDraft?: boolean;
  onApplyPwaUpdate?: () => void;
  onQuickCapture?: () => void;
  onOpenCreateOpportunity?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  backLabel?: string;
  onBack?: () => void;
  children: ReactNode;
}

export function AppShell({
  route,
  activeGroup,
  activeFavorites = false,
  onNavigate,
  counts,
  profile,
  theme,
  onToggleTheme,
  isOnline,
  pwaStatus,
  hasActiveDraft = false,
  onApplyPwaUpdate,
  onQuickCapture,
  onOpenCreateOpportunity,
  onOpenCommandPalette,
  onOpenShortcuts,
  backLabel,
  onBack,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('op_sidebar_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('op_sidebar_collapsed_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const mobileCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(mobileMenuOpen, mobileDrawerRef, {
    onEscape: () => setMobileMenuOpen(false),
    initialFocusRef: mobileCloseBtnRef,
    restoreFocus: true,
    returnFocusRef: mobileMenuBtnRef,
  });

  const profileSummaryParts: string[] = [];
  if (profile.requireRemote) profileSummaryParts.push('100% remoto');
  if (profile.preferFree) profileSummaryParts.push('Gratuito');
  if (profile.preferPaid) profileSummaryParts.push('Remuneração desejável');
  const profileSummary = profileSummaryParts.length > 0 ? profileSummaryParts.join(' · ') : 'Critérios flexíveis';

  interface NavItemEntry {
    key: string;
    label: string;
    route: ViewRoute;
    group?: 'all' | OpportunityGroup;
    onlyFavorites?: boolean;
    icon: typeof LayoutDashboard;
    badge?: number;
    active: boolean;
  }

  const navSections: Array<{ title: string; items: NavItemEntry[] }> = [
    {
      title: 'Principal',
      items: [
        {
          key: 'gerenciamento',
          label: 'Visão geral',
          route: 'gerenciamento',
          icon: LayoutDashboard,
          active: route === 'gerenciamento',
        },
        {
          key: 'favoritos',
          label: 'Favoritos',
          route: 'oportunidades',
          group: 'all',
          onlyFavorites: true,
          icon: Star,
          badge: counts.favorites ?? 0,
          active: route === 'oportunidades' && activeFavorites,
        },
      ],
    },
    {
      title: 'Oportunidades',
      items: [
        {
          key: 'oportunidades-todas',
          label: 'Todas',
          route: 'oportunidades',
          group: 'all',
          icon: ListChecks,
          badge: counts.academico + counts.carreira + counts.beneficios,
          active: route === 'oportunidades' && activeGroup === 'all' && !activeFavorites,
        },
        {
          key: 'academico',
          label: 'Acadêmico',
          route: 'oportunidades',
          group: 'academico',
          icon: GraduationCap,
          badge: counts.academico,
          active: route === 'oportunidades' && activeGroup === 'academico' && !activeFavorites,
        },
        {
          key: 'carreira',
          label: 'Carreira e renda',
          route: 'oportunidades',
          group: 'carreira',
          icon: Briefcase,
          badge: counts.carreira,
          active: route === 'oportunidades' && activeGroup === 'carreira' && !activeFavorites,
        },
        {
          key: 'beneficios',
          label: 'Benefícios',
          route: 'oportunidades',
          group: 'beneficios',
          icon: BadgeCheck,
          badge: counts.beneficios,
          active: route === 'oportunidades' && activeGroup === 'beneficios' && !activeFavorites,
        },
      ],
    },
    {
      title: 'Acompanhamento',
      items: [
        {
          key: 'candidaturas',
          label: 'Candidaturas',
          route: 'candidaturas',
          icon: KanbanSquare,
          active: route === 'candidaturas',
        },
        {
          key: 'competencias',
          label: 'Competências',
          route: 'competencias',
          icon: Brain,
          active: route === 'competencias',
        },
        {
          key: 'calendario',
          label: 'Calendário',
          route: 'calendario',
          icon: CalendarDays,
          active: route === 'calendario',
        },
      ],
    },
    {
      title: 'Sistema',
      items: [
        {
          key: 'configuracoes',
          label: 'Configurações',
          route: 'configuracoes',
          icon: Settings,
          active: route === 'configuracoes',
        },
      ],
    },
  ];

  const handleSelectNav = (
    targetRoute: ViewRoute,
    targetGroup?: 'all' | OpportunityGroup,
    onlyFavorites?: boolean,
  ) => {
    onNavigate(targetRoute, targetGroup, onlyFavorites ? { onlyFavorites: true } : undefined);
    setMobileMenuOpen(false);
  };

  return (
    <div
      className={`min-h-screen grid grid-cols-1 ${
        sidebarCollapsed ? 'lg:grid-cols-[76px_1fr]' : 'lg:grid-cols-[256px_1fr]'
      } bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface transition-[grid-template-columns] duration-150`}
    >
      <button
        type="button"
        className="fixed left-3 top-3 z-[100] -translate-y-[200%] rounded-md bg-white px-4 py-3 font-semibold text-black shadow-lg focus:translate-y-0 focus:outline focus:outline-2 focus:outline-light-primary dark:focus:outline-white print:hidden"
        onClick={(event) => {
          const main = event.currentTarget.parentElement?.querySelector('main');
          if (!main) return;
          if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
          main.focus({ preventScroll: true });
          main.scrollIntoView({ block: 'nearest' });
        }}
      >
        Pular para o conteúdo principal
      </button>
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col justify-between sticky top-0 h-screen overflow-y-auto border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-sidebar ${
          sidebarCollapsed ? 'p-2.5' : 'p-4'
        }`}
      >
        <div className="flex flex-col gap-5">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => handleSelectNav('gerenciamento')}
                className="text-left px-2 pt-1 rounded hover:opacity-90 transition-opacity min-w-0"
              >
                <BrandMark />
              </button>
            )}
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover hover:text-light-on-surface dark:hover:text-dark-on-surface shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {onOpenCreateOpportunity && (
            <button
              type="button"
              onClick={onOpenCreateOpportunity}
              aria-label={sidebarCollapsed ? 'Nova oportunidade' : undefined}
              title={sidebarCollapsed ? 'Nova oportunidade' : undefined}
              className={`inline-flex items-center justify-center gap-2 w-full min-h-[42px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed transition-colors ${
                sidebarCollapsed ? 'px-0' : 'px-3'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed && <span>Nova oportunidade</span>}
            </button>
          )}

          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={sidebarCollapsed ? 'Busca global (Ctrl+K)' : undefined}
              title={sidebarCollapsed ? 'Busca global (Ctrl+K)' : undefined}
              className={`flex items-center ${
                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
              } w-full min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-outline hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!sidebarCollapsed && <span className="truncate">Buscar tudo...</span>}
              </span>
              {!sidebarCollapsed && (
                <kbd className="font-mono text-xs px-1.5 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card">
                  Ctrl+K
                </kbd>
              )}
            </button>
          )}

          <nav aria-label="Navegação principal" className="flex flex-col gap-3">
            {navSections.map((section) => (
              <div key={section.title} className="flex flex-col gap-1">
                {!sidebarCollapsed && (
                  <span className="px-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-text-muted">
                    {section.title}
                  </span>
                )}
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleSelectNav(item.route, item.group, item.onlyFavorites)}
                      aria-current={item.active ? 'page' : undefined}
                      aria-label={sidebarCollapsed ? item.label : undefined}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`relative flex items-center ${
                        sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                      } w-full min-h-[40px] py-1.5 rounded text-[14px] font-semibold transition-colors whitespace-nowrap ${
                        item.active
                          ? 'bg-light-primary-container dark:bg-dark-selected text-light-on-primary-container dark:text-dark-on-surface border border-light-primary/20 dark:border-dark-outline'
                          : 'border border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover hover:text-light-on-surface dark:hover:text-dark-on-surface active:bg-light-surface-container dark:active:bg-dark-selected'
                      }`}
                    >
                      {item.active && (
                        <span
                          aria-hidden="true"
                          className="hidden dark:block absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-dark-primary"
                        />
                      )}
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.badge !== undefined && (
                        <span
                          className={`inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-full font-mono text-xs tabular-nums shrink-0 ${
                            item.active
                              ? 'bg-light-surface-container-lowest/80 dark:bg-dark-card text-light-on-primary-container dark:text-dark-on-surface'
                              : 'bg-light-surface-container dark:bg-dark-input text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-2">
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label={sidebarCollapsed ? 'Atalhos e ajuda' : undefined}
              title={sidebarCollapsed ? 'Atalhos e ajuda (?)' : undefined}
              className={`flex items-center ${
                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
              } w-full min-h-[40px] rounded text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover hover:text-light-on-surface dark:hover:text-dark-on-surface`}
            >
              <span className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!sidebarCollapsed && <span>Atalhos e ajuda</span>}
              </span>
              {!sidebarCollapsed && (
                <span className="font-mono text-xs px-1.5 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant">
                  ?
                </span>
              )}
            </button>
          )}
          {!sidebarCollapsed && (
            <>
              <button
                type="button"
                onClick={() => handleSelectNav('configuracoes')}
                className="text-left rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-col gap-0.5 hover:border-light-primary dark:hover:border-dark-outline transition-colors"
              >
                <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Perfil de elegibilidade
                </span>
                <p className="text-xs leading-[17px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {profileSummary}
                </p>
              </button>

              <div
                role="status"
                aria-live="polite"
                className="px-2.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs leading-snug text-light-on-surface-variant dark:text-dark-text-muted flex items-center gap-2"
              >
                {pwaStatus.offlineReady ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-light-success dark:text-dark-success shrink-0" aria-hidden="true" />
                    <span>Offline pronto (cache verificado)</span>
                  </>
                ) : pwaStatus.mode === 'dev' ? (
                  <span>Modo dev (SW apenas no build)</span>
                ) : pwaStatus.mode === 'checking' ? (
                  <span>Verificando cache offline...</span>
                ) : (
                  <span>Cache offline não confirmado</span>
                )}
              </div>

              <DeveloperSignature compact />
            </>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <div className="flex flex-col min-w-0 pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="no-print lg:hidden sticky top-0 z-30 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectNav('gerenciamento')}
            className="min-w-0 text-left"
          >
            <BrandMark compact />
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Abrir busca global"
                className="hidden sm:inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
              >
                <Search className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} compact />
            {onOpenCreateOpportunity && (
              <button
                type="button"
                onClick={onOpenCreateOpportunity}
                aria-label="Nova oportunidade"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            {onQuickCapture && (
              <button
                type="button"
                onClick={onQuickCapture}
                aria-label="Capturar link"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container"
              >
                <Link2 className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <button
              ref={mobileMenuBtnRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu completo"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Real Offline Detection Banner */}
        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="no-print bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container px-4 lg:px-8 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start gap-2 text-xs font-semibold"
          >
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {pwaStatus.offlineReady
                ? 'Sem conexão — offline pronto (ativos do app em cache e dados locais no IndexedDB). Oportunidades, candidaturas, competências, prazos e exportações ICS/JSON funcionam localmente; fontes externas usam fallback do sistema e links externos exigem internet.'
                : 'Sem conexão — alterações seguem salvas no IndexedDB, mas o cache completo da interface offline não está confirmado nesta sessão. Links externos exigem conexão.'}
            </span>
          </div>
        )}

        {/* Confirmed Service Worker Update Prompt (never auto-reloads with drafts) */}
        {pwaStatus.updateAvailable && onApplyPwaUpdate && (
          <div
            role="status"
            aria-live="polite"
            className="no-print bg-light-info-container dark:bg-dark-info-container text-light-on-info-container dark:text-dark-on-info-container px-4 lg:px-8 py-2 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
          >
            <span className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {hasActiveDraft
                  ? 'Nova versão pronta para atualizar. Salve ou feche o rascunho/formulário aberto antes de confirmar.'
                  : 'Nova versão do Opportunity Planbook pronta. Confirme para atualizar sem apagar dados do IndexedDB.'}
              </span>
            </span>
            <button
              type="button"
              onClick={onApplyPwaUpdate}
              disabled={hasActiveDraft}
              className="min-h-[36px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover disabled:opacity-50"
            >
              Atualizar agora
            </button>
          </div>
        )}

        {backLabel && onBack && (
          <div className="no-print border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-4 lg:px-8 py-1.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-light-link dark:text-dark-link hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{backLabel}</span>
            </button>
          </div>
        )}

        <div className="flex-1 flex flex-col min-w-0">{children}</div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegação inferior"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header pb-[env(safe-area-inset-bottom)] grid grid-cols-4"
      >
        {(
          [
            { route: 'gerenciamento' as ViewRoute, label: 'Início', shortLabel: 'Início', icon: LayoutDashboard },
            { route: 'oportunidades' as ViewRoute, label: 'Oportunidades', shortLabel: 'Lista', icon: ListChecks, group: 'all' as const },
            { route: 'candidaturas' as ViewRoute, label: 'Candidaturas', shortLabel: 'Envios', icon: KanbanSquare },
            { route: 'calendario' as ViewRoute, label: 'Agenda', shortLabel: 'Agenda', icon: CalendarDays },
          ]
        ).map((tab) => {
          const TabIcon = tab.icon;
          const active = route === tab.route;
          return (
            <button
              key={tab.route}
              type="button"
              onClick={() => handleSelectNav(tab.route, tab.group)}
              aria-current={active ? 'page' : undefined}
              aria-label={tab.label}
              className={`relative min-h-[56px] min-w-0 px-1 flex flex-col items-center justify-center gap-1 text-xs leading-none font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'text-light-primary dark:text-dark-on-surface bg-light-primary-container/50 dark:bg-dark-selected'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface active:bg-light-surface-container-low dark:active:bg-dark-hover'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-2 h-[2px] bg-light-primary dark:bg-dark-primary rounded-b"
                />
              )}
              <TabIcon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full min-[420px]:hidden">{tab.shortLabel}</span>
              <span className="hidden min-[420px]:inline truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="lg:hidden fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="w-[290px] max-w-[85vw] h-full bg-light-surface-container-lowest dark:bg-dark-modal border-l border-light-outline-variant dark:border-dark-outline-variant p-4 pb-[calc(16px+env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto"
          >
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <BrandMark compact />
                <button
                  ref={mobileCloseBtnRef}
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Navegação completa" className="flex flex-col gap-3">
                {navSections.map((section) => (
                  <div key={section.title} className="flex flex-col gap-1">
                    <span className="px-3 text-xs font-semibold text-light-on-surface-variant dark:text-dark-text-muted">
                      {section.title}
                    </span>
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleSelectNav(item.route, item.group, item.onlyFavorites)}
                          aria-current={item.active ? 'page' : undefined}
                          className={`flex items-center justify-between w-full min-h-[44px] px-3 py-2 rounded text-sm font-semibold ${
                            item.active
                              ? 'bg-light-primary-container dark:bg-dark-selected text-light-on-primary-container dark:text-dark-on-surface'
                              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          {item.badge !== undefined && (
                            <span className="font-mono text-xs tabular-nums">{item.badge}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </div>
            <div className="flex flex-col gap-2 pt-4">
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenCommandPalette();
                  }}
                  className="flex items-center justify-between gap-2 w-full min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
                >
                  <span className="inline-flex items-center gap-2">
                    <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Busca global</span>
                  </span>
                  <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Ctrl+K
                  </span>
                </button>
              )}
              {onOpenShortcuts && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenShortcuts();
                  }}
                  className="flex items-center gap-2 w-full min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
                >
                  <Keyboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Atalhos e ajuda rápida</span>
                </button>
              )}
              <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <strong className="block text-light-on-surface dark:text-dark-on-surface mb-1">
                  Perfil de elegibilidade
                </strong>
                {profileSummary}
              </div>
              <DeveloperSignature compact />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
