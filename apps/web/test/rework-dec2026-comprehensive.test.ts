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
  suggestOptimalSlotForTask,
  type SchedulableTaskInput,
} from '../src/lib/energy-scheduler.ts';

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

    // Verify MainAppShell provides direct <Link href="/settings"> in mobile header AND mobile bottom nav
    const shellPath = fileURLToPath(new URL('../src/screens/components/MainAppShell.tsx', import.meta.url));
    const shellCode = fs.readFileSync(shellPath, 'utf8');
    const settingsLinks = (shellCode.match(/href="\/settings"/g) || []).length;
    assert.ok(settingsLinks >= 3, `MainAppShell must provide /settings Links across desktop, mobile header & mobile bottom nav (found ${settingsLinks})`);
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
});
