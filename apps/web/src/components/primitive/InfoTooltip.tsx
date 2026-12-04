'use client';

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

export interface InfoTooltipProps {
  /** Concise explanation of what the feature does and how it works */
  text: string;
  /** Accessible label for the trigger button */
  label?: string;
  /** Preferred horizontal popover alignment relative to trigger (auto-clamped to viewport) */
  align?: 'left' | 'center' | 'right';
  /** Preferred vertical placement relative to trigger (auto-flips when near screen edge) */
  position?: 'top' | 'bottom';
  className?: string;
}

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 8;
const MAX_TOOLTIP_WIDTH = 280;

/**
 * Minimalist, Calm Info Tooltip (<InfoTooltip />)
 *
 * Zero decorative icon clutter — uses a subtle typographic "?" indicator
 * that works seamlessly on hover, keyboard focus, and touch tap across
 * both Light and Zero-Neon Dark modes.
 *
 * Uses a viewport-aware fixed portal so the popover never overflows
 * screen edges or gets clipped inside cards/modals/side-columns.
 */
export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  text,
  label = 'Informasi fitur',
  align = 'center',
  position = 'top',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; maxWidth: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    maxWidth: MAX_TOOLTIP_WIDTH,
    ready: false,
  });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const maxWidth = Math.min(MAX_TOOLTIP_WIDTH, Math.max(180, viewportW - VIEWPORT_MARGIN * 2));

    const popW = Math.min(popoverRef.current?.offsetWidth || maxWidth, maxWidth);
    const popH = popoverRef.current?.offsetHeight || 76;

    // Horizontal positioning with strict viewport edge clamping
    let desiredLeft: number;
    if (align === 'left') {
      desiredLeft = triggerRect.left;
    } else if (align === 'right') {
      desiredLeft = triggerRect.right - popW;
    } else {
      desiredLeft = triggerRect.left + triggerRect.width / 2 - popW / 2;
    }
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(desiredLeft, viewportW - popW - VIEWPORT_MARGIN)
    );

    // Vertical positioning with automatic flip if near top or bottom viewport edge
    const spaceAbove = triggerRect.top - VIEWPORT_MARGIN;
    const spaceBelow = viewportH - triggerRect.bottom - VIEWPORT_MARGIN;
    let placeAbove = position === 'top';
    if (placeAbove && spaceAbove < popH + TRIGGER_GAP && spaceBelow > spaceAbove) {
      placeAbove = false;
    } else if (!placeAbove && spaceBelow < popH + TRIGGER_GAP && spaceAbove > spaceBelow) {
      placeAbove = true;
    }

    const desiredTop = placeAbove
      ? triggerRect.top - popH - TRIGGER_GAP
      : triggerRect.bottom + TRIGGER_GAP;

    const clampedTop = Math.max(
      VIEWPORT_MARGIN,
      Math.min(desiredTop, viewportH - popH - VIEWPORT_MARGIN)
    );

    setCoords({
      top: Math.round(clampedTop),
      left: Math.round(clampedLeft),
      maxWidth,
      ready: true,
    });
  }, [align, position]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, text, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              maxWidth: `${coords.maxWidth}px`,
              width: 'max-content',
              zIndex: 9999,
              visibility: coords.ready ? 'visible' : 'hidden',
            }}
            className="focient-info-popover p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-normal leading-relaxed shadow-md pointer-events-none whitespace-normal break-words text-left"
          >
            {text}
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={wrapperRef}
      className={`relative inline-flex items-center shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={label}
        aria-expanded={open}
        className="focient-info-trigger w-4 h-4 rounded-full border border-slate-300 text-slate-500 hover:border-blue-500 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-[10px] font-bold leading-none inline-flex items-center justify-center transition-colors cursor-help select-none"
      >
        ?
      </button>
      {popoverNode}
    </div>
  );
};
