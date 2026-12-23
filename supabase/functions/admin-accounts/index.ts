// Deno host for the portable admin-accounts handler. All logic lives in
// core.mjs so the exact request-handler path runs under `node --test` and in
// local live-stack verification. Secrets come from the function environment.
import { createAdminDependencies, handleAdminRequest } from './core.mjs';
import { handleCors } from '../_shared/cors.mjs';

Deno.serve((req) => {
 const env = Deno.env.toObject();
 return handleCors(req, env.ADMIN_ALLOWED_ORIGINS ?? '', request => handleAdminRequest(request, createAdminDependencies(env)));
});
