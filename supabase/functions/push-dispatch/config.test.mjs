import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFcmAccount } from './config.mjs';
const account = { client_email: 'synthetic@synthetic-project.iam.gserviceaccount.com', private_key: 'synthetic-key\nonly', project_id: 'synthetic-project' };
test('JSON service account remains the preferred explicit configuration', () => {
 assert.deepEqual(readFcmAccount({ FCM_SERVICE_ACCOUNT: JSON.stringify(account), FCM_CLIENT_EMAIL: 'ignored' }), account);
});
test('existing split secret names configure the same server account', () => {
 assert.deepEqual(readFcmAccount({ FCM_CLIENT_EMAIL: account.client_email, FCM_PRIVATE_KEY: 'synthetic-key\\nonly', FCM_PROJECT_ID: account.project_id }), account);
});
test('partial and empty account configuration fails closed', () => {
 for (const env of [{}, { FCM_CLIENT_EMAIL: account.client_email }, { FCM_SERVICE_ACCOUNT: '{}' }, { FCM_SERVICE_ACCOUNT: JSON.stringify({ ...account, private_key: '' }) }]) assert.equal(readFcmAccount(env), null);
});
test('malformed explicit JSON never silently falls back to another identity', () => {
 assert.equal(readFcmAccount({ FCM_SERVICE_ACCOUNT: '{invalid', FCM_CLIENT_EMAIL: account.client_email, FCM_PRIVATE_KEY: account.private_key, FCM_PROJECT_ID: account.project_id }), null);
});
