// Deno host for the portable admin-accounts handler. All logic lives in
// core.mjs so the exact request-handler path runs under `node --test` and in
// local live-stack verification. Secrets come from the function environment.
import { createAdminDependencies, handleAdminRequest } from './core.mjs';

Deno.serve((req) => handleAdminRequest(req, createAdminDependencies(Deno.env.toObject())));
