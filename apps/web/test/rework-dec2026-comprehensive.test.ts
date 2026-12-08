import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  isValidTime24,
  normalizeTime24Input,
  parseTime24ToMinutes,
} from '../src/lib/date-utils.ts';
import {
  generateEnergyAlignedSchedule,
  getEnergyRhythmProfile,
  getLocalizedRhythmLabel,
  getLocalizedFocusLabel,
  suggestOptimalSlotForTask,
  type SchedulableTaskInput,
} from '../src/lib/energy-scheduler.ts';
import {
  MAX_TOP_3_TASKS,
  resolveTop3Tasks,
  selectTop3TaskIds,
  enforceTop3QuotaForDate,
  type Top3CandidateTask,
} from '../src/lib/top3-priority.ts';

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG signature check (89 50 4E 47)
  assert.equal(buf[0], 0x89, `File ${filePath} must be a valid PNG`);
  assert.equal(buf[1], 0x50, `File ${filePath} must be a valid PNG`);
  assert.equal(buf[2], 0x4e, `File ${filePath} must be a valid PNG`);
  assert.equal(buf[3], 0x47, `File ${filePath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('FoCient Dec 2026 Rework Comprehensive Verification Suite', () => {
  it('1. Onboarding Phase 2 rhythm selection does NOT reset onboardingStep back to Step 1', () => {
    const storePath = fileURLToPath(new URL('../src/state/focient-store.tsx', import.meta.url));
    const storeCode = fs.readFileSync(storePath, 'utf8');

    // handleSetSelectedRhythm must use quiet updateStoredUser, NOT setSession (which dispatches focient:auth-changed)
    const rhythmMatch = storeCode.match(/const handleSetSelectedRhythm = useCallback\([\s\S]*?\}, \[\]\);/);
    assert.ok(rhythmMatch, 'handleSetSelectedRhythm must be defined');
    assert.ok(
      rhythmMatch[0].includes('authClient.updateStoredUser(updated)'),
      'handleSetSelectedRhythm must silently update localStorage via updateStoredUser'
    );
    assert.equal(
      rhythmMatch[0].includes('authClient.setSession('),
      false,
      'handleSetSelectedRhythm MUST NOT call authClient.setSession (which fires auth-changed and bounces Step 2 -> Step 1)'
    );

    // handleAuthChanged must preserve onboardingStep for the same active user
    assert.ok(
      storeCode.includes('const isDifferentUser = activeUserIdRef.current !== u.id;'),
      'handleAuthChanged must track whether the authenticated user actually changed'
    );
    assert.ok(
      storeCode.includes('else if (isDifferentUser || onboardingStepRef.current < 1)'),
      'handleAuthChanged must NOT reset onboardingStep back to 1 when same user is on Step 2+'
    );
  });

  it('2. Strict 24-hour time parsing & normalization prevents malformed times ("16:", "0", "68:8", "68:7")', () => {
    // Valid HH:mm values
    assert.equal(isValidTime24('00:00'), true);
    assert.equal(isValidTime24('09:30'), true);
    assert.equal(isValidTime24('16:00'), true);
    assert.equal(isValidTime24('23:59'), true);

    // Malformed / out-of-range values MUST be rejected by isValidTime24 and parseTime24ToMinutes
    for (const bad of ['16:', '20:', '0', '68:8', '68:7', '24:00', '25:15', '12:60', '12:75', '', 'abc']) {
      assert.equal(isValidTime24(bad), false, `isValidTime24("${bad}") must be false`);
      assert.equal(parseTime24ToMinutes(bad), null, `parseTime24ToMinutes("${bad}") must be null`);
    }

    // Direct keyboard inputs normalize cleanly on Enter / blur
    assert.equal(normalizeTime24Input('16:'), '16:00');
    assert.equal(normalizeTime24Input('16'), '16:00');
    assert.equal(normalizeTime24Input('20:'), '20:00');
    assert.equal(normalizeTime24Input('0'), '00:00');
    assert.equal(normalizeTime24Input('9'), '09:00');
    assert.equal(normalizeTime24Input('9:5'), '09:05');
    assert.equal(normalizeTime24Input('930'), '09:30');
    assert.equal(normalizeTime24Input('1430'), '14:30');

    // Invalid out-of-range keyboard inputs MUST return null (never accepted)
    assert.equal(normalizeTime24Input('68:8'), null);
    assert.equal(normalizeTime24Input('68:7'), null);
    assert.equal(normalizeTime24Input('68'), null);
    assert.equal(normalizeTime24Input('24:00'), null);
    assert.equal(normalizeTime24Input('12:75'), null);

    // TimePicker24 must handle Enter via onKeyDown and isolate local draftInput
    const pickerPath = fileURLToPath(new URL('../src/components/primitive/TimePicker24.tsx', import.meta.url));
    const pickerCode = fs.readFileSync(pickerPath, 'utf8');
    assert.ok(pickerCode.includes('const [draftInput, setDraftInput]'), 'TimePicker24 must maintain local draftInput buffer');
    assert.ok(pickerCode.includes('handleInputKeyDown'), 'TimePicker24 must handle Enter key via onKeyDown');
    assert.ok(pickerCode.includes('normalizeTime24Input'), 'TimePicker24 must normalize typed input before emitting onChange');
  });

  it('3. Dashboard Quick-Add requires Start Hour, preserves form inputs on warning, and validates collisions', () => {
    const dashPath = fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url));
    const dashCode = fs.readFileSync(dashPath, 'utf8');

    // Must explicitly validate missing quickStartHour with warning message
    assert.ok(
      dashCode.includes("if (!quickStartHour || !quickStartHour.trim())"),
      'Dashboard Quick-Add must validate that start hour is filled'
    );
    assert.ok(
      dashCode.includes("'Jam mulai wajib diisi'"),
      'Dashboard Quick-Add must show clear Indonesian warning when start hour is empty'
    );

    // Must NOT silently default missing start hour to '14:00' and wipe fields
    assert.equal(
      dashCode.includes("quickStartHour || '14:00'"),
      false,
      'Dashboard Quick-Add must NOT silently fallback to 14:00 when start hour is omitted'
    );

    // Must check return value of addTask before clearing form fields
    assert.ok(
      dashCode.includes('const added = addTask(') && dashCode.includes('if (!added) {'),
      'Dashboard Quick-Add must preserve all form fields if addTask rejects the submission'
    );

    // Must also validate malformed time inside AddTaskModal
    const modalPath = fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url));
    const modalCode = fs.readFileSync(modalPath, 'utf8');
    assert.ok(
      modalCode.includes('const normTime = normalizeTime24Input(startHourDisplay);'),
      'AddTaskModal must normalize and validate startHourDisplay strictly'
    );
  });

  it('4. Settings persistence uses resilient DB timeout, handles 0m rest, and syncs full profile & preferences', () => {
    const apiSettingsPath = fileURLToPath(new URL('../src/app/api/settings/route.ts', import.meta.url));
    const apiSettingsCode = fs.readFileSync(apiSettingsPath, 'utf8');
    const authServerPath = fileURLToPath(new URL('../src/lib/auth-server.ts', import.meta.url));
    const authServerCode = fs.readFileSync(authServerPath, 'utf8');
    const settingsUiPath = fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url));
    const settingsUiCode = fs.readFileSync(settingsUiPath, 'utf8');

    // Must NOT have fragile 350ms timeouts that drop remote Supabase updates
    assert.equal(apiSettingsCode.includes('350'), false, '/api/settings must not use premature 350ms DB timeout');
    assert.equal(authServerCode.includes('timeoutMs = 350'), false, 'safePrismaQuery default timeout must not be 350ms');
    assert.ok(apiSettingsCode.includes('5000'), '/api/settings must use resilient 5000ms DB timeout');

    // Must return avatarUrl, provider, quietHourStart/End in /api/settings
    assert.ok(apiSettingsCode.includes('avatarUrl:'), '/api/settings must preserve avatarUrl');
    assert.ok(apiSettingsCode.includes('quietHourStart:'), '/api/settings must return quietHourStart');

    // SettingsScreen must verify updateSettings return value and offer Save button
    assert.ok(settingsUiCode.includes('const saved = await updateSettings('), 'SettingsScreen must check updateSettings result');
    assert.ok(settingsUiCode.includes('if (!saved)'), 'SettingsScreen must show error state if save fails');
    assert.ok(settingsUiCode.includes('executeSave(true)'), 'SettingsScreen must provide explicit Save action');
  });

  it('5. Mobile PWA has exact pixel-matched app icons and direct Settings access on mobile viewports', () => {
    const manifestPath = fileURLToPath(new URL('../public/manifest.json', import.meta.url));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4, 'manifest.json must provide separate any and maskable icons');

    const purposes = new Set(manifest.icons.map((i: any) => i.purpose));
    assert.ok(purposes.has('any'), 'manifest.json must have purpose: "any" icons');
    assert.ok(purposes.has('maskable'), 'manifest.json must have separate purpose: "maskable" icons');
    assert.equal(purposes.has('any maskable'), false, 'manifest.json must NOT combine "any maskable" into a single entry');

    // Verify EVERY declared icon file exists and matches its declared pixel dimensions
    for (const icon of manifest.icons) {
      const iconFile = fileURLToPath(new URL(`../public${icon.src}`, import.meta.url));
      assert.equal(fs.existsSync(iconFile), true, `Icon file ${icon.src} must exist`);
      const [expectedW, expectedH] = icon.sizes.split('x').map((n: string) => parseInt(n, 10));
      const actual = readPngDimensions(iconFile);
      assert.equal(actual.width, expectedW, `${icon.src} width must be ${expectedW}px (got ${actual.width}px)`);
      assert.equal(actual.height, expectedH, `${icon.src} height must be ${expectedH}px (got ${actual.height}px)`);
    }

    // Verify apple-touch-icon.png is exact 180x180
    const appleIconPath = fileURLToPath(new URL('../public/apple-touch-icon.png', import.meta.url));
    const appleDims = readPngDimensions(appleIconPath);
    assert.equal(appleDims.width, 180);
    assert.equal(appleDims.height, 180);

    // Verify MainAppShell provides direct <Link href="/settings"> on desktop header & Instagram-style avatar tab in mobile bottom nav
    const shellPath = fileURLToPath(new URL('../src/screens/components/MainAppShell.tsx', import.meta.url));
    const shellCode = fs.readFileSync(shellPath, 'utf8');
    const settingsLinks = (shellCode.match(/href="\/settings"/g) || []).length;
    assert.ok(settingsLinks >= 2, `MainAppShell must provide /settings Links across desktop header & mobile bottom nav (found ${settingsLinks})`);
    assert.ok(shellCode.includes('registerRouteNavigator'), 'MainAppShell must register Next.js router with store safeNavigate');
  });

  it('6. Daily Energy Rhythm Auto-Scheduler prioritizes by Early Bird / Steady Pacer / Night Owl & resolves overlaps', () => {
    const baseTasks: SchedulableTaskInput[] = [
      {
        id: 't-low',
        title: 'Sort Admin Emails',
        durationMinutes: 30,
        priority: 'low',
        energyLevel: 'low',
        status: 'todo',
        categoryName: 'Admin',
        categoryColor: '#64748B',
        restMinutes: 10,
        dateDisplay: '2026-12-03',
        startHourDisplay: '08:00',
        focusType: 'Low',
        needRestAfter: true,
      },
      {
        id: 't-high-1',
        title: 'Deep System Architecture',
        durationMinutes: 60,
        priority: 'top3',
        energyLevel: 'high',
        status: 'todo',
        categoryName: 'Focus',
        categoryColor: '#2563EB',
        restMinutes: 15,
        dateDisplay: '2026-12-03',
        startHourDisplay: '16:00', // Misaligned for Early Bird
        focusType: 'High',
        needRestAfter: true,
      },
      {
        id: 't-high-2',
        title: 'Write Core Spec',
        durationMinutes: 45,
        priority: 'top3',
        energyLevel: 'high',
        status: 'todo',
        categoryName: 'Focus',
        categoryColor: '#2563EB',
        restMinutes: 10,
        dateDisplay: '2026-12-03',
        startHourDisplay: '16:15', // Collides with t-high-1!
        focusType: 'High',
        needRestAfter: true,
      },
    ];

    // A. Early Bird (07:00 - 17:00): High tasks MUST move into morning peak (07:00 - 12:00), collisions eliminated
    const earlyBirdResult = generateEnergyAlignedSchedule(baseTasks, {
      rhythm: 'Early Bird',
      schedulingStyle: 'Structured',
      workHourStart: '07:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '06:30',
      quietHourEnabled: true,
      defaultRestMinutes: 10,
      language: 'id',
    });

    assert.equal(earlyBirdResult.collisionCount, 1, 'Must detect overlap between 16:00 and 16:15 tasks');
    assert.ok(earlyBirdResult.misalignedHighFocusCount >= 2, 'Must detect High focus tasks outside Early Bird peak');
    assert.ok(
      earlyBirdResult.projectedAlignmentScore > earlyBirdResult.currentAlignmentScore,
      `Projected score (${earlyBirdResult.projectedAlignmentScore}) must improve over current (${earlyBirdResult.currentAlignmentScore})`
    );

    const ebHigh1 = earlyBirdResult.proposals.find((p) => p.taskId === 't-high-1')!;
    const ebHigh2 = earlyBirdResult.proposals.find((p) => p.taskId === 't-high-2')!;
    const ebLow = earlyBirdResult.proposals.find((p) => p.taskId === 't-low')!;

    const ebH1Min = parseTime24ToMinutes(ebHigh1.proposedStart)!;
    const ebH2Min = parseTime24ToMinutes(ebHigh2.proposedStart)!;
    const ebLowMin = parseTime24ToMinutes(ebLow.proposedStart)!;

    assert.ok(ebH1Min >= 7 * 60 && ebH1Min < 12 * 60, `Early Bird High task 1 (${ebHigh1.proposedStart}) must be in morning peak`);
    assert.ok(ebH2Min >= ebH1Min + 60 + 15, `High task 2 (${ebHigh2.proposedStart}) must preserve 15m rest buffer after High task 1`);
    assert.ok(ebLowMin >= 12 * 60, `Low admin task (${ebLow.proposedStart}) must shift outside Early Bird peak window`);

    // B. Night Owl (13:00 - 22:00): High tasks MUST move into evening peak (18:00 - 22:00)
    const nightOwlResult = generateEnergyAlignedSchedule(baseTasks, {
      rhythm: 'Night Owl',
      schedulingStyle: 'Structured',
      workHourStart: '13:00',
      workHourEnd: '22:00',
      quietHourStart: '23:00',
      quietHourEnd: '08:00',
      quietHourEnabled: true,
      defaultRestMinutes: 10,
      language: 'en',
    });

    const noHigh1 = nightOwlResult.proposals.find((p) => p.taskId === 't-high-1')!;
    const noLow = nightOwlResult.proposals.find((p) => p.taskId === 't-low')!;
    assert.ok(parseTime24ToMinutes(noHigh1.proposedStart)! >= 18 * 60, `Night Owl High task (${noHigh1.proposedStart}) must move to evening peak >= 18:00`);
    assert.ok(parseTime24ToMinutes(noLow.proposedStart)! < 18 * 60, `Night Owl Low task (${noLow.proposedStart}) must stay before evening peak`);

    // C. Single-task optimal slot recommender avoids occupied slots & quiet hours
    const recommendedSlot = suggestOptimalSlotForTask(
      { durationMinutes: 45, focusType: 'High', restMinutes: 10 },
      [
        {
          ...baseTasks[1],
          startHourDisplay: '09:00',
          durationMinutes: 60,
          restMinutes: 15,
        },
      ],
      {
        rhythm: 'Steady Pacer',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '12:00',
        quietHourEnd: '13:00',
        quietHourEnabled: true,
        defaultRestMinutes: 10,
      }
    );

    assert.equal(isValidTime24(recommendedSlot), true);
    const recMin = parseTime24ToMinutes(recommendedSlot)!;
    assert.ok(recMin >= 10 * 60 + 15, `Recommended slot (${recommendedSlot}) must be after 09:00 + 60m + 15m buffer`);
    assert.ok(recMin + 45 <= 12 * 60 || recMin >= 13 * 60, `Recommended slot (${recommendedSlot}) must never overlap 12:00-13:00 Quiet Hours`);

    // D. Rhythm profile metadata verification
    assert.equal(getEnergyRhythmProfile('Early Bird').peakLabel, '07:00 - 12:00');
    assert.equal(getEnergyRhythmProfile('Steady Pacer').peakLabel, '09:00 - 15:00');
    assert.equal(getEnergyRhythmProfile('Night Owl').peakLabel, '18:00 - 00:00');
  });

  it('7. Canonical Top-3 Priority Resolution strictly caps Top-3 Focus to max 3 tasks sorted by Algoritma 4', () => {
    // Reproduces the exact 5-task anomaly reported on Today Plan (all 5 erroneously tagged priority: 'top3')
    const inflatedTasks: Top3CandidateTask[] = [
      {
        id: 't-1',
        title: 'Selesaikan Laporan Mingguan',
        durationMinutes: 45,
        priority: 'top3',
        energyLevel: 'high',
        status: 'todo',
        categoryName: 'Fokus',
        focusType: 'High',
        dateDisplay: '2026-12-03',
        startHourDisplay: '09:00',
      },
      {
        id: 't-2',
        title: 'Refactoring',
        durationMinutes: 45,
        priority: 'top3',
        energyLevel: 'high',
        status: 'todo',
        categoryName: 'Fokus',
        focusType: 'High',
        dateDisplay: '2026-12-03',
        startHourDisplay: '09:55',
      },
      {
        id: 't-3',
        title: 'Koordinasi Tim & Diskusi Jadwal',
        durationMinutes: 30,
        priority: 'top3',
        energyLevel: 'medium',
        status: 'todo',
        categoryName: 'Komunikasi',
        focusType: 'Medium',
        dateDisplay: '2026-12-03',
        startHourDisplay: '10:40',
      },
      {
        id: 't-4',
        title: 'Rapikan Dokumen & Arsip Kerja',
        durationMinutes: 30,
        priority: 'top3',
        energyLevel: 'low',
        status: 'todo',
        categoryName: 'Administrasi',
        focusType: 'Low',
        dateDisplay: '2026-12-03',
        startHourDisplay: '11:20',
      },
      {
        id: 't-5',
        title: 'Coding',
        durationMinutes: 25,
        priority: 'top3',
        energyLevel: 'high',
        status: 'todo',
        categoryName: 'Fokus',
        focusType: 'High',
        dateDisplay: '2026-12-03',
        startHourDisplay: '12:00',
      },
    ];

    const top3 = resolveTop3Tasks(inflatedTasks);
    assert.equal(top3.length, MAX_TOP_3_TASKS, 'Top-3 resolver must strictly return at most 3 tasks');
    assert.deepEqual(
      top3.map((t) => t.title),
      ['Selesaikan Laporan Mingguan', 'Refactoring', 'Coding'],
      'Deep Focus / High Energy tasks must rank ahead of Komunikasi & Administrasi'
    );

    const top3Ids = selectTop3TaskIds(inflatedTasks);
    assert.equal(top3Ids.size, 3);
    assert.equal(top3Ids.has('t-3'), false, 'Komunikasi must not remain in Top 3 when 3 Fokus tasks exist');
    assert.equal(top3Ids.has('t-4'), false, 'Administrasi must not remain in Top 3 when 3 Fokus tasks exist');

    // Enforce quota directly on task array
    const enforced = enforceTop3QuotaForDate(inflatedTasks, '2026-12-03');
    const remainingTop3 = enforced.filter((t) => t.priority === 'top3');
    assert.equal(remainingTop3.length, 3, 'enforceTop3QuotaForDate must demote excess 4th+ Top-3 tasks to normal');

    // Verify TodayPlanScreen & DashboardScreen both use canonical top3-priority module
    const planCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/plan/TodayPlanScreen.tsx', import.meta.url)), 'utf8');
    const dashCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url)), 'utf8');
    assert.ok(planCode.includes('selectTop3TaskIds'), 'TodayPlanScreen must use selectTop3TaskIds');
    assert.ok(dashCode.includes('resolveTop3Tasks'), 'DashboardScreen must use resolveTop3Tasks');
  });

  it('8. Settings explicit user-controlled Save, Unsaved Changes warning, and clean icon-free refactored buttons', () => {
    const settingsCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url)), 'utf8');
    const planCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/plan/TodayPlanScreen.tsx', import.meta.url)), 'utf8');
    const dashCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url)), 'utf8');

    // Settings must give user explicit Save control + unsaved warning (banner, draftContext, beforeunload)
    assert.equal(settingsCode.includes('scheduleAutoSave'), false, 'Redundant autosave must be removed');
    assert.ok(settingsCode.includes('Perubahan belum disimpan'), 'Must display Indonesian unsaved changes warning');
    assert.ok(settingsCode.includes('Unsaved changes'), 'Must display English unsaved changes warning');
    assert.ok(settingsCode.includes('setDraftContext'), 'Must warn on in-app navigation when unsaved');
    assert.ok(settingsCode.includes('beforeunload'), 'Must warn on browser unload when unsaved');

    // Refactored buttons and components must be free of decorative icons
    assert.equal(planCode.includes('SparklesIcon'), false, 'TodayPlanScreen must not render decorative SparklesIcon');
    assert.equal(planCode.includes('RotateCcwIcon'), false, 'TodayPlanScreen must not render decorative RotateCcwIcon');
    assert.equal(planCode.includes('PlusIcon'), false, 'TodayPlanScreen must not render duplicate PlusIcon next to "+ Tambah"');
    assert.equal(dashCode.includes('SparklesIcon'), false, 'DashboardScreen must not render decorative SparklesIcon');
    assert.equal(dashCode.includes('AlertTriangleIcon'), false, 'DashboardScreen must not render decorative AlertTriangleIcon');
    assert.equal(settingsCode.includes('TargetIcon'), false, 'SettingsScreen must not render decorative tab icons');
    assert.equal(settingsCode.includes('SunIcon'), false, 'SettingsScreen must not render decorative rhythm icons');
  });

  it('9. UX Writing consistency, unified Anda pronoun, localized labels, and removal of redundant Settings banner card', () => {
    const settingsCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url)), 'utf8');
    const dashCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url)), 'utf8');
    const planCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/plan/TodayPlanScreen.tsx', import.meta.url)), 'utf8');
    const addModalCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url)), 'utf8');
    const shellCode = fs.readFileSync(fileURLToPath(new URL('../src/screens/components/MainAppShell.tsx', import.meta.url)), 'utf8');

    // Redundant amber unsaved-changes card below Settings header must be removed
    assert.equal(settingsCode.includes('Simpan Sekarang'), false, 'Redundant Settings amber banner CTA "Simpan Sekarang" must be removed');
    assert.equal(settingsCode.includes('Save Now'), false, 'Redundant Settings amber banner CTA "Save Now" must be removed');
    assert.ok(settingsCode.includes('Perubahan belum disimpan'), 'Header badge "Perubahan belum disimpan" must remain');
    assert.ok(settingsCode.includes('Simpan Perubahan'), 'Header CTA "Simpan Perubahan" must remain');

    // Unified UX writing checks (consistent Anda, no colloquialisms, no English typos, no mixed-language labels)
    assert.equal(settingsCode.includes('Occupancy / Role'), false, 'Typo "Occupancy / Role" must be fixed to "Occupation / Role"');
    assert.ok(settingsCode.includes('Occupation / Role'), 'Settings must use "Occupation / Role"');
    assert.equal(dashCode.includes('Lini Masa Hari Ini'), false, 'Dashboard must use KBBI "Linimasa Hari Ini"');
    assert.ok(dashCode.includes('Linimasa Hari Ini'), 'Dashboard must use "Linimasa Hari Ini"');
    assert.equal(planCode.includes('Generate & Terapkan'), false, 'TodayPlan must not mix English "Generate" into Indonesian CTA');
    assert.equal(planCode.includes('Keep The Schedule'), false, 'TodayPlan must use natural English "Keep Current Schedule"');
    assert.equal(addModalCode.includes('Input in here!'), false, 'AddTaskModal must use professional placeholder');
    assert.equal(shellCode.includes("'Setelan'"), false, 'Mobile nav must consistently use "Pengaturan" instead of "Setelan"');

    // Consistent Anda pronoun (zero leftover "kamu" / "kerjamu" / "jadwalmu") across refactored screens
    for (const [label, src] of [
      ['SettingsScreen', settingsCode],
      ['DashboardScreen', dashCode],
      ['TodayPlanScreen', planCode],
      ['AddTaskModal', addModalCode],
    ] as const) {
      assert.equal(/\bkamu\b|kerjamu|jadwalmu|harianmu/i.test(src), false, `${label} must consistently use "Anda" instead of "kamu/-mu"`);
    }
  });

  it('10. Clean 2-button unsaved alert, pure ID localization, strengthened scheduling rules, InfoTooltip, and Zero-Neon Dark Mode', () => {
    // A. Pure Indonesian rhythm & intensity labels (zero English leakage)
    assert.equal(getLocalizedRhythmLabel('Early Bird', 'id'), 'Ritme Pagi');
    assert.equal(getLocalizedRhythmLabel('Steady Pacer', 'id'), 'Ritme Stabil');
    assert.equal(getLocalizedRhythmLabel('Night Owl', 'id'), 'Ritme Malam');
    assert.equal(getLocalizedRhythmLabel('Early Bird', 'en'), 'Morning Rhythm');
    assert.equal(getLocalizedRhythmLabel('Steady Pacer', 'en'), 'Steady Rhythm');
    assert.equal(getLocalizedRhythmLabel('Night Owl', 'en'), 'Evening Rhythm');
    assert.equal(getLocalizedFocusLabel('High', 'id'), 'Tinggi');
    assert.equal(getLocalizedFocusLabel('Medium', 'id'), 'Sedang');
    assert.equal(getLocalizedFocusLabel('Low', 'id'), 'Rendah');

    // B. Strengthened scheduling engine detects outside work hours, Quiet Hours, and prioritizes vs defers overflow
    const outOfHoursResult = generateEnergyAlignedSchedule(
      [
        {
          id: 't-peak',
          title: 'Rancangan Arsitektur',
          durationMinutes: 60,
          priority: 'top3',
          energyLevel: 'high',
          status: 'todo',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          restMinutes: 10,
          dateDisplay: '2026-12-04',
          startHourDisplay: '06:00', // Outside 09:00-17:00 work hours!
          focusType: 'High',
          needRestAfter: true,
        },
        {
          id: 't-quiet',
          title: 'Balas Email Rutin',
          durationMinutes: 30,
          priority: 'low',
          energyLevel: 'low',
          status: 'todo',
          categoryName: 'Administrasi',
          categoryColor: '#64748B',
          restMinutes: 10,
          dateDisplay: '2026-12-04',
          startHourDisplay: '12:15', // Inside 12:00-13:00 Quiet Hours!
          focusType: 'Low',
          needRestAfter: true,
        },
      ],
      {
        rhythm: 'Early Bird',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '12:00',
        quietHourEnd: '13:00',
        quietHourEnabled: true,
        defaultRestMinutes: 10,
        language: 'id',
      }
    );

    assert.ok(outOfHoursResult.outsideWorkHoursCount >= 1, 'Must detect task scheduled before workHourStart');
    assert.ok(outOfHoursResult.quietHoursConflictCount >= 1, 'Must detect task overlapping Quiet Hours');
    assert.equal(outOfHoursResult.summary.includes('Early Bird'), false, 'Indonesian summary must NOT leak English "Early Bird"');
    assert.ok(
      outOfHoursResult.proposals.some((p) => p.priorityAction === 'prioritized'),
      'High focus task must be tagged as prioritized'
    );

    // C. ContextPreservationDialog: zero decorative icons & strictly 2 action buttons (Batal Simpan / Simpan Perubahan)
    const dialogCode = fs.readFileSync(
      fileURLToPath(new URL('../src/components/organism/ContextPreservationDialog.tsx', import.meta.url)),
      'utf8'
    );
    assert.equal(dialogCode.includes('SparklesIcon'), false, 'Unsaved alert must NOT render decorative SparklesIcon');
    assert.equal(dialogCode.includes('focient-preservation-icon'), false, 'Unsaved alert must NOT render decorative icon badge');
    const buttonCount = (dialogCode.match(/<button/g) || []).length;
    assert.equal(buttonCount, 2, `Unsaved alert must present strictly 2 choices (Batal Simpan & Simpan Perubahan), found ${buttonCount}`);

    // D. Settings Display Preferences ("Referensi Tampilan") + Zero-Neon Dark Mode + InfoTooltip
    const settingsCode = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url)),
      'utf8'
    );
    const addModalCode = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url)),
      'utf8'
    );
    const globalsCss = fs.readFileSync(
      fileURLToPath(new URL('../src/app/globals.css', import.meta.url)),
      'utf8'
    );
    const appearanceSectionCode = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/sections/AppearanceSection.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(settingsCode.includes('Preferensi Tampilan'), 'Settings must include dedicated "Preferensi Tampilan" tab');
    assert.ok(settingsCode.includes("activeSection === 'appearance'"), 'Settings must render appearance section panel');
    assert.ok(
      settingsCode.includes('Mode Gelap') || appearanceSectionCode.includes('Mode Gelap'),
      'Display Preferences must provide Dark Mode option'
    );
    assert.ok(
      settingsCode.includes('InfoTooltip') || appearanceSectionCode.includes('InfoTooltip'),
      'Settings must include concise InfoTooltip helpers'
    );
    assert.ok(addModalCode.includes('Pilih Jam Terbaik'), 'AddTaskModal must use "Pilih Jam Terbaik" instead of "Auto-Atur Jam"');
    assert.equal(addModalCode.includes('Auto-Atur Jam'), false, 'Obsolete "Auto-Atur Jam" must be removed');
    assert.ok(addModalCode.includes('Dampak prioritas:'), 'AddTaskModal must clearly explain priority impact to user');
    assert.ok(globalsCss.includes('[data-theme="dark"] .bg-white'), 'globals.css must calibrate zero-neon dark mode surfaces');
  });

  it('11. InfoTooltip viewport-clamped portal & Dark Mode high-contrast icons, assets, and sidebar controls', () => {
    const tooltipCode = fs.readFileSync(
      fileURLToPath(new URL('../src/components/primitive/InfoTooltip.tsx', import.meta.url)),
      'utf8'
    );
    const navBarCode = fs.readFileSync(
      fileURLToPath(new URL('../src/components/organism/NavBar.tsx', import.meta.url)),
      'utf8'
    );
    const globalsCss = fs.readFileSync(
      fileURLToPath(new URL('../src/app/globals.css', import.meta.url)),
      'utf8'
    );
    const dashboardCode = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url)),
      'utf8'
    );

    // 1. InfoTooltip renders via createPortal with fixed viewport-clamped positioning (never clips right/top edges)
    assert.ok(tooltipCode.includes('createPortal'), 'InfoTooltip must use createPortal so cards/side columns never clip it');
    assert.ok(tooltipCode.includes("position: 'fixed'"), 'InfoTooltip must use fixed viewport coordinates');
    assert.ok(tooltipCode.includes('getBoundingClientRect'), 'InfoTooltip must calculate trigger bounds dynamically');
    assert.ok(tooltipCode.includes('window.innerWidth'), 'InfoTooltip must clamp horizontal bounds inside window.innerWidth');
    assert.ok(tooltipCode.includes('focient-info-trigger'), 'InfoTooltip trigger must carry high-contrast dark mode hook');

    // Quick Add Task tooltip on right-side Dashboard column uses right-aligned anchor
    const quickAddIdx = dashboardCode.indexOf('Tambah Cepat Tugas');
    assert.ok(quickAddIdx > -1);
    const quickAddSlice = dashboardCode.slice(quickAddIdx, quickAddIdx + 350);
    assert.ok(quickAddSlice.includes('align="right"'), 'Right-column Quick Add tooltip should anchor right before viewport clamping');

    // 2. Dark Mode neutral component tokens & icon/button/asset contrast rules
    assert.ok(globalsCss.includes('--color-neutral-text-bold: #EEF2F7'), 'Dark mode must override --color-neutral-text-bold for ghost/outline button icons');
    assert.ok(globalsCss.includes('--color-neutral-border-subtle:'), 'Dark mode must override --color-neutral-border-subtle for ghost/outline button borders');
    assert.ok(globalsCss.includes('[data-theme="dark"] .focient-btn--ghost'), 'Sidebar collapse ghost button must have explicit crisp dark mode contrast');
    assert.ok(globalsCss.includes('[data-theme="dark"] .focient-info-trigger'), 'Tooltip trigger button must have crisp dark mode contrast');
    assert.ok(globalsCss.includes('[data-theme="dark"] input.bg-transparent'), 'Wrapped transparent inputs (TimePicker24) must stay transparent in dark mode');
    assert.ok(globalsCss.includes('[data-theme="dark"] .focient-brand-mark'), 'Brand mark SVG must brighten cleanly in dark mode');

    // 3. SideNavBar uses CSS variables (zero hardcoded light hexes on workload card) & adaptive FoCientLogo
    assert.ok(navBarCode.includes('var(--color-surface-subtle, #F8FAFC)'), 'SideNavBar workload card must use adaptive surface CSS variable');
    assert.ok(navBarCode.includes('var(--color-text-main, #0F172A)'), 'SideNavBar workload percentage must use adaptive text CSS variable');
    assert.ok(navBarCode.includes('<FoCientLogo'), 'Collapsed sidebar button must render adaptive FoCientLogo SVG for crisp dark mode contrast');
  });
});
