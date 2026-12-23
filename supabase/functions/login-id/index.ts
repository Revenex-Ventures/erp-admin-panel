// Deno host for the portable School Code + Login ID sign-in handler (core.mjs).
// Deploy with JWT verification off: callers are not signed in yet.
//   supabase functions deploy login-id --no-verify-jwt
// Secrets (Supabase Function Secrets): SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY are
// injected by Supabase; set LOGIN_ID_ENABLED=true and LOGIN_ID_ALLOWED_ORIGINS.
import { createLoginDependencies, handleLoginRequest } from './core.mjs';

Deno.serve((req) => handleLoginRequest(req, createLoginDependencies(Deno.env.toObject())));
