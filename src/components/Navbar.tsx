import { useEffect, useState } from 'react';
import {
  Building2,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ActiveTab, AuthUser, BrandConfig } from '../types/property';

interface NavbarProps {
  brandConfig: BrandConfig;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  totalProperties: number;
  authUser: AuthUser | null;
  onLogout: () => void;
}

export function Navbar({
  brandConfig,
  activeTab,
  onSelectTab,
  totalProperties,
  authUser,
  onLogout,
}: NavbarProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [brandConfig.logoUrl]);

  const handleScrollToSection = (sectionId: string) => {
    if (activeTab !== 'catalogo') {
      onSelectTab('catalogo');
      setTimeout(() => {
        document
          .getElementById(sectionId)
          ?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    } else {
      document
        .getElementById(sectionId)
        ?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const showLogoImage = Boolean(brandConfig.logoUrl && !logoFailed);

  return (
    <>
      <header
        style={{
          backgroundColor: 'var(--brand-primary)',
          color: 'var(--brand-primary-contrast)',
        }}
        className="sticky top-0 z-40 border-b border-white/15 transition-colors"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Logo + Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('catalogo')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-md py-1"
          >
            {showLogoImage ? (
              <img
                src={brandConfig.logoUrl}
                alt={`Logo ${brandConfig.brandName}`}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-8 w-auto max-w-[120px] object-contain rounded shrink-0 bg-white/95 px-1.5 py-0.5"
              />
            ) : (
              <ShieldCheck
                style={{ color: 'var(--brand-accent-on-dark)' }}
                className="w-5 h-5 shrink-0"
                strokeWidth={2.2}
              />
            )}
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap truncate max-w-[200px] sm:max-w-[260px]">
              {brandConfig.brandName}
            </span>
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => onSelectTab('catalogo')}
              style={
                activeTab === 'catalogo'
                  ? { borderBottomColor: 'var(--brand-accent-on-dark)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
                activeTab === 'catalogo'
                  ? 'opacity-100'
                  : 'border-transparent opacity-80 hover:opacity-100'
              }`}
            >
              Catálogo ({totalProperties})
            </button>
            <button
              type="button"
              onClick={() => handleScrollToSection('garantia-legal')}
              className="whitespace-nowrap shrink-0 py-1.5 border-b-2 border-transparent opacity-80 hover:opacity-100 transition-colors"
            >
              Servicios
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('asesor')}
              style={
                activeTab === 'asesor'
                  ? { borderBottomColor: 'var(--brand-accent-on-dark)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
                activeTab === 'asesor'
                  ? 'opacity-100'
                  : 'border-transparent opacity-80 hover:opacity-100'
              }`}
            >
              Publicar Inmueble
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('admin')}
              style={
                activeTab === 'admin'
                  ? { borderBottomColor: 'var(--brand-accent-on-dark)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
                activeTab === 'admin'
                  ? 'opacity-100'
                  : 'border-transparent opacity-80 hover:opacity-100'
              }`}
            >
              Panel Administrativo
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {authUser ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab('admin')}
                  style={{ color: 'var(--brand-accent-on-dark)' }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium whitespace-nowrap transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="max-w-[130px] truncate">
                    {authUser.role === 'broker' ? 'Broker' : 'Asesor'} ·{' '}
                    {authUser.name.split(' ')[0]}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Cerrar sesión"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Salir</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onSelectTab('admin')}
                style={{
                  backgroundColor: 'var(--brand-accent)',
                  color: 'var(--brand-accent-contrast)',
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg hover:opacity-90 text-xs sm:text-sm font-semibold transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Acceso Asesor / Broker</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 h-14"
      >
        <button
          type="button"
          onClick={() => onSelectTab('catalogo')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            activeTab === 'catalogo'
              ? 'text-navy-900 font-semibold'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2
            style={
              activeTab === 'catalogo'
                ? { color: 'var(--brand-accent)' }
                : undefined
            }
            className={`w-5 h-5 ${
              activeTab === 'catalogo' ? '' : 'text-slate-400'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            Catálogo
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('asesor')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            activeTab === 'asesor'
              ? 'text-navy-900 font-semibold'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <PlusCircle
            style={
              activeTab === 'asesor'
                ? { color: 'var(--brand-accent)' }
                : undefined
            }
            className={`w-5 h-5 ${
              activeTab === 'asesor' ? '' : 'text-slate-400'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            Publicar
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('admin')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            activeTab === 'admin'
              ? 'text-navy-900 font-semibold'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <LayoutDashboard
            style={
              activeTab === 'admin'
                ? { color: 'var(--brand-accent)' }
                : undefined
            }
            className={`w-5 h-5 ${
              activeTab === 'admin' ? '' : 'text-slate-400'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            Panel Admin
          </span>
        </button>
      </nav>
    </>
  );
}
