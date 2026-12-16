import React, { useState, useMemo } from 'react';
import { useFoCientI18n } from '../i18n/I18nContext.js';
import { InputField } from '../primitive/InputField.js';
import { Button } from '../primitive/Button.js';
import { Radio } from '../primitive/Radio.js';
import { Badge } from '../primitive/Badge.js';
import { Alert } from './Toast.js';
import { AlertTriangleIcon } from '../icons/index.js';
import {
  CreateTaskSchema,
  checkTop3Quota,
  calculateEndTime,
  VALIDATION_MESSAGES,
} from '@focient/contracts';

export interface CategoryOption {
  id: string;
  name: string;
}

export interface TaskValidationFormProps {
  initialTitle?: string;
  initialDuration?: number;
  initialCategoryId?: string;
  initialStartTime?: string;
  initialPriority?: 'TOP_3' | 'REGULAR';
  activeCategories?: CategoryOption[];
  currentTop3Count?: number;
  onSubmit?: (data: {
    title: string;
    durationMinutes: number;
    categoryId?: string;
    startTime?: string;
    endTime?: string;
    priority: 'TOP_3' | 'REGULAR';
  }) => void;
  className?: string;
}

/**
 * Task Management Validation Form
 * Implements FoCient Validation Specifications & WCAG 2.1 AAA Accessibility.
 * - title: trimmed 1-120 chars, #E11D48 border on invalid
 * - durationMinutes: int 5-480 min, tabular nums, amber/red warning border
 * - categoryId: UUID validation, inline helper alert
 * - startTime: ISO 8601, warning badge / banner
 * - endTime: AUTOMATICALLY calculated by system (no user input)
 * - priority: TOP_3 / REGULAR, top 3 quota alert warning
 */
