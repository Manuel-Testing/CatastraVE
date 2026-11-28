import { memo, useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';

interface PropertyImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export const PropertyImage = memo(function PropertyImage({
  src,
  alt,
  className = '',
  priority = false,
}: PropertyImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-slate-800 text-slate-300 p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Building2
          className="w-10 h-10 text-emerald-400 mb-2 opacity-80"
          strokeWidth={1.5}
        />
        <span className="text-xs font-medium text-slate-200 line-clamp-2 max-w-[200px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`object-cover w-full h-full ${className}`}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
    />
  );
});
