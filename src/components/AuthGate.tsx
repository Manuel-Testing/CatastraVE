import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { CIUDADES_VENEZUELA } from '../data/properties';
import type {
  AuthUser,
  BrandConfig,
  Ciudad,
  CommercialMode,
  Property,
  TenantInfo,
} from '../types/property';
import { apiFetch } from '../utils/apiClient';

interface AuthGateProps {
  brandName: string;
  brandConfig?: BrandConfig;
  brokerClaimed: boolean;
  envPasscodeConfigured: boolean;
  tenantCreationEnabled?: boolean;
  ssoEnabled?: boolean;
  contactWhatsapp?: string;
  sessionNotice?: string | null;
  onAuthenticated: (
    token: string,
    user: AuthUser,
    meta?: {
      tenant?: TenantInfo;
      brandConfig?: BrandConfig;
      publicProperties?: Property[];
    }
  ) => void;
  onBackToCatalog: () => void;
}

type AuthGateView = 'primary' | 'new_tenant' | 'recovery';

export function AuthGate({
  brandName,
  brandConfig,
  brokerClaimed,
  envPasscodeConfigured,
  tenantCreationEnabled = false,
  ssoEnabled = false,
  contactWhatsapp = '',
  sessionNotice,
  onAuthenticated,
  onBackToCatalog,
}: AuthGateProps) {
  const showFirstRunSetup = !brokerClaimed && !envPasscodeConfigured;
  const [view, setView] = useState<AuthGateView>('primary');

  // Claim Broker State
  const [claimName, setClaimName] = useState('Broker Principal');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimCity, setClaimCity] = useState<Ciudad>('Caracas');
  const [claimPassword, setClaimPassword] = useState('');

  // Login State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // New Isolated Client Workspace (White-Label Turnkey) State
  const [tenantBrandName, setTenantBrandName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [tenantBrokerName, setTenantBrokerName] = useState('');
  const [tenantEmail, setTenantEmail] = useState('');
  const [tenantPhone, setTenantPhone] = useState('58414');
  const [tenantCity, setTenantCity] = useState<Ciudad>('Caracas');
  const [tenantPassword, setTenantPassword] = useState('');
  const [tenantInviteCode, setTenantInviteCode] = useState('');

  // Recovery With Broker Code State
  const [recEmail, setRecEmail] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClaimBroker = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (claimPassword.length < 8) {
      setError('La contraseña del Broker debe tener mínimo 8 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await apiFetch<{
        token?: string;
        user?: AuthUser;
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }>('/api/auth/claim-broker', {
        method: 'POST',
        skipUnauthorizedRedirect: true,
        body: JSON.stringify({
          name: claimName,
          email: claimEmail,
          phone: claimPhone,
          city: claimCity,
          password: claimPassword,
        }),
      });

      if (!data.token || !data.user) {
        throw new Error('No se pudo activar la cuenta Broker.');
      }

      onAuthenticated(data.token, data.user, {
        tenant: data.tenant,
        brandConfig: data.brandConfig,
        publicProperties: data.publicProperties,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error de conexión con el servidor.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartSso = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const random = crypto.getRandomValues(new Uint8Array(32));
      const binary = Array.from(random, (byte) => String.fromCharCode(byte)).join('');
      const state = btoa(binary).split('+').join('-').split('/').join('_').replace(/=+$/g, '');
      sessionStorage.setItem('catastrave_sso_state', state);
      const response = await apiFetch<{ authorizationUrl: string }>(
        '/api/auth/sso/start',
        {
          method: 'POST',
          skipUnauthorizedRedirect: true,
          body: JSON.stringify({ state }),
        }
      );
      window.location.assign(response.authorizationUrl);
    } catch (err: unknown) {
      sessionStorage.removeItem('catastrave_sso_state');
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el acceso entre dominios.');
      setIsSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const data = await apiFetch<{
        token?: string;
        user?: AuthUser;
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }>('/api/auth/login', {
        method: 'POST',
        skipUnauthorizedRedirect: true,
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
        }),
      });

      if (!data.token || !data.user) {
        throw new Error('Credenciales inválidas.');
      }

      onAuthenticated(data.token, data.user, {
        tenant: data.tenant,
        brandConfig: data.brandConfig,
        publicProperties: data.publicProperties,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al iniciar sesión.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterTenant = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (tenantPassword.length < 8) {
      setError('La contraseña debe tener mínimo 8 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (!tenantInviteCode.trim()) {
        setError('Ingresa el código secreto de autorización del proveedor.');
        return;
      }

      const data = await apiFetch<{
        token?: string;
        user?: AuthUser;
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }>('/api/auth/register-tenant', {
        method: 'POST',
        skipUnauthorizedRedirect: true,
        body: JSON.stringify({
          inviteCode: tenantInviteCode.trim(),
          brandName: tenantBrandName,
          slug: tenantSlug || tenantBrandName,
          commercialMode: 'marca_blanca' as CommercialMode,
          brokerName: tenantBrokerName,
          email: tenantEmail,
          phone: tenantPhone,
          city: tenantCity,
          password: tenantPassword,
        }),
      });

      if (!data.token || !data.user) {
        throw new Error('No se pudo crear el nuevo espacio.');
      }

      onAuthenticated(data.token, data.user, {
        tenant: data.tenant,
        brandConfig: data.brandConfig,
        publicProperties: data.publicProperties,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error creando espacio de cliente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetWithCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (recNewPassword.length < 8) {
      setError('La nueva contraseña debe tener mínimo 8 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await apiFetch<{
        token?: string;
        user?: AuthUser;
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }>('/api/auth/reset-password-with-code', {
        method: 'POST',
        skipUnauthorizedRedirect: true,
        body: JSON.stringify({
          email: recEmail,
          recoveryCode: recCode,
          newPassword: recNewPassword,
        }),
      });

      if (!data.token || !data.user) {
        throw new Error('No se pudo restablecer la contraseña.');
      }

      onAuthenticated(data.token, data.user, {
        tenant: data.tenant,
        brandConfig: data.brandConfig,
        publicProperties: data.publicProperties,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al restablecer la contraseña.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const cleanWhatsapp = contactWhatsapp.replace(/\D/g, '');

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-700">
            {brandConfig?.logoUrl ? (
              <img
                src={brandConfig.logoUrl}
                alt={`Logo ${brandName}`}
                referrerPolicy="no-referrer"
                className="h-7 w-auto max-w-[100px] object-contain rounded border border-slate-200 bg-white px-1 py-0.5"
              />
            ) : (
              <Lock className="w-4 h-4 text-emerald-600" />
            )}
            <span>Acceso Protegido · {brandName}</span>
          </div>

          {/* Mode Toggle: Standard Access vs. Protected New White-Label Agency Workspace */}
          {tenantCreationEnabled && (
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setView('primary');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  view === 'primary'
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {showFirstRunSetup ? 'Activar Broker Principal' : 'Iniciar sesión'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('new_tenant');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  view === 'new_tenant'
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Nueva agencia Marca Blanca
              </button>
            </div>
          )}

          <h1 className="font-display text-2xl font-bold text-navy-900">
            {view === 'new_tenant'
              ? 'Crear inmobiliaria Marca Blanca'
              : view === 'recovery'
                ? 'Recuperar acceso de asesor'
                : showFirstRunSetup
                  ? 'Configuración inicial del Broker'
                  : 'Iniciar sesión (Broker o Asesor)'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {view === 'new_tenant'
              ? 'Activa una nueva inmobiliaria independiente bajo el Plan Marca Blanca Llave en Mano, con catálogo limpio para personalizar tu logo, colores y equipo.'
              : view === 'recovery'
                ? 'Ingresa el código temporal de 8 caracteres emitido por el Broker de tu oficina para definir una nueva contraseña.'
                : showFirstRunSetup
                  ? 'Activa por única vez la cuenta administradora del Broker. Desde allí podrás personalizar la marca blanca, cargar demostraciones y crear cuentas para tus asesores.'
                  : 'Ingresa tus credenciales verificadas; el sistema te dirigirá automáticamente a la inmobiliaria a la que perteneces.'}
          </p>
        </div>

        {sessionNotice && !error && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-center gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>{sessionNotice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {view === 'recovery' ? (
          <form onSubmit={handleResetWithCode} className="space-y-4">
            <div>
              <label
                htmlFor="rec-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tu correo registrado *
              </label>
              <input
                id="rec-email"
                type="email"
                required
                value={recEmail}
                onChange={(e) => setRecEmail(e.target.value)}
                placeholder="asesor@tuinmobiliaria.com"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="rec-code"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Código temporal emitido por tu Broker (8 caracteres) *
              </label>
              <input
                id="rec-code"
                type="text"
                required
                value={recCode}
                onChange={(e) => setRecCode(e.target.value.toUpperCase())}
                placeholder="EJ. A4F9C21B"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono uppercase tracking-wider bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="rec-new-pass"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nueva contraseña personal (mín. 8 caracteres) *
              </label>
              <input
                id="rec-new-pass"
                type="password"
                required
                minLength={8}
                value={recNewPassword}
                onChange={(e) => setRecNewPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Restableciendo...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Restablecer contraseña y entrar</span>
                </>
              )}
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs">
              <a
                href={`https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
                  `Hola Broker, necesito un código temporal de recuperación para ingresar a ${brandName}. Mi correo es: ${recEmail || '[mi correo]'}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Solicitar código al Broker por WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setView('primary');
                  setError(null);
                }}
                className="font-semibold text-navy-900 hover:text-emerald-700 underline underline-offset-4 text-left"
              >
                Volver a iniciar sesión
              </button>
            </div>
          </form>
        ) : view === 'new_tenant' ? (
          <form onSubmit={handleRegisterTenant} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tenant-brand"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nombre de oficina o marca *
                </label>
                <input
                  id="tenant-brand"
                  type="text"
                  required
                  value={tenantBrandName}
                  onChange={(e) => setTenantBrandName(e.target.value)}
                  placeholder="Ej. Valencia Norte Bienes"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="tenant-slug"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Identificador URL (oficina) *
                </label>
                <input
                  id="tenant-slug"
                  type="text"
                  value={tenantSlug}
                  onChange={(e) => setTenantSlug(e.target.value)}
                  placeholder="valencia-norte"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <strong className="text-navy-900">
                Plan Marca Blanca Llave en Mano:
              </strong>{' '}
              Inicia con el catálogo limpio (0 propiedades de prueba) y
              personaliza logotipo, colores, textos, fichas PDF y equipo al
              ingresar.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tenant-broker"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Responsable / Broker *
                </label>
                <input
                  id="tenant-broker"
                  type="text"
                  required
                  value={tenantBrokerName}
                  onChange={(e) => setTenantBrokerName(e.target.value)}
                  placeholder="Nombre y Apellido"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="tenant-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Correo de acceso *
                </label>
                <input
                  id="tenant-email"
                  type="email"
                  required
                  value={tenantEmail}
                  onChange={(e) => setTenantEmail(e.target.value)}
                  placeholder="director@tuoficina.com"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tenant-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  WhatsApp (58...)
                </label>
                <input
                  id="tenant-phone"
                  type="text"
                  inputMode="tel"
                  value={tenantPhone}
                  onChange={(e) => setTenantPhone(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="tenant-city"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Ciudad sede
                </label>
                <select
                  id="tenant-city"
                  value={tenantCity}
                  onChange={(e) => setTenantCity(e.target.value as Ciudad)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                >
                  {CIUDADES_VENEZUELA.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="tenant-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Contraseña de acceso (mín. 8 caracteres) *
              </label>
              <input
                id="tenant-password"
                type="password"
                required
                minLength={8}
                value={tenantPassword}
                onChange={(e) => setTenantPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="tenant-invite-code"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Código secreto de autorización del proveedor *
              </label>
              <input
                id="tenant-invite-code"
                type="password"
                required
                value={tenantInviteCode}
                onChange={(e) => setTenantInviteCode(e.target.value)}
                placeholder="Solo el propietario de la plataforma tiene este código"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creando oficina aislada...</span>
                </>
              ) : (
                <>
                  <Building2 className="w-4 h-4" />
                  <span>Crear espacio independiente y entrar</span>
                </>
              )}
            </button>
          </form>
        ) : showFirstRunSetup ? (
          <form onSubmit={handleClaimBroker} className="space-y-4">
            <div>
              <label
                htmlFor="claim-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nombre completo del Broker *
              </label>
              <input
                id="claim-name"
                type="text"
                required
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="claim-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Correo electrónico corporativo *
              </label>
              <input
                id="claim-email"
                type="email"
                required
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
                placeholder="broker@tuinmobiliaria.com"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="claim-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  WhatsApp (58 + número)
                </label>
                <input
                  id="claim-phone"
                  type="text"
                  inputMode="tel"
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-city"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Sede principal
                </label>
                <select
                  id="claim-city"
                  value={claimCity}
                  onChange={(e) => setClaimCity(e.target.value as Ciudad)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                >
                  {CIUDADES_VENEZUELA.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="claim-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Contraseña maestra del Broker (mínimo 8 caracteres) *
              </label>
              <input
                id="claim-password"
                type="password"
                required
                minLength={8}
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Activando cuenta Broker...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Activar cuenta Broker y entrar</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Correo electrónico
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="asesor@tuinmobiliaria.com"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Contraseña {envPasscodeConfigured ? 'o clave Broker' : ''}
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verificando sesión...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 text-emerald-400" />
                  <span>Ingresar al Panel</span>
                </>
              )}
            </button>

            {ssoEnabled && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleStartSso}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-navy-900 hover:bg-slate-50 disabled:opacity-60 text-sm font-semibold"
              >
                Continuar con sesión de otro dominio autorizado
              </button>
            )}

            <div className="text-right">
              <button
                type="button"
                onClick={() => {
                  setRecEmail(loginEmail);
                  setView('recovery');
                  setError(null);
                }}
                className="text-xs font-semibold text-slate-600 hover:text-navy-900 underline underline-offset-4"
              >
                ¿Olvidaste tu contraseña? Usar código de recuperación
              </button>
            </div>
          </form>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Token de sesión solo en memoria
          </span>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="font-semibold text-navy-900 hover:text-emerald-700 underline underline-offset-4"
          >
            Volver al catálogo
          </button>
        </div>
      </div>
    </div>
  );
}