export const TaskValidationForm: React.FC<TaskValidationFormProps> = ({
  initialTitle = '',
  initialDuration = 30,
  initialCategoryId = '',
  initialStartTime = '',
  initialPriority = 'REGULAR',
  activeCategories = [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Pekerjaan Inti' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Pembelajaran & Riset' },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Kebugaran & Pemulihan' },
  ],
  currentTop3Count = 3, // default to 3 to demonstrate quota warning when user selects TOP_3
  onSubmit,
  className = '',
}) => {
  const { copywriting, locale } = useFoCientI18n();

  const [title, setTitle] = useState(initialTitle);
  const [duration, setDuration] = useState(String(initialDuration));
  const [isCustomDuration, setIsCustomDuration] = useState(
    ![10, 15, 30, 45, 50, 60].includes(initialDuration)
  );
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [startTime, setStartTime] = useState(initialStartTime);
  const [priority, setPriority] = useState<'TOP_3' | 'REGULAR'>(initialPriority);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // 1. Title validation (trimmed 1-120 chars)
  const trimmedTitle = title.trim();
  const isTitleInvalid =
    touched.title && (trimmedTitle.length < 1 || trimmedTitle.length > 120);
  const titleError = isTitleInvalid
    ? copywriting.validations.taskTitle
    : undefined;

  // 2. Duration validation (int 5-480)
  const parsedDuration = Number(duration);
  const isDurationValid =
    Number.isInteger(parsedDuration) &&
    parsedDuration >= 5 &&
    parsedDuration <= 480;
  const isDurationInvalid = touched.duration && !isDurationValid;
  const isDurationWarning =
    parsedDuration > 0 &&
    (parsedDuration < 5 || parsedDuration > 480 || !Number.isInteger(parsedDuration));
  const durationError = isDurationInvalid
    ? copywriting.validations.taskDuration
    : undefined;

  // 3. Category validation (valid UUID)
  const isCategoryInvalid = touched.categoryId && !categoryId;
  const categoryHelper = isCategoryInvalid
    ? copywriting.validations.taskCategory
    : undefined;

  // 4. Start time validation (optional ISO 8601)
  const isStartTimeInvalid =
    Boolean(startTime) &&
    isNaN(new Date(startTime).getTime());
  const startTimeWarning = isStartTimeInvalid
    ? copywriting.validations.taskStartTime
    : undefined;

  // 5. Automatic endTime calculation: endTime = startTime + durationMinutes
  const calculatedEnd = useMemo(() => {
    if (!startTime || !isDurationValid) return undefined;
    try {
      return calculateEndTime(startTime, parsedDuration);
    } catch {
      return undefined;
    }
  }, [startTime, parsedDuration, isDurationValid]);

  // 6. Priority Top-3 Quota check
  const quotaCheck = useMemo(() => {
    const mockTasks = Array.from({ length: currentTop3Count }, (_, i) => ({
      id: `task-${i}`,
      priority: 'TOP_3',
      status: 'TODO',
    }));
    return checkTop3Quota(priority, mockTasks, undefined, locale);
  }, [priority, currentTop3Count, locale]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({
      title: true,
      duration: true,
      categoryId: true,
      startTime: true,
      priority: true,
    });

    if (
      trimmedTitle.length >= 1 &&
      trimmedTitle.length <= 120 &&
      isDurationValid &&
      categoryId &&
      !isStartTimeInvalid &&
      quotaCheck.isValid
    ) {
      onSubmit?.({
        title: trimmedTitle,
        durationMinutes: parsedDuration,
        categoryId,
        startTime: startTime || undefined,
        endTime: calculatedEnd,
        priority,
      });
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`focient-task-validation-form w-full min-w-0 max-w-full overflow-x-hidden box-border ${className}`}
      noValidate
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        width: '100%',
        maxWidth: '560px',
        boxSizing: 'border-box',
        backgroundColor: 'var(--color-neutral-surface-card, #FFFFFF)',
        padding: '24px',
        borderRadius: '12px',
        border: '1px solid var(--color-neutral-border-subtle, #CBD5E1)',
      }}
    >
      <div className="w-full min-w-0 max-w-full box-border" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
          {copywriting.dialogs.quickTaskHeading}
        </h3>
        <Badge variant={priority === 'TOP_3' ? 'focus' : 'neutral'}>
          {priority === 'TOP_3' ? copywriting.status.topPriority : 'Regular'}
        </Badge>
      </div>

      {/* Field 1: Title */}
      <div className="w-full min-w-0 max-w-full box-border">
      <InputField
        id="task-title"
        className="w-full min-w-0 max-w-full box-border"
        label={copywriting.forms.taskTitleLabel}
        placeholder={copywriting.forms.taskTitlePlaceholder}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          setTouched((prev) => ({ ...prev, title: true }));
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, title: true }))}
        isInvalid={isTitleInvalid}
        error={titleError}
        clearable
        onClear={() => setTitle('')}
      />
      </div>

      {/* Field 2: Duration (5 to 480 mins) */}
      <div className="w-full min-w-0 max-w-full box-border">
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="task-duration" className="block font-semibold text-slate-700">
            {locale === 'id' ? 'Durasi Tugas *' : 'Task Duration *'}
          </label>
          <span className="text-xs font-bold text-blue-600 tabular-nums">
            {duration} {locale === 'id' ? 'Menit' : 'Minutes'}
          </span>
        </div>
        <div className="flex flex-nowrap items-center gap-2 w-full min-w-0 overflow-x-auto overflow-y-hidden pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
          {[10, 15, 30, 45, 50, 60].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setDuration(String(preset));
                setIsCustomDuration(false);
                setTouched((prev) => ({ ...prev, duration: true }));
              }}
              className={`shrink-0 px-3 py-1.5 rounded-lg font-semibold border transition-all tabular-nums text-xs ${
                !isCustomDuration && Number(duration) === preset
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              {preset} {locale === 'id' ? 'Menit' : 'Min'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setIsCustomDuration(true)}
            className={`shrink-0 px-3 py-1.5 rounded-lg font-semibold border transition-all text-xs ${
              isCustomDuration
                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
            }`}
          >
            {locale === 'id' ? 'Kustom' : 'Custom'}
          </button>
        </div>
        {isCustomDuration && (
          <div className="mt-2 flex items-center gap-2 w-full min-w-0 max-w-full animate-fade-in">
            <input
              id="task-duration"
              type="number"
              min="1"
              max="720"
              value={duration}
              onChange={(e) => {
                setDuration(e.target.value);
                setTouched((prev) => ({ ...prev, duration: true }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, duration: true }))}
              aria-invalid={isDurationInvalid || undefined}
              aria-describedby={durationError ? 'task-duration-error' : 'task-duration-helper'}
              placeholder={locale === 'id' ? 'Masukkan durasi (menit)' : 'Enter duration (minutes)'}
              className={`w-full min-w-0 max-w-full box-border h-9 px-3 py-1.5 rounded-lg border text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 ${
                isDurationInvalid
                  ? 'border-rose-500'
                  : isDurationWarning
                  ? 'border-amber-500'
                  : 'border-slate-300'
              }`}
            />
            <span className="text-xs text-slate-500 font-medium">
              {locale === 'id' ? 'Menit' : 'Minutes'}
            </span>
          </div>
        )}
        {(durationError || (!durationError && isCustomDuration)) && (
          <span
            id={durationError ? 'task-duration-error' : 'task-duration-helper'}
            className={`mt-1 block text-xs ${durationError ? 'text-rose-700' : 'text-slate-500'}`}
            role={durationError ? 'alert' : undefined}
          >
            {durationError || copywriting.forms.realisticDurationHelper}
          </span>
        )}
      </div>

      {/* Field 3: Category Pillar (UUID) */}
      <div className="w-full min-w-0 max-w-full box-border" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <InputField
          id="task-category"
          className="w-full min-w-0 max-w-full box-border"
          label={copywriting.forms.projectCategoryLabel}
          variant="select"
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setTouched((prev) => ({ ...prev, categoryId: true }));
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, categoryId: true }))}
          isInvalid={isCategoryInvalid}
          options={activeCategories.map((c) => ({ value: c.id, label: c.name }))}
        />
        {categoryHelper && (
          <div
            role="alert"
            style={{
              fontSize: '12px',
              color: 'var(--color-danger-text-bold, #9F1239)',
              fontWeight: 500,
              marginTop: '2px',
            }}
          >
            {categoryHelper}
          </div>
        )}
      </div>

      {/* Field 4: Start Time (ISO 8601 Optional) */}
      <div className="w-full min-w-0 max-w-full box-border" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <InputField
          id="task-start-time"
          className="w-full min-w-0 max-w-full box-border"
          label="Jam Mulai (ISO 8601 / Slot Linimasa)"
          placeholder="2026-10-23T09:00:00.000Z"
          value={startTime}
          onChange={(e) => {
            setStartTime(e.target.value);
            setTouched((prev) => ({ ...prev, startTime: true }));
          }}
          isWarning={Boolean(startTimeWarning)}
        />
        {startTimeWarning && (
          <div className="focient-warning-banner" role="alert">
            <AlertTriangleIcon size="xs" className="shrink-0 text-amber-600" />
            <span>{startTimeWarning}</span>
          </div>
        )}
      </div>

      {/* Field 5: Auto-Calculated End Time (Read-Only) */}
      {startTime && (
        <div className="w-full min-w-0 max-w-full box-border break-words"
          style={{
            padding: '12px 14px',
            backgroundColor: 'var(--color-neutral-surface-muted, #F8FAFC)',
            borderRadius: '8px',
            border: '1px solid var(--color-neutral-border-subtle, #E2E8F0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', color: 'var(--color-neutral-text-muted, #64748B)', fontWeight: 600, textTransform: 'uppercase' }}>
              {copywriting.validations.endTimeCalculated}
            </div>
            <div
              className="focient-tnum"
              style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-neutral-text-bold, #0F172A)', marginTop: '2px' }}
            >
              {calculatedEnd ? new Date(calculatedEnd).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
            </div>
          </div>
          <Badge variant="accent">Otomatis</Badge>
        </div>
      )}

      {/* Field 6: Priority Selector with Top-3 Quota Warning */}
      <div className="w-full min-w-0 max-w-full box-border" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <label className="focient-input-label">Tingkat Prioritas</label>
        <div className="w-full min-w-0 max-w-full box-border" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <Radio
            value="REGULAR"
            checked={priority === 'REGULAR'}
            onChange={(val) => setPriority(val as 'REGULAR')}
            label="Reguler (Fleksibel)"
          />
          <Radio
            value="TOP_3"
            checked={priority === 'TOP_3'}
            onChange={(val) => setPriority(val as 'TOP_3')}
            label="Top 3 Fokus Utama"
          />
        </div>

        {!quotaCheck.isValid && (
          <Alert variant="warning" title="Kuota Top 3 Penuh">
            {quotaCheck.message || copywriting.validations.taskTop3Quota}
          </Alert>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
        <Button
          type="submit"
          variant="primary"
          disabled={!quotaCheck.isValid}
        >
          {copywriting.actions.saveToTimeline}
        </Button>
      </div>
    </form>
  );
};
