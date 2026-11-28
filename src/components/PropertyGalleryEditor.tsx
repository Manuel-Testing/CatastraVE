import { useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
} from 'lucide-react';
import { GALLERY_PRESETS } from '../data/properties';
import { compressImageFile } from '../utils/imageCompress';
import { PropertyImage } from './PropertyImage';

interface PropertyGalleryEditorProps {
  photos: string[];
  onChange: (nextPhotos: string[]) => void;
  maxPhotos?: number;
}

export function PropertyGalleryEditor({
  photos,
  onChange,
  maxPhotos = 12,
}: PropertyGalleryEditorProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleMultiFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const files = Array.from(inputEl.files ?? []);
    if (files.length === 0) return;

    setUploadError(null);
    const remainingSlots = Math.max(0, maxPhotos - photos.length);
    if (remainingSlots === 0) {
      setUploadError(`Ya alcanzaste el máximo de ${maxPhotos} fotografías.`);
      inputEl.value = '';
      return;
    }

    const selected = files.slice(0, remainingSlots);
    setIsProcessing(true);
    try {
      const nextUrls: string[] = [...photos];
      for (const file of selected) {
        if (file.size > 10 * 1024 * 1024) {
          setUploadError(
            `La foto "${file.name}" supera 10 MB y fue omitida.`
          );
          continue;
        }
        const compressed = await compressImageFile(file);
        if (!nextUrls.includes(compressed)) {
          nextUrls.push(compressed);
        }
      }
      onChange(nextUrls.slice(0, maxPhotos));
    } catch (err: unknown) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'No se pudieron procesar una o más imágenes.'
      );
    } finally {
      setIsProcessing(false);
      inputEl.value = '';
    }
  };

  const handleAddPreset = (url: string) => {
    setUploadError(null);
    if (!url || photos.includes(url)) return;
    if (photos.length >= maxPhotos) {
      setUploadError(`Máximo ${maxPhotos} fotografías por inmueble.`);
      return;
    }
    onChange([...photos, url]);
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= photos.length) return;
    const picked = photos[index];
    const next = [picked, ...photos.filter((_, i) => i !== index)];
    onChange(next);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= photos.length) return;
    const next = [...photos];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChange(next);
  };

  const handleRemove = (index: number) => {
    if (photos.length <= 1) {
      setUploadError('Debe permanecer al menos 1 fotografía de portada.');
      return;
    }
    onChange(photos.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {photos.length} de {maxPhotos} fotos cargadas · La #1 es la portada del
          catálogo y ficha PDF.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Agregar foto de galería de referencia"
            value=""
            onChange={(e) => {
              if (e.target.value) handleAddPreset(e.target.value);
            }}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
          >
            <option value="">+ Agregar foto de referencia...</option>
            {GALLERY_PRESETS.map((preset) => (
              <option
                key={preset.url}
                value={preset.url}
                disabled={photos.includes(preset.url)}
              >
                {preset.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-xs font-semibold text-white cursor-pointer transition-colors">
            {isProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>Optimizando...</span>
              </>
            ) : (
              <>
                <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Subir fotos (múltiples)</span>
              </>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={isProcessing || photos.length >= maxPhotos}
              onChange={handleMultiFileUpload}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          {uploadError}
        </p>
      )}

      {/* Gallery Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {photos.map((url, idx) => (
          <div
            key={`${idx}-${url.slice(0, 48)}`}
            className={`group rounded-xl overflow-hidden border bg-slate-50 flex flex-col ${
              idx === 0
                ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                : 'border-slate-200'
            }`}
          >
            <div className="relative aspect-[4/3] bg-slate-100">
              <PropertyImage src={url} alt={`Foto ${idx + 1}`} />
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-navy-950/75 text-white text-[10px] font-semibold">
                {idx === 0 ? 'Portada #1' : `Foto #${idx + 1}`}
              </span>
            </div>

            <div className="p-1.5 flex items-center justify-between gap-1 bg-white border-t border-slate-100">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Mover a la izquierda"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Mover a la derecha"
                  disabled={idx === photos.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                {idx > 0 && (
                  <button
                    type="button"
                    title="Usar como portada"
                    onClick={() => handleMakeCover(idx)}
                    className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                  >
                    <Star className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="Quitar foto"
                  onClick={() => handleRemove(idx)}
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
