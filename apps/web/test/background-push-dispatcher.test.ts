import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildDeterministicDispatchNotificationId,
  evaluateDispatchTimeWindow,
  resolveUserLocalClock,
  runBackgroundPushDispatch,
} from '../src/lib/background-push-dispatcher.ts';
import {
  createSession,
  getNotificationsFromLocalDb,
  readLocalDb,
  writeLocalDb,
} from '../src/lib/auth-server.ts';
import {
  removePushSubscription,
  savePushSubscription,
} from '../src/lib/web-push.ts';
import {
  GET as dispatchGetHandler,
  POST as dispatchPostHandler,
} from '../src/app/api/notifications/dispatch/route.ts';
import { GET as subscribeGetHandler } from '../src/app/api/notifications/subscribe/route.ts';
import { POST as pushPostHandler } from '../src/app/api/notifications/push/route.ts';

describe('Background Push Dispatcher, Vercel Cron & Settings Diagnostics Suite', () => {
  it('1. apps/web/vercel.json registers periodic Vercel Cron execution for /api/notifications/dispatch', () => {
    const vercelConfigUrl = new URL('../vercel.json', import.meta.url);
    assert.equal(fs.existsSync(vercelConfigUrl), true, 'apps/web/vercel.json must exist');

    const parsed = JSON.parse(fs.readFileSync(vercelConfigUrl, 'utf8')) as {
      crons?: Array<{ path?: string; schedule?: string }>;
    };
    assert.ok(Array.isArray(parsed.crons) && parsed.crons.length > 0, 'vercel.json must define crons');

    const dispatchCron = parsed.crons.find((c) => c.path === '/api/notifications/dispatch');
    assert.ok(dispatchCron, 'vercel.json must schedule /api/notifications/dispatch');
    assert.ok(
      typeof dispatchCron.schedule === 'string' && dispatchCron.schedule.trim().split(/\s+/).length === 5,
      'Cron schedule must be a valid 5-field cron expression'
    );
  });

  it('2. Deterministic dispatch ID and time window classifier cover upcoming 10m and start_now cleanly', () => {
    const idA = buildDeterministicDispatchNotificationId(
      'user-1',
      'task-1',
      '2026-12-15',
      '09:00',
      'upcoming_10m'
    );
    const idB = buildDeterministicDispatchNotificationId(
      'user-1',
      'task-1',
      '2026-12-15',
      '09:00',
      'upcoming_10m'
    );
    const idStartNow = buildDeterministicDispatchNotificationId(
      'user-1',
      'task-1',
      '2026-12-15',
      '09:00',
      'start_now'
    );

    assert.equal(idA, idB, 'Identical task/date/window must yield identical deterministic UUID');
    assert.notEqual(idA, idStartNow, 'Different dispatch windows must yield distinct UUIDs');
    assert.match(
      idA,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
      'Deterministic ID must conform to UUID format for PostgreSQL & local fallback compatibility'
    );

    // 08:53 vs 09:00 -> +7m -> upcoming_10m
    assert.deepEqual(evaluateDispatchTimeWindow(9 * 60, 8 * 60 + 53), {
      windowKey: 'upcoming_10m',
      deltaMinutes: 7,
    });
    // 09:00 vs 09:00 -> 0m -> start_now
    assert.deepEqual(evaluateDispatchTimeWindow(9 * 60, 9 * 60), {
      windowKey: 'start_now',
      deltaMinutes: 0,
    });
    // 09:03 vs 09:00 -> -3m -> start_now grace window
    assert.deepEqual(evaluateDispatchTimeWindow(9 * 60, 9 * 60 + 3), {
      windowKey: 'start_now',
      deltaMinutes: -3,
    });
    // Outside window (+25m and -10m)
    assert.equal(evaluateDispatchTimeWindow(9 * 60 + 25, 9 * 60), null);
    assert.equal(evaluateDispatchTimeWindow(9 * 60, 9 * 60 + 10), null);

    // Timezone clock resolution (02:00 UTC === 09:00 Asia/Jakarta)
    const clock = resolveUserLocalClock(new Date('2026-12-15T02:00:00.000Z'), 'Asia/Jakarta');
    assert.equal(clock.dateISO, '2026-12-15');
    assert.equal(clock.timeHHmm, '09:00');
    assert.equal(clock.currentMinutes, 540);
  });

  it('3. runBackgroundPushDispatch dispatches upcoming/starting tasks, skips COMPLETED/Quiet Hours/disabled prefs, and is strictly idempotent', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = '';

    const initialDbSnapshot = readLocalDb();
    const testUserActive = `user_bg_active_${Date.now()}`;
    const testUserQuiet = `user_bg_quiet_${Date.now()}`;
    const testUserMuted = `user_bg_muted_${Date.now()}`;
    const endpointActive = `https://fcm.googleapis.com/fcm/send/bg-test-${Date.now()}`;

    try {
      const workingDb = readLocalDb();
      workingDb.users.push(
        {
          id: testUserActive,
          email: `${testUserActive}@focient.test`,
          name: 'Active Push User',
          username: 'activepush',
          passwordHash: '',
          roleArchetype: 'Software Engineer',
          occupancy: 'Software Engineer',
          workingRhythm: 'Steady Pacer',
          schedulingStyle: 'Structured',
          workHourStart: '08:00',
          workHourEnd: '17:00',
          startWorkTime: '08:00',
          endWorkTime: '17:00',
          dailyCapacityMinutes: 480,
          restTimePerTask: 10,
          quietHourStart: '22:00',
          quietHourEnd: '07:00',
          quietHourEnabled: true,
          focusReminders: true,
          pushNotifications: true,
          timezone: 'Asia/Jakarta',
          isOnboardingCompleted: true,
          createdAt: new Date().toISOString(),
        },
        {
          id: testUserQuiet,
          email: `${testUserQuiet}@focient.test`,
          name: 'Quiet Hours User',
          username: 'quietpush',
          passwordHash: '',
          roleArchetype: 'Software Engineer',
          occupancy: 'Software Engineer',
          workingRhythm: 'Steady Pacer',
          schedulingStyle: 'Structured',
          workHourStart: '08:00',
          workHourEnd: '17:00',
          startWorkTime: '08:00',
          endWorkTime: '17:00',
          dailyCapacityMinutes: 480,
          restTimePerTask: 10,
          // Daytime quiet window covering 09:00 Asia/Jakarta
          quietHourStart: '08:30',
          quietHourEnd: '10:00',
          quietHourEnabled: true,
          focusReminders: true,
          pushNotifications: true,
          timezone: 'Asia/Jakarta',
          isOnboardingCompleted: true,
          createdAt: new Date().toISOString(),
        },
        {
          id: testUserMuted,
          email: `${testUserMuted}@focient.test`,
          name: 'Muted Prefs User',
          username: 'mutedpush',
          passwordHash: '',
          roleArchetype: 'Software Engineer',
          occupancy: 'Software Engineer',
          workingRhythm: 'Steady Pacer',
          schedulingStyle: 'Structured',
          workHourStart: '08:00',
          workHourEnd: '17:00',
          startWorkTime: '08:00',
          endWorkTime: '17:00',
          dailyCapacityMinutes: 480,
          restTimePerTask: 10,
          quietHourStart: '22:00',
          quietHourEnd: '07:00',
          quietHourEnabled: true,
          focusReminders: false,
          pushNotifications: true,
          timezone: 'Asia/Jakarta',
          isOnboardingCompleted: true,
          createdAt: new Date().toISOString(),
        }
      );

      workingDb.tasks.push(
        // 1. Active task starting in 7 minutes (09:07 WIB at 09:00 WIB) -> SHOULD DISPATCH
        {
          id: `task_upcoming_${Date.now()}`,
          userId: testUserActive,
          title: 'Deep Architecture Review',
          durationMinutes: 45,
          priority: 'TOP_3',
          energyLevel: 'HIGH',
          status: 'TODO',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          focusType: 'High',
          restMinutes: 10,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:07',
          needRestAfter: true,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        },
        // 2. Active task entering start time right now (09:00 WIB at 09:00 WIB) -> SHOULD DISPATCH
        {
          id: `task_starting_${Date.now()}`,
          userId: testUserActive,
          title: 'Sprint Alignment Sync',
          durationMinutes: 30,
          priority: 'REGULAR',
          energyLevel: 'MEDIUM',
          status: 'TODO',
          categoryName: 'Komunikasi',
          categoryColor: '#0D9488',
          focusType: 'Medium',
          restMinutes: 10,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:00',
          needRestAfter: true,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        },
        // 3. COMPLETED task at 09:05 WIB -> MUST BE SKIPPED
        {
          id: `task_completed_${Date.now()}`,
          userId: testUserActive,
          title: 'Completed Morning Notes',
          durationMinutes: 20,
          priority: 'REGULAR',
          energyLevel: 'LOW',
          status: 'COMPLETED',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          focusType: 'Low',
          restMinutes: 5,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:05',
          needRestAfter: false,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        },
        // 4. Far-future task at 14:00 WIB -> MUST BE SKIPPED
        {
          id: `task_later_${Date.now()}`,
          userId: testUserActive,
          title: 'Afternoon Code Review',
          durationMinutes: 40,
          priority: 'REGULAR',
          energyLevel: 'MEDIUM',
          status: 'TODO',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          focusType: 'Medium',
          restMinutes: 10,
          dateDisplay: '2026-12-15',
          startHourDisplay: '14:00',
          needRestAfter: true,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        },
        // 5. Task belonging to user currently in Quiet Hours -> MUST BE SKIPPED
        {
          id: `task_quiet_${Date.now()}`,
          userId: testUserQuiet,
          title: 'Quiet Window Task',
          durationMinutes: 25,
          priority: 'REGULAR',
          energyLevel: 'LOW',
          status: 'TODO',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          focusType: 'Low',
          restMinutes: 5,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:05',
          needRestAfter: false,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        },
        // 6. Task belonging to user with focusReminders=false -> MUST BE SKIPPED
        {
          id: `task_muted_${Date.now()}`,
          userId: testUserMuted,
          title: 'Muted Reminder Task',
          durationMinutes: 25,
          priority: 'REGULAR',
          energyLevel: 'LOW',
          status: 'TODO',
          categoryName: 'Fokus',
          categoryColor: '#2563EB',
          focusType: 'Low',
          restMinutes: 5,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:05',
          needRestAfter: false,
          isBacklog: false,
          createdAt: new Date().toISOString(),
        }
      );
      writeLocalDb(workingDb);

      await savePushSubscription(testUserActive, {
        endpoint: endpointActive,
        keys: {
          p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
      });

      const deliveredPayloads: Array<{ endpoint: string; payload: { title: string; body: string } }> = [];
      // 2026-12-15T02:00:00.000Z === 09:00 Asia/Jakarta (WIB)
      const simulatedNow = new Date('2026-12-15T02:00:00.000Z');

      // First run for active user
      const run1 = await runBackgroundPushDispatch({
        now: simulatedNow,
        targetUserId: testUserActive,
        customPushSender: async (sub, rawPayload) => {
          deliveredPayloads.push({
            endpoint: sub.endpoint,
            payload: JSON.parse(rawPayload) as { title: string; body: string },
          });
          return { statusCode: 201 };
        },
      });

      assert.equal(run1.dispatchedTasksCount, 2, 'Exactly 2 eligible active tasks (+7m and 0m) must dispatch');
      assert.equal(run1.pushSentCount, 2, 'Both eligible tasks must push to registered device_tokens');
      assert.equal(deliveredPayloads.length, 2);

      const storedNotifs = getNotificationsFromLocalDb(testUserActive);
      assert.equal(storedNotifs.length, 2, 'Dispatched reminders must also be saved to notifications');
      assert.ok(storedNotifs.some((n) => n.title === 'Deep Architecture Review'));
      assert.ok(storedNotifs.some((n) => n.title === 'Sprint Alignment Sync'));

      // Second run 2 minutes later (still within same windows: +5m upcoming_10m and -2m start_now) -> MUST BE IDEMPOTENT
      const run2 = await runBackgroundPushDispatch({
        now: new Date('2026-12-15T02:02:00.000Z'),
        targetUserId: testUserActive,
        customPushSender: async (sub, rawPayload) => {
          deliveredPayloads.push({
            endpoint: sub.endpoint,
            payload: JSON.parse(rawPayload) as { title: string; body: string },
          });
          return { statusCode: 201 };
        },
      });

      assert.equal(run2.dispatchedTasksCount, 0, 'Repeated run in same window must not re-dispatch');
      assert.equal(run2.pushSentCount, 0, 'Repeated run in same window must not send duplicate Web Push');
      assert.equal(run2.skippedDuplicateCount, 2, 'Both tasks must be counted as idempotent duplicates');
      assert.equal(getNotificationsFromLocalDb(testUserActive).length, 2);

      // Quiet Hours user run -> suppressed
      const quietRun = await runBackgroundPushDispatch({
        now: simulatedNow,
        targetUserId: testUserQuiet,
        customPushSender: async () => ({ statusCode: 201 }),
      });
      assert.equal(quietRun.dispatchedTasksCount, 0);
      assert.equal(quietRun.skippedQuietHoursCount, 1);

      // Disabled preferences user run -> suppressed
      const mutedRun = await runBackgroundPushDispatch({
        now: simulatedNow,
        targetUserId: testUserMuted,
        customPushSender: async () => ({ statusCode: 201 }),
      });
      assert.equal(mutedRun.dispatchedTasksCount, 0);
      assert.equal(mutedRun.skippedDisabledPrefsCount, 1);
    } finally {
      await removePushSubscription(endpointActive, testUserActive);
      writeLocalDb(initialDbSnapshot);
      if (prevDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });

  it('4. /api/notifications/dispatch supports GET (Vercel Cron) and POST (internal trigger) with CRON_SECRET enforcement', async () => {
    const prevSecret = process.env.CRON_SECRET;
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.CRON_SECRET = 'test_cron_secret_focient_2026';
    process.env.DATABASE_URL = '';

    try {
      // 1. Unauthenticated GET without valid CRON_SECRET must return 401
      const unauthGet = await dispatchGetHandler(
        new Request('http://localhost:3000/api/notifications/dispatch', {
          method: 'GET',
        })
      );
      assert.equal(unauthGet.status, 401);

      // 2. Vercel Cron GET with valid Authorization: Bearer <CRON_SECRET> succeeds (200)
      const cronGet = await dispatchGetHandler(
        new Request('http://localhost:3000/api/notifications/dispatch?dryRun=true', {
          method: 'GET',
          headers: {
            authorization: 'Bearer test_cron_secret_focient_2026',
          },
        })
      );
      assert.equal(cronGet.status, 200);
      const cronJson = (await cronGet.json()) as { success?: boolean; trigger?: string };
      assert.equal(cronJson.success, true);
      assert.equal(cronJson.trigger, 'cron');

      // 3. Authenticated internal POST scoped to user session succeeds (200)
      const initialDb = readLocalDb();
      const tempUserId = `user_internal_post_${Date.now()}`;
      try {
        const db = readLocalDb();
        db.users.push({
          id: tempUserId,
          email: `${tempUserId}@focient.test`,
          name: 'Internal Trigger User',
          username: 'internaluser',
          passwordHash: '',
          roleArchetype: 'General',
          occupancy: 'General',
          workingRhythm: 'Steady Pacer',
          schedulingStyle: 'Structured',
          workHourStart: '09:00',
          workHourEnd: '17:00',
          startWorkTime: '09:00',
          endWorkTime: '17:00',
          dailyCapacityMinutes: 480,
          restTimePerTask: 10,
          isOnboardingCompleted: true,
          createdAt: new Date().toISOString(),
        });
        writeLocalDb(db);

        const { token: sessionToken } = await createSession(tempUserId);
        const userPost = await dispatchPostHandler(
          new Request('http://localhost:3000/api/notifications/dispatch', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: 'http://localhost:3000',
              authorization: `Bearer ${sessionToken}`,
            },
            body: JSON.stringify({ dryRun: true }),
          })
        );
        assert.equal(userPost.status, 200);
        const postJson = (await userPost.json()) as { success?: boolean; trigger?: string };
        assert.equal(postJson.success, true);
        assert.equal(postJson.trigger, 'user');
      } finally {
        writeLocalDb(initialDb);
      }
    } finally {
      if (prevSecret === undefined) {
        delete process.env.CRON_SECRET;
      } else {
        process.env.CRON_SECRET = prevSecret;
      }
      if (prevDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });

  it('5. Settings Notifications tab exposes "Kirim Notifikasi Uji Coba" and live PWA/permission/VAPID diagnostics', async () => {
    const settingsSrc = fs.readFileSync(
      new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url),
      'utf8'
    );
    const notifSectionSrc = fs.readFileSync(
      new URL('../src/screens/settings/sections/NotificationsSection.tsx', import.meta.url),
      'utf8'
    );

    // UI button & diagnostic status assertions
    assert.ok(
      settingsSrc.includes('Kirim Notifikasi Uji Coba') &&
        notifSectionSrc.includes('Kirim Notifikasi Uji Coba'),
      'Settings Notifications tab must include secondary button "Kirim Notifikasi Uji Coba"'
    );
    assert.ok(
      notifSectionSrc.includes('Perangkat PWA Terdaftar') &&
        notifSectionSrc.includes('Status Izin Browser') &&
        notifSectionSrc.includes('Kunci VAPID Server') &&
        notifSectionSrc.includes('tabular-nums'),
      'NotificationsSection must display registered PWA device count, browser permission, and VAPID status with tabular-nums'
    );
    assert.equal(
      notifSectionSrc.includes('#E11D48'),
      false,
      'Notifications diagnostics must use calm Warm Amber (#D97706) for warnings and never Rose Red (#E11D48)'
    );

    // Runtime diagnostic verification on GET /api/notifications/subscribe & POST /api/notifications/push when VAPID_PRIVATE_KEY is unset
    const prevPrivateKey = process.env.VAPID_PRIVATE_KEY;
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.VAPID_PRIVATE_KEY = '';
    process.env.DATABASE_URL = '';

    const initialDb = readLocalDb();
    const diagUserId = `user_diag_${Date.now()}`;
    const diagEndpoint = `https://fcm.googleapis.com/fcm/send/diag-test-${Date.now()}`;

    try {
      const db = readLocalDb();
      db.users.push({
        id: diagUserId,
        email: `${diagUserId}@focient.test`,
        name: 'Diag User',
        username: 'diaguser',
        passwordHash: '',
        roleArchetype: 'General',
        occupancy: 'General',
        workingRhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        startWorkTime: '09:00',
        endWorkTime: '17:00',
        dailyCapacityMinutes: 480,
        restTimePerTask: 10,
        isOnboardingCompleted: true,
        createdAt: new Date().toISOString(),
      });
      writeLocalDb(db);

      await savePushSubscription(diagUserId, {
        endpoint: diagEndpoint,
        keys: {
          p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
      });

      const { token: sessionToken } = await createSession(diagUserId);

      const subRes = await subscribeGetHandler(
        new Request('http://localhost:3000/api/notifications/subscribe', {
          method: 'GET',
          headers: { authorization: `Bearer ${sessionToken}` },
        })
      );
      assert.equal(subRes.status, 200);
      const subJson = (await subRes.json()) as {
        registeredDeviceCount?: number;
        vapidConfigured?: boolean;
        vapidWarning?: string | null;
      };
      assert.equal(subJson.registeredDeviceCount, 1);
      assert.equal(subJson.vapidConfigured, false);
      assert.ok(subJson.vapidWarning && subJson.vapidWarning.includes('VAPID_PRIVATE_KEY'));

      const pushRes = await pushPostHandler(
        new Request('http://localhost:3000/api/notifications/push', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost:3000',
            authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            title: 'Uji Push FoCient',
            body: 'Pengujian diagnostik Web Push dari Settings.',
          }),
        })
      );
      assert.equal(pushRes.status, 200);
      const pushJson = (await pushRes.json()) as {
        registeredDeviceCount?: number;
        vapidConfigured?: boolean;
        vapidWarning?: string | null;
      };
      assert.equal(pushJson.registeredDeviceCount, 1);
      assert.equal(pushJson.vapidConfigured, false);
      assert.ok(pushJson.vapidWarning && pushJson.vapidWarning.includes('VAPID_PRIVATE_KEY'));
    } finally {
      await removePushSubscription(diagEndpoint, diagUserId);
      writeLocalDb(initialDb);
      if (prevPrivateKey === undefined) {
        delete process.env.VAPID_PRIVATE_KEY;
      } else {
        process.env.VAPID_PRIVATE_KEY = prevPrivateKey;
      }
      if (prevDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });
});
