import { FileText, GitCompare, History, Moon, PlusCircle, Sun } from 'lucide-react';
import type { QuotaStatus } from '../types/api';

export type ActiveTab = 'create' | 'history' | 'compare' | 'detail' | 'readme';
export type ThemeMode = 'dark' | 'light';

interface HeaderProps {
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
  quota: QuotaStatus | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Header({
  activeTab,
  onNavigate,
  quota,
  theme,
  onToggleTheme,
}: HeaderProps) {
  const exhausted = quota !== null && quota.remaining <= 0;

  return (
    <header className="sticky top-0 z-20 border-b border-ed-border bg-ed-topbar">
      <div className="mx-auto flex min-h-[68px] max-w-6xl flex-wrap items-center justify-between gap-4 px-4">
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="flex flex-col py-3 text-left"
        >
          <div className="font-heading text-lg font-extrabold leading-tight tracking-tight text-white">
            Course<span className="text-ed-cyan">Flow</span>
            <span className="ml-1.5 rounded bg-ed-elevated px-1.5 py-0.5 align-middle text-[11px] font-bold uppercase tracking-wider text-ed-accent">
              AI
            </span>
          </div>
          <div className="text-xs text-ed-muted">
            Diseñador de Rutas Técnicas
          </div>
        </button>

        <nav className="flex items-center gap-2 self-stretch">
          <NavTab
            active={activeTab === 'create'}
            onClick={() => onNavigate('create')}
            icon={<PlusCircle className="h-[18px] w-[18px]" />}
            label="Nuevo Curso"
          />
          <NavTab
            active={activeTab === 'history' || activeTab === 'detail'}
            onClick={() => onNavigate('history')}
            icon={<History className="h-[18px] w-[18px]" />}
            label="Historial"
          />
          <NavTab
            active={activeTab === 'compare'}
            onClick={() => onNavigate('compare')}
            icon={<GitCompare className="h-[18px] w-[18px]" />}
            label="Comparar Ejecuciones"
          />
        </nav>

        <div className="flex items-center gap-2.5 py-2">
          <div
            className={`inline-flex items-center gap-2.5 rounded-md border px-3.5 py-2 text-[13px] font-bold ${
              exhausted
                ? 'border-ed-accent/40 bg-ed-accent/10 text-ed-accent'
                : 'border-ed-border bg-ed-surface text-ed-text'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                exhausted ? 'bg-ed-accent' : 'bg-ed-success'
              }`}
            />
            {quota ? (
              <span>
                Cupo hoy:{' '}
                <strong className={exhausted ? 'text-ed-accent' : 'text-ed-cyan'}>
                  {quota.remaining}/{quota.daily_limit}
                </strong>
              </span>
            ) : (
              <span className="text-ed-muted">Cargando cupo...</span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-ed-border bg-ed-surface text-ed-text transition hover:border-ed-blue hover:bg-ed-elevated hover:text-ed-cyan"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" />
            ) : (
              <Moon className="h-[18px] w-[18px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('readme')}
            aria-label="Ver README del proyecto"
            title="README del proyecto"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-bold transition ${
              activeTab === 'readme'
                ? 'border-ed-blue bg-ed-blue/15 text-ed-cyan'
                : 'border-ed-border bg-ed-surface text-ed-text hover:border-ed-blue hover:bg-ed-elevated hover:text-ed-cyan'
            }`}
          >
            <FileText className="h-4 w-4" />
            README
          </button>
        </div>
      </div>
    </header>
  );
}

function NavTab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex items-center gap-2 px-4 py-5 text-[15px] font-semibold transition ${
        active
          ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-ed-blue'
          : 'text-ed-muted hover:text-white'
      }`}
    >
      <span className={active ? 'text-ed-blue' : 'text-ed-subtle'}>{icon}</span>
      {label}
    </button>
  );
}
