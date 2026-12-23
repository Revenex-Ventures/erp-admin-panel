import { describe, it, expect } from 'vitest';
import { assertPublicBackendConfig } from './publicBackendConfig';
const jwt = (role: string) => `${btoa('{}')}.${btoa(JSON.stringify({ role }))}.synthetic-signature`;
describe('browser backend configuration boundary', () => {
  it('accepts HTTPS and public publishable keys', () => {
    expect(() => assertPublicBackendConfig('https://school.supabase.co', 'sb_publishable_synthetic_key_only')).not.toThrow();
  });
  it('rejects private credentials even for a local mock', () => {
    for (const url of ['https://school.supabase.co', 'http://localhost:9999']) {
      for (const key of ['sb_secret_synthetic_only', 'sk-synthetic-only', 're_synthetic_only', jwt('service_role'), 'sb_publishable_synthetic_with space']) {
        expect(() => assertPublicBackendConfig(url, key)).toThrow();
      }
    }
  });
  it('accepts the public legacy anon role and rejects other JWT roles', () => {
    expect(() => assertPublicBackendConfig('https://school.supabase.co', jwt('anon'))).not.toThrow();
    expect(() => assertPublicBackendConfig('https://school.supabase.co', jwt('authenticated'))).toThrow();
  });
  it('preserves loopback mock configuration', () => {
    for (const url of ['http://localhost:9999', 'http://127.0.0.1:9999', 'http://[::1]:9999']) {
      expect(() => assertPublicBackendConfig(url, 'synthetic-mock-key')).not.toThrow();
    }
  });
  it('rejects credential-bearing URLs and remote cleartext endpoints', () => {
    for (const url of ['https://user:password@school.supabase.co', 'https://school.supabase.co?token=synthetic', 'https://school.supabase.co#synthetic', 'http://school.example.test', 'http://localhost.example.test:9999']) {
      expect(() => assertPublicBackendConfig(url, 'sb_publishable_synthetic_key_only')).toThrow();
    }
  });
  it('preserves the missing-configuration build path', () => {
    expect(() => assertPublicBackendConfig()).not.toThrow();
  });
});
