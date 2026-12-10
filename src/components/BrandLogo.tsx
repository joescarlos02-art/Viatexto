import React from 'react';
import BRAND_LOGO_LIGHT from '../assets/images/viatexto_brand_light_bronze.png';
import BRAND_LOGO_DARK from '../assets/images/viatexto_brand_dark_gold.png';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-12 sm:h-14 w-auto object-contain' }: BrandLogoProps) {
  return (
    <>
      <img
        src={BRAND_LOGO_LIGHT}
        alt="Via_texto — Plataforma de Roteiro"
        className={`${className} block dark:hidden`}
      />
      <img
        src={BRAND_LOGO_DARK}
        alt="Via_texto — Plataforma de Roteiro"
        className={`${className} hidden dark:block`}
      />
    </>
  );
}
