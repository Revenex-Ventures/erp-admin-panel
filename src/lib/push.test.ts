import { describe, expect, it } from 'vitest';
import { readPushConfig, swRegistrationPath } from './push';

const env = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'school',
  VITE_FIREBASE_STORAGE_BUCKET: 'school.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_VAPID_KEY: 'vapid-public',
};

describe('push configuration', () => {
  it('requires every public value so a half-configured build stays off', () => {
    expect(readPushConfig({})).toBeNull();
    expect(readPushConfig({ ...env, VITE_FIREBASE_VAPID_KEY: '' })).toBeNull();
    expect(readPushConfig(env)?.projectId).toBe('school');
  });

  it('puts only public identifiers in the service worker query, never the VAPID key', () => {
    const config = readPushConfig(env)!;
    const path = swRegistrationPath(config);
    const query = new URL(path, 'https://panel.test').searchParams;
    expect(query.get('projectId')).toBe('school');
    expect(query.get('appId')).toBe('1:123:web:abc');
    expect(query.has('vapidKey')).toBe(false);
    expect(path.startsWith('/firebase-messaging-sw.js?')).toBe(true);
  });
});
