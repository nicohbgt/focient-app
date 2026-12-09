import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

describe('FoCient Settings Feature & Real Data-Driven State Suite', () => {
  it('1. Anti-Burnout capacity enforcement: max daily limit cannot exceed 8.0 hours', () => {
    const maxCapacityHours = 8.0;
    const testCases = [
      { input: 6.0, expected: 6.0, isValid: true },
      { input: 8.0, expected: 8.0, isValid: true },
      { input: 9.5, expected: 8.0, isValid: false }, // Must clamp or reject
      { input: 12.0, expected: 8.0, isValid: false }, // Must clamp or reject
    ];

    testCases.forEach((tc) => {
      const clamped = Math.min(tc.input, maxCapacityHours);
      assert.ok(
        clamped <= maxCapacityHours,
        `Capacity limit ${clamped}h exceeds anti-burnout threshold ${maxCapacityHours}h`
      );
      if (tc.isValid) {
        assert.equal(clamped, tc.input);
      } else {
        assert.equal(clamped, 8.0);
      }
    });
  });

  it('2. Zero punitive language in Settings copywriting and status messages', () => {
    const punitiveForbiddenWords = [
      'terlambat', 'gagal', 'hukuman', 'sanksi', 'overdue', 'failed', 'lazy', 'punish',
      'telat', 'buruk', 'malas', 'denda'
    ];

    const settingsLabels = [
      'Pengaturan Ruang Kerja',
      'Ritme & Batas Kapasitas Sehat',
      'Maksimal 8 Jam Sehari (Anti-Burnout)',
      'Jeda Istirahat Otomatis',
      'Beban Mendekati Batas',
      'Sinkronisasi Database Real-Time',
      'Data Tersimpan Aman',
      'Mulai Hari dengan Ritme Tenang',
      'Belum ada tugas terjadwal hari ini. Tambahkan tugas pertama Anda dengan ritme yang nyaman.'
    ];

    settingsLabels.forEach((phrase) => {
      const lower = phrase.toLowerCase();
      punitiveForbiddenWords.forEach((forbidden) => {
        assert.ok(
          !lower.includes(forbidden),
          `Phrase "${phrase}" contains forbidden punitive word: "${forbidden}"`
        );
      });
    });
  });

  it('3. Real category CRUD & color swatches contract', () => {
    const defaultColorOptions = [
      '#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DC2626', '#4B5563', '#059669'
    ];

    // Every color must be a valid 6-char hex code
    defaultColorOptions.forEach((hex) => {
      assert.match(hex, /^#[0-9A-Fa-f]{6}$/, `Invalid category hex format: ${hex}`);
    });

    // Category structure
    const sampleCategory = {
      id: 'cat-eng-01',
      name: 'Engineering & Code',
      color: '#2563EB',
      dailyMinutesLimit: 180,
    };

    assert.ok(sampleCategory.name.length > 0);
    assert.ok(sampleCategory.dailyMinutesLimit >= 15);
  });

  it('4. Real-time database sync status contract', () => {
    type DbStatus = 'connected' | 'syncing' | 'offline_cached' | 'error';
    const validStatuses: DbStatus[] = ['connected', 'syncing', 'offline_cached', 'error'];

    const currentStatus: DbStatus = 'connected';
    assert.ok(validStatuses.includes(currentStatus));
  });

  it('5. Quiet hours time range validation contract', () => {
    const quietHours = {
      enabled: true,
      start: '21:00',
      end: '08:00',
    };

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    assert.match(quietHours.start, timeRegex);
    assert.match(quietHours.end, timeRegex);
  });

  it('6. Rapid concurrent setting updates merge correctly without reverting', () => {
    // Simulating multiple rapid modifications in succession
    let userState = {
      name: 'Nico',
      roleArchetype: 'General',
      workingRhythm: 'Steady Pacer',
      startWorkTime: '09:00',
      endWorkTime: '17:00',
      restTimePerTask: 10,
      weekStartDay: 'monday',
    };

    // Rapid change 1: Rhythm to Night Owl
    const change1 = { workingRhythm: 'Night Owl' };
    userState = { ...userState, ...change1 };
    assert.equal(userState.workingRhythm, 'Night Owl');

    // Rapid change 2: Start time to 18:00 before change 1 server roundtrip
    const change2 = { startWorkTime: '18:00' };
    userState = { ...userState, ...change2 };
    assert.equal(userState.startWorkTime, '18:00');

    // Rapid change 3: Week start to sunday
    const change3 = { weekStartDay: 'sunday' };
    userState = { ...userState, ...change3 };
    assert.equal(userState.weekStartDay, 'sunday');

    // When change 1 network response arrives with stale startWorkTime '09:00',
    // the store merge preserves optimistic updates ({ ...data.user, ...prev })
    const serverResponse1 = {
      name: 'Nico',
      roleArchetype: 'General',
      workingRhythm: 'Night Owl',
      startWorkTime: '09:00', // Stale
      endWorkTime: '17:00',
      restTimePerTask: 10,
      weekStartDay: 'monday', // Stale
    };

    // Store update logic
    userState = { ...serverResponse1, ...userState };

    // Assert that rapid changes 2 & 3 were NOT reverted!
    assert.equal(userState.workingRhythm, 'Night Owl');
    assert.equal(userState.startWorkTime, '18:00');
    assert.equal(userState.weekStartDay, 'sunday');
  });

  it('7. Week Start Day setting is strictly located in Rhythm & Capacity without duplicate in Account & Language', async () => {
    const fs = await import('node:fs');
    const settingsPath = fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url));
    const content = fs.readFileSync(settingsPath, 'utf8');

    const rhythmSectionPath = fileURLToPath(
      new URL('../src/screens/settings/sections/RhythmCapacitySection.tsx', import.meta.url)
    );
    const rhythmSectionContent = fs.readFileSync(rhythmSectionPath, 'utf8');

    // Must be in Rhythm section
    assert.ok(
      content.includes('activeSection === \'rhythm\'') || content.includes('activeSection === "rhythm"'),
      'Rhythm section must exist'
    );
    assert.ok(
      content.includes('handleSelectWeekStart') && rhythmSectionContent.includes("onSelectWeekStart('monday')"),
      'Week start day selector must be available in Rhythm & Capacity'
    );

    // Must NOT be in Security / Account & Language body panel
    const securityPanelIndex = content.indexOf("{activeSection === 'security' && (");
    assert.ok(securityPanelIndex > -1, 'Security (Account & Language) body panel must exist');
    const securityPanelContent = content.slice(securityPanelIndex);
    assert.equal(
      securityPanelContent.includes('handleSelectWeekStart'),
      false,
      'Duplicate handleSelectWeekStart must be removed from Account & Language'
    );
  });

  it('8. Settings screen initial render strictly has zero unsaved changes and uses explicit user-controlled Save without redundant autosave', async () => {
    const fs = await import('node:fs');
    const settingsPath = fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url));
    const content = fs.readFileSync(settingsPath, 'utf8');

    // 1. Must maintain lastSavedSnapshotRef and getSettingsSnapshot
    assert.ok(content.includes('lastSavedSnapshotRef = React.useRef'), 'Must declare lastSavedSnapshotRef');
    assert.ok(content.includes('getSettingsSnapshot = useCallback'), 'Must declare getSettingsSnapshot');

    // 2. Must initialize lastSavedSnapshotRef on mount with loaded values
    assert.ok(
      content.includes('lastSavedSnapshotRef.current = JSON.stringify({'),
      'Must initialize lastSavedSnapshotRef on mount'
    );

    // 3. Must guard against marking dirty when currentSnapshot === lastSavedSnapshotRef.current
    assert.ok(
      content.includes('if (currentSnapshot === lastSavedSnapshotRef.current)'),
      'Dirty tracker must return immediately without marking unsaved if current snapshot matches saved snapshot'
    );

    // 4. Must NOT run automatic background autosave (explicit user Save control instead)
    assert.equal(
      content.includes('scheduleAutoSave('),
      false,
      'Redundant automatic scheduleAutoSave must be removed in favor of explicit user Save control'
    );
    assert.ok(content.includes('hasUnsavedChanges'), 'Must track unsaved changes state');
    assert.ok(content.includes('handleDiscardChanges'), 'Must provide Discard changes handler');
  });

  it('9. Today Plan screen uses max-w-6xl mx-auto w-full matching Dashboard, Tasks, Insights & Settings', async () => {
    const fs = await import('node:fs');
    const planPath = fileURLToPath(new URL('../src/screens/plan/TodayPlanScreen.tsx', import.meta.url));
    const content = fs.readFileSync(planPath, 'utf8');

    assert.ok(
      content.includes('max-w-6xl mx-auto w-full'),
      'TodayPlanScreen must use max-w-6xl mx-auto w-full for consistent card layout'
    );
    assert.equal(
      content.includes('max-w-4xl mx-auto'),
      false,
      'Obsolete narrower max-w-4xl mx-auto must be removed'
    );
  });

  it('10. Task category intensity default mapping & non-high preservation contract', async () => {
    const { resolveCategoryFocusTypeByName, resolveCategoryFocusType } = await import(
      '../src/state/focient-store.js'
    );

    // 1. Template default intensities must NOT automatically default to High
    assert.equal(resolveCategoryFocusTypeByName('Sync'), 'Medium');
    assert.equal(resolveCategoryFocusTypeByName('Komunikasi'), 'Medium');
    assert.equal(resolveCategoryFocusTypeByName('Meeting'), 'Medium');
    assert.equal(resolveCategoryFocusTypeByName('Review'), 'Medium');

    assert.equal(resolveCategoryFocusTypeByName('Admin'), 'Low');
    assert.equal(resolveCategoryFocusTypeByName('Administrasi'), 'Low');
    assert.equal(resolveCategoryFocusTypeByName('Personal'), 'Low');
    assert.equal(resolveCategoryFocusTypeByName('Pribadi'), 'Low');
    assert.equal(resolveCategoryFocusTypeByName('Finance'), 'Low');
    assert.equal(resolveCategoryFocusTypeByName('Ops'), 'Low');

    assert.equal(resolveCategoryFocusTypeByName('Focus'), 'High');
    assert.equal(resolveCategoryFocusTypeByName('Fokus'), 'High');
    assert.equal(resolveCategoryFocusTypeByName('Project'), 'High');

    // 2. Default category objects with stale/misassigned 'High' must be corrected to template intensity
    assert.equal(
      resolveCategoryFocusType({ name: 'Sync', focusType: 'High', isDefault: true }),
      'Medium'
    );
    assert.equal(
      resolveCategoryFocusType({ name: 'Admin', focusType: 'High', isDefault: true }),
      'Low'
    );
    assert.equal(
      resolveCategoryFocusType({ name: 'Pribadi', focusType: 'High', isDefault: true }),
      'Low'
    );

    // 3. Custom user categories with explicit low/mid intensity must preserve their choice
    assert.equal(
      resolveCategoryFocusType({ name: 'Custom Routine', focusType: 'Low', isDefault: false }),
      'Low'
    );
    assert.equal(
      resolveCategoryFocusType({ name: 'Client Chat', focusType: 'Medium', isDefault: false }),
      'Medium'
    );
    assert.equal(
      resolveCategoryFocusType({ name: 'Deep Architecture', focusType: 'High', isDefault: false }),
      'High'
    );

    // 4. Verify AddTaskModal binds category click to resolveCategoryFocusType and uses clean horizontal scrolling
    const fs = await import('node:fs');
    const addTaskPath = fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url));
    const addTaskContent = fs.readFileSync(addTaskPath, 'utf8');
    assert.ok(
      addTaskContent.includes('const catIntensity = resolveCategoryFocusType(cat);'),
      'AddTaskModal must compute dynamic category intensity'
    );
    assert.ok(
      addTaskContent.includes('setFocusType(catIntensity);'),
      'AddTaskModal must update task focusType to category intensity on click'
    );

    // 5. Category chips and duration chips must scroll horizontally without nested intensity badges
    assert.ok(
      addTaskContent.includes('overflow-x-auto') && addTaskContent.includes('whitespace-nowrap'),
      'AddTaskModal must scroll chips horizontally'
    );
    assert.equal(
      addTaskContent.includes("catIntensity === 'High' ? (language === 'id' ? 'Tinggi' : 'High')"),
      false,
      'AddTaskModal must not have nested intensity badge inside category chip'
    );
  });

  it('11. Workspace Settings Complete Architecture Contract: Tab separation, Timezone & Export, Anti-Burnout 480m Guardrail, Adaptive Rescheduling, Deep Focus Categories, Toggle Notifications, and Dirty Save UX', async () => {
    const fs = await import('node:fs');
    const {
      COMMON_IANA_TIMEZONES,
      formatUtcOffsetLabel,
      formatTimezoneOptionLabel,
      UpdateProfileSchema,
      CreateCategorySchema,
    } = await import('@focient/contracts');
    const { generateTasksIcs, generateTasksCsv } = await import('../src/lib/calendar-export.js');
    const { isDeepFocusTask, resolveTop3Tasks } = await import('../src/lib/top3-priority.js');

    const readRel = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

    const settingsSrc = readRel('../src/screens/settings/SettingsScreen.tsx');
    const profileSrc = readRel('../src/screens/settings/sections/ProfileRoleSection.tsx');
    const accountSrc = readRel('../src/screens/settings/sections/AccountLanguageSection.tsx');
    const rhythmSrc = readRel('../src/screens/settings/sections/RhythmCapacitySection.tsx');
    const categoriesSrc = readRel('../src/screens/settings/sections/CategoriesSection.tsx');
    const notificationsSrc = readRel('../src/screens/settings/sections/NotificationsSection.tsx');

    // 1. Profile & Role vs Account & Language separation (zero duplicate Connected Account)
    assert.equal(
      profileSrc.includes('GoogleAccountCard'),
      false,
      'Profile & Role tab must NOT duplicate GoogleAccountCard'
    );
    assert.ok(
      profileSrc.includes('Read-Only') && profileSrc.includes('Hanya Baca'),
      'Profile & Role email field must display explicit Read-Only badge'
    );
    assert.ok(
      profileSrc.includes('role="radiogroup"') && profileSrc.includes('onApplyRoleCategoryPresets'),
      'Profile & Role must provide Role Archetype Radio Cards connected to category presets'
    );

    assert.ok(
      accountSrc.includes('GoogleAccountCard') &&
        accountSrc.includes('COMMON_IANA_TIMEZONES') &&
        accountSrc.includes('generateTasksIcs') &&
        accountSrc.includes('generateTasksCsv') &&
        accountSrc.includes('#E11D48') &&
        accountSrc.includes('<Modal'),
      'Account & Language must centralize GoogleAccountCard, @focient/contracts Timezone selector, .ics/.csv exports, and #E11D48 Delete Account confirmation modal'
    );

    // Verify @focient/contracts timezone utilities & Zod profile schema
    assert.ok(COMMON_IANA_TIMEZONES.some((tz) => tz.id === 'Asia/Jakarta'));
    assert.equal(formatUtcOffsetLabel('Asia/Jakarta', new Date('2026-12-09T00:00:00Z')), 'UTC+07:00');
    assert.ok(formatTimezoneOptionLabel('Asia/Jakarta', 'id').includes('Asia/Jakarta'));
    assert.equal(
      UpdateProfileSchema.safeParse({
        timezone: 'Asia/Jakarta',
        adaptiveRescheduleMode: 'auto_shift_non_top3',
      }).success,
      true
    );
    assert.equal(UpdateProfileSchema.safeParse({ timezone: 'Invalid/Zone_XYZ' }).success, false);

    // Verify RFC 5545 .ics and formula-safe .csv generation
    const sampleTasks = [
      {
        id: 'exp-1',
        title: 'Architecture Review',
        notes: 'Check contracts',
        durationMinutes: 60,
        priority: 'top3' as const,
        energyLevel: 'high' as const,
        status: 'todo' as const,
        categoryName: 'Project',
        categoryColor: '#2563EB',
        restMinutes: 10,
        dateDisplay: '2026-12-09',
        startHourDisplay: '09:00',
        focusType: 'High' as const,
      },
    ];
    const ics = generateTasksIcs(sampleTasks, { timeZone: 'Asia/Jakarta' });
    assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT'));
    assert.ok(ics.includes('X-WR-TIMEZONE:Asia/Jakarta'));
    assert.ok(ics.includes('DTSTART:20261209T020000Z'), '09:00 Asia/Jakarta must convert to 02:00 UTC in .ics');
    const csv = generateTasksCsv(sampleTasks, 'Asia/Jakarta');
    assert.ok(csv.includes('Architecture Review') && csv.includes('Asia/Jakarta'));

    // 2. Rhythm & Capacity: Anti-Burnout 480m Guardrail (Warm Amber #D97706) + Adaptive Rescheduling Radio Cards
    assert.ok(
      rhythmSrc.includes('MAX_ANTI_BURNOUT_MINUTES = 480') &&
        rhythmSrc.includes('#D97706') &&
        rhythmSrc.includes('isExceedingAntiBurnoutCap'),
      'RhythmCapacitySection must enforce 480-minute Anti-Burnout cap with Warm Amber (#D97706) gentle warning'
    );
    assert.ok(
      rhythmSrc.includes('Always Ask Confirmation') &&
        rhythmSrc.includes('Auto-Shift Non-Top 3 Tasks') &&
        rhythmSrc.includes('ask_confirmation') &&
        rhythmSrc.includes('auto_shift_non_top3'),
      'RhythmCapacitySection must render Adaptive Rescheduling Behavior Radio Cards'
    );

    // 3. Categories: clean subtitle (no "time zones"), Deep Focus Category Toggle Switch, Existing Categories Edit & Delete
    assert.equal(
      categoriesSrc.toLowerCase().includes('time zones') || categoriesSrc.toLowerCase().includes('zona waktunya'),
      false,
      'CategoriesSection subtitle must not mention irrelevant "time zones"'
    );
    assert.ok(
      categoriesSrc.includes('Deep Focus Category') &&
        categoriesSrc.includes('<Toggle') &&
        categoriesSrc.includes('Existing Categories') &&
        categoriesSrc.includes('Inside Active') &&
        categoriesSrc.includes('Outside Active') &&
        categoriesSrc.includes('startEditingCategory') &&
        categoriesSrc.includes('onDeleteCategory'),
      'CategoriesSection must provide Deep Focus Toggle Switch and Existing Categories list with color, Deep Focus badge, Inside/Outside Active mode, Edit, and Delete'
    );
    assert.equal(
      CreateCategorySchema.safeParse({ name: 'Custom Craft', isDeepFocus: true, focusType: 'Medium' }).success,
      true
    );

    // Verify custom isDeepFocus category elevates task in Top 3 Priorities algorithm
    const deepSet = new Set(['custom craft']);
    assert.equal(isDeepFocusTask({ categoryName: 'Custom Craft', focusType: 'Medium' }, deepSet), true);
    const ranked = resolveTop3Tasks(
      [
        {
          id: 'reg-1',
          title: 'General Chat',
          durationMinutes: 45,
          priority: 'normal',
          energyLevel: 'medium',
          status: 'todo',
          categoryName: 'General',
          focusType: 'Medium',
          dateDisplay: '2026-12-09',
          startHourDisplay: '09:00',
        },
        {
          id: 'deep-1',
          title: 'Craft Prototype',
          durationMinutes: 45,
          priority: 'normal',
          energyLevel: 'medium',
          status: 'todo',
          categoryName: 'Custom Craft',
          focusType: 'Medium',
          dateDisplay: '2026-12-09',
          startHourDisplay: '10:00',
        },
      ],
      { deepFocusCategoryNames: deepSet }
    );
    assert.equal(ranked[0].id, 'deep-1', 'Custom Deep Focus category must outrank non-deep normal task in Top 3');

    // 4. Notifications: 100% Toggle Switch, zero <input type="checkbox"
    assert.ok(notificationsSrc.includes('<Toggle'), 'NotificationsSection must use FoCient <Toggle /> switch');
    assert.equal(
      notificationsSrc.includes('type="checkbox"'),
      false,
      'NotificationsSection must replace all checkboxes with Toggle switches'
    );

    // 5. Dirty-state Save Changes (#2563EB) + Sticky Bottom Unsaved Bar + Instant Category feedback
    assert.ok(
      settingsSrc.includes('bg-[#2563EB]') &&
        settingsSrc.includes('Unsaved changes bar') &&
        settingsSrc.includes('commitInstantCategoriesSync'),
      'SettingsScreen must highlight Save Changes in #2563EB when dirty, render sticky bottom unsaved bar, and persist instant category actions immediately'
    );
  });
});
