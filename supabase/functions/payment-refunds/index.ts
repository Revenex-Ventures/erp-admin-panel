import { createRefundDependencies, handleRefundRequest } from './core.mjs';
import { handleCors } from '../_shared/cors.mjs';
Deno.serve((request: Request) => {
 const env = Deno.env.toObject();
 return handleCors(request, env.ADMIN_ALLOWED_ORIGINS ?? '', req => handleRefundRequest(req, createRefundDependencies(env)));
});
