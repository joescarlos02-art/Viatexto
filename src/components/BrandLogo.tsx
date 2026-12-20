import React from 'react';
import BRAND_LOGO_LIGHT from '../assets/images/viatexto_brand_light_bronze.png';
import BRAND_LOGO_DARK from '../assets/images/viatexto_brand_dark_gold.png';

interface BrandLogoProps {
  className?: string;
  darkMode?: boolean;
}

export function BrandLogo({
  className = 'h-12 sm:h-14 w-auto object-contain',
  darkMode,
}: BrandLogoProps) {
  if (typeof darkMode === 'boolean') {
    return (
      <img
        src={darkMode ? BRAND_LOGO_DARK : BRAND_LOGO_LIGHT}
        alt="Via_texto — Plataforma de Roteiro"
        decoding="async"
        className={className}
      />
    );
  }

  return (
    <>
      <img
        src={BRAND_LOGO_LIGHT}
        alt="Via_texto — Plataforma de Roteiro"
        decoding="async"
        className={`${className} block dark:hidden`}
      />
      <img
        src={BRAND_LOGO_DARK}
        alt="Via_texto — Plataforma de Roteiro"
        decoding="async"
        className={`${className} hidden dark:block`}
      />
    </>
  );
}
