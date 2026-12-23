// JWT verification is disabled only for this signed Supabase Auth hook.
import { createEmailDependencies, handleEmailRequest } from './core.mjs';
Deno.serve((request: Request) => handleEmailRequest(request, createEmailDependencies(Deno.env.toObject())));
