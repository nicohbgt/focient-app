import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateOriginForMutation } from '../src/lib/security.js';
import { GET as getTasks, POST as postTask } from '../src/app/api/tasks/route.js';
import { GET as getTaskById, PUT as putTaskById, DELETE as deleteTaskById } from '../src/app/api/tasks/[id]/route.js';
import { GET as getCategories, POST as postCategory, DELETE as deleteCategory } from '../src/app/api/categories/route.js';
import { GET as getSettings, PUT as putSettings } from '../src/app/api/settings/route.js';
import { GET as getNotifications, POST as postNotification, PUT as putNotification, DELETE as deleteNotification } from '../src/app/api/notifications/route.js';
import { POST as postGoogleAuth } from '../src/app/api/auth/google/route.js';

describe('Web Next.js API Route Handlers — Real Runtime HTTP Tests', () => {
  it('validateOriginForMutation allows same-origin and server-to-server requests, blocks cross-origin', () => {
    const sameOriginReq = new Request('https://focient.app/api/tasks', {
      method: 'POST',
      headers: {
        host: 'focient.app',
        origin: 'https://focient.app',
      },
    });
    assert.equal(validateOriginForMutation(sameOriginReq).valid, true);

    const noOriginReq = new Request('https://focient.app/api/tasks', {
      method: 'POST',
      headers: { host: 'focient.app' },
    });
    assert.equal(validateOriginForMutation(noOriginReq).valid, true);

    const crossOriginReq = new Request('https://focient.app/api/tasks', {
      method: 'POST',
      headers: {
        host: 'focient.app',
        origin: 'https://evil-attacker.example',
      },
    });
    assert.equal(validateOriginForMutation(crossOriginReq).valid, false);
  });

  it('rejects unauthenticated requests with HTTP 401 across protected API endpoints', async () => {
    const routes: Array<[string, () => Promise<Response>]> = [
      ['GET /api/tasks', () => getTasks(new Request('http://localhost:3000/api/tasks'))],
      ['POST /api/tasks', () => postTask(new Request('http://localhost:3000/api/tasks', { method: 'POST', body: '{}' }))],
      ['GET /api/tasks/[id]', () => getTaskById(new Request('http://localhost:3000/api/tasks/t1'), { params: Promise.resolve({ id: 't1' }) })],
      ['PUT /api/tasks/[id]', () => putTaskById(new Request('http://localhost:3000/api/tasks/t1', { method: 'PUT', body: '{}' }), { params: Promise.resolve({ id: 't1' }) })],
      ['DELETE /api/tasks/[id]', () => deleteTaskById(new Request('http://localhost:3000/api/tasks/t1', { method: 'DELETE' }), { params: Promise.resolve({ id: 't1' }) })],
      ['GET /api/categories', () => getCategories(new Request('http://localhost:3000/api/categories'))],
      ['POST /api/categories', () => postCategory(new Request('http://localhost:3000/api/categories', { method: 'POST', body: '{}' }))],
      ['DELETE /api/categories', () => deleteCategory(new Request('http://localhost:3000/api/categories?id=c1', { method: 'DELETE' }))],
      ['GET /api/settings', () => getSettings(new Request('http://localhost:3000/api/settings'))],
      ['PUT /api/settings', () => putSettings(new Request('http://localhost:3000/api/settings', { method: 'PUT', body: '{}' }))],
      ['GET /api/notifications', () => getNotifications(new Request('http://localhost:3000/api/notifications'))],
      ['POST /api/notifications', () => postNotification(new Request('http://localhost:3000/api/notifications', { method: 'POST', body: '{}' }))],
    ];

    for (const [label, invoke] of routes) {
      const res = await invoke();
      assert.equal(res.status, 401, `${label} must return 401 when unauthenticated (got ${res.status})`);
    }
  });

  it('blocks cross-origin state-changing mutations with HTTP 403 (CSRF defense-in-depth)', async () => {
    const evilHeaders = {
      host: 'focient.app',
      origin: 'https://malicious.example',
      'content-type': 'application/json',
    };

    const mutations: Array<[string, () => Promise<Response>]> = [
      ['POST /api/tasks', () => postTask(new Request('https://focient.app/api/tasks', { method: 'POST', headers: evilHeaders, body: '{}' }))],
      ['PUT /api/tasks/[id]', () => putTaskById(new Request('https://focient.app/api/tasks/t1', { method: 'PUT', headers: evilHeaders, body: '{}' }), { params: Promise.resolve({ id: 't1' }) })],
      ['DELETE /api/tasks/[id]', () => deleteTaskById(new Request('https://focient.app/api/tasks/t1', { method: 'DELETE', headers: evilHeaders }), { params: Promise.resolve({ id: 't1' }) })],
      ['POST /api/categories', () => postCategory(new Request('https://focient.app/api/categories', { method: 'POST', headers: evilHeaders, body: '{}' }))],
      ['DELETE /api/categories', () => deleteCategory(new Request('https://focient.app/api/categories?id=c1', { method: 'DELETE', headers: evilHeaders }))],
      ['PUT /api/settings', () => putSettings(new Request('https://focient.app/api/settings', { method: 'PUT', headers: evilHeaders, body: '{}' }))],
      ['POST /api/notifications', () => postNotification(new Request('https://focient.app/api/notifications', { method: 'POST', headers: evilHeaders, body: '{}' }))],
      ['PUT /api/notifications', () => putNotification(new Request('https://focient.app/api/notifications', { method: 'PUT', headers: evilHeaders, body: '{}' }))],
      ['DELETE /api/notifications', () => deleteNotification(new Request('https://focient.app/api/notifications?id=n1', { method: 'DELETE', headers: evilHeaders }))],
    ];

    for (const [label, invoke] of mutations) {
      const res = await invoke();
      assert.equal(res.status, 403, `${label} must return 403 on cross-origin mutation (got ${res.status})`);
    }
  });

  it('rejects forged client-supplied googleUser payload on POST /api/auth/google', async () => {
    const forgedReq = new Request('http://localhost:3000/api/auth/google', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        googleUser: {
          email: 'victim@focient.app',
          name: 'Forged Admin',
        },
      }),
    });

    const res = await postGoogleAuth(forgedReq);
    assert.ok(
      res.status === 400 || res.status === 401,
      `Forged googleUser payload must be rejected with 400 or 401 (got ${res.status})`
    );
    const json = (await res.json()) as { success?: boolean };
    assert.notEqual(json.success, true, 'Forged googleUser must never succeed');
  });
});
