import React from 'react';

const TICKS = Array.from({ length: 60 }, (_, index) => index);

/**
 * Ciferník načítání: šedesát dílků se rozsvěcí podle skutečně načtených záznamů.
 * Obíhající záře jen ukazuje, že se načítá; procenta neposouvá. Bez známého počtu běží vlna a číslo chybí.
 * Je to obyčejná funkce, ne komponenta: oba preloadery ji vkládají přímo do svého stromu.
 */
export function loaderDial(percent: number | null) {
  const lit = percent === null ? 0 : Math.round(percent / 100 * TICKS.length);
  return <div className="stats-performance-loader-ring" data-state={percent === null ? 'waiting' : percent === 100 ? 'done' : 'loading'}>
    <span className="stats-performance-loader-glow" aria-hidden="true" />
    <span className="stats-performance-loader-comet" aria-hidden="true" />
    <span className="stats-performance-loader-orbit" aria-hidden="true">
      <svg viewBox="0 0 128 128" focusable="false">
        <circle className="stats-performance-loader-track" cx="64" cy="64" r="59" fill="none" strokeWidth="1.5" />
        <circle className="stats-performance-loader-arc" cx="64" cy="64" r="59" fill="none" strokeWidth="2.5" strokeLinecap="round"
          pathLength="100" strokeDasharray="100" strokeDashoffset={100 - (percent ?? 0)} transform="rotate(-90 64 64)" />
        <g className="stats-performance-loader-ticks">{TICKS.map(index => <line key={index} x1="64" y1="12" x2="64" y2={index % 5 === 0 ? 21 : 18} strokeWidth="1.8" strokeLinecap="round"
          transform={`rotate(${index * 6} 64 64)`} data-on={index < lit || undefined} style={{ '--i': index } as React.CSSProperties} />)}</g>
        {percent !== null && percent > 0 && <g className="stats-performance-loader-head" style={{ transform: `rotate(${percent * 3.6}deg)` }}><circle cx="64" cy="5" r="3.2" /></g>}
      </svg>
    </span>
    <span className="stats-performance-loader-value" aria-hidden="true">
      {percent === null ? <span className="stats-performance-loader-dots"><i /><i /><i /></span>
        : <span className="stats-performance-loader-number">{percent}<span className="stats-performance-loader-percent">%</span></span>}
    </span>
  </div>;
}
