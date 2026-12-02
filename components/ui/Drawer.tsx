'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import * as React from 'react';
import { Drawer as Vaul } from 'vaul';
import { cn } from '@/lib/utils';

/**
 * Mobilní bottom-sheet (vaul) — nativně působící vysouvací panel zdola s
 * táhnutím prstem k zavření. Ideální pro detail sálu na telefonu.
 *
 * @example
 *   <Drawer open={open} onOpenChange={setOpen} title="Sál 3">
 *     …obsah…
 *   </Drawer>
 */
interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  /** Výška panelu jako podíl výšky obrazovky (0–1). Výchozí auto dle obsahu. */
  className?: string;
}

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onOpenChange,
  children,
  title,
  className,
}) => { useAppLanguage(); return (
  <Vaul.Root open={open} onOpenChange={onOpenChange}>
    <Vaul.Portal>
      <Vaul.Overlay className="app-dialog-backdrop fixed inset-0 z-[90]" />
      <Vaul.Content
        className={cn(
          'fixed bottom-0 left-0 right-0 z-[95] flex flex-col',
          'app-dialog-surface app-dialog-bottom-sheet max-h-[92dvh] outline-none',
          className,
        )}
      >
        {/* úchyt pro táhnutí */}
        <div className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-[var(--dialog-line)]" />
        {tr(title && (
          <Vaul.Title className="px-5 pt-2 pb-3 text-lg font-bold text-white">
            {tr(title)}
          </Vaul.Title>
        ))}
        <div className="overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {tr(children)}
        </div>
      </Vaul.Content>
    </Vaul.Portal>
  </Vaul.Root>
); };
