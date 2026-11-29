import React, { useEffect, useState } from 'react';

export default function DishImage({
  src,
  alt,
  className = '',
  wrapperClassName = '',
  loading = 'lazy',
  soldOut = false,
  children = null,
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <div className={`dish-image-fallback ${wrapperClassName}`} role="img" aria-label={alt || 'Dish image unavailable'}><span aria-hidden="true">✽</span></div>;
  }

  return (
    <div className={`relative overflow-hidden bg-[#F3E9DA] ${wrapperClassName}`}>
      <img
        src={src}
        alt={alt}
        loading={loading}
        onError={() => setFailed(true)}
        className={`${className} ${soldOut ? 'grayscale opacity-65' : ''}`}
      />
      {children}
    </div>
  );
}
