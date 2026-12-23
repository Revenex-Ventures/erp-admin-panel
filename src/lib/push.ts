// Browser push for the Admin panel. FCM issues a web token and the database keeps it in
// push_devices; the in-app inbox stays the source of truth. Everything is lazy: the
// Firebase SDK is only imported after the admin turns notifications on, and a build
// without Firebase config simply reports push as unsupported.
import { supabase } from '../supabase';

const APP = 'admin-web';
const DEVICE_KEY = 'revenex.push.device';
const SW_PATH = '/firebase-messaging-sw.js';

export interface PushConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

export function readPushConfig(env: Record<string, string | undefined>): PushConfig | null {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: env.VITE_FIREBASE_APP_ID ?? '',
    vapidKey: env.VITE_FIREBASE_VAPID_KEY ?? '',
  };
  return Object.values(config).every(Boolean) ? config : null;
}

export function pushConfig(): PushConfig | null {
  return readPushConfig(import.meta.env as unknown as Record<string, string | undefined>);
}

export function swRegistrationPath(config: PushConfig): string {
  const query = new URLSearchParams({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });
  return `${SW_PATH}?${query.toString()}`;
}

export function pushSupported(): boolean {
  return Boolean(pushConfig())
    && typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

export function pushPermission(): NotificationPermission {
  return typeof Notification === 'undefined' ? 'denied' : Notification.permission;
}

export function pushDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

let listening = false;

export async function enablePush(): Promise<'granted' | 'denied' | 'unsupported'> {
  const config = pushConfig();
  if (!config || !pushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const { getApps, initializeApp } = await import('firebase/app');
  const { getMessaging, getToken, onMessage } = await import('firebase/messaging');
  const app = getApps()[0] ?? initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });
  const registration = await navigator.serviceWorker.register(swRegistrationPath(config), { scope: '/' });
  await navigator.serviceWorker.ready;
  const messaging = getMessaging(app);
  const token = await getToken(messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error('Push registration was not issued a token.');

  const { error } = await supabase.rpc('register_push_device', {
    p_device_id: pushDeviceId(),
    p_platform: 'WEB',
    p_app: APP,
    p_token: token,
    p_label: navigator.platform.slice(0, 120),
  });
  if (error) throw error;

  if (!listening) {
    listening = true;
    onMessage(messaging, (payload) => {
      window.dispatchEvent(new CustomEvent('revenex:push', { detail: payload }));
    });
  }
  return 'granted';
}

export async function disablePush(): Promise<void> {
  const { error } = await supabase.rpc('unregister_push_device', { p_device_id: pushDeviceId() });
  if (error) throw error;
}
