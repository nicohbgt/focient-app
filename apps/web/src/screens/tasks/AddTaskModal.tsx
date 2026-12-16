'use client';

import React, { useState, useEffect } from 'react';
import {
  useFocient,
  MobileTask,
  FocusType,
  RecurrencePattern,
  RecurringEditScope,
  resolveCategoryFocusType,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store';
import { XIcon, PlusIcon, CheckIcon, RepeatIcon, MoonIcon, TrashIcon } from '../../components/icons';
import {
  formatCurrentDate,
  isTimeOverlappingQuietHours,
  isValidTime24,
  normalizeTime24Input,
  normalizeToISODate,
  formatToDisplayDate,
  parseTime24ToMinutes,
} from '../../lib/date-utils';
import { TimePicker24 } from '../../components/primitive/TimePicker24';
import { DatePickerField } from '../../components/primitive/DatePickerField';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';
import { getLocalizedFocusLabel } from '../../lib/energy-scheduler';
import {
  findScheduleConflictUsingRecurrence,
  getLinkablePredecessorTasks,
  resolveLinkedFieldsForSubmit,
} from '../../lib/task-form-utils';

export const AddTaskModal: React.FC = () => {
  const {
    user,
    isAddTaskModalOpen,
    closeAddTaskModal,
    taskToEdit,
    initialTaskDate,
    addTask,
    updateTask,
    removeTask,
    skipRecurringTaskOnDate,
    suggestOptimalTaskSlot,
    suggestOptimalScheduleSlot,
    showToast,
    categories,
    startHour,
    restMinutesPerTask,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    tasks,
    language,
    weekStartDay,
  } = useFocient();

  const configuredRestMinutes = restMinutesPerTask || user?.restTimePerTask || 10;

  const TASK_DURATION_PRESETS = [10, 15, 30, 45, 50, 60] as const;
  const REST_BUFFER_PRESETS = [0, 5, 10, 15, 30, 45] as const;

  const [title, setTitle] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [duration, setDuration] = useState<number>(30);
  const [isCustomDuration, setIsCustomDuration] = useState(false);
  const [customDurationInput, setCustomDurationInput] = useState('');

  const [focusType, setFocusType] = useState<FocusType | null>(null);
  const [dateDisplay, setDateDisplay] = useState('');
  const [startHourDisplay, setStartHourDisplay] = useState('');
  const [isBacklog, setIsBacklog] = useState(false);
  const [needRestAfter, setNeedRestAfter] = useState(false);
  const [restDuration, setRestDuration] = useState<number>(configuredRestMinutes || 10);
  const [isCustomRest, setIsCustomRest] = useState(false);
  const [customRestInput, setCustomRestInput] = useState('');

  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrencePattern, setRecurrencePattern] = useState<RecurrencePattern>('daily');
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [recurringEditScope, setRecurringEditScope] = useState<RecurringEditScope>('this_occurrence');
  const [dependsOnTaskId, setDependsOnTaskId] = useState<string>('');
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestedSlot, setSuggestedSlot] = useState<{
    time: string;
    dateISO: string;
    shiftedDays: number;
  } | null>(null);

  const linkableTasks = getLinkablePredecessorTasks(tasks, taskToEdit?.id);

  // Only initialize form inputs when the modal opens or target task/date changes
  // (never reset while user is editing if background context refreshes categories/settings)
  useEffect(() => {
    if (!isAddTaskModalOpen) return;
    if (taskToEdit) {
      setTitle(taskToEdit.title);
      setSelectedCategory(taskToEdit.categoryName);
      if (TASK_DURATION_PRESETS.includes(taskToEdit.durationMinutes as (typeof TASK_DURATION_PRESETS)[number])) {
        setDuration(taskToEdit.durationMinutes);
        setIsCustomDuration(false);
        setCustomDurationInput('');
      } else {
        setDuration(taskToEdit.durationMinutes);
        setIsCustomDuration(true);
        setCustomDurationInput(String(taskToEdit.durationMinutes));
      }

      setFocusType(taskToEdit.focusType === 'Deep Focus' ? 'High' : taskToEdit.focusType === 'Light' ? 'Low' : taskToEdit.focusType);
      setDateDisplay(taskToEdit.isBacklog ? '' : normalizeToISODate(taskToEdit.dateDisplay || ''));
      setStartHourDisplay(taskToEdit.isBacklog ? '' : (taskToEdit.startHourDisplay || ''));
      setIsBacklog(taskToEdit.isBacklog || false);
      setNeedRestAfter(taskToEdit.needRestAfter ?? false);

      const taskRest = taskToEdit.restMinutes ?? (taskToEdit.needRestAfter ? configuredRestMinutes : 0);
      if (REST_BUFFER_PRESETS.includes(taskRest as (typeof REST_BUFFER_PRESETS)[number])) {
        setRestDuration(taskRest);
        setIsCustomRest(false);
        setCustomRestInput('');
      } else {
        setRestDuration(taskRest);
        setIsCustomRest(true);
        setCustomRestInput(String(taskRest));
      }

      setIsRecurring(taskToEdit.isRecurring || false);
      setRecurrencePattern(taskToEdit.recurrencePattern || 'daily');
      setRecurrenceDays(taskToEdit.recurrenceDays || [1, 2, 3, 4, 5]);
      setRecurringEditScope('this_occurrence');
      setDependsOnTaskId(taskToEdit.dependsOnTaskId || '');
    } else {
      setTitle('');
      setSelectedCategory('');
      setDuration(30);
      setIsCustomDuration(false);
      setCustomDurationInput('');
      setRestDuration(configuredRestMinutes || 10);
      setIsCustomRest(false);
      setCustomRestInput('');
      setFocusType(null);
      setDateDisplay(normalizeToISODate(initialTaskDate || ''));
      setStartHourDisplay('');
      setIsBacklog(false);
      setNeedRestAfter(false);
      setIsRecurring(false);
      setRecurrencePattern('daily');
      setRecurrenceDays([1, 2, 3, 4, 5]);
      setDependsOnTaskId('');
    }
    setIsConfirmDeleteOpen(false);
    setError(null);
    setSuggestedSlot(null);
  }, [isAddTaskModalOpen, taskToEdit?.id, initialTaskDate]);

  if (!isAddTaskModalOpen) return null;

  const isCompletedEditLocked = Boolean(taskToEdit && taskToEdit.status === 'completed');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCompletedEditLocked) return;
    if (!title.trim()) {
      setError(language === 'id' ? 'Nama tugas wajib diisi' : 'Task name is required');
      return;
    }

    if (!selectedCategory) {
      setError(language === 'id' ? 'Kategori tugas wajib dipilih' : 'Task category is required');
      return;
    }

    if (!focusType) {
      setError(language === 'id' ? 'Intensitas tugas wajib dipilih' : 'Task intensity is required');
      return;
    }

    const effectiveDuration = isCustomDuration ? parseInt(customDurationInput, 10) : duration;
    if (!Number.isFinite(effectiveDuration) || effectiveDuration < 1 || effectiveDuration > 720) {
      setError(
        language === 'id'
          ? 'Durasi tugas harus antara 1 hingga 720 menit.'
          : 'Task duration must be between 1 and 720 minutes.'
      );
      return;
    }

    let normalizedStartHour = startHourDisplay;
    if (!isBacklog) {
      if (!dateDisplay) {
        setError(language === 'id' ? 'Tanggal mulai wajib dipilih' : 'Start date is required');
        return;
      }
      if (!startHourDisplay || !startHourDisplay.trim()) {
        setError(language === 'id' ? 'Jam mulai wajib dipilih' : 'Start hour is required');
        return;
      }

      const normTime = normalizeTime24Input(startHourDisplay);
      if (!normTime || !isValidTime24(normTime)) {
        setError(
          language === 'id'
            ? 'Format jam mulai tidak valid. Gunakan format 24 jam (00:00 - 23:59).'
            : 'Invalid start hour format. Please use 24-hour format (00:00 - 23:59).'
        );
        return;
      }
      normalizedStartHour = normTime;

      // Prevention System: Prevent scheduling tasks at overlapping time slots (recurring-aware)
      const conflictingTask = findScheduleConflictUsingRecurrence(tasks, {
        dateDisplay,
        startHourDisplay: normalizedStartHour,
        durationMinutes: effectiveDuration,
        excludeTaskId: taskToEdit?.id,
      });

      if (conflictingTask) {
        const selectedCatForSlot = categories.find((c) => c.name === selectedCategory);
        const rec = suggestOptimalScheduleSlot(
          effectiveDuration,
          focusType,
          dateDisplay,
          needRestAfter ? restDuration : 0,
          resolveCategoryScheduleWindow(selectedCatForSlot),
          taskToEdit?.id,
          dependsOnTaskId || undefined
        );

        if (rec.found && rec.startTime) {
          setSuggestedSlot({ time: rec.startTime, dateISO: rec.dateISO, shiftedDays: rec.shiftedDays });
          const dateNote = rec.shiftedDays > 0 ? ` (${rec.dateISO})` : '';
          setError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Saran slot kosong: ${rec.startTime}${dateNote}.`
              : `Schedule conflict with "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Suggested open slot: ${rec.startTime}${dateNote}.`
          );
        } else {
          setSuggestedSlot(null);
          setError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Silakan pilih tanggal atau durasi lain.`
              : `Schedule conflict with "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Please choose another date or duration.`
          );
        }
        return;
      }
    }

    const selectedCatObj = categories.find((c) => c.name === selectedCategory) || categories[0];
    const categoryColor = selectedCatObj?.colorHex || '#7C3AED';

    // Quiet Hours Validation
    if (
      !isBacklog &&
      normalizedStartHour &&
      quietHourEnabled &&
      isTimeOverlappingQuietHours(normalizedStartHour, effectiveDuration, quietHourStart, quietHourEnd, quietHourEnabled)
    ) {
      const rec = suggestOptimalScheduleSlot(
        effectiveDuration,
        focusType,
        dateDisplay,
        needRestAfter ? restDuration : 0,
        resolveCategoryScheduleWindow(selectedCatObj),
        taskToEdit?.id,
        dependsOnTaskId || undefined
      );
      if (rec.found && rec.startTime) {
        setSuggestedSlot({ time: rec.startTime, dateISO: rec.dateISO, shiftedDays: rec.shiftedDays });
        const dateNote = rec.shiftedDays > 0 ? ` (${rec.dateISO})` : '';
        setError(
          language === 'id'
            ? `Jam ${normalizedStartHour} masuk Jam Tenang (${quietHourStart} - ${quietHourEnd}). Saran waktu bebas: ${rec.startTime}${dateNote}.`
            : `Time ${normalizedStartHour} overlaps Quiet Hours (${quietHourStart} - ${quietHourEnd}). Suggested slot: ${rec.startTime}${dateNote}.`
        );
      } else {
        setSuggestedSlot(null);
        setError(
          language === 'id'
            ? `Jam ${normalizedStartHour} masuk Jam Tenang (${quietHourStart} - ${quietHourEnd}). Tidak ada slot kosong tersisa pada tanggal ini.`
            : `Time ${normalizedStartHour} overlaps Quiet Hours (${quietHourStart} - ${quietHourEnd}). No open slot fits on this date.`
        );
      }
      return;
    }

    const resolvedFocusType = focusType || (selectedCatObj ? resolveCategoryFocusType(selectedCatObj) : 'Medium');
    const resolvedLinkedFields = resolveLinkedFieldsForSubmit(tasks, {
      dependsOnTaskId,
      isBacklog,
      currentTask: taskToEdit,
    });

    if (taskToEdit) {
      const saved = updateTask(
        {
          ...taskToEdit,
          title: title.trim(),
          categoryName: selectedCategory,
          categoryColor,
          durationMinutes: effectiveDuration,
          focusType: resolvedFocusType,
          energyLevel: (resolvedFocusType === 'High' || resolvedFocusType === 'Deep Focus') ? 'high' : (resolvedFocusType === 'Low' || resolvedFocusType === 'Light') ? 'low' : 'medium',
          dateDisplay: isBacklog ? '' : dateDisplay,
          startHourDisplay: isBacklog ? '' : normalizedStartHour,
          isBacklog,
          needRestAfter,
          restMinutes: needRestAfter ? restDuration : 0,
          isRecurring,
          recurrencePattern: isRecurring ? recurrencePattern : undefined,
          recurrenceDays: isRecurring && recurrencePattern === 'custom' ? recurrenceDays : undefined,
          ...resolvedLinkedFields,
        },
        {
          recurringEditScope,
          occurrenceDateISO: normalizeToISODate(taskToEdit.dateDisplay || dateDisplay || '') || undefined,
        }
      );
      if (!saved) return;
    } else {
      const added = addTask({
        title: title.trim(),
        categoryName: selectedCategory,
        categoryColor,
        durationMinutes: effectiveDuration,
        priority: (resolvedFocusType === 'High' || resolvedFocusType === 'Deep Focus') ? 'top3' : 'normal',
        energyLevel: (resolvedFocusType === 'High' || resolvedFocusType === 'Deep Focus') ? 'high' : (resolvedFocusType === 'Low' || resolvedFocusType === 'Light') ? 'low' : 'medium',
        status: 'todo',
        focusType: resolvedFocusType,
        dateDisplay: isBacklog ? '' : dateDisplay,
        startHourDisplay: isBacklog ? '' : normalizedStartHour,
        isBacklog,
        needRestAfter,
        restMinutes: needRestAfter ? restDuration : 0,
        isRecurring,
        recurrencePattern: isRecurring ? recurrencePattern : undefined,
        recurrenceDays: isRecurring && recurrencePattern === 'custom' ? recurrenceDays : undefined,
        ...resolvedLinkedFields,
      });
      if (!added) return;
    }

    closeAddTaskModal();
  };

  const handleDeleteTask = () => {
    if (taskToEdit) {
      removeTask(taskToEdit.id);
      setIsConfirmDeleteOpen(false);
      closeAddTaskModal();
    }
  };

  const handleDeleteSingleOccurrence = () => {
    if (taskToEdit) {
      const targetISO = normalizeToISODate(dateDisplay || taskToEdit.dateDisplay || '');
      skipRecurringTaskOnDate(taskToEdit.id, targetISO);
      setIsConfirmDeleteOpen(false);
      closeAddTaskModal();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
    >
      <div className="bg-white rounded-2xl shadow-focient-3 w-full max-w-[560px] max-h-[90vh] flex flex-col overflow-hidden overflow-x-hidden box-border border border-slate-200">
        {isConfirmDeleteOpen ? (
          <div className="p-6 text-center space-y-4 my-auto">
            <div className="w-14 h-14 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center">
              <TrashIcon size="md" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                {taskToEdit?.isRecurring
                  ? language === 'id'
                    ? 'Hapus Tugas Berulang'
                    : 'Delete Recurring Task'
                  : language === 'id'
                  ? 'Hapus Tugas Ini?'
                  : 'Delete This Task?'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {taskToEdit?.isRecurring
                  ? language === 'id'
                    ? `Pilih apakah Anda ingin melewati "${taskToEdit.title}" untuk satu hari saja atau menghapus seluruh jadwal berulangnya.`
                    : `Choose whether to remove "${taskToEdit.title}" for a single day only or delete all recurring occurrences.`
                  : language === 'id'
                  ? `Tugas "${taskToEdit?.title}" akan dihapus dari jadwal Anda. Anda tetap dapat menambahkannya kembali kapan saja.`
                  : `"${taskToEdit?.title}" will be removed from your schedule. You can always add it back later if needed.`}
              </p>
            </div>

            {taskToEdit?.isRecurring ? (
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleDeleteSingleOccurrence}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                >
                  {language === 'id' ? 'Hapus untuk Hari Ini Saja' : 'Delete for This Day Only'}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteTask}
                  className="w-full py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs transition-all cursor-pointer"
                >
                  {language === 'id' ? 'Hapus Semua Jadwal Berulang' : 'Delete All Recurring Occurrences'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsConfirmDeleteOpen(false)}
                  className="w-full py-2 px-4 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {language === 'id' ? 'Batal' : 'Cancel'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmDeleteOpen(false)}
                  className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
                >
                  {language === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteTask}
                  className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-sm transition-all"
                >
                  {language === 'id' ? 'Ya, Hapus' : 'Yes, Delete'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">
                  {taskToEdit
                    ? language === 'id'
                      ? 'Ubah Tugas'
                      : 'Edit Task'
                    : language === 'id'
                    ? 'Tambah Tugas Baru'
                    : 'Add New Task'}
                </h2>
                {isCompletedEditLocked && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                    {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={closeAddTaskModal}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <XIcon size="sm" />
              </button>
            </div>

        <form onSubmit={handleSubmit} className="w-full min-w-0 max-w-full p-6 overflow-y-auto overflow-x-hidden box-border space-y-4 text-xs">
          <fieldset disabled={isCompletedEditLocked} className="w-full min-w-0 max-w-full space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium space-y-2">
              <p>{error}</p>
              {suggestedSlot && (
                <div className="pt-2 flex items-center justify-between border-t border-red-200/60">
                  <span className="text-[11px] text-red-800 font-semibold">
                    {language === 'id'
                      ? `Terapkan saran (${suggestedSlot.time}${suggestedSlot.shiftedDays > 0 ? ` · ${suggestedSlot.dateISO}` : ''})?`
                      : `Apply suggested time (${suggestedSlot.time}${suggestedSlot.shiftedDays > 0 ? ` · ${suggestedSlot.dateISO}` : ''})?`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStartHourDisplay(suggestedSlot.time);
                      if (suggestedSlot.shiftedDays > 0 && suggestedSlot.dateISO) {
                        setDateDisplay(suggestedSlot.dateISO);
                      }
                      setSuggestedSlot(null);
                      setError(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] transition-colors shadow-xs"
                  >
                    {language === 'id' ? `Gunakan ${suggestedSlot.time}` : `Use ${suggestedSlot.time}`}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Task Title */}
          <div className="w-full min-w-0 max-w-full">
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="add-task-title">
              {language === 'id' ? 'Nama Tugas *' : 'Task Name *'}
            </label>
            <input
              id="add-task-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              placeholder={language === 'id' ? 'Tulis nama tugas di sini...' : 'Enter task name...'}
              autoFocus
              className="w-full min-w-0 max-w-full box-border h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white"
            />
          </div>

          {/* Category Chips (Horizontally Scrollable) */}
          <div className="w-full min-w-0 max-w-full">
            <div className="flex items-center gap-1.5 mb-1.5">
              <label className="block font-semibold text-slate-700">
                {language === 'id' ? 'Kategori Tugas *' : 'Task Category *'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang kategori tugas' : 'About task category'}
                text={
                  language === 'id'
                    ? 'Setiap kategori membawa intensitas fokus bawaan. Saat Anda memilih kategori, intensitas tugas langsung terisi otomatis dan tetap dapat Anda ubah di bawah.'
                    : 'Each category carries a default focus intensity. Picking a category prefills task intensity automatically, which you can still customize below.'
                }
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.name;
                const catIntensity = resolveCategoryFocusType(cat);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.name);
                      setFocusType(catIntensity);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-sm ring-1 ring-blue-600/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.colorHex }} />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
            {selectedCategory && (() => {
              const chosenCat = categories.find((c) => c.name === selectedCategory);
              if (!chosenCat) return null;
              const isOutside = resolveCategoryScheduleWindow(chosenCat) === 'outside_active_hours';
              return (
                <p className="text-[11px] text-slate-500 mt-1">
                  {isOutside
                    ? language === 'id'
                      ? 'Zona waktu kategori: Di Luar Jam Aktif (tidak dihitung sebagai lembur).'
                      : 'Category time zone: Outside Active Hours (does not count as overtime).'
                    : language === 'id'
                    ? 'Zona waktu kategori: Di Dalam Jam Aktif (dikerjakan di luar jam aktif akan terhitung lembur).'
                    : 'Category time zone: Inside Active Hours (working outside active hours counts as overtime).'}
                </p>
              );
            })()}
          </div>

          {/* Duration Chips (10, 15, 30, 45, 50, 60, custom) */}
          <div className="w-full min-w-0 max-w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-semibold text-slate-700">
                {language === 'id' ? 'Durasi Tugas *' : 'Task Duration *'}
              </label>
              <span className="text-xs font-bold text-blue-600 tabular-nums">
                {duration} {language === 'id' ? 'Menit' : 'Minutes'}
              </span>
            </div>
            <div className="flex flex-nowrap items-center gap-2 w-full min-w-0 overflow-x-auto overflow-y-hidden pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
              {TASK_DURATION_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDuration(d);
                    setIsCustomDuration(false);
                    setCustomDurationInput('');
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-lg font-semibold border transition-all tabular-nums text-xs ${
                    !isCustomDuration && duration === d
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {d} {language === 'id' ? 'Menit' : 'Min'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setIsCustomDuration(true);
                  if (!customDurationInput && duration) {
                    setCustomDurationInput(String(duration));
                  }
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg font-semibold border transition-all text-xs ${
                  isCustomDuration
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                {language === 'id' ? 'Kustom' : 'Custom'}
              </button>
            </div>
            {isCustomDuration && (
            <div className="mt-2 flex items-center gap-2 w-full min-w-0 max-w-full animate-fade-in">
                <input
                  type="number"
                  min="1"
                  max="720"
                  autoFocus
                  value={customDurationInput}
                  onChange={(e) => {
                    setCustomDurationInput(e.target.value);
                    const parsed = parseInt(e.target.value, 10);
                    if (!isNaN(parsed) && parsed >= 1 && parsed <= 720) {
                      setDuration(parsed);
                    }
                  }}
                  placeholder={language === 'id' ? 'Masukkan durasi (menit)' : 'Enter duration (minutes)'}
                  className="w-full min-w-0 max-w-full box-border h-9 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <span className="text-xs text-slate-500 font-medium">
                  {language === 'id' ? 'Menit' : 'Minutes'}
                </span>
              </div>
            )}
          </div>

          {/* Task Intensity: Low (Green), Medium (Blue), High (Red) */}
          <div className="w-full min-w-0 max-w-full">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <label className="block font-semibold text-slate-700">
                  {language === 'id' ? 'Intensitas Tugas *' : 'Task Intensity *'}
                </label>
                <InfoTooltip
                  align="left"
                  label={language === 'id' ? 'Cara kerja sistem prioritas' : 'How prioritization works'}
                  text={
                    language === 'id'
                      ? 'Intensitas menentukan prioritas tugas dan penempatannya di jadwal. Tinggi masuk kandidat 3 Prioritas Utama & jam puncak energi; Sedang diseimbangkan; Rendah ditempatkan di luar jam puncak.'
                      : 'Intensity guides priority and time placement: High qualifies for Top 3 Focus & peak energy hours; Medium balances mid-day; Low stays outside peak hours.'
                  }
                />
              </div>
              {selectedCategory && (() => {
                const chosenCat = categories.find((c) => c.name === selectedCategory);
                if (!chosenCat) return null;
                const defaultLabel = getLocalizedFocusLabel(resolveCategoryFocusType(chosenCat), language);
                return (
                  <span className="text-[11px] text-slate-500 break-words">
                    {language === 'id'
                      ? `Bawaan ${chosenCat.name}: ${defaultLabel}`
                      : `${chosenCat.name} default: ${defaultLabel}`}
                  </span>
                );
              })()}
            </div>
            <div className="flex flex-wrap gap-2 w-full">
              {[
                { type: 'Low' as FocusType, label: language === 'id' ? 'Rendah' : 'Low', active: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20 shadow-xs' },
                { type: 'Medium' as FocusType, label: language === 'id' ? 'Sedang' : 'Medium', active: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20 shadow-xs' },
                { type: 'High' as FocusType, label: language === 'id' ? 'Tinggi' : 'High', active: 'border-red-600 bg-red-50 text-red-900 ring-2 ring-red-500/20 shadow-xs' },
              ].map((opt) => {
                const isSelected = focusType === opt.type || (opt.type === 'High' && focusType === 'Deep Focus') || (opt.type === 'Low' && focusType === 'Light');
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setFocusType(opt.type)}
                    className={`flex-1 min-w-[84px] py-2 px-2 rounded-xl border font-bold text-center transition-all ${
                      isSelected
                        ? opt.active
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {focusType && (
              <div className="mt-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                {focusType === 'High' || focusType === 'Deep Focus'
                  ? (language === 'id'
                      ? 'Dampak prioritas: Masuk kandidat 3 Prioritas Utama dan didahulukan pada jam puncak ritme energi Anda.'
                      : 'Priority impact: Qualifies for Top 3 Focus and is prioritized into your peak energy window.')
                  : focusType === 'Low' || focusType === 'Light'
                  ? (language === 'id'
                      ? 'Dampak prioritas: Ditempatkan di luar jam puncak agar energi fokus utama Anda tetap terjaga.'
                      : 'Priority impact: Placed outside peak hours so your core focus energy stays protected.')
                  : (language === 'id'
                      ? 'Dampak prioritas: Dijadwalkan secara seimbang setelah tugas prioritas utama Anda.'
                      : 'Priority impact: Scheduled evenly after your primary focus priorities.')}
              </div>
            )}
          </div>

          {/* Time Slot: Date & Start Hour (1 field per row on mobile, 2 cols on sm+) */}
          {!isBacklog ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full pt-1 animate-fade-in">
              <div className="min-w-0 w-full max-w-full box-border">
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="slot-date">
                  {language === 'id' ? 'Tanggal *' : 'Date *'}
                </label>
                <DatePickerField
                  id="slot-date"
                  value={dateDisplay}
                  onChange={(val) => setDateDisplay(val)}
                  language={language}
                  size="lg"
                  className="w-full min-w-0 max-w-full box-border"
                />
              </div>
              <div className="min-w-0 w-full max-w-full box-border">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700 shrink-0" htmlFor="slot-hour">
                    {language === 'id' ? 'Jam Mulai *' : 'Start Hour *'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const catObj = categories.find((c) => c.name === selectedCategory);
                      const parsedCustom = isCustomDuration ? parseInt(customDurationInput, 10) : NaN;
                      const effectiveDur =
                        isCustomDuration && !Number.isNaN(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 720
                          ? parsedCustom
                          : duration || 30;
                      const catWindow = resolveCategoryScheduleWindow(catObj);
                      const rec = suggestOptimalScheduleSlot(
                        effectiveDur,
                        focusType || catObj?.focusType || 'Medium',
                        dateDisplay || formatCurrentDate(new Date(), 'en'),
                        needRestAfter ? restDuration : 0,
                        catWindow,
                        taskToEdit?.id,
                        dependsOnTaskId || undefined
                      );
                      if (!rec.found || !rec.startTime) {
                        setError(
                          language === 'id'
                            ? 'Tidak ditemukan slot bebas di luar Jam Tenang dan jadwal yang ada. Coba durasi lebih singkat atau pilih tanggal lain.'
                            : 'No open slot fits outside Quiet Hours and existing tasks. Try a shorter duration or another date.'
                        );
                        return;
                      }
                      if (rec.shiftedDays > 0 || !dateDisplay) {
                        setDateDisplay(rec.dateISO);
                      }
                      setStartHourDisplay(rec.startTime);
                      setError(null);
                      setSuggestedSlot(null);
                      if (rec.shiftedDays > 0) {
                        showToast(
                          language === 'id'
                            ? `Slot hari ini penuh atau sudah lewat. Disarankan pada ${rec.dateISO} pukul ${rec.startTime}.`
                            : `No open slot left on that day. Suggested ${rec.dateISO} at ${rec.startTime}.`,
                          'info'
                        );
                      }
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline shrink-0"
                    title={
                      language === 'id'
                        ? 'Rekomendasikan jam kosong sesuai zona kategori, ritme, dan Jam Tenang'
                        : 'Suggest an open slot honoring category zone, rhythm, and Quiet Hours'
                    }
                  >
                    {language === 'id' ? 'Pilih Jam Terbaik' : 'Pick Best Time'}
                  </button>
                </div>
                <TimePicker24
                  id="slot-hour"
                  value={startHourDisplay}
                  onChange={(val) => {
                    setStartHourDisplay(val);
                    setError(null);
                    setSuggestedSlot(null);
                  }}
                  language={language}
                  size="lg"
                  className="w-full min-w-0 max-w-full box-border"
                />
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs text-blue-800 flex items-center gap-2 animate-fade-in">
              <span>
                {language === 'id'
                  ? 'Antrean Tugas: Tanggal dan jam mulai tidak diperlukan sekarang. Tugas tersimpan rapi di antrean Anda.'
                  : 'Unscheduled Task: No date or start time needed right now. It will be saved to your Later List.'}
              </span>
            </div>
          )}

          {/* Toggles */}
          <div className="space-y-3 pt-2 w-full min-w-0 max-w-full">
            <label className="flex items-center justify-between gap-3 w-full max-w-full box-border p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="min-w-0 flex-1 break-words">
                <span className="font-semibold text-slate-800 block">
                  {language === 'id' ? 'Simpan ke Antrean Tugas' : 'Save for Later'}
                </span>
                <span className="text-[11px] text-slate-500 break-words">
                  {language === 'id'
                    ? 'Tugas disimpan tanpa jadwal tetap untuk diatur nanti'
                    : 'Save for later without fixed scheduling'}
                </span>
              </div>
              <input
                type="checkbox"
                checked={isBacklog}
                onChange={(e) => setIsBacklog(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
            </label>

            {/* Rest Buffer (0, 5, 10, 15, 30, 45, custom) */}
              <div className="w-full max-w-full box-border rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5 transition-all">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="min-w-0 flex-1 break-words">
                  <span className="font-semibold text-slate-800 block text-xs">
                    {language === 'id' ? 'Jeda Istirahat Setelah Tugas' : 'Rest Break After Task'}
                  </span>
                  <span className="text-[11px] text-slate-500 break-words">
                    {language === 'id'
                      ? `Menyisipkan jeda ${needRestAfter ? restDuration : 0} menit setelah tugas untuk memulihkan energi`
                      : `Adds a ${needRestAfter ? restDuration : 0}-min break after this task to help you recharge`}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={needRestAfter}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setNeedRestAfter(checked);
                    if (checked && restDuration === 0) {
                      setRestDuration(configuredRestMinutes || 10);
                    }
                  }}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 w-4 h-4 cursor-pointer"
                />
              </label>

              {needRestAfter && (
                <div className="pt-2 border-t border-slate-200/80 animate-fade-in space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="block text-[11px] font-semibold text-slate-600">
                      {language === 'id' ? 'Durasi Jeda Istirahat' : 'Rest Break Duration'}
                    </span>
                    <span className="text-xs font-bold text-teal-700 tabular-nums">
                      {restDuration} {language === 'id' ? 'Menit' : 'Minutes'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                    {REST_BUFFER_PRESETS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setRestDuration(r);
                          setIsCustomRest(false);
                          setCustomRestInput('');
                        }}
                        className={`shrink-0 px-2.5 py-1 rounded-lg font-semibold border transition-all tabular-nums text-xs ${
                          !isCustomRest && restDuration === r
                            ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {r}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomRest(true);
                        if (!customRestInput && restDuration) {
                          setCustomRestInput(String(restDuration));
                        }
                      }}
                      className={`shrink-0 px-2.5 py-1 rounded-lg font-semibold border transition-all text-xs ${
                        isCustomRest
                          ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {language === 'id' ? 'Kustom' : 'Custom'}
                    </button>
                  </div>
                  {isCustomRest && (
                    <div className="flex items-center gap-2 pt-1 animate-fade-in">
                      <input
                        type="number"
                        min="0"
                        max="180"
                        autoFocus
                        value={customRestInput}
                        onChange={(e) => {
                          setCustomRestInput(e.target.value);
                          const parsed = parseInt(e.target.value, 10);
                          if (!isNaN(parsed) && parsed >= 0) {
                            setRestDuration(parsed);
                          }
                        }}
                        placeholder={language === 'id' ? 'Jeda istirahat (menit)' : 'Rest break (minutes)'}
                        className="w-40 h-9 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
                      />
                      <span className="text-xs text-slate-500 font-medium">
                        {language === 'id' ? 'Menit' : 'Minutes'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Linked Task Sequence (Optional: protects order during auto-rescheduling) */}
            {!isBacklog && (
              <div className="w-full max-w-full box-border rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 transition-all">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-semibold text-slate-800 block">
                      {language === 'id' ? 'Bagian dari Rangkaian Tugas (Opsional)' : 'Part of a Linked Task Sequence (Optional)'}
                    </span>
                    <span className="text-[11px] text-slate-500 block break-words">
                      {language === 'id'
                        ? 'Penjadwalan otomatis akan menjaga urutan dan memindahkan tugas berkaitan sebagai satu kesatuan.'
                        : 'Auto-rescheduling preserves step order and shifts linked tasks together as one unit.'}
                    </span>
                  </div>
                </div>
                <select
                  id="linked-predecessor-select"
                  value={dependsOnTaskId}
                  onChange={(e) => {
                    setDependsOnTaskId(e.target.value);
                    setError(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  <option value="">
                    {language === 'id'
                      ? 'Tidak terkait dengan tugas lain (mandiri)'
                      : 'Standalone task (not linked)'}
                  </option>
                  {linkableTasks.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {language === 'id' ? 'Lanjutan dari: ' : 'Continues after: '}
                      {candidate.title} ({candidate.startHourDisplay || '-'} • {formatToDisplayDate(candidate.dateDisplay) || '-'})
                    </option>
                  ))}
                </select>
                {dependsOnTaskId && (
                  <p className="text-[11px] text-blue-700 font-medium">
                    {language === 'id'
                      ? 'Tips: Klik "Pilih Jam Terbaik" di atas untuk langsung menempatkan tugas ini setelah tugas sebelumnya.'
                      : 'Tip: Click "Pick Best Time" above to place this step right after the linked task.'}
                  </p>
                )}
              </div>
            )}

            {/* Recurring Task Checkbox */}
            <div className="w-full max-w-full box-border rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-3 transition-all">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="min-w-0 flex-1 break-words">
                  <span className="font-semibold text-slate-800 block">
                    {language === 'id' ? 'Tugas Berulang' : 'Recurring Task'}
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    {language === 'id'
                      ? 'Diulang otomatis sesuai jadwal agar Anda tidak perlu mengisinya ulang'
                      : 'Repeats automatically on schedule so you do not have to re-enter it'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Repetition Frequency Options (Shown when isRecurring is true) */}
              {isRecurring && (
                <div className="pt-2 border-t border-slate-200/80 animate-fade-in space-y-2">
                  <span className="block text-[11px] font-semibold text-slate-600">
                    {language === 'id' ? 'Frekuensi Pengulangan' : 'Repetition Frequency'}
                  </span>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                    {[
                      { id: 'daily', labelEn: 'Daily', labelId: 'Setiap Hari' },
                      { id: 'weekdays', labelEn: 'Weekdays (Mon-Fri)', labelId: 'Hari Kerja (Sen-Jum)' },
                      { id: 'weekly', labelEn: 'Weekly', labelId: 'Setiap Minggu' },
                      { id: 'custom', labelEn: 'Custom Days', labelId: 'Pilih Hari' },
                    ].map((pattern) => {
                      const isSelected = recurrencePattern === pattern.id;
                      return (
                        <button
                          key={pattern.id}
                          type="button"
                          onClick={() => setRecurrencePattern(pattern.id as RecurrencePattern)}
                          className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${
                            isSelected
                              ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {language === 'id' ? pattern.labelId : pattern.labelEn}
                        </button>
                      );
                    })}
                  </div>

                  {/* If custom is selected: day selection pills */}
                  {recurrencePattern === 'custom' && (
                    <div className="pt-1 animate-fade-in">
                      <div className="flex items-center gap-1.5">
                        {(weekStartDay === 'sunday'
                          ? [
                              { day: 0, nameEn: 'S', nameId: 'Min', fullEn: 'Sun' },
                              { day: 1, nameEn: 'M', nameId: 'Sen', fullEn: 'Mon' },
                              { day: 2, nameEn: 'T', nameId: 'Sel', fullEn: 'Tue' },
                              { day: 3, nameEn: 'W', nameId: 'Rab', fullEn: 'Wed' },
                              { day: 4, nameEn: 'T', nameId: 'Kam', fullEn: 'Thu' },
                              { day: 5, nameEn: 'F', nameId: 'Jum', fullEn: 'Fri' },
                              { day: 6, nameEn: 'S', nameId: 'Sab', fullEn: 'Sat' },
                            ]
                          : [
                              { day: 1, nameEn: 'M', nameId: 'Sen', fullEn: 'Mon' },
                              { day: 2, nameEn: 'T', nameId: 'Sel', fullEn: 'Tue' },
                              { day: 3, nameEn: 'W', nameId: 'Rab', fullEn: 'Wed' },
                              { day: 4, nameEn: 'T', nameId: 'Kam', fullEn: 'Thu' },
                              { day: 5, nameEn: 'F', nameId: 'Jum', fullEn: 'Fri' },
                              { day: 6, nameEn: 'S', nameId: 'Sab', fullEn: 'Sat' },
                              { day: 0, nameEn: 'S', nameId: 'Min', fullEn: 'Sun' },
                            ]
                        ).map((d) => {
                          const active = recurrenceDays.includes(d.day);
                          return (
                            <button
                              key={d.day}
                              type="button"
                              onClick={() => {
                                if (active) {
                                  if (recurrenceDays.length > 1) {
                                    setRecurrenceDays(recurrenceDays.filter((x) => x !== d.day));
                                  }
                                } else {
                                  setRecurrenceDays([...recurrenceDays, d.day].sort());
                                }
                              }}
                              className={`w-8 h-8 rounded-lg text-xs font-bold border flex items-center justify-center transition-all ${
                                active
                                  ? 'border-purple-600 bg-purple-100 text-purple-800 ring-1 ring-purple-600/30'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                              title={language === 'id' ? d.nameId : d.fullEn}
                            >
                              {language === 'id' ? d.nameId : d.nameEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {taskToEdit?.isRecurring && (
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
          </div>

          </fieldset>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            {taskToEdit && !isCompletedEditLocked ? (
              <button
                type="button"
                onClick={() => setIsConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors"
              >
                <TrashIcon size="xs" />
                <span>{language === 'id' ? 'Hapus Tugas' : 'Delete Task'}</span>
              </button>
            ) : isCompletedEditLocked ? (
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
              </span>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeAddTaskModal}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition-colors"
              >
                {isCompletedEditLocked
                  ? language === 'id' ? 'Tutup' : 'Close'
                  : language === 'id' ? 'Batal' : 'Cancel'}
              </button>
              {!isCompletedEditLocked && (
                <button
                  type="submit"
                  className="py-2.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm transition-all text-center"
                >
                  {taskToEdit
                    ? language === 'id'
                      ? 'Simpan'
                      : 'Save'
                  : language === 'id'
                  ? 'Tambah Tugas'
                  : 'Add Task'}
                </button>
              )}
            </div>
          </div>
        </form>
        </>
        )}
      </div>
    </div>
  );
};
