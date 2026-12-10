import React, { useEffect, useState } from 'react';

interface FormulaChip {
  text: string;
  top: string;
  left: string;
  dur: string;
  delay: string;
  accent?: 'blue' | 'orange';
}

const FORMULAS: FormulaChip[] = [
  { text: 'E = mc²', top: '12%', left: '8%', dur: '10s', delay: '0s', accent: 'blue' },
  { text: '∇ · E = ρ / ε₀', top: '18%', left: '78%', dur: '12s', delay: '1.2s', accent: 'orange' },
  { text: '∫ eˣ dx = eˣ + C', top: '34%', left: '14%', dur: '11s', delay: '2.1s', accent: 'orange' },
  { text: 'PV = nRT', top: '28%', left: '84%', dur: '9.5s', delay: '0.6s', accent: 'blue' },
  { text: 'F = G · m₁m₂ / r²', top: '54%', left: '6%', dur: '13s', delay: '1.8s', accent: 'blue' },
  { text: 'λ = h / p', top: '62%', left: '80%', dur: '10.5s', delay: '0.4s', accent: 'orange' },
  { text: 'iℏ ∂ψ/∂t = Ĥψ', top: '78%', left: '12%', dur: '12.5s', delay: '2.6s', accent: 'blue' },
  { text: 'ΔG = ΔH − TΔS', top: '82%', left: '74%', dur: '11.5s', delay: '1.4s', accent: 'orange' },
  { text: 'e^(iπ) + 1 = 0', top: '44%', left: '46%', dur: '14s', delay: '0.9s', accent: 'blue' },
];

export const SciBackground: React.FC<{ showParticles?: boolean }> = ({ showParticles = true }) => {
  const [paused, setPaused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  useEffect(() => {
    const onVisChange = () => {
      setPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  if (!showParticles) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none fixed inset-0 overflow-hidden z-0 ${
        paused ? 'np-motion-paused' : ''
      }`}
    >
      {FORMULAS.map((f, idx) => (
        <span
          key={f.text}
          style={
            {
              top: f.top,
              left: f.left,
              '--np-float-dur': f.dur,
              '--np-float-delay': f.delay,
            } as React.CSSProperties
          }
          className={`np-formula-item absolute font-mono font-semibold tracking-wide text-xs sm:text-sm whitespace-nowrap ${
            idx > 5 ? 'hidden sm:inline-block' : ''
          } ${
            f.accent === 'orange'
              ? 'text-[#F37021]/15 dark:text-orange-400/20'
              : 'text-[#0072BC]/15 dark:text-sky-400/20'
          }`}
        >
          {f.text}
        </span>
      ))}
    </div>
  );
};

export default SciBackground;
