import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { filterPopoverCss } from '@/src/styles/filterPopover.webStyles';
import type { FilterPopoverProps } from './FilterPopover';

const gap = 5;
const inset = 8;
const focusable = 'button:not([disabled]),[role="button"]:not([aria-disabled="true"]),input:not([disabled])';

export function FilterPopover({ label, caption, children, minWidth = 184, disabled }: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback((restore = true) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const anchor = trigger.current;
    const menu = panel.current;
    if (!open || !anchor || !menu) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const viewport = document.documentElement;
      if (rect.bottom <= 0 || rect.top >= viewport.clientHeight || rect.right <= 0 || rect.left >= viewport.clientWidth) {
        close(false);
        return;
      }
      const width = Math.min(viewport.clientWidth - inset * 2, Math.max(rect.width, minWidth));
      const below = Math.max(0, viewport.clientHeight - rect.bottom - gap - inset);
      const above = Math.max(0, rect.top - gap - inset);
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.max(inset, Math.min(rect.left, viewport.clientWidth - width - inset))}px`;
      const desired = Math.min(menu.scrollHeight + 2, 330);
      const flip = below < desired && above > below;
      const height = Math.min(desired, flip ? above : below);
      menu.style.maxHeight = `${height}px`;
      menu.style.top = `${flip ? rect.top - gap - height : rect.bottom + gap}px`;
    };
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(menu) && !path.includes(anchor)) close(false);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    place();
    (menu.querySelector<HTMLElement>('input, [aria-selected="true"], [aria-checked="true"]')
      ?? menu.querySelector<HTMLElement>(focusable) ?? menu).focus();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', keyboard);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : undefined;
    observer?.observe(anchor);
    observer?.observe(menu.firstElementChild ?? menu);
    return () => {
      if (menu.contains(document.activeElement) && anchor.isConnected) anchor.focus();
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', keyboard);
    };
  }, [open, minWidth, close]);

  return <>
    <style>{filterPopoverCss}</style>
    <button ref={trigger} type="button" className="fnb-filter-trigger" aria-label={label} aria-expanded={open}
      aria-haspopup="dialog" aria-controls={open ? id : undefined} disabled={disabled}
      onClick={() => setOpen(!open)} onKeyDown={event => {
        if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true); }
      }}><span>{caption}</span><span aria-hidden="true">⌄</span></button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-label={label} tabIndex={-1} className="fnb-filter-panel"
      onKeyDown={event => {
        const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
        if (!keys.includes(event.key) || (event.target as HTMLElement).tagName === 'INPUT') return;
        const controls = [...(panel.current?.querySelectorAll<HTMLElement>(focusable) ?? [])];
        if (!controls.length) return;
        event.preventDefault();
        const index = controls.indexOf(event.target as HTMLElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 :
          event.key === 'ArrowDown' ? (index + 1) % controls.length : (index <= 0 ? controls.length - 1 : index - 1);
        controls[next].focus();
      }}><div className="fnb-filter-content">{children(() => setOpen(false))}</div></div>, document.body)}
  </>;
}
