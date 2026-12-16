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
import {
  XIcon,
  ClockIcon,
  CalendarIcon,
  PencilIcon,
  TrashIcon,
  RepeatIcon,
} from '../../components/icons';
import { TimePicker24 } from '../../components/primitive/TimePicker24';
import { DatePickerField } from '../../components/primitive/DatePickerField';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';
import { ActiveTaskElapsedText } from '../../components/organism/ActiveFocusBar';
import {
  formatCurrentDate,
  formatToDisplayDate,
  isTimeOverlappingQuietHours,
  isValidTime24,
  normalizeTime24Input,
  normalizeToISODate,
  parseTime24ToMinutes,
  projectTaskForDate,
} from '../../lib/date-utils';
import { evaluateTaskExecution } from '../../lib/execution-analytics';
import {
  findScheduleConflictUsingRecurrence,
  getLinkablePredecessorTasks,
  resolveLinkedFieldsForSubmit,
} from '../../lib/task-form-utils';

const TASK_DURATION_PRESETS = [10, 15, 30, 45, 50, 60] as const;
const REST_BUFFER_PRESETS = [0, 5, 10, 15, 30, 45] as const;

export const TaskDetailModal: React.FC = () => {
  const {
    tasks,
    selectedTaskForDetail,
    selectedTaskOccurrenceDate,
    setSelectedTaskForDetail,
    detailModalFocusActualDuration,
    clearDetailModalFocusActualDuration,
    updateTask,
    removeTask,
    skipRecurringTaskOnDate,
    startTask,
    pauseTask,
    resumeTask,
    stopFocusSession,
    quickShiftTask,
    toggleTaskComplete,
    updateTaskActualDuration,
    suggestOptimalScheduleSlot,
    showToast,
    categories,
    user,
    restMinutesPerTask,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    weekStartDay,
    language,
  } = useFocient();

  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isEditingActual, setIsEditingActual] = useState(false);
  const [actualDurationInput, setActualDurationInput] = useState('');

  // In-place Edit form state (100% parity with AddTaskModal without double modal hop)
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDuration, setEditDuration] = useState<number>(30);
  const [isCustomDuration, setIsCustomDuration] = useState(false);
  const [customDurationInput, setCustomDurationInput] = useState('');
  const [editFocusType, setEditFocusType] = useState<FocusType>('Medium');
  const [editDate, setEditDate] = useState('');
  const [editStartHour, setEditStartHour] = useState('');
  const [editIsBacklog, setEditIsBacklog] = useState(false);
  const [editNeedRest, setEditNeedRest] = useState(false);
  const [editRestDuration, setEditRestDuration] = useState<number>(10);
  const [isCustomRest, setIsCustomRest] = useState(false);
  const [customRestInput, setCustomRestInput] = useState('');
  const [editIsRecurring, setEditIsRecurring] = useState(false);
  const [editRecurrencePattern, setEditRecurrencePattern] = useState<RecurrencePattern>('daily');
  const [editRecurrenceDays, setEditRecurrenceDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [recurringEditScope, setRecurringEditScope] = useState<RecurringEditScope>('this_occurrence');
  const [editDependsOnTaskId, setEditDependsOnTaskId] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuggestedSlot, setEditSuggestedSlot] = useState<{
    time: string;
    dateISO: string;
    shiftedDays: number;
  } | null>(null);

  const configuredRestMinutes = restMinutesPerTask || user?.restTimePerTask || 10;

  const hydrateEditForm = (source: MobileTask) => {
    setEditTitle(source.title);
    setEditCategory(source.categoryName);

    if (TASK_DURATION_PRESETS.includes(source.durationMinutes as (typeof TASK_DURATION_PRESETS)[number])) {
      setEditDuration(source.durationMinutes);
      setIsCustomDuration(false);
      setCustomDurationInput('');
    } else {
      setEditDuration(source.durationMinutes);
      setIsCustomDuration(true);
      setCustomDurationInput(String(source.durationMinutes));
    }

    const mappedFocus: FocusType =
      source.focusType === 'Deep Focus'
        ? 'High'
        : source.focusType === 'Light'
        ? 'Low'
        : source.focusType || 'Medium';
    setEditFocusType(mappedFocus);

    setEditDate(source.isBacklog ? '' : normalizeToISODate(source.dateDisplay || ''));
    setEditStartHour(source.isBacklog ? '' : source.startHourDisplay || '');
    setEditIsBacklog(source.isBacklog || false);
    setEditNeedRest(source.needRestAfter ?? (source.restMinutes > 0));

    const taskRest = source.restMinutes ?? 0;
    if (REST_BUFFER_PRESETS.includes(taskRest as (typeof REST_BUFFER_PRESETS)[number])) {
      setEditRestDuration(taskRest);
      setIsCustomRest(false);
      setCustomRestInput('');
    } else {
      setEditRestDuration(taskRest);
      setIsCustomRest(true);
      setCustomRestInput(String(taskRest));
    }

    setEditIsRecurring(source.isRecurring || false);
    setEditRecurrencePattern(source.recurrencePattern || 'daily');
    setEditRecurrenceDays(source.recurrenceDays || [1, 2, 3, 4, 5]);
    setRecurringEditScope('this_occurrence');
    setEditDependsOnTaskId(source.dependsOnTaskId || '');
    setEditError(null);
    setEditSuggestedSlot(null);
  };

  // Initialize when target task changes (kept separate from focus-actual flag so clearing flag never closes inline editor)
  useEffect(() => {
    if (selectedTaskForDetail) {
      hydrateEditForm(selectedTaskForDetail);
      setIsConfirmDeleteOpen(false);
      setIsEditing(false);
      setIsEditingActual(false);
      setActualDurationInput(
        String(selectedTaskForDetail.actualDurationMinutes || selectedTaskForDetail.durationMinutes || 30)
      );
    }
  }, [selectedTaskForDetail?.id]);

  // Open inline Actual Duration editor cleanly when requested via toast action (disabled for COMPLETED immutable tasks)
  useEffect(() => {
    if (
      selectedTaskForDetail &&
      detailModalFocusActualDuration &&
      selectedTaskForDetail.status !== 'completed'
    ) {
      setIsEditingActual(true);
      setActualDurationInput(
        String(selectedTaskForDetail.actualDurationMinutes || selectedTaskForDetail.durationMinutes || 30)
      );
      clearDetailModalFocusActualDuration();
    } else if (detailModalFocusActualDuration) {
      clearDetailModalFocusActualDuration();
    }
  }, [selectedTaskForDetail?.id, selectedTaskForDetail?.status, detailModalFocusActualDuration, clearDetailModalFocusActualDuration]);

  if (!selectedTaskForDetail) return null;

  const masterTask = tasks.find((t) => t.id === selectedTaskForDetail.id) || selectedTaskForDetail;
  const activeOccurrenceDate = selectedTaskOccurrenceDate || masterTask.dateDisplay;
  const task = projectTaskForDate(masterTask, activeOccurrenceDate);
  const isTaskCompleted = task.status === 'completed';
  const executionEval = evaluateTaskExecution(task);
  const linkedChainMembers = task.linkedGroupId
    ? tasks
        .filter((t) => t.linkedGroupId === task.linkedGroupId)
        .sort((a, b) => (a.linkedOrder ?? 1) - (b.linkedOrder ?? 1))
    : [];
  const dependentChildren = tasks.filter((t) => t.dependsOnTaskId === task.id);
  const needsDeleteConfirm = Boolean(task.isRecurring) || dependentChildren.length > 0;

  const linkableTasks = getLinkablePredecessorTasks(tasks, task.id);

  const handleClose = () => {
    setIsConfirmDeleteOpen(false);
    setIsEditing(false);
    setIsEditingActual(false);
    setSelectedTaskForDetail(null);
  };

  const handleDeleteDirect = () => {
    removeTask(task.id);
    setIsConfirmDeleteOpen(false);
    setIsEditing(false);
    setSelectedTaskForDetail(null);
  };

  const handleDeleteSingleOccurrence = () => {
    const targetISO =
      selectedTaskOccurrenceDate ||
      normalizeToISODate(editDate || task.dateDisplay || '') ||
      normalizeToISODate(formatCurrentDate(new Date(), 'en'));
    skipRecurringTaskOnDate(task.id, targetISO);
    setIsConfirmDeleteOpen(false);
    setIsEditing(false);
    setSelectedTaskForDetail(null);
  };

  const handleDeleteRequest = () => {
    // 1-click immediate delete with 6s Undo Toast for standalone tasks;
    // keep confirmation only when task is recurring or blocks linked follow-up step(s).
    if (needsDeleteConfirm) {
      setIsConfirmDeleteOpen(true);
    } else {
      handleDeleteDirect();
    }
  };

  const handleOpenInPlaceEdit = () => {
    if (isTaskCompleted) return;
    hydrateEditForm(task);
    setIsEditing(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTaskCompleted) return;
    if (!editTitle.trim()) {
      setEditError(language === 'id' ? 'Nama tugas wajib diisi' : 'Task name is required');
      return;
    }
    if (!editCategory) {
      setEditError(language === 'id' ? 'Kategori tugas wajib dipilih' : 'Category is required');
      return;
    }

    const effectiveDuration = isCustomDuration ? parseInt(customDurationInput, 10) : editDuration;
    if (!Number.isFinite(effectiveDuration) || effectiveDuration < 1 || effectiveDuration > 720) {
      setEditError(
        language === 'id'
          ? 'Durasi tugas harus antara 1 hingga 720 menit.'
          : 'Task duration must be between 1 and 720 minutes.'
      );
      return;
    }

    const catObj = categories.find((c) => c.name === editCategory) || categories[0];
    const categoryColor = catObj?.colorHex || task.categoryColor || '#2563EB';
    const catWindow = resolveCategoryScheduleWindow(catObj);

    let normalizedStartHour = editStartHour;
    if (!editIsBacklog) {
      if (!editDate) {
        setEditError(language === 'id' ? 'Tanggal wajib dipilih' : 'Date is required');
        return;
      }
      if (!editStartHour || !editStartHour.trim()) {
        setEditError(language === 'id' ? 'Jam mulai wajib dipilih' : 'Start hour is required');
        return;
      }
      const normTime = normalizeTime24Input(editStartHour);
      if (!normTime || !isValidTime24(normTime)) {
        setEditError(
          language === 'id'
            ? 'Format jam mulai tidak valid. Gunakan format 24 jam (00:00 - 23:59).'
            : 'Invalid start hour format. Please use 24-hour format (00:00 - 23:59).'
        );
        return;
      }
      normalizedStartHour = normTime;

      // Schedule collision check (recurring-aware via shared helper)
      const conflictingTask = findScheduleConflictUsingRecurrence(tasks, {
        dateDisplay: editDate,
        startHourDisplay: normalizedStartHour,
        durationMinutes: effectiveDuration,
        excludeTaskId: task.id,
      });

      if (conflictingTask) {
        const rec = suggestOptimalScheduleSlot(
          effectiveDuration,
          editFocusType,
          editDate,
          editNeedRest ? editRestDuration : 0,
          catWindow,
          task.id,
          editDependsOnTaskId || undefined
        );
        if (rec.found && rec.startTime) {
          setEditSuggestedSlot({ time: rec.startTime, dateISO: rec.dateISO, shiftedDays: rec.shiftedDays });
          const dateNote = rec.shiftedDays > 0 ? ` (${rec.dateISO})` : '';
          setEditError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Saran slot kosong: ${rec.startTime}${dateNote}.`
              : `Schedule conflict with "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Suggested open slot: ${rec.startTime}${dateNote}.`
          );
        } else {
          setEditSuggestedSlot(null);
          setEditError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Silakan pilih waktu lain.`
              : `Schedule conflict with "${conflictingTask.title}" (${conflictingTask.startHourDisplay}). Please pick another slot.`
          );
        }
        return;
      }

      // Quiet hours validation
      if (
        quietHourEnabled &&
        isTimeOverlappingQuietHours(
          normalizedStartHour,
          effectiveDuration,
          quietHourStart,
          quietHourEnd,
          quietHourEnabled
        )
      ) {
        const rec = suggestOptimalScheduleSlot(
          effectiveDuration,
          editFocusType,
          editDate,
          editNeedRest ? editRestDuration : 0,
          catWindow,
          task.id,
          editDependsOnTaskId || undefined
        );
        if (rec.found && rec.startTime) {
          setEditSuggestedSlot({ time: rec.startTime, dateISO: rec.dateISO, shiftedDays: rec.shiftedDays });
          const dateNote = rec.shiftedDays > 0 ? ` (${rec.dateISO})` : '';
          setEditError(
            language === 'id'
              ? `Jam ${normalizedStartHour} masuk Jam Tenang (${quietHourStart} - ${quietHourEnd}). Saran waktu bebas: ${rec.startTime}${dateNote}.`
              : `Time ${normalizedStartHour} overlaps Quiet Hours (${quietHourStart} - ${quietHourEnd}). Suggested slot: ${rec.startTime}${dateNote}.`
          );
        } else {
          setEditSuggestedSlot(null);
          setEditError(
            language === 'id'
              ? `Jam ${normalizedStartHour} masuk Jam Tenang (${quietHourStart} - ${quietHourEnd}).`
              : `Time ${normalizedStartHour} overlaps Quiet Hours (${quietHourStart} - ${quietHourEnd}).`
          );
        }
        return;
      }
    }

    const resolvedLinkedFields = resolveLinkedFieldsForSubmit(tasks, {
      dependsOnTaskId: editDependsOnTaskId,
      isBacklog: editIsBacklog,
      currentTask: task,
    });

    const resolvedFocusType = editFocusType || (catObj ? resolveCategoryFocusType(catObj) : 'Medium');

    const updatedTask: MobileTask = {
      ...masterTask,
      title: editTitle.trim(),
      categoryName: editCategory,
      categoryColor,
      durationMinutes: effectiveDuration,
      focusType: resolvedFocusType,
      energyLevel:
        resolvedFocusType === 'High' || resolvedFocusType === 'Deep Focus'
          ? 'high'
          : resolvedFocusType === 'Low' || resolvedFocusType === 'Light'
          ? 'low'
          : 'medium',
      dateDisplay: editIsBacklog ? '' : editDate,
      startHourDisplay: editIsBacklog ? '' : normalizedStartHour,
      isBacklog: editIsBacklog,
      needRestAfter: editNeedRest,
      restMinutes: editNeedRest ? editRestDuration : 0,
      isRecurring: editIsRecurring,
      recurrencePattern: editIsRecurring ? editRecurrencePattern : undefined,
      recurrenceDays: editIsRecurring && editRecurrencePattern === 'custom' ? editRecurrenceDays : undefined,
      ...resolvedLinkedFields,
    };

    const saved = updateTask(updatedTask, {
      recurringEditScope,
      occurrenceDateISO: normalizeToISODate(activeOccurrenceDate || '') || undefined,
    });
    if (!saved) return;
    setIsEditing(false);
    setEditError(null);
    setEditSuggestedSlot(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
    >
      <div className="bg-white rounded-2xl shadow-focient-4 w-full max-w-[560px] max-h-[90vh] flex flex-col overflow-hidden overflow-x-hidden box-border border border-slate-200 animate-scale-up">
        {/* State 1: Guarded Delete Confirmation (recurring single-day vs series, or linked parent tasks) */}
        {isConfirmDeleteOpen ? (
          <div className="p-6 text-center space-y-4 my-auto">
            <div className="w-14 h-14 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center">
              <TrashIcon size="md" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                {task.isRecurring
                  ? language === 'id'
                    ? 'Hapus Tugas Berulang'
                    : 'Delete Recurring Task'
                  : language === 'id'
                  ? 'Hapus Tugas Ini?'
                  : 'Delete This Task?'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {task.isRecurring
                  ? language === 'id'
                    ? `Pilih apakah Anda hanya ingin melewati "${task.title}" untuk satu hari ini saja (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)}) atau menghapus seluruh jadwal berulangnya.`
                    : `Choose whether to remove "${task.title}" for this single day only (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)}) or delete the entire recurring series.`
                  : language === 'id'
                  ? `Tugas "${task.title}" memiliki ${dependentChildren.length} tugas lanjutan dalam rangkaiannya. Anda tetap bisa membatalkan penghapusan lewat tombol Urungkan.`
                  : `"${task.title}" has ${dependentChildren.length} linked follow-up step(s). You can still restore it via Undo.`}
              </p>
            </div>

            {task.isRecurring ? (
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleDeleteSingleOccurrence}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                >
                  {language === 'id'
                    ? `Hapus untuk Hari Ini Saja (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)})`
                    : `Delete for This Day Only (${formatToDisplayDate(selectedTaskOccurrenceDate || task.dateDisplay)})`}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteDirect}
                  className="w-full py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs transition-all cursor-pointer"
                >
                  {language === 'id'
                    ? 'Hapus Semua Jadwal Berulang'
                    : 'Delete All Recurring Occurrences'}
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
                  onClick={handleDeleteDirect}
                  className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-sm transition-all"
                >
                  {language === 'id' ? 'Ya, Hapus' : 'Yes, Delete'}
                </button>
              </div>
            )}
          </div>
        ) : isEditing ? (
          /* State 2: Unified In-Place Edit Task Sheet (locked read-only if COMPLETED) */
          <>
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">
                  {language === 'id' ? 'Ubah Tugas' : 'Edit Task'}
                </h2>
                {isTaskCompleted && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                    {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                aria-label="Close"
              >
                <XIcon size="sm" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="w-full min-w-0 max-w-full p-6 overflow-y-auto overflow-x-hidden box-border space-y-4 text-xs flex-1">
              <fieldset disabled={isTaskCompleted} className="w-full min-w-0 max-w-full space-y-4">
              {editError && (
                <div className="w-full min-w-0 max-w-full box-border break-words p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium space-y-2">
                  <p>{editError}</p>
                  {editSuggestedSlot && (
                    <div className="pt-2 flex items-center justify-between border-t border-red-200/60">
                      <span className="text-[11px] text-red-800 font-semibold">
                        {language === 'id'
                          ? `Terapkan saran (${editSuggestedSlot.time}${editSuggestedSlot.shiftedDays > 0 ? ` · ${editSuggestedSlot.dateISO}` : ''})?`
                          : `Apply suggested time (${editSuggestedSlot.time}${editSuggestedSlot.shiftedDays > 0 ? ` · ${editSuggestedSlot.dateISO}` : ''})?`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditStartHour(editSuggestedSlot.time);
                          if (editSuggestedSlot.shiftedDays > 0 && editSuggestedSlot.dateISO) {
                            setEditDate(editSuggestedSlot.dateISO);
                          }
                          setEditSuggestedSlot(null);
                          setEditError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] transition-colors"
                      >
                        {language === 'id' ? `Gunakan ${editSuggestedSlot.time}` : `Use ${editSuggestedSlot.time}`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Task Title */}
              <div className="w-full min-w-0 max-w-full">
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'id' ? 'Nama Tugas *' : 'Task Name *'}
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => {
                    setEditTitle(e.target.value);
                    setEditError(null);
                  }}
                  placeholder={language === 'id' ? 'Tulis nama tugas di sini...' : 'Enter task title...'}
                  className="w-full min-w-0 max-w-full box-border h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white"
                />
              </div>

              {/* Category Chips */}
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
                    const isSelected = editCategory === cat.name;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setEditCategory(cat.name);
                          setEditFocusType(resolveCategoryFocusType(cat));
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
              </div>

              {/* Duration Presets + Custom */}
              <div className="w-full min-w-0 max-w-full">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-slate-700">
                    {language === 'id' ? 'Durasi Tugas *' : 'Task Duration *'}
                  </label>
                  <span className="text-xs font-bold text-blue-600 tabular-nums">
                    {editDuration} {language === 'id' ? 'Menit' : 'Minutes'}
                  </span>
                </div>
                <div className="flex flex-nowrap items-center gap-2 w-full min-w-0 overflow-x-auto overflow-y-hidden pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                  {TASK_DURATION_PRESETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setEditDuration(d);
                        setIsCustomDuration(false);
                        setCustomDurationInput('');
                      }}
                      className={`shrink-0 px-3 py-1.5 rounded-lg font-semibold border transition-all tabular-nums text-xs ${
                        !isCustomDuration && editDuration === d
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
                      if (!customDurationInput && editDuration) {
                        setCustomDurationInput(String(editDuration));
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
                      value={customDurationInput}
                      onChange={(e) => {
                        setCustomDurationInput(e.target.value);
                        const parsed = parseInt(e.target.value, 10);
                        if (!isNaN(parsed) && parsed >= 1 && parsed <= 720) setEditDuration(parsed);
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

              {/* Task Intensity */}
              <div className="w-full min-w-0 max-w-full">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {language === 'id' ? 'Intensitas Fokus *' : 'Task Intensity *'}
                </label>
                <div className="flex flex-wrap gap-2 w-full">
                  {[
                    { type: 'Low' as FocusType, label: language === 'id' ? 'Rendah' : 'Low', active: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20 shadow-xs' },
                    { type: 'Medium' as FocusType, label: language === 'id' ? 'Sedang' : 'Medium', active: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20 shadow-xs' },
                    { type: 'High' as FocusType, label: language === 'id' ? 'Tinggi' : 'High', active: 'border-red-600 bg-red-50 text-red-900 ring-2 ring-red-500/20 shadow-xs' },
                  ].map((opt) => {
                    const isSelected = editFocusType === opt.type;
                    return (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => setEditFocusType(opt.type)}
                        className={`flex-1 min-w-[84px] py-2 px-2 rounded-xl border font-bold text-center transition-all ${
                          isSelected ? opt.active : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date & Start Hour + Pick Best Time */}
              {!editIsBacklog && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full pt-1 animate-fade-in">
                  <div className="min-w-0 w-full max-w-full box-border">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {language === 'id' ? 'Tanggal *' : 'Date *'}
                    </label>
                    <DatePickerField
                      value={editDate}
                      onChange={(val) => {
                        setEditDate(val);
                        setEditError(null);
                      }}
                      language={language}
                      size="lg"
                      className="w-full min-w-0 max-w-full box-border"
                    />
                  </div>
                  <div className="min-w-0 w-full max-w-full box-border">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700 shrink-0">
                        {language === 'id' ? 'Jam Mulai *' : 'Start Hour *'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const catObj = categories.find((c) => c.name === editCategory);
                          const parsedCustom = isCustomDuration ? parseInt(customDurationInput, 10) : NaN;
                          const effectiveDur =
                            isCustomDuration && !Number.isNaN(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 720
                              ? parsedCustom
                              : editDuration || 30;
                          const rec = suggestOptimalScheduleSlot(
                            effectiveDur,
                            editFocusType,
                            editDate || formatCurrentDate(new Date(), 'en'),
                            editNeedRest ? editRestDuration : 0,
                            resolveCategoryScheduleWindow(catObj),
                            task.id,
                            editDependsOnTaskId || undefined
                          );
                          if (!rec.found || !rec.startTime) {
                            setEditError(
                              language === 'id'
                                ? 'Tidak ditemukan slot bebas di luar Jam Tenang dan jadwal yang ada.'
                                : 'No open slot fits outside Quiet Hours and existing tasks.'
                            );
                            return;
                          }
                          if (rec.shiftedDays > 0 || !editDate) {
                            setEditDate(rec.dateISO);
                          }
                          setEditStartHour(rec.startTime);
                          setEditError(null);
                          setEditSuggestedSlot(null);
                          if (rec.shiftedDays > 0) {
                            showToast(
                              language === 'id'
                                ? `Slot hari itu penuh/terlewat. Disarankan ${rec.dateISO} pukul ${rec.startTime}.`
                                : `No open slot left on that day. Suggested ${rec.dateISO} at ${rec.startTime}.`,
                              'info'
                            );
                          }
                        }}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline shrink-0"
                      >
                        {language === 'id' ? 'Pilih Jam Terbaik' : 'Pick Best Time'}
                      </button>
                    </div>
                    <TimePicker24
                      value={editStartHour}
                      onChange={(val) => {
                        setEditStartHour(val);
                        setEditError(null);
                        setEditSuggestedSlot(null);
                      }}
                      language={language}
                      size="lg"
                      className="w-full min-w-0 max-w-full box-border"
                    />
                  </div>
                </div>
              )}

              {/* Backlog Task Checkbox */}
              <div className="w-full max-w-full box-border p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <label className="flex items-center justify-between gap-3 w-full max-w-full box-border cursor-pointer">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-semibold text-slate-800 block">
                      {language === 'id' ? 'Simpan ke Antrean Tugas' : 'Save for Later'}
                    </span>
                    <span className="text-[11px] text-slate-500 break-words">
                      {language === 'id' ? 'Simpan untuk nanti tanpa jadwal pasti' : 'Save for later without fixed scheduling'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={editIsBacklog}
                    onChange={(e) => setEditIsBacklog(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* Rest Buffer */}
              <div className="w-full max-w-full box-border p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-center justify-between gap-3 w-full max-w-full box-border cursor-pointer">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-semibold text-slate-800 block">
                      {language === 'id' ? 'Jeda Istirahat Setelah Tugas' : 'Rest Break After Task'}
                    </span>
                    <span className="text-[11px] text-slate-500 break-words">
                      {language === 'id'
                        ? `Jeda ${editNeedRest ? editRestDuration : 0} menit setelah tugas untuk memulihkan energi`
                        : `${editNeedRest ? editRestDuration : 0}-min break after this task to recharge`}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={editNeedRest}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditNeedRest(checked);
                      if (checked && editRestDuration === 0) {
                        setEditRestDuration(configuredRestMinutes || 10);
                      }
                    }}
                    className="w-4 h-4 rounded text-teal-600 border-slate-300 focus:ring-teal-500 cursor-pointer"
                  />
                </label>

                {editNeedRest && (
                  <div className="w-full min-w-0 max-w-full pt-2 border-t border-slate-200/80 space-y-2 animate-fade-in">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                      {REST_BUFFER_PRESETS.filter((r) => r > 0).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setEditRestDuration(r);
                            setIsCustomRest(false);
                            setCustomRestInput('');
                          }}
                          className={`shrink-0 px-2.5 py-1 rounded-lg font-semibold border text-xs tabular-nums transition-all ${
                            !isCustomRest && editRestDuration === r
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {r}m
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomRest(true);
                          if (!customRestInput && editRestDuration) {
                            setCustomRestInput(String(editRestDuration));
                          }
                        }}
                        className={`shrink-0 px-2.5 py-1 rounded-lg font-semibold border text-xs transition-all ${
                          isCustomRest
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {language === 'id' ? 'Kustom' : 'Custom'}
                      </button>
                    </div>
                    {isCustomRest && (
                      <div className="flex items-center gap-2 w-full min-w-0 max-w-full">
                        <input
                          type="number"
                          min="0"
                          max="180"
                          value={customRestInput}
                          onChange={(e) => {
                            setCustomRestInput(e.target.value);
                            const parsed = parseInt(e.target.value, 10);
                            if (!isNaN(parsed) && parsed >= 0) setEditRestDuration(parsed);
                          }}
                          className="w-full min-w-0 max-w-full box-border h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 tabular-nums"
                        />
                        <span className="text-[11px] text-slate-500">{language === 'id' ? 'Menit' : 'Minutes'}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Linked Task Sequence */}
              {!editIsBacklog && (
                <div className="w-full max-w-full box-border p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="min-w-0 w-full break-words">
                    <span className="font-semibold text-slate-800 block">
                      {language === 'id' ? 'Bagian dari Rangkaian Tugas (Opsional)' : 'Linked Task Sequence (Optional)'}
                    </span>
                    <span className="text-[11px] text-slate-500 block break-words">
                      {language === 'id'
                        ? 'Menjaga urutan rangkaian saat penjadwalan otomatis berjalan.'
                        : 'Preserves task step order during automatic rescheduling.'}
                    </span>
                  </div>
                  <select
                    value={editDependsOnTaskId}
                    onChange={(e) => {
                      setEditDependsOnTaskId(e.target.value);
                      setEditError(null);
                    }}
                    className="w-full min-w-0 max-w-full box-border h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="">
                      {language === 'id' ? 'Tugas mandiri (tidak terkait)' : 'Standalone task (not linked)'}
                    </option>
                    {linkableTasks.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {language === 'id' ? 'Lanjutan dari: ' : 'Continues after: '}
                        {candidate.title} ({candidate.startHourDisplay || '-'} • {formatToDisplayDate(candidate.dateDisplay) || '-'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Recurrence */}
              <div className="w-full max-w-full box-border p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-center justify-between gap-3 w-full max-w-full box-border cursor-pointer">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-semibold text-slate-800 block">
                      {language === 'id' ? 'Tugas Berulang' : 'Recurring Task'}
                    </span>
                    <span className="text-[11px] text-slate-500 break-words">
                      {language === 'id'
                        ? 'Diulang otomatis sesuai jadwal agar Anda tidak perlu mengisinya ulang'
                        : 'Repeats automatically on schedule'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={editIsRecurring}
                    onChange={(e) => setEditIsRecurring(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-600 border-slate-300 focus:ring-purple-500 cursor-pointer"
                  />
                </label>

                {editIsRecurring && (
                  <div className="w-full min-w-0 max-w-full pt-2 border-t border-slate-200/80 space-y-2 animate-fade-in">
                    <div className="flex flex-wrap gap-2 w-full pb-1">
                      {[
                        { key: 'daily' as RecurrencePattern, label: language === 'id' ? 'Setiap Hari' : 'Daily' },
                        { key: 'weekdays' as RecurrencePattern, label: language === 'id' ? 'Hari Kerja' : 'Weekdays' },
                        { key: 'weekly' as RecurrencePattern, label: language === 'id' ? 'Mingguan' : 'Weekly' },
                        { key: 'custom' as RecurrencePattern, label: language === 'id' ? 'Pilih Hari' : 'Custom Days' },
                      ].map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => setEditRecurrencePattern(p.key)}
                          className={`shrink-0 py-1.5 px-2.5 rounded-lg font-semibold border text-[11px] text-center transition-all ${
                            editRecurrencePattern === p.key
                              ? 'border-purple-600 bg-purple-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    {editRecurrencePattern === 'custom' && (
                      <div className="flex flex-wrap gap-2 w-full pt-1">
                        {(weekStartDay === 'sunday'
                          ? [
                              { day: 0, id: 'Min', en: 'S' },
                              { day: 1, id: 'Sen', en: 'M' },
                              { day: 2, id: 'Sel', en: 'T' },
                              { day: 3, id: 'Rab', en: 'W' },
                              { day: 4, id: 'Kam', en: 'T' },
                              { day: 5, id: 'Jum', en: 'F' },
                              { day: 6, id: 'Sab', en: 'S' },
                            ]
                          : [
                              { day: 1, id: 'Sen', en: 'M' },
                              { day: 2, id: 'Sel', en: 'T' },
                              { day: 3, id: 'Rab', en: 'W' },
                              { day: 4, id: 'Kam', en: 'T' },
                              { day: 5, id: 'Jum', en: 'F' },
                              { day: 6, id: 'Sab', en: 'S' },
                              { day: 0, id: 'Min', en: 'S' },
                            ]
                        ).map((d) => {
                          const active = editRecurrenceDays.includes(d.day);
                          return (
                            <button
                              key={d.day}
                              type="button"
                              onClick={() => {
                                if (active) {
                                  if (editRecurrenceDays.length > 1) {
                                    setEditRecurrenceDays(editRecurrenceDays.filter((x) => x !== d.day));
                                  }
                                } else {
                                  setEditRecurrenceDays([...editRecurrenceDays, d.day].sort());
                                }
                              }}
                              className={`w-8 h-8 rounded-lg text-xs font-bold border flex items-center justify-center transition-all ${
                                active
                                  ? 'border-purple-600 bg-purple-100 text-purple-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {language === 'id' ? d.id : d.en}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {masterTask.isRecurring && (
                <div className="w-full max-w-full box-border break-words p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                  <div className="text-xs font-bold text-slate-800">
                    {language === 'id' ? 'Cakupan Perubahan Tugas Berulang' : 'Recurring Edit Scope'}
                  </div>
                  <p className="text-[11px] text-slate-500 break-words">
                    {language === 'id'
                      ? 'Riwayat masa lalu dan tugas yang sudah selesai tidak akan pernah diubah.'
                      : 'Past occurrences and completed tasks are always preserved.'}
                  </p>
                  <div className="grid grid-cols-1 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setRecurringEditScope('this_occurrence')}
                      className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                        recurringEditScope === 'this_occurrence'
                          ? 'border-blue-600 bg-white text-blue-800 ring-1 ring-blue-600/30 font-semibold'
                          : 'border-slate-200 bg-white/80 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-bold">
                        {language === 'id' ? 'Hanya tugas hari ini' : 'This task only'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                        {language === 'id'
                          ? 'Memisahkan jadwal tanggal ini menjadi tugas mandiri tanpa mengubah hari lain.'
                          : 'Detaches this date as an independent task without changing other days.'}
                      </div>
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
                      <div className="font-bold">
                        {language === 'id'
                          ? 'Tugas ini dan jadwal mendatang (yang belum selesai)'
                          : 'This and upcoming uncompleted tasks'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                        {language === 'id'
                          ? 'Menerapkan perubahan mulai tanggal ini ke depan tanpa menyentuh hari sebelumnya.'
                          : 'Applies changes from this date forward while keeping earlier days untouched.'}
                      </div>
                    </button>
                  </div>
                </div>
              )}
              </fieldset>
            </form>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              {!isTaskCompleted ? (
                <button
                  type="button"
                  onClick={handleDeleteRequest}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors"
                >
                  <TrashIcon size="xs" />
                  <span>{language === 'id' ? 'Hapus Tugas' : 'Delete Task'}</span>
                </button>
              ) : (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                  {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditError(null);
                    setEditSuggestedSlot(null);
                  }}
                  className="py-2 px-3.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-100 transition-colors"
                >
                  {language === 'id' ? 'Tutup' : 'Close'}
                </button>
                {!isTaskCompleted && (
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all text-center"
                  >
                    {language === 'id' ? 'Simpan Perubahan' : 'Save Changes'}
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          /* State 3: Unified Task Sheet View */
          <>
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {language === 'id' ? 'Detail Tugas' : 'Task Detail'}
                </span>
                {isTaskCompleted && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                    {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
                  </span>
                )}
                {task.priority === 'top3' && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {language === 'id' ? 'Prioritas Utama' : 'Top 3'}
                  </span>
                )}
                {task.isRecurring && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                    {task.recurrencePattern === 'daily'
                      ? language === 'id' ? 'Setiap Hari' : 'Daily'
                      : task.recurrencePattern === 'weekdays'
                      ? language === 'id' ? 'Hari Kerja (Sen-Jum)' : 'Weekdays'
                      : task.recurrencePattern === 'weekly'
                      ? language === 'id' ? 'Setiap Minggu' : 'Weekly'
                      : language === 'id' ? 'Pilihan' : 'Custom'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                aria-label="Close"
              >
                <XIcon size="sm" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: task.categoryColor }}
                  />
                  <span className="text-xs font-semibold text-slate-600">{task.categoryName}</span>
                  <span className="text-slate-300">•</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                    task.focusType === 'High' || task.focusType === 'Deep Focus'
                      ? 'text-red-700 bg-red-50 border border-red-200'
                      : task.focusType === 'Medium'
                      ? 'text-sky-700 bg-sky-50 border border-sky-200'
                      : 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                  }`}>
                    {task.focusType === 'Deep Focus' || task.focusType === 'High'
                      ? (language === 'id' ? 'Tinggi' : 'High')
                      : task.focusType === 'Medium'
                      ? (language === 'id' ? 'Sedang' : 'Medium')
                      : (language === 'id' ? 'Rendah' : 'Low')}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 leading-snug">{task.title}</h2>
                {task.notes && <p className="text-xs text-slate-500 mt-1">{task.notes}</p>}
              </div>

              {/* Quick Actions & Plan vs. Actual Execution Panel */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    {language === 'id' ? 'Status & Aksi Cepat' : 'Status & Quick Actions'}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                      task.status === 'completed'
                        ? executionEval.outcome === 'early'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : executionEval.outcome === 'late'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-teal-50 text-teal-700 border-teal-200'
                        : task.status === 'inProgress'
                        ? task.isFocusPaused || !task.startedAt
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-teal-50 text-teal-700 border-teal-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {task.status === 'completed' ? (
                      executionEval.outcome === 'early'
                        ? language === 'id'
                          ? `Lebih Cepat -${executionEval.savedMinutes}m`
                          : `Early -${executionEval.savedMinutes}m`
                        : executionEval.outcome === 'late'
                        ? language === 'id'
                          ? `Waktu Ekstra +${executionEval.delayMinutes}m`
                          : `Extra +${executionEval.delayMinutes}m`
                        : executionEval.onPlan
                        ? language === 'id'
                          ? 'Sesuai Rencana'
                          : 'On Plan'
                        : language === 'id'
                        ? 'Tepat Waktu'
                        : 'On Time'
                    ) : task.status === 'inProgress' ? (
                      <>
                        <span>
                          {task.isFocusPaused || !task.startedAt
                            ? (language === 'id' ? 'Dijeda' : 'Paused')
                            : (language === 'id' ? 'Berjalan' : 'Running')}
                        </span>
                        <span>•</span>
                        <ActiveTaskElapsedText
                          startedAt={task.startedAt}
                          accumulatedSeconds={task.accumulatedFocusSeconds}
                          isPaused={Boolean(task.isFocusPaused || !task.startedAt)}
                        />
                      </>
                    ) : (
                      <span>{language === 'id' ? 'Belum Dimulai' : 'Planned'}</span>
                    )}
                  </span>
                </div>

                {task.status !== 'completed' ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {task.status === 'inProgress' && !task.isFocusPaused && task.startedAt ? (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(task.id, { occurrenceDateISO: activeOccurrenceDate })}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                          >
                            {language === 'id' ? 'Selesai Sekarang' : 'Finish Now'}
                          </button>
                          <button
                            type="button"
                            onClick={() => pauseTask(task.id)}
                            className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
                          >
                            {language === 'id' ? 'Jeda Fokus' : 'Pause Focus'}
                          </button>
                        </>
                      ) : task.status === 'inProgress' || (task.accumulatedFocusSeconds && task.accumulatedFocusSeconds > 0) ? (
                        <>
                          <button
                            type="button"
                            onClick={() => resumeTask(task.id)}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors"
                          >
                            {language === 'id' ? 'Lanjutkan Fokus' : 'Resume Focus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(task.id, { occurrenceDateISO: activeOccurrenceDate })}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                          >
                            {language === 'id' ? 'Tandai Selesai' : 'Mark Complete'}
                          </button>
                          {task.status === 'inProgress' && (
                            <button
                              type="button"
                              onClick={() => stopFocusSession(task.id)}
                              className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition-colors"
                            >
                              {language === 'id' ? 'Tutup Sesi' : 'Close Session'}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startTask(task.id)}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors"
                          >
                            {language === 'id' ? 'Mulai Fokus' : 'Start Focus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(task.id, { occurrenceDateISO: activeOccurrenceDate })}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                          >
                            {language === 'id' ? 'Tandai Selesai' : 'Mark Complete'}
                          </button>
                        </>
                      )}
                    </div>

                    {/* 1-Click Quick Shift Strip (+15m / Tomorrow) without opening Edit form */}
                    {!task.isBacklog && (
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80 overflow-x-auto scrollbar-none no-scrollbar whitespace-nowrap">
                        <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                          {language === 'id' ? 'Geser cepat:' : 'Quick shift:'}
                        </span>
                        <button
                          type="button"
                          onClick={() => quickShiftTask(task.id, 'plus15m')}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-700 text-[11px] font-bold text-slate-700 transition-colors"
                        >
                          {language === 'id' ? '+15 menit' : '+15 min'}
                        </button>
                        <button
                          type="button"
                          onClick={() => quickShiftTask(task.id, 'tomorrow')}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-700 text-[11px] font-bold text-slate-700 transition-colors"
                        >
                          {language === 'id' ? 'Pindah ke Besok' : 'Move to Tomorrow'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                      <span>
                        {language === 'id'
                          ? `Rencana: ${executionEval.plannedDurationMinutes} mnt`
                          : `Planned: ${executionEval.plannedDurationMinutes}m`}
                      </span>
                      <span className="font-bold text-slate-800">
                        {language === 'id'
                          ? `Aktual: ${executionEval.actualDurationMinutes ?? executionEval.plannedDurationMinutes} mnt`
                          : `Actual: ${executionEval.actualDurationMinutes ?? executionEval.plannedDurationMinutes}m`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {language === 'id'
                        ? 'Toleransi Sesuai Rencana: durasi hingga +15 menit dan geser jam mulai ±15 menit di hari yang sama.'
                        : 'On-Plan grace: up to +15m duration and ±15m start-time shift on the same day.'}
                    </p>
                    <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-teal-700">
                        {language === 'id'
                          ? 'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.'
                          : 'Completed tasks are final and cannot be modified.'}
                      </span>
                    </div>
                  </div>
                )}

                {executionEval.wasRescheduled && (
                  <p className="text-[11px] text-blue-700 pt-1 border-t border-slate-200/80">
                    {language === 'id'
                      ? `Penyesuaian jadwal tercatat (${executionEval.rescheduleCount}x). Rencana awal: ${executionEval.plannedStart || '-'}.`
                      : `Schedule adjusted (${executionEval.rescheduleCount}x). Original plan: ${executionEval.plannedStart || '-'}.`}
                  </p>
                )}
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">
                    {language === 'id' ? 'Tanggal' : 'Task Date'}
                  </span>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <CalendarIcon size="xs" />
                    <span>{formatToDisplayDate(task.dateDisplay) || '-'}</span>
                  </div>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">
                    {language === 'id' ? 'Jam Mulai' : 'Start Time'}
                  </span>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 tabular-nums">
                    <ClockIcon size="xs" />
                    <span>{task.startHourDisplay || '-'}</span>
                  </div>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">
                    {language === 'id' ? 'Durasi Fokus' : 'Duration'}
                  </span>
                  <div className="font-semibold text-slate-800 tabular-nums">
                    {task.durationMinutes} {language === 'id' ? 'Menit' : 'Minutes'}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">
                    {language === 'id' ? 'Jeda Istirahat' : 'Rest Buffer'}
                  </span>
                  <div className="font-semibold text-teal-700 tabular-nums">
                    {task.restMinutes > 0
                      ? `${task.restMinutes} ${language === 'id' ? 'menit' : 'min'}`
                      : (language === 'id' ? 'Tidak ada' : 'None')}
                  </div>
                </div>

                {task.isRecurring && (
                  <div className="col-span-2 pt-2 border-t border-slate-200/80 flex items-center justify-between text-purple-900">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <RepeatIcon size="xs" className="text-purple-600" />
                      <span>{language === 'id' ? 'Jadwal Berulang' : 'Recurring Schedule'}</span>
                    </div>
                    <span className="font-bold text-[11px]">
                      {task.recurrencePattern === 'daily'
                        ? language === 'id' ? 'Setiap Hari' : 'Every Day'
                        : task.recurrencePattern === 'weekdays'
                        ? language === 'id' ? 'Hari Kerja (Senin - Jumat)' : 'Weekdays (Mon - Fri)'
                        : task.recurrencePattern === 'weekly'
                        ? language === 'id' ? 'Setiap Minggu' : 'Every Week'
                        : language === 'id' ? 'Hari Pilihan' : 'Selected Days'}
                    </span>
                  </div>
                )}
              </div>

              {/* Linked Task Sequence Info (only show when 2+ tasks are actually linked) */}
              {linkedChainMembers.length > 1 && (
                <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900">
                      {language === 'id' ? 'Rangkaian Tugas Berkaitan' : 'Linked Task Sequence'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-blue-700 border border-blue-200 tabular-nums">
                      {linkedChainMembers.length} {language === 'id' ? 'Tahap' : 'Steps'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {linkedChainMembers.map((member, idx) => {
                      const isCurrent = member.id === task.id;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => {
                            if (!isCurrent) setSelectedTaskForDetail(member);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                            isCurrent
                              ? 'bg-blue-600 text-white font-bold cursor-default'
                              : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <span className="truncate">
                            #{idx + 1} {member.title}
                          </span>
                          <span className={`shrink-0 tabular-nums ${isCurrent ? 'text-blue-100' : 'text-slate-500'}`}>
                            {member.startHourDisplay || '-'} ({member.durationMinutes}m)
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    {language === 'id'
                      ? 'Penjadwalan otomatis menjaga urutan rangkaian ini tetap berurutan dan berpindah sebagai satu kesatuan.'
                      : 'Auto-rescheduling keeps these linked steps in exact order and shifts them together as one block.'}
                  </p>
                </div>
              )}
            </div>

            {/* Footer: Read-Only Final Archive Lock for COMPLETED tasks; 1-Click Delete & In-Place Edit for active tasks */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              {isTaskCompleted ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                    {language === 'id' ? 'Selesai • Arsip Final' : 'Completed • Final Archive'}
                  </span>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-all"
                  >
                    <span>{language === 'id' ? 'Tutup' : 'Close'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleDeleteRequest}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors"
                  >
                    <TrashIcon size="xs" />
                    <span>{language === 'id' ? 'Hapus Tugas' : 'Delete Task'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenInPlaceEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-semibold shadow-sm transition-all"
                  >
                    <PencilIcon size="xs" />
                    <span>{language === 'id' ? 'Ubah Tugas' : 'Edit Task'}</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
