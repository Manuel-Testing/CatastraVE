import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AuthUser, BrandConfig } from '../types/property';
import { apiFetch } from '../utils/apiClient';

interface VerificationStatus {
  domain: string;
  verified: boolean;
  txtName: string;
}

interface VerificationChallenge {
  txtName: string;
  txtValue: string;
}

interface Props {
  authToken: string;
  authUser: AuthUser;
  brandConfig: BrandConfig;
}

export function BrokerDomainVerification({ authToken, authUser, brandConfig }: Props) {
  const domain = brandConfig.customDomain?.trim().toLowerCase() ?? '';
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [challenge, setChallenge] = useState<VerificationChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!domain || authUser.role !== 'broker') {
      setStatus(null);
      setChallenge(null);
      return;
    }
    try {
      const result = await apiFetch<VerificationStatus>(
        '/api/admin/domain-verification',
        { token: authToken, skipUnauthorizedRedirect: true }
      );
      setStatus(result);
      if (result.verified) setChallenge(null);
    } catch (cause) {
      setStatus(null);
      if (cause instanceof Error && !cause.message.includes('404')) {
        setError(cause.message);
      }
    }
  }, [authToken, authUser.role, domain]);

  useEffect(() => {
    setError('');
    setNotice('');
    setChallenge(null);
    void refresh();
  }, [refresh]);

  const generateChallenge = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiFetch<VerificationChallenge>(
        '/api/admin/domain-verification/rotate',
        { method: 'POST', token: authToken, skipUnauthorizedRedirect: true }
      );
      setChallenge(result);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo generar el TXT.');
    } finally {
      setBusy(false);
    }
  };

  const verifyDomain = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/admin/domain-verification/verify', {
        method: 'POST',
        token: authToken,
        skipUnauthorizedRedirect: true,
      });
      setChallenge(null);
      setNotice('Dominio verificado. Ya puede resolverse hacia esta agencia.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Todavía no se encontró el TXT.');
    } finally {
      setBusy(false);
    }
  };

  const copyValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copiado al portapapeles.');
    } catch {
      setNotice('Selecciona y copia el valor mostrado.');
    }
  };

  if (authUser.role !== 'broker' || !domain) return null;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h2 className="font-display text-lg font-bold text-navy-900">Verificación del dominio</h2>
            <p className="mt-1 break-all text-sm text-slate-600">{domain}</p>
          </div>

          {status?.verified ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4" /> Dominio verificado
            </div>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-slate-600">
                Para autorizar este dominio, publica el registro TXT indicado en el proveedor DNS. El dominio no dirigirá visitantes a esta agencia hasta completar la verificación.
              </p>
              {challenge ? (
                <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Registro TXT que debes crear</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded-lg border border-slate-200 bg-white p-2 text-xs text-navy-900">{challenge.txtName}</code>
                      <button type="button" title="Copiar nombre" onClick={() => void copyValue(challenge.txtName)} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-100"><Copy className="h-4 w-4" /></button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded-lg border border-slate-200 bg-white p-2 text-xs text-navy-900">{challenge.txtValue}</code>
                      <button type="button" title="Copiar valor" onClick={() => void copyValue(challenge.txtValue)} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-100"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600">El valor solo se muestra al generarlo. Guárdalo antes de salir. La propagación DNS puede tardar.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => void verifyDomain()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Verificar DNS
                    </button>
                    <button type="button" disabled={busy} onClick={() => void generateChallenge()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60">
                      <RefreshCw className="h-4 w-4" /> Generar otro TXT
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" disabled={busy} onClick={() => void generateChallenge()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Generar reto DNS TXT
                </button>
              )}
            </>
          )}

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
        </div>
      </div>
    </section>
  );
}
