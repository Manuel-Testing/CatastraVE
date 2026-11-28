import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AuthUser } from '../types/property';
import { apiFetch } from '../utils/apiClient';

interface ChangePasswordModalProps {
  authToken: string;
  authUser: AuthUser;
  forced?: boolean;
  onSuccess: (newToken: string, updatedUser: AuthUser) => void;
  onClose?: () => void;
  onLogout?: () => void;
}

export function ChangePasswordModal({
  authToken,
  authUser,
  forced = false,
  onSuccess,
  onClose,
  onLogout,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (forced || !onClose) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onEsc);
      document.body.style.overflow = '';
    };
  }, [forced, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (newPassword.length < 8 || newPassword.length > 128) {
      setError('La nueva contraseña debe tener entre 8 y 128 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await apiFetch<{
        token?: string;
        user?: AuthUser;
        message?: string;
      }>('/api/auth/change-password', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (!data.token || !data.user) {
        throw new Error('No se pudo actualizar la contraseña.');
      }

      setSuccessMsg(data.message || 'Contraseña actualizada.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onSuccess(data.token, data.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al actualizar la contraseña.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const formContent = (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold">
              {forced
                ? 'Actualiza tu contraseña inicial'
                : 'Cambiar mi contraseña'}
            </h2>
            <p className="text-[11px] text-slate-300">
              {authUser.name} · {authUser.email}
            </p>
          </div>
        </div>
        {!forced && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cambio de contraseña"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        {forced && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm leading-relaxed">
            <strong>Primer ingreso o clave temporal:</strong> Por seguridad,
            define tu contraseña personal privada antes de gestionar tus
            captaciones.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="cp-current"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {forced ? 'Contraseña temporal actual *' : 'Contraseña actual *'}
          </label>
          <input
            id="cp-current"
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
          />
        </div>

        <div>
          <label
            htmlFor="cp-new"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Nueva contraseña personal (mín. 8 caracteres) *
          </label>
          <input
            id="cp-new"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="••••••••••••"
            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
          />
        </div>

        <div>
          <label
            htmlFor="cp-confirm"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Confirmar nueva contraseña *
          </label>
          <input
            id="cp-confirm"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••••••"
            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Actualizando...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4" />
              <span>Guardar nueva contraseña</span>
            </>
          )}
        </button>

        <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Revoca sesiones anteriores al guardar
          </span>
          {forced && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="font-semibold text-navy-900 hover:text-red-700 underline underline-offset-4"
            >
              Cerrar sesión
            </button>
          )}
        </div>
      </form>
    </div>
  );

  if (forced) {
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-10 sm:py-16">
        {formContent}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-navy-950/70 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cambiar mi contraseña"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {formContent}
      </div>
    </div>
  );
}
