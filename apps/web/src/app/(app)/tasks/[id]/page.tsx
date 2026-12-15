'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  useFocient,
  FocusType,
  RecurrencePattern,
  RecurringEditScope,
  resolveCategoryFocusType,
  resolveCategoryScheduleWindow,
} from '../../../../state/focient-store';
import {
  ArrowLeftIcon,
  ClockIcon,
  CalendarIcon,
  PencilIcon,
  TrashIcon,
  CheckIcon,
  RepeatIcon,
} from '../../../../components/icons';
import { TimePicker24 } from '../../../../components/primitive/TimePicker24';
import { DatePickerField } from '../../../../components/primitive/DatePickerField';
import { ActiveTaskElapsedText } from '../../../../components/organism/ActiveFocusBar';
import {
  formatCurrentDate,
  formatToDisplayDate,
  isTimeOverlappingQuietHours,
  isValidTime24,
  normalizeTime24Input,
  normalizeToISODate,
  parseTime24ToMinutes,
  projectTaskForDate,
} from '../../../../lib/date-utils';
import { evaluateTaskExecution } from '../../../../lib/execution-analytics';
import {
  findScheduleConflictUsingRecurrence,
  getLinkablePredecessorTasks,
  resolveLinkedFieldsForSubmit,
} from '../../../../lib/task-form-utils';

const TASK_DURATION_PRESETS = [10, 15, 30, 45, 50, 60] as const;
const REST_BUFFER_PRESETS = [5, 10, 15, 30, 45] as const;

