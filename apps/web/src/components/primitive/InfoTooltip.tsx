'use client';

import React, { useState, useRef, useEffect } from 'react';

export interface InfoTooltipProps {
  /** Concise explanation of what the feature does and how it works */
  text: string;
  /** Accessible label for the trigger button */
  label?: string;
  /** Horizontal popover alignment relative to trigger */
  align?: 'left' | 'center' | 'right';
  /** Vertical placement relative to trigger */
  position?: 'top' | 'bottom';
  className?: string;
}

/**
 * Minimalist, Calm Info Tooltip (<InfoTooltip />)
 *
 * Zero decorative icon clutter — uses a subtle typographic "?" indicator
 * that works seamlessly on hover, keyboard focus, and touch tap across
 * both Light and Zero-Neon Dark modes.
 */
export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  text,
  label = 'Informasi fitur',
  align = 'center',
  position = 'top',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const positionClass =
    position === 'bottom'
      ? 'top-full mt-2'
      : 'bottom-full mb-2';

  return (
    <div
      ref={wrapperRef}
      className={`relative inline-flex items-center shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={label}
        aria-expanded={open}
        className="w-4 h-4 rounded-full border border-slate-300 text-slate-500 hover:border-blue-500 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-[10px] font-bold leading-none inline-flex items-center justify-center transition-colors cursor-help select-none"
      >
        ?
      </button>

      {open && (
        <div
          role="tooltip"
          className={`focient-info-popover absolute z-50 ${positionClass} ${alignClass} w-64 sm:w-72 p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-normal leading-relaxed shadow-md pointer-events-none whitespace-normal text-left animate-fade-in`}
        >
          {text}
        </div>
      )}
    </div>
  );
};
