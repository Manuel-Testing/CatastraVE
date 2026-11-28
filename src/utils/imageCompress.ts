/**
 * Resizes and compresses a user-selected image file in the browser before upload
 * so property uploads stay fast (~100-180 KB) even on Venezuelan mobile networks.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w <= 0 || h <= 0) {
          reject(new Error('La imagen seleccionada no es válida.'));
          return;
        }

        if (w > maxDimension || h > maxDimension) {
          const ratio = Math.min(maxDimension / w, maxDimension / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen en este navegador.'));
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      } catch {
        reject(new Error('Error al optimizar la imagen.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer el archivo de imagen seleccionado.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Resizes an agency logo keeping PNG transparency intact so it looks crisp on
 * both dark navbars and white PDF sheets.
 */
export async function compressLogoFile(
  file: File,
  maxDimension = 512
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/svg+xml') {
      reject(
        new Error(
          'Por seguridad, sube el logo en formato PNG, JPG o WebP (no SVG).'
        )
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w <= 0 || h <= 0) {
          reject(new Error('El logo seleccionado no es válido.'));
          return;
        }

        if (w > maxDimension || h > maxDimension) {
          const ratio = Math.min(maxDimension / w, maxDimension / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar el logo en este navegador.'));
          return;
        }

        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        reject(new Error('Error al optimizar el logo de la agencia.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer el archivo del logo.'));
    };

    img.src = objectUrl;
  });
}
