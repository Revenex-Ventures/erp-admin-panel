import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const workerSource = readFileSync('public/firebase-messaging-sw.js', 'utf8');
const origin = 'https://admin.example.test';

function openNotification(windows) {
  const handlers = new Map();
  const openWindow = mock.fn(async () => undefined);
  runInNewContext(workerSource, {
    URL, URLSearchParams, importScripts() {},
    self: {
      location: new URL('/firebase-messaging-sw.js', origin),
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    clients: { matchAll: async () => windows, openWindow },
  });
  let done;
  handlers.get('notificationclick')?.({
    notification: { data: { url: '//outside.example.test' }, close() {} },
    waitUntil(promise) { done = promise; },
  });
  return { done, openWindow };
}

test('notification clicks ignore payload addresses and open the session-scoped inbox', async () => {
  const { done, openWindow } = openNotification([]);
  await done;
  assert.equal(openWindow.mock.callCount(), 1);
  assert.equal(openWindow.mock.calls[0].arguments[0], `${origin}/notifications`);
});

test('an existing same-origin window navigates to the inbox before it receives focus', async () => {
  const focused = mock.fn();
  const navigate = mock.fn(async () => ({ focus: focused }));
  const foreign = mock.fn();
  const { done, openWindow } = openNotification([
    { url: 'https://outside.example.test', focus: foreign },
    { url: `${origin}/receipts`, focus: mock.fn(), navigate },
  ]);
  await done;
  assert.equal(foreign.mock.callCount(), 0);
  assert.equal(navigate.mock.callCount(), 1);
  assert.equal(navigate.mock.calls[0].arguments[0], `${origin}/notifications`);
  assert.equal(focused.mock.callCount(), 1);
  assert.equal(openWindow.mock.callCount(), 0);
});
