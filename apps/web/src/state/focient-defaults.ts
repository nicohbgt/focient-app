import { formatCurrentDate, getWeekDayDate } from '../lib/date-utils.js';
import type {
  BacklogTaskItem,
  CategoryScheduleWindow,
  FocusType,
  MobileTask,
  WorkspaceCategory,
} from './focient-types.js';

export const kOccupanciesList = ['General', 'Professional', 'Entrepreneur', 'Student'];

export const kOccupancyCategoryTemplates: Record<string, WorkspaceCategory[]> = {
  General: [
    { id: 'cat-gen-1', name: 'Focus', colorHex: '#2563EB', focusType: 'High', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-2', name: 'Sync', colorHex: '#0284C7', focusType: 'Medium', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-3', name: 'Admin', colorHex: '#64748B', focusType: 'Low', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-4', name: 'Personal', colorHex: '#059669', focusType: 'Low', scheduleWindow: 'outside_active_hours', isDefault: true },
  ],
  Professional: [
    { id: 'cat-pro-1', name: 'Project', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-pro-2', name: 'Review', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-pro-3', name: 'Tech', colorHex: '#7C3AED', focusType: 'Medium', isDefault: true },
    { id: 'cat-pro-4', name: 'Ops', colorHex: '#64748B', focusType: 'Low', isDefault: true },
  ],
  Entrepreneur: [
    { id: 'cat-ent-1', name: 'Strategy', colorHex: '#7C3AED', focusType: 'High', isDefault: true },
    { id: 'cat-ent-2', name: 'Product', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-ent-3', name: 'Sales', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-ent-4', name: 'Finance', colorHex: '#059669', focusType: 'Low', isDefault: true },
  ],
  Student: [
    { id: 'cat-stu-1', name: 'Study', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-stu-2', name: 'Assignment', colorHex: '#7C3AED', focusType: 'High', isDefault: true },
    { id: 'cat-stu-3', name: 'Exam', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-stu-4', name: 'Campus', colorHex: '#059669', focusType: 'Low', isDefault: true },
  ],
};

export const kOccupancyCategoryTemplatesId: Record<string, WorkspaceCategory[]> = {
  General: [
    { id: 'cat-gen-1', name: 'Fokus', colorHex: '#2563EB', focusType: 'High', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-2', name: 'Komunikasi', colorHex: '#0284C7', focusType: 'Medium', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-3', name: 'Administrasi', colorHex: '#64748B', focusType: 'Low', scheduleWindow: 'active_hours', isDefault: true },
    { id: 'cat-gen-4', name: 'Pribadi', colorHex: '#059669', focusType: 'Low', scheduleWindow: 'outside_active_hours', isDefault: true },
  ],
  Professional: [
    { id: 'cat-pro-1', name: 'Proyek', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-pro-2', name: 'Review', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-pro-3', name: 'Teknis', colorHex: '#7C3AED', focusType: 'Medium', isDefault: true },
    { id: 'cat-pro-4', name: 'Operasional', colorHex: '#64748B', focusType: 'Low', isDefault: true },
  ],
  Entrepreneur: [
    { id: 'cat-ent-1', name: 'Strategi', colorHex: '#7C3AED', focusType: 'High', isDefault: true },
    { id: 'cat-ent-2', name: 'Produk', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-ent-3', name: 'Penjualan', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-ent-4', name: 'Keuangan', colorHex: '#059669', focusType: 'Low', isDefault: true },
  ],
  Student: [
    { id: 'cat-stu-1', name: 'Belajar', colorHex: '#2563EB', focusType: 'High', isDefault: true },
    { id: 'cat-stu-2', name: 'Tugas', colorHex: '#7C3AED', focusType: 'High', isDefault: true },
    { id: 'cat-stu-3', name: 'Ujian', colorHex: '#0284C7', focusType: 'Medium', isDefault: true },
    { id: 'cat-stu-4', name: 'Organisasi', colorHex: '#059669', focusType: 'Low', isDefault: true },
  ],
};

export const resolveCategoryFocusTypeByName = (name?: string): FocusType => {
  if (!name) return 'Medium';
  const clean = name.trim().toLowerCase();

  for (const list of Object.values(kOccupancyCategoryTemplates)) {
    const found = list.find((t) => t.name.toLowerCase() === clean);
    if (found?.focusType) return found.focusType;
  }
  for (const list of Object.values(kOccupancyCategoryTemplatesId)) {
    const found = list.find((t) => t.name.toLowerCase() === clean);
    if (found?.focusType) return found.focusType;
  }

  if (
    clean.includes('admin') ||
    clean.includes('pribadi') ||
    clean.includes('personal') ||
    clean.includes('keuangan') ||
    clean.includes('finance') ||
    clean.includes('ops') ||
    clean.includes('operasional') ||
    clean.includes('campus') ||
    clean.includes('organisasi') ||
    clean.includes('recovery') ||
    clean.includes('errand') ||
    clean.includes('rutin') ||
    clean.includes('routine') ||
    clean.includes('santai') ||
    clean.includes('istirahat') ||
    clean.includes('break')
  ) {
    return 'Low';
  }

  if (
    clean.includes('fokus') ||
    clean.includes('focus') ||
    clean.includes('deep') ||
    clean.includes('core') ||
    clean.includes('strateg') ||
    clean.includes('proyek') ||
    clean.includes('project') ||
    clean.includes('belajar') ||
    clean.includes('study') ||
    clean.includes('tugas') ||
    clean.includes('assignment') ||
    clean.includes('produk') ||
    clean.includes('product') ||
    clean.includes('research') ||
    clean.includes('riset')
  ) {
    return 'High';
  }

  return 'Medium';
};

export const resolveCategoryFocusType = (cat?: Partial<WorkspaceCategory> | null): FocusType => {
  if (!cat) return 'Medium';
  const name = cat.name || '';

  if (cat.isDefault) {
    return resolveCategoryFocusTypeByName(name);
  }

  if (cat.focusType) {
    const ft = cat.focusType;
    if (ft === 'Deep Focus') return 'High';
    if (ft === 'Light') return 'Low';
    if (ft === 'High' || ft === 'Medium' || ft === 'Low') return ft;
  }

  return resolveCategoryFocusTypeByName(name);
};

export const resolveCategoryIsDeepFocus = (cat?: Partial<WorkspaceCategory> | null): boolean => {
  if (!cat) return false;
  if (typeof cat.isDeepFocus === 'boolean') {
    return cat.isDeepFocus;
  }
  if (cat.focusType === 'Deep Focus' || cat.focusType === 'High') {
    return true;
  }
  return resolveCategoryFocusType(cat) === 'High';
};

export const resolveCategoryScheduleWindowByName = (name?: string): CategoryScheduleWindow => {
  if (!name) return 'active_hours';
  const clean = name.trim().toLowerCase();
  if (
    clean.includes('pribadi') ||
    clean.includes('personal') ||
    clean.includes('recovery') ||
    clean.includes('errand') ||
    clean.includes('istirahat') ||
    clean.includes('santai') ||
    clean.includes('keluarga') ||
    clean.includes('family') ||
    clean.includes('hobi') ||
    clean.includes('hobby') ||
    clean.includes('olahraga') ||
    clean.includes('sport') ||
    clean.includes('fitness') ||
    clean.includes('gym') ||
    clean.includes('belanja') ||
    clean.includes('shopping') ||
    clean.includes('rumah') ||
    clean.includes('home')
  ) {
    return 'outside_active_hours';
  }
  return 'active_hours';
};

export const resolveCategoryScheduleWindow = (
  cat?: Partial<WorkspaceCategory> | null
): CategoryScheduleWindow => {
  if (!cat) return 'active_hours';
  if (cat.scheduleWindow === 'outside_active_hours') return 'outside_active_hours';
  if (cat.scheduleWindow === 'active_hours') return 'active_hours';
  return resolveCategoryScheduleWindowByName(cat.name);
};

const monDateStr = formatCurrentDate(getWeekDayDate(0), 'en');
const tueDateStr = formatCurrentDate(getWeekDayDate(1), 'en');
const wedDateStr = formatCurrentDate(getWeekDayDate(2), 'en');
const thuDateStr = formatCurrentDate(getWeekDayDate(3), 'en');
const friDateStr = formatCurrentDate(getWeekDayDate(4), 'en');
const prevDateStr = formatCurrentDate(new Date(Date.now() - 86400000 * 2), 'en');

export const kSampleTasks: MobileTask[] = [
  {
    id: 't-1',
    title: 'Complete Weekly Report',
    durationMinutes: 45,
    priority: 'top3',
    energyLevel: 'high',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 15,
    dateDisplay: monDateStr,
    startHourDisplay: '09:30',
    focusType: 'High',
    needRestAfter: true,
  },
  {
    id: 't-2',
    title: 'Team Sync & Schedule Alignment',
    durationMinutes: 30,
    priority: 'top3',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Sync',
    categoryColor: '#0284C7',
    restMinutes: 10,
    dateDisplay: wedDateStr,
    startHourDisplay: '11:00',
    focusType: 'Medium',
    needRestAfter: true,
  },
  {
    id: 't-3',
    title: 'Organize Key Documents & Records',
    durationMinutes: 30,
    priority: 'top3',
    energyLevel: 'low',
    status: 'todo',
    categoryName: 'Admin',
    categoryColor: '#64748B',
    restMinutes: 10,
    dateDisplay: tueDateStr,
    startHourDisplay: '13:00',
    focusType: 'Low',
    needRestAfter: true,
  },
  {
    id: 't-4',
    title: 'Department Coordination Meeting',
    durationMinutes: 30,
    priority: 'normal',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Sync',
    categoryColor: '#0284C7',
    restMinutes: 10,
    dateDisplay: thuDateStr,
    startHourDisplay: '14:00',
    focusType: 'Medium',
    needRestAfter: true,
  },
  {
    id: 't-5',
    title: 'Prepare Presentation Slides',
    durationMinutes: 35,
    priority: 'normal',
    energyLevel: 'high',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 10,
    dateDisplay: thuDateStr,
    startHourDisplay: '14:40',
    focusType: 'High',
    needRestAfter: true,
  },
  {
    id: 't-6',
    title: 'Follow-up Email & Message Triage',
    durationMinutes: 25,
    priority: 'normal',
    energyLevel: 'low',
    status: 'todo',
    categoryName: 'Admin',
    categoryColor: '#64748B',
    restMinutes: 10,
    dateDisplay: friDateStr,
    startHourDisplay: '15:30',
    focusType: 'Low',
    needRestAfter: true,
  },
  {
    id: 't-7',
    title: 'Draft Monthly Activity Summary',
    durationMinutes: 30,
    priority: 'normal',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 10,
    dateDisplay: wedDateStr,
    startHourDisplay: '16:00',
    focusType: 'High',
    needRestAfter: true,
    isRecurring: false,
  },
  {
    id: 't-8',
    title: 'Sort Invoices & Expense Receipts',
    durationMinutes: 20,
    priority: 'normal',
    energyLevel: 'low',
    status: 'todo',
    categoryName: 'Admin',
    categoryColor: '#64748B',
    restMinutes: 10,
    dateDisplay: tueDateStr,
    startHourDisplay: '16:30',
    focusType: 'Low',
    needRestAfter: true,
  },
  {
    id: 't-9',
    title: 'Lunch Break & Relaxing Walk',
    durationMinutes: 45,
    priority: 'low',
    energyLevel: 'low',
    status: 'todo',
    categoryName: 'Personal',
    categoryColor: '#059669',
    restMinutes: 0,
    dateDisplay: thuDateStr,
    startHourDisplay: '12:00',
    focusType: 'Low',
    needRestAfter: false,
  },
  {
    id: 't-10',
    title: 'Clean Desktop Workspace & Files',
    durationMinutes: 15,
    priority: 'low',
    energyLevel: 'low',
    status: 'todo',
    categoryName: 'Admin',
    categoryColor: '#64748B',
    restMinutes: 5,
    dateDisplay: monDateStr,
    startHourDisplay: '17:00',
    focusType: 'Low',
    needRestAfter: false,
  },
  {
    id: 't-oct3-1',
    title: 'Morning Walk & Light Stretching',
    durationMinutes: 30,
    priority: 'normal',
    energyLevel: 'medium',
    status: 'completed',
    categoryName: 'Personal',
    categoryColor: '#059669',
    restMinutes: 10,
    dateDisplay: prevDateStr,
    startHourDisplay: '08:30',
    focusType: 'Low',
    needRestAfter: true,
  },
  {
    id: 't-oct3-2',
    title: 'Review Weekly Expenses & Budget',
    durationMinutes: 30,
    priority: 'normal',
    energyLevel: 'low',
    status: 'completed',
    categoryName: 'Admin',
    categoryColor: '#64748B',
    restMinutes: 10,
    dateDisplay: prevDateStr,
    startHourDisplay: '09:15',
    focusType: 'Low',
    needRestAfter: true,
  },
  {
    id: 't-oct3-3',
    title: 'Project Progress Discussion',
    durationMinutes: 45,
    priority: 'top3',
    energyLevel: 'high',
    status: 'completed',
    categoryName: 'Sync',
    categoryColor: '#0284C7',
    restMinutes: 10,
    dateDisplay: prevDateStr,
    startHourDisplay: '11:40',
    focusType: 'High',
    needRestAfter: true,
  },
  {
    id: 't-oct3-4',
    title: 'Team Weekly Check-in',
    durationMinutes: 30,
    priority: 'top3',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Sync',
    categoryColor: '#0284C7',
    restMinutes: 10,
    dateDisplay: prevDateStr,
    startHourDisplay: '13:00',
    focusType: 'Medium',
    needRestAfter: true,
  },
  {
    id: 't-oct3-5',
    title: 'Draft Core Proposal Document',
    durationMinutes: 40,
    priority: 'normal',
    energyLevel: 'high',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 10,
    dateDisplay: prevDateStr,
    startHourDisplay: '14:30',
    focusType: 'High',
    needRestAfter: true,
  },
];

export const kSampleBacklog: BacklogTaskItem[] = [
  {
    id: 'backlog-1',
    title: 'Plan Next Quarter Key Milestones',
    durationMinutes: 45,
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    focusType: 'High',
  },
  {
    id: 'backlog-2',
    title: 'Draft User Guide Documentation',
    durationMinutes: 30,
    categoryName: 'Sync',
    categoryColor: '#0284C7',
    focusType: 'Medium',
  },
  {
    id: 'backlog-3',
    title: 'Archive Completed Project Folders',
    durationMinutes: 20,
    categoryName: 'Admin',
    categoryColor: '#64748B',
    focusType: 'Low',
  },
];
