import { useEffect, useRef, useState } from 'react';

// Lazy-loaded thumbnail from a Blob, via IntersectionObserver and an object URL.
export default function Thumb({ blob, alt, className = '' }) {
  const ref = useRef(null);
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) return undefined;
    let u = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !u) { u = URL.createObjectURL(blob); setUrl(u); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => { io.disconnect(); if (u) URL.revokeObjectURL(u); };
  }, [blob]);
  return (
    <span ref={ref} className={`thumb ${className}`}>
      {url ? <img src={url} alt={alt} width="320" height="180" draggable="false" /> : <span className="thumb-empty" aria-hidden="true" />}
    </span>
  );
}