export default function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [resolvedId, setResolvedId] = useState<string>('');

  useEffect(() => {
    let active = true;
    params.then((p) => {
      if (active && p?.id) setResolvedId(p.id);
    });
    return () => {
      active = false;
    };
  }, [params]);

  const pathParts = pathname.split('/');
  const taskId = resolvedId || pathParts[pathParts.length - 1];

  const {
    tasks,
    updateTask,
    removeTask,
    skipRecurringTaskOnDate,
    selectedTaskOccurrenceDate,
    startTask,
    pauseTask,
    resumeTask,
    quickShiftTask,
    toggleTaskComplete,
    updateTaskActualDuration,
    suggestOptimalScheduleSlot,
    categories,
    user,
    restMinutesPerTask,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    language,
  } = useFocient();

  const masterTask = tasks.find((t) => t.id === taskId);
  const task = masterTask
    ? projectTaskForDate(masterTask, selectedTaskOccurrenceDate || masterTask.dateDisplay)
    : undefined;

  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isEditingActual, setIsEditingActual] = useState(false);
  const [actualDurationInput, setActualDurationInput] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDuration, setEditDuration] = useState<number>(30);
  const [isCustomDuration, setIsCustomDuration] = useState(false);
  const [customDurationInput, setCustomDurationInput] = useState('');
  const [editFocusType, setEditFocusType] = useState<FocusType>('Medium');
  const [editDate, setEditDate] = useState('');
  const [editStartHour, setEditStartHour] = useState('');
  const [editNeedRest, setEditNeedRest] = useState(false);
  const [editRestDuration, setEditRestDuration] = useState<number>(10);
  const [editDependsOnTaskId, setEditDependsOnTaskId] = useState('');
  const [editIsRecurring, setEditIsRecurring] = useState(false);
  const [editRecurrencePattern, setEditRecurrencePattern] = useState<RecurrencePattern>('daily');
  const [editRecurrenceDays, setEditRecurrenceDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [recurringEditScope, setRecurringEditScope] = useState<RecurringEditScope>('this_occurrence');
  const [editError, setEditError] = useState<string | null>(null);

  const configuredRest = restMinutesPerTask || user?.restTimePerTask || 10;

  useEffect(() => {
    if (!task) return;
    setEditTitle(task.title);
    setEditCategory(task.categoryName || '');
    setEditDuration(task.durationMinutes || 30);
    if (TASK_DURATION_PRESETS.includes(task.durationMinutes as (typeof TASK_DURATION_PRESETS)[number])) {
      setIsCustomDuration(false);
      setCustomDurationInput('');
    } else {
      setIsCustomDuration(true);
      setCustomDurationInput(String(task.durationMinutes || 30));
    }
    setEditFocusType(
      task.focusType === 'Deep Focus' ? 'High' : task.focusType === 'Light' ? 'Low' : task.focusType || 'Medium'
    );
    setEditDate(normalizeToISODate(task.dateDisplay || ''));
    setEditStartHour(task.startHourDisplay || '');
    setEditNeedRest(task.needRestAfter ?? task.restMinutes > 0);
    setEditRestDuration(task.restMinutes || configuredRest);
    setEditDependsOnTaskId(task.dependsOnTaskId || '');
    setEditIsRecurring(task.isRecurring || false);
    setEditRecurrencePattern(task.recurrencePattern || 'daily');
    setEditRecurrenceDays(task.recurrenceDays || [1, 2, 3, 4, 5]);
    setActualDurationInput(String(task.actualDurationMinutes ?? task.durationMinutes ?? 30));
  }, [task?.id, configuredRest]);

  if (!task) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-4 font-sans">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <ClockIcon size="md" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {language === 'id' ? 'Tugas Tidak Ditemukan' : 'Task Not Found'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
          {language === 'id'
            ? 'Tugas ini mungkin telah dihapus atau tautan tidak lagi valid.'
            : 'This task may have been removed or the link is no longer valid.'}
        </p>
        <div className="pt-2">
          <Link
            href="/tasks"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors"
          >
            <ArrowLeftIcon size="xs" />
            <span>{language === 'id' ? 'Kembali ke Daftar Tugas' : 'Back to Tasks'}</span>
          </Link>
        </div>
      </div>
    );
  }

  const isCompleted = task.status === 'completed';
  const isInProgress = task.status === 'inProgress';
  const executionEval = evaluateTaskExecution(task);
  const linkedChainMembers = task.linkedGroupId
    ? tasks
        .filter((t) => t.linkedGroupId === task.linkedGroupId)
        .sort((a, b) => (a.linkedOrder ?? 1) - (b.linkedOrder ?? 1))
    : [];
  const linkableTasks = getLinkablePredecessorTasks(tasks, task.id);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCompleted) return;
    if (!editTitle.trim()) {
      setEditError(language === 'id' ? 'Judul tugas tidak boleh kosong' : 'Task title cannot be empty');
      return;
    }
    const effectiveDur = isCustomDuration ? parseInt(customDurationInput, 10) : editDuration;
    if (!Number.isFinite(effectiveDur) || effectiveDur < 1 || effectiveDur > 720) {
      setEditError(
        language === 'id' ? 'Durasi tugas harus antara 1 hingga 720 menit.' : 'Duration must be between 1 and 720 minutes.'
      );
      return;
    }
    let normStart = editStartHour;
    if (!task.isBacklog && editStartHour) {
      const normalized = normalizeTime24Input(editStartHour);
      if (!normalized || !isValidTime24(normalized)) {
        setEditError(
          language === 'id' ? 'Format jam mulai tidak valid (00:00 - 23:59).' : 'Invalid 24h start time (00:00 - 23:59).'
        );
        return;
      }
      if (
        quietHourEnabled &&
        isTimeOverlappingQuietHours(normalized, effectiveDur, quietHourStart, quietHourEnd, quietHourEnabled)
      ) {
        setEditError(
          language === 'id'
            ? `Jam ${normalized} masuk Jam Tenang (${quietHourStart} - ${quietHourEnd}).`
            : `Time ${normalized} overlaps Quiet Hours (${quietHourStart} - ${quietHourEnd}).`
        );
        return;
      }
      const conflict = findScheduleConflictUsingRecurrence(tasks, {
        dateDisplay: editDate || task.dateDisplay,
        startHourDisplay: normalized,
        durationMinutes: effectiveDur,
        excludeTaskId: task.id,
      });
      if (conflict) {
        setEditError(
          language === 'id'
            ? `Jadwal bentrok dengan "${conflict.title}" (${conflict.startHourDisplay}). Silakan pilih waktu lain.`
            : `Schedule conflict with "${conflict.title}" (${conflict.startHourDisplay}). Please pick another time.`
        );
        return;
      }
      normStart = normalized;
    }

    const catObj = categories.find((c) => c.name === editCategory) || categories[0];
    const resolvedLinkedFields = resolveLinkedFieldsForSubmit(tasks, {
      dependsOnTaskId: editDependsOnTaskId,
      isBacklog: task.isBacklog,
      currentTask: task,
    });

    const activeOccISO =
      normalizeToISODate(selectedTaskOccurrenceDate || task.dateDisplay || '') || undefined;
    const saved = updateTask(
      {
        ...masterTask!,
        title: editTitle.trim(),
        categoryName: editCategory || task.categoryName,
        categoryColor: catObj?.colorHex || task.categoryColor,
        durationMinutes: effectiveDur,
        focusType: editFocusType,
        energyLevel: editFocusType === 'High' ? 'high' : editFocusType === 'Low' ? 'low' : 'medium',
        dateDisplay: editDate || task.dateDisplay,
        startHourDisplay: normStart || task.startHourDisplay,
        needRestAfter: editNeedRest,
        restMinutes: editNeedRest ? editRestDuration : 0,
        isRecurring: editIsRecurring,
        recurrencePattern: editIsRecurring ? editRecurrencePattern : undefined,
        recurrenceDays: editIsRecurring && editRecurrencePattern === 'custom' ? editRecurrenceDays : undefined,
        ...resolvedLinkedFields,
      },
      {
        recurringEditScope,
        occurrenceDateISO: activeOccISO,
      }
    );

    if (!saved) return;
    setIsEditing(false);
    setEditError(null);
  };

  const handleDelete = () => {
    if (task.isRecurring) {
      setIsConfirmDeleteOpen(true);
      return;
    }
    removeTask(task.id);
    router.push('/tasks');
  };

  const handleDeleteSeries = () => {
    removeTask(task.id);
    setIsConfirmDeleteOpen(false);
    router.push('/tasks');
  };

  const handleDeleteSingleDay = () => {
    const targetISO =
      selectedTaskOccurrenceDate ||
      normalizeToISODate(editDate || task.dateDisplay || '') ||
      normalizeToISODate(formatCurrentDate(new Date(), 'en'));
    skipRecurringTaskOnDate(task.id, targetISO);
    setIsConfirmDeleteOpen(false);
    router.push('/tasks');
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 sm:py-8 font-sans">
      {/* Top Breadcrumb Nav */}
      <div className="mb-6 flex items-center justify-between gap-2">
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ArrowLeftIcon size="xs" />
          <span>{language === 'id' ? 'Kembali ke Daftar Tugas' : 'Back to Tasks'}</span>
        </Link>

        <div className="flex items-center gap-2">
          {isCompleted ? (
            <span className="px-3 py-1.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-xs font-bold">
              {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(!isEditing);
                  setEditError(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <PencilIcon size="xs" />
                <span>{isEditing ? (language === 'id' ? 'Batal' : 'Cancel') : (language === 'id' ? 'Ubah Tugas' : 'Edit')}</span>
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <TrashIcon size="xs" />
                <span>{language === 'id' ? 'Hapus' : 'Delete'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Unified Task Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        {isConfirmDeleteOpen && task.isRecurring && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs animate-fade-in">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {language === 'id' ? 'Hapus Tugas Berulang' : 'Delete Recurring Task'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {language === 'id'
                  ? `Pilih untuk melewati "${task.title}" pada satu hari saja (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)}) atau menghapus seluruh rangkaian berulangnya.`
                  : `Choose to skip "${task.title}" for this single day only (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)}) or delete the entire recurring series.`}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={handleDeleteSingleDay}
                className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
              >
                {language === 'id' ? 'Hapus untuk Hari Ini Saja' : 'Delete for This Day Only'}
              </button>
              <button
                type="button"
                onClick={handleDeleteSeries}
                className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs cursor-pointer"
              >
                {language === 'id' ? 'Hapus Semua Jadwal Berulang' : 'Delete All Occurrences'}
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmDeleteOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold text-xs cursor-pointer"
              >
                {language === 'id' ? 'Batal' : 'Cancel'}
              </button>
            </div>
          </div>
        )}
        {editError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
            {editError}
          </div>
        )}

        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <fieldset disabled={isCompleted} className="space-y-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                {language === 'id' ? 'Judul Tugas *' : 'Task Title *'}
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {language === 'id' ? 'Kategori' : 'Category'}
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => {
                    setEditCategory(e.target.value);
                    const matched = categories.find((c) => c.name === e.target.value);
                    if (matched) setEditFocusType(resolveCategoryFocusType(matched));
                  }}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {language === 'id' ? 'Intensitas Fokus' : 'Focus Intensity'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { type: 'Low' as FocusType, label: language === 'id' ? 'Rendah' : 'Low' },
                    { type: 'Medium' as FocusType, label: language === 'id' ? 'Sedang' : 'Medium' },
                    { type: 'High' as FocusType, label: language === 'id' ? 'Tinggi' : 'High' },
                  ].map((opt) => (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setEditFocusType(opt.type)}
                      className={`h-11 rounded-xl border font-bold text-xs transition-all ${
                        editFocusType === opt.type
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                {language === 'id' ? 'Durasi Fokus *' : 'Duration *'}
              </label>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar whitespace-nowrap">
                {TASK_DURATION_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setEditDuration(d);
                      setIsCustomDuration(false);
                      setCustomDurationInput('');
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-lg border font-semibold tabular-nums ${
                      !isCustomDuration && editDuration === d
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {d}m
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomDuration(true);
                    if (!customDurationInput) setCustomDurationInput(String(editDuration));
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-lg border font-semibold ${
                    isCustomDuration ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {language === 'id' ? 'Kustom' : 'Custom'}
                </button>
              </div>
              {isCustomDuration && (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={customDurationInput}
                    onChange={(e) => {
                      setCustomDurationInput(e.target.value);
                      const p = parseInt(e.target.value, 10);
                      if (!isNaN(p) && p >= 1 && p <= 720) setEditDuration(p);
                    }}
                    className="w-32 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                  />
                  <span className="text-slate-500">{language === 'id' ? 'Menit' : 'Minutes'}</span>
                </div>
              )}
            </div>

            {!task.isBacklog && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 mb-1">
                    {language === 'id' ? 'Tanggal' : 'Date'}
                  </label>
                  <DatePickerField value={editDate} onChange={setEditDate} language={language} size="lg" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">
                      {language === 'id' ? 'Jam Mulai' : 'Start Time'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const catObj = categories.find((c) => c.name === editCategory);
                        const rec = suggestOptimalScheduleSlot(
                          editDuration,
                          editFocusType,
                          editDate || formatCurrentDate(new Date(), 'en'),
                          editNeedRest ? editRestDuration : 0,
                          resolveCategoryScheduleWindow(catObj),
                          task.id,
                          editDependsOnTaskId || undefined
                        );
                        if (rec.found && rec.startTime) {
                          if (rec.shiftedDays > 0 || !editDate) setEditDate(rec.dateISO);
                          setEditStartHour(rec.startTime);
                          setEditError(null);
                        }
                      }}
                      className="text-[11px] font-bold text-blue-600 hover:underline"
                    >
                      {language === 'id' ? 'Pilih Jam Terbaik' : 'Pick Best Time'}
                    </button>
                  </div>
                  <TimePicker24 value={editStartHour} onChange={setEditStartHour} language={language} size="lg" />
                </div>
              </div>
            )}

            {/* Rest & Linked & Recurrence */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-semibold text-slate-800">
                  {language === 'id' ? 'Jeda Istirahat Setelah Tugas' : 'Rest Break After Task'}
                </span>
                <input
                  type="checkbox"
                  checked={editNeedRest}
                  onChange={(e) => setEditNeedRest(e.target.checked)}
                  className="w-4 h-4 rounded text-teal-600 border-slate-300"
                />
              </label>
              {editNeedRest && (
                <div className="flex items-center gap-1.5 pt-1">
                  {REST_BUFFER_PRESETS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setEditRestDuration(r)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold tabular-nums ${
                        editRestDuration === r
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {r}m
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!task.isBacklog && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="font-semibold text-slate-800 block">
                  {language === 'id' ? 'Rangkaian Tugas Berkaitan (Opsional)' : 'Linked Task Sequence (Optional)'}
                </label>
                <select
                  value={editDependsOnTaskId}
                  onChange={(e) => setEditDependsOnTaskId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="">{language === 'id' ? 'Tugas mandiri' : 'Standalone task'}</option>
                  {linkableTasks.map((c) => (
                    <option key={c.id} value={c.id}>
                      {language === 'id' ? 'Lanjutan dari: ' : 'After: '}
                      {c.title} ({c.startHourDisplay || '-'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-semibold text-slate-800">
                  {language === 'id' ? 'Tugas Berulang' : 'Recurring Task'}
                </span>
                <input
                  type="checkbox"
                  checked={editIsRecurring}
                  onChange={(e) => setEditIsRecurring(e.target.checked)}
                  className="w-4 h-4 rounded text-purple-600 border-slate-300"
                />
              </label>
              {editIsRecurring && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['daily', 'weekdays', 'weekly', 'custom'] as RecurrencePattern[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setEditRecurrencePattern(p)}
                        className={`px-2.5 py-1 rounded-lg border font-semibold ${
                          editRecurrencePattern === p
                            ? 'border-purple-600 bg-purple-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {p === 'daily'
                          ? language === 'id' ? 'Harian' : 'Daily'
                          : p === 'weekdays'
                          ? language === 'id' ? 'Hari Kerja' : 'Weekdays'
                          : p === 'weekly'
                          ? language === 'id' ? 'Mingguan' : 'Weekly'
                          : language === 'id' ? 'Hari Pilihan' : 'Custom'}
                      </button>
                    ))}
                  </div>
                  {editRecurrencePattern === 'custom' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { d: 1, label: language === 'id' ? 'Sen' : 'Mon' },
                        { d: 2, label: language === 'id' ? 'Sel' : 'Tue' },
                        { d: 3, label: language === 'id' ? 'Rab' : 'Wed' },
                        { d: 4, label: language === 'id' ? 'Kam' : 'Thu' },
                        { d: 5, label: language === 'id' ? 'Jum' : 'Fri' },
                        { d: 6, label: language === 'id' ? 'Sab' : 'Sat' },
                        { d: 0, label: language === 'id' ? 'Min' : 'Sun' },
                      ].map((item) => {
                        const active = editRecurrenceDays.includes(item.d);
                        return (
                          <button
                            key={item.d}
                            type="button"
                            onClick={() =>
                              setEditRecurrenceDays((prev) =>
                                prev.includes(item.d)
                                  ? prev.length > 1
                                    ? prev.filter((x) => x !== item.d)
                                    : prev
                                  : [...prev, item.d]
                              )
                            }
                            className={`px-2 py-1 rounded-lg border text-[11px] font-bold ${
                              active
                                ? 'border-purple-600 bg-purple-50 text-purple-700'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {masterTask?.isRecurring && (
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  {language === 'id' ? 'Cakupan Perubahan Tugas Berulang' : 'Recurring Edit Scope'}
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setRecurringEditScope('this_occurrence')}
                    className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                      recurringEditScope === 'this_occurrence'
                        ? 'border-blue-600 bg-white text-blue-800 ring-1 ring-blue-600/30 font-semibold'
                        : 'border-slate-200 bg-white/80 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {language === 'id' ? 'Hanya tugas hari ini' : 'This task only'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecurringEditScope('this_and_future')}
                    className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                      recurringEditScope === 'this_and_future'
                        ? 'border-blue-600 bg-white text-blue-800 ring-1 ring-blue-600/30 font-semibold'
                        : 'border-slate-200 bg-white/80 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {language === 'id'
                      ? 'Tugas ini dan jadwal mendatang (yang belum selesai)'
                      : 'This and upcoming uncompleted tasks'}
                  </button>
                </div>
              </div>
            )}

            </fieldset>
            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {language === 'id' ? 'Batal' : 'Cancel'}
              </button>
              {!isCompleted && (
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
                >
                  {language === 'id' ? 'Simpan Perubahan' : 'Save Changes'}
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: task.categoryColor }}
                  />
                  <span className="text-xs font-bold text-slate-600">
                    {task.categoryName || (language === 'id' ? 'Umum' : 'General')}
                  </span>
                </div>
                <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${isCompleted ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                  {task.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={() =>
                  toggleTaskComplete(task.id, {
                    occurrenceDateISO: selectedTaskOccurrenceDate || task.dateDisplay,
                  })
                }
                className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all shrink-0 ${
                  isCompleted
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : 'border-slate-300 hover:border-blue-600 text-transparent hover:text-slate-300'
                }`}
                aria-label={isCompleted ? 'Completed' : 'Mark as completed'}
              >
                <CheckIcon size="sm" />
              </button>
            </div>

            {/* Unified Execution & Quick Shift Panel */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {!isCompleted ? (
                    isInProgress && !task.isFocusPaused && task.startedAt ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                  toggleTaskComplete(task.id, {
                    occurrenceDateISO: selectedTaskOccurrenceDate || task.dateDisplay,
                  })
                }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <ActiveTaskElapsedText
                            startedAt={task.startedAt}
                            accumulatedSeconds={task.accumulatedFocusSeconds}
                          />
                          <span>•</span>
                          <span>{language === 'id' ? 'Selesai' : 'Finish'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => pauseTask(task.id)}
                          className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold"
                        >
                          {language === 'id' ? 'Jeda Fokus' : 'Pause'}
                        </button>
                      </>
                    ) : isInProgress || (task.accumulatedFocusSeconds && task.accumulatedFocusSeconds > 0) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => resumeTask(task.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                        >
                          <ActiveTaskElapsedText
                            startedAt={task.startedAt}
                            accumulatedSeconds={task.accumulatedFocusSeconds}
                            isPaused
                          />
                          <span>•</span>
                          <span>{language === 'id' ? 'Lanjutkan' : 'Resume'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                  toggleTaskComplete(task.id, {
                    occurrenceDateISO: selectedTaskOccurrenceDate || task.dateDisplay,
                  })
                }
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          {language === 'id' ? 'Selesai' : 'Finish'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startTask(task.id)}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                      >
                        {language === 'id' ? 'Mulai Fokus' : 'Start Focus'}
                      </button>
                    )
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-bold">
                      {executionEval.outcome === 'early'
                        ? language === 'id' ? `Lebih Cepat -${executionEval.savedMinutes}m` : `Early -${executionEval.savedMinutes}m`
                        : executionEval.outcome === 'late'
                        ? language === 'id' ? `Waktu Ekstra +${executionEval.delayMinutes}m` : `Extra +${executionEval.delayMinutes}m`
                        : executionEval.onPlan
                        ? language === 'id' ? 'Sesuai Rencana' : 'On Plan'
                        : language === 'id' ? 'Tepat Waktu' : 'On Time'}
                    </span>
                  )}
                </div>

                {!isCompleted && !task.isBacklog && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => quickShiftTask(task.id, 'plus15m')}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-[11px] font-bold text-slate-700"
                    >
                      {language === 'id' ? '+15 mnt' : '+15m'}
                    </button>
                    <button
                      type="button"
                      onClick={() => quickShiftTask(task.id, 'tomorrow')}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-[11px] font-bold text-slate-700"
                    >
                      {language === 'id' ? 'Besok' : 'Tomorrow'}
                    </button>
                  </div>
                )}
              </div>

              {isCompleted && (
                <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600 tabular-nums">
                    {language === 'id'
                      ? `Rencana ${executionEval.plannedDurationMinutes}m • Aktual ${executionEval.actualDurationMinutes ?? executionEval.plannedDurationMinutes}m`
                      : `Planned ${executionEval.plannedDurationMinutes}m • Actual ${executionEval.actualDurationMinutes ?? executionEval.plannedDurationMinutes}m`}
                  </span>
                  <span className="text-[11px] font-medium text-teal-700">
                    {language === 'id'
                      ? 'Selesai • Arsip Final'
                      : 'Completed • Final Archive'}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block mb-1">{language === 'id' ? 'Tanggal' : 'Date'}</span>
                <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                  <CalendarIcon size="xs" />
                  {formatToDisplayDate(task.dateDisplay) || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">{language === 'id' ? 'Jam Mulai' : 'Start Time'}</span>
                <span className="font-semibold text-slate-800 inline-flex items-center gap-1 tabular-nums">
                  <ClockIcon size="xs" />
                  {task.startHourDisplay || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">{language === 'id' ? 'Durasi' : 'Duration'}</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {task.durationMinutes} {language === 'id' ? 'menit' : 'min'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">{language === 'id' ? 'Jeda Istirahat' : 'Rest Break'}</span>
                <span className="font-semibold text-teal-700 tabular-nums">
                  {task.restMinutes > 0 ? `${task.restMinutes}m` : (language === 'id' ? 'Tidak ada' : 'None')}
                </span>
              </div>
            </div>

            {task.isRecurring && (
              <div className="flex items-center gap-2 text-xs text-purple-800 bg-purple-50 p-3 rounded-xl border border-purple-200">
                <RepeatIcon size="xs" />
                <span className="font-semibold">
                  {language === 'id' ? 'Tugas Berulang' : 'Recurring Task'} ({task.recurrencePattern})
                </span>
              </div>
            )}

            {linkedChainMembers.length > 1 && (
              <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2 text-xs">
                <span className="font-bold text-blue-900 block">
                  {language === 'id' ? 'Rangkaian Tugas Berkaitan' : 'Linked Task Sequence'} ({linkedChainMembers.length})
                </span>
                <div className="space-y-1.5">
                  {linkedChainMembers.map((m, idx) => (
                    <Link
                      key={m.id}
                      href={`/tasks/${m.id}`}
                      className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-[11px] ${
                        m.id === task.id
                          ? 'bg-blue-600 text-white font-bold'
                          : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-300'
                      }`}
                    >
                      <span>#{idx + 1} {m.title}</span>
                      <span className="tabular-nums">{m.startHourDisplay || '-'} ({m.durationMinutes}m)</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
