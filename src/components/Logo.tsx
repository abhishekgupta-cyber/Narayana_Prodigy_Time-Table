import React from 'react';

export interface LogoProps {
  variant?: 'full' | 'compact';
  height?: number;
  className?: string;
  surface?: 'auto' | 'dark' | 'light';
}

export const LOGO_ASSET_SRC = '/assets/logo.png';

export const Logo: React.FC<LogoProps> = ({
  variant = 'full',
  height = 40,
  className = '',
  surface = 'auto'
}) => {
  const desktopHeight = variant === 'compact' ? Math.min(height, 34) : height;
  const mobileHeight =
    desktopHeight <= 24
      ? desktopHeight
      : desktopHeight <= 48
      ? Math.max(28, Math.min(desktopHeight, 32))
      : Math.round(desktopHeight * 0.72);

  const surfaceClass =
    surface === 'light'
      ? 'np-logo-wrap-light'
      : surface === 'dark'
      ? 'np-logo-wrap-dark'
      : 'np-logo-wrap-auto';

  const compactPaddingClass =
    variant === 'compact' && desktopHeight < 22 ? 'np-logo-wrap-tight' : '';

  return (
    <span
      className={`np-logo-wrap ${surfaceClass} ${compactPaddingClass} ${className}`.trim()}
      style={
        {
          '--np-logo-h': `${desktopHeight}px`,
          '--np-logo-h-mobile': `${mobileHeight}px`
        } as React.CSSProperties
      }
    >
      <img
        src={LOGO_ASSET_SRC}
        alt="Narayana Prodigy"
        draggable={false}
        className="np-logo-img"
      />
    </span>
  );
};

export default Logo;
