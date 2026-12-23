// Current local production build, actual hosted Auth/PostgREST, controlled synthetic users.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { totp } from './lib/totp.mjs';

process.loadEnvFile('.env.showcase.local');
const fixture=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const browser=await chromium.launch({headless:true});
const context=await browser.newContext();
const page=await context.newPage();page.setDefaultTimeout(25000);
const evidence={observed_at:new Date().toISOString(),ui:'Current local production build at 127.0.0.1:5183',backend:'Canonical hosted Supabase',checks:[]};
evidence.console_errors = 0;
page.on('console', message => { if (message.type() === 'error') evidence.console_errors++; });
let stage='connect';
const pass=name=>{evidence.checks.push(name);console.log(`PASS ${name}`);};
const base='http://127.0.0.1:5183';
async function login(name,mfa=false) {
  await page.goto(`${base}/login`);
  const user=fixture.users[name];
  await page.getByLabel('Email',{exact:true}).fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill(user.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  if(mfa){
    await page.getByLabel('Authenticator code').waitFor({timeout:20000});
    await page.getByLabel('Authenticator code').fill(totp(user.totpSecret));
    await page.getByRole('button',{name:'Verify and continue'}).click();
  }
  await page.waitForURL(url=>url.pathname!=='/login',{timeout:25000});
}
try {
await db.connect();const fee=(await db.query("select id,payload from public.fee_records where school_id=$1 and coalesce((payload->>'discountScholarship')::bigint,0)=0 and (payload->>'totalFee')::bigint-coalesce((payload->>'paidAmount')::bigint,0)>1000 limit 1",[fixture.school])).rows[0];assert(fee);
const name='Synthetic browser award '+Date.now();
stage='browser application creation and authoritative read-back';await login('principal',true);await page.goto(base+'/scholarship');await page.getByRole('heading',{name:'Scholarship applications',exact:true}).waitFor();await page.getByLabel('Scholarship action reason',{exact:true}).fill('Synthetic browser application');await page.getByLabel('Scholarship fee record',{exact:true}).selectOption(fee.id);await page.getByLabel('Application scholarship name',{exact:true}).fill(name);await page.getByLabel('Requested concession (INR)',{exact:true}).fill('10');await page.getByRole('button',{name:'Submit application',exact:true}).click();await page.getByRole('row').filter({hasText:name}).getByText('SUBMITTED',{exact:true}).waitFor();const application=(await db.query('select id,requested_by from public.scholarship_applications where school_id=$1 and name=$2',[fixture.school,name])).rows[0];assert(application);assert.equal(application.requested_by,fixture.users.principal.id);pass(stage);
stage='requesting Principal cannot approve own application';assert.equal(await page.getByRole('row').filter({hasText:name}).getByRole('button',{name:'Approve',exact:true}).count(),0);pass(stage);
await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Email',{exact:true}).waitFor();await login('admin',true);await page.goto(base+'/scholarship');
stage='independent browser approval and award affect authoritative billing';await page.getByLabel('Scholarship action reason',{exact:true}).fill('Synthetic independent review');let row=page.getByRole('row').filter({hasText:name});await row.getByRole('button',{name:'Approve',exact:true}).click();await row.getByText('APPROVED',{exact:true}).waitFor();await row.getByRole('button',{name:'Apply approved award',exact:true}).click();await row.getByText('AWARDED',{exact:true}).waitFor();const after=(await db.query('select payload from public.fee_records where id=$1',[fee.id])).rows[0].payload;assert.equal(after.totalFee,fee.payload.totalFee-1000);assert.equal(after.paidAmount,fee.payload.paidAmount);pass(stage);
stage='refresh retains awarded application';await page.reload();await page.getByRole('row').filter({hasText:name}).getByText('AWARDED',{exact:true}).waitFor();pass(stage);
assert.equal(evidence.console_errors,0);evidence.success=true;evidence.application_id=application.id;
} catch(error){
  evidence.success=false;evidence.failure={stage,code:error.code??error.name??'FAILED'};
  console.error(JSON.stringify(evidence.failure));process.exitCode=1;
} finally {
  await db.end().catch(()=>{});await context.close();await browser.close();
  const file=`test-results/showcase-scholarship-browser-${Date.now()}.json`;
  await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});
  console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));
}
