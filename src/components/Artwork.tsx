import React, { useState } from 'react';
import { Disc3 } from 'lucide-react';
import { DEFAULT_LOCAL_ARTWORK } from '../lib/format';

interface ArtworkProps {
  src?: string;
  alt: string;
  sizeClass?: string;
  roundedClass?: string;
  isLocalFallback?: boolean;
}

export function Artwork({
  src,
  alt,
  sizeClass = 'w-12 h-12',
  roundedClass = 'rounded-lg',
  isLocalFallback = false,
}: ArtworkProps) {
  const [failed, setFailed] = useState(false);
  const resolved = !failed && src ? src : isLocalFallback ? DEFAULT_LOCAL_ARTWORK : undefined;

  return (
    <div
      className={`${sizeClass} ${roundedClass} relative overflow-hidden bg-[#18181D] border border-white/[0.06] shrink-0 flex items-center justify-center`}
    >
      {resolved ? (
        <img
          src={resolved}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#1C1C22] to-[#0B0B0E] flex items-center justify-center">
          <Disc3 className="w-1/2 h-1/2 text-[#52525B]" strokeWidth={1.5} />
        </div>
      )}
    </div>
  );
}
