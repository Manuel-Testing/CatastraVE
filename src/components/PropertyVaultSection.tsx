import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Property, RecaudoDocumento, TipoRecaudo } from '../types/property';
import { apiFetch } from '../utils/apiClient';

interface PropertyVaultSectionProps {
  property: Property;
  authToken: string;
  onPropertyUpdated: (updated: Property) => void;
}

const TIPO_RECAUDO_LABELS: Record<TipoRecaudo, string> = {
  ficha_catastral: 'Ficha Catastral vigente',
  solvencia_municipal: 'Solvencia Municipal / Derecho de Frente',
  documento_propiedad: 'Documento de Propiedad (Registro)',
  cedula_propietario: 'Cédula / RIF / Poder del Propietario',
  otro: 'Otro recaudo de respaldo',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PropertyVaultSection({
  property,
  authToken,
  onPropertyUpdated,
}: PropertyVaultSectionProps) {
  const [selectedTipo, setSelectedTipo] =
    useState<TipoRecaudo>('ficha_catastral');
  const [isUploading, setIsUploading] = useState(false);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<{
    doc: RecaudoDocumento;
    objectUrl: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) {
        URL.revokeObjectURL(previewDoc.objectUrl);
      }
    };
  }, [previewDoc]);

  const docs = property.recaudosPrivados ?? [];

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    setError(null);
    if (file.size > 5 * 1024 * 1024) {
      setError('El archivo no debe superar los 5 MB.');
      inputEl.value = '';
      return;
    }

    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ];
    if (!allowed.includes(file.type)) {
      setError('Formato no permitido. Sube un PDF, JPG, PNG o WebP.');
      inputEl.value = '';
      return;
    }

    setIsUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiFetch<{ property?: Property }>(
        `/api/properties/${property.id}/vault`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({
            tipo: selectedTipo,
            nombreArchivo: file.name,
            dataUrl,
          }),
        }
      );
      if (res.property) {
        onPropertyUpdated(res.property);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo subir el documento a la bóveda.'
      );
    } finally {
      setIsUploading(false);
      inputEl.value = '';
    }
  };

  const fetchAuthorizedBlob = async (doc: RecaudoDocumento) => {
    const headers: Record<string, string> = {};
    if (authToken && authToken !== '__cookie__') {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const resp = await fetch(
      `/api/properties/${property.id}/vault/${doc.id}`,
      {
        credentials: 'include',
        headers,
      }
    );
    if (!resp.ok) {
      throw new Error('No se pudo abrir el documento privado.');
    }
    return resp.blob();
  };

  const handlePreview = async (doc: RecaudoDocumento) => {
    setError(null);
    setLoadingDocId(doc.id);
    try {
      const blob = await fetchAuthorizedBlob(doc);
      if (previewDoc?.objectUrl) {
        URL.revokeObjectURL(previewDoc.objectUrl);
      }
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({ doc, objectUrl });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error cargando el documento.'
      );
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleDownload = async (doc: RecaudoDocumento) => {
    setError(null);
    setLoadingDocId(doc.id);
    try {
      const blob = await fetchAuthorizedBlob(doc);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = doc.nombreArchivo || 'recaudo';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error descargando el documento.'
      );
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleDelete = async (docId: string) => {
    setError(null);
    setDeletingDocId(docId);
    try {
      const res = await apiFetch<{ property?: Property }>(
        `/api/properties/${property.id}/vault/${docId}`,
        {
          method: 'DELETE',
          token: authToken,
        }
      );
      if (res.property) {
        onPropertyUpdated(res.property);
      }
      if (previewDoc?.doc.id === docId) {
        URL.revokeObjectURL(previewDoc.objectUrl);
        setPreviewDoc(null);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar el documento.'
      );
    } finally {
      setDeletingDocId(null);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          <FolderLock className="w-4 h-4 text-navy-900 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-sm font-bold text-navy-900">
              Bóveda Privada de Recaudos Legales ({docs.length}/8)
            </h3>
            <p className="text-[11px] text-slate-500">
              Solo visibles para el asesor captador y el Broker antes de
              certificar el sello legal. Nunca se muestran al público ni en el
              PDF.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Upload row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <select
          aria-label="Tipo de recaudo legal"
          value={selectedTipo}
          onChange={(e) => setSelectedTipo(e.target.value as TipoRecaudo)}
          className="flex-1 min-h-[40px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-navy-900"
        >
          {Object.entries(TIPO_RECAUDO_LABELS).map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0">
          {isUploading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>Subiendo...</span>
            </>
          ) : (
            <>
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Adjuntar PDF / Foto</span>
            </>
          )}
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            disabled={isUploading || docs.length >= 8}
            onChange={handleUpload}
            className="sr-only"
          />
        </label>
      </div>

      {/* Document list */}
      {docs.length === 0 ? (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
          Aún no hay recaudos adjuntos en esta captación. Sube ficha catastral,
          solvencias o documento de propiedad para respaldar la auditoría.
        </p>
      ) : (
        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-navy-900 truncate">
                    {TIPO_RECAUDO_LABELS[doc.tipo] || doc.tipo}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {doc.nombreArchivo} · {formatBytes(doc.sizeBytes)} ·{' '}
                    {doc.uploadedBy}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={loadingDocId === doc.id}
                  onClick={() => handlePreview(doc)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 text-[11px] font-semibold"
                >
                  {loadingDocId === doc.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>Ver</span>
                </button>
                <button
                  type="button"
                  disabled={loadingDocId === doc.id}
                  onClick={() => handleDownload(doc)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 text-[11px] font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Bajar</span>
                </button>
                <button
                  type="button"
                  disabled={deletingDocId === doc.id}
                  onClick={() => handleDelete(doc.id)}
                  title="Eliminar recaudo"
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inline Authorized Preview Viewer */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-navy-950/75 backdrop-blur-sm p-4"
          onClick={() => {
            URL.revokeObjectURL(previewDoc.objectUrl);
            setPreviewDoc(null);
          }}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-emerald-300 font-semibold">
                  {TIPO_RECAUDO_LABELS[previewDoc.doc.tipo]}
                </p>
                <p className="text-sm font-bold truncate">
                  {previewDoc.doc.nombreArchivo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewDoc.objectUrl);
                  setPreviewDoc(null);
                }}
                className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto p-3 flex items-center justify-center min-h-[380px]">
              {previewDoc.doc.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewDoc.doc.nombreArchivo}
                  src={previewDoc.objectUrl}
                  className="w-full h-[68vh] rounded-xl bg-white border border-slate-200"
                />
              ) : (
                <img
                  src={previewDoc.objectUrl}
                  alt={previewDoc.doc.nombreArchivo}
                  className="max-w-full max-h-[68vh] object-contain rounded-xl shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
