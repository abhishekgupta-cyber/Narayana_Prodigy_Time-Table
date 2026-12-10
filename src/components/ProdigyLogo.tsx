import React from 'react';
import { Logo } from './Logo';

export interface ProdigyLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  withTagline?: boolean;
  taglineText?: string;
}

export const ProdigyLogo: React.FC<ProdigyLogoProps> = ({
  className = '',
  size = 'md',
  showText = true
}) => {
  const heightMap = {
    sm: 30,
    md: 40,
    lg: 54,
    xl: 72
  };

  return (
    <Logo
      variant={showText ? 'full' : 'compact'}
      height={heightMap[size] || 40}
      className={className}
    />
  );
};

export const NptrLogo = ProdigyLogo;
export default ProdigyLogo;
