'use client';
import React, { useId } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import styles from './select-menu.module.css';

/** Po otevření odroluje k vybrané položce, až je seznam umístěný; posouvá jen seznam, ne stránku. */
const reveal = (item: HTMLElement | null) => {
  if (item) setTimeout(() => {
    const list = item.closest<HTMLElement>('[role="menu"]');
    if (list) list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  }, 30);
};

/** Výběr jedné hodnoty s vysouvacím seznamem v barvách modulu; popisky přicházejí už přeložené. */
export function SelectMenu({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const current = options.find(option => option.value === value)?.label ?? '—';
  return <div className={styles.field}>
    <span id={id} className={styles.label}>{label}</span>
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        {/* Bez aria-label: tlačítka s ním v postranním sloupci vypadají jako dny kalendáře. */}
        <button type="button" className={styles.trigger} aria-labelledby={`${id} ${id}-value`}>
          <span id={`${id}-value`}>{current}</span><ChevronDown size={15} aria-hidden="true" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={styles.list} align="start" sideOffset={5} collisionPadding={10} loop aria-labelledby={id}>
          <Menu.RadioGroup value={value} onValueChange={onChange}>
            {options.map(option => <Menu.RadioItem key={option.value} value={option.value} className={styles.option} ref={option.value === value ? reveal : undefined}>
              <span>{option.label}</span>{option.value === value && <Check size={14} aria-hidden="true" />}
            </Menu.RadioItem>)}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  </div>;
}
