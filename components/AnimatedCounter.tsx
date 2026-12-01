
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { memo } from 'react';

interface AnimatedCounterProps {
  from?: number;
  to: number | string;
  className?: string;
}

const AnimatedCounter: React.FC<AnimatedCounterProps> = memo(({ to, className = '' }) => {
  useAppLanguage();
  return (
    <p className={`text-3xl font-bold text-current leading-none tracking-tight ${className}`}>
      {tr(to)}
    </p>
  );
});

AnimatedCounter.displayName = 'AnimatedCounter';

export default AnimatedCounter;
