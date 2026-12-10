import React from 'react';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  mirror?: boolean;
  onClick?: () => void;
  id?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = '',
  hover = true,
  onClick,
  id,
}) => {
  return (
    <div
      id={id}
      onClick={onClick}
      className={`
        relative rounded-2xl
        border border-slate-200/90 dark:border-slate-800
        bg-white dark:bg-[#111827]
        text-slate-900 dark:text-slate-100
        shadow-xs
        ${hover ? 'hover:border-[#0072BC]/40 dark:hover:border-slate-700 hover:shadow-sm' : ''}
        ${onClick ? 'cursor-pointer' : ''}
        transition-colors duration-150
        ${className}
      `}
    >
      {children}
    </div>
  );
};
export default GlassCard;
