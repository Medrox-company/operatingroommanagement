import type { CSSProperties } from 'react';

export function wrapCarouselIndex(index: number, count: number) {
  return ((index % count) + count) % count;
}

export function carouselPlacement(index: number, activeIndex: number, count: number) {
  let distance = index - activeIndex;
  if (distance > count / 2) distance -= count;
  if (distance < -count / 2) distance += count;

  const depth = Math.abs(distance);
  const visible = depth <= 4;
  const style: CSSProperties = {
    transform: `translate3d(calc(${distance} * var(--carousel-step)), ${depth * 9}px, ${-depth * 118}px) rotateY(${distance * -11}deg) scale(${Math.max(0.68, 1 - depth * 0.095)})`,
    opacity: visible ? Math.max(0.18, 1 - depth * 0.18) : 0,
    filter: `brightness(${Math.max(0.42, 1 - depth * 0.13)})`,
    zIndex: 20 - depth,
    pointerEvents: visible ? 'auto' : 'none',
  };
  return { depth, visible, style };
}
