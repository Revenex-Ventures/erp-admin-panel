// Server-only configuration compatibility. Never return these values to clients or logs.
export function readFcmAccount(env) {
 let account;
 if (env.FCM_SERVICE_ACCOUNT) {
  try { account = JSON.parse(env.FCM_SERVICE_ACCOUNT); } catch { return null; }
 } else {
  account = { client_email: env.FCM_CLIENT_EMAIL, private_key: env.FCM_PRIVATE_KEY, project_id: env.FCM_PROJECT_ID };
 }
 if (typeof account?.client_email !== 'string' || !account.client_email.trim() ||
   typeof account.private_key !== 'string' || !account.private_key.trim() ||
   typeof account.project_id !== 'string' || !account.project_id.trim()) return null;
 return { client_email: account.client_email.trim(), private_key: account.private_key.replace(/\\n/g, '\n'), project_id: account.project_id.trim() };
}
