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
await db.connect();await db.query('begin read only');
stage='actual report login and complete dataset requests';await login('principal',true);
await page.goto(base+'/reports');await page.getByRole('heading',{name:'Attendance by section'}).waitFor({timeout:25000});pass(stage);
stage='attendance CSV matches independent database count';
let download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();let file=await download;let csv=await readFile(await file.path(),'utf8');
assert(csv.includes('Present or late'));const rows=csv.replace(/^\uFEFF/,'').trim().split('\r\n').slice(1);const expected=Number((await db.query('select count(*) as n from public.attendance where school_id=$1 and session_id=$2',[fixture.school,fixture.session])).rows[0].n);assert.equal(rows.reduce((n,r)=>n+Number(r.split(',')[1]),0),expected);pass(stage);
stage='fee CSV matches independent authoritative billed and paid totals';await page.getByRole('button',{name:'Fee collection',exact:true}).click();download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();file=await download;csv=await readFile(await file.path(),'utf8');const fees=(await db.query('select payload from public.fee_records where school_id=$1 and session_id=$2',[fixture.school,fixture.session])).rows;const parsed=csv.replace(/^\uFEFF/,'').trim().split('\r\n').slice(1).map(r=>r.split(','));assert.equal(Math.round(parsed.reduce((n,r)=>n+Number(r[1]),0)*100),fees.reduce((n,r)=>n+Number(r.payload.totalFee),0));assert.equal(Math.round(parsed.reduce((n,r)=>n+Number(r[2]),0)*100),fees.reduce((n,r)=>n+Number(r.payload.paidAmount),0));pass(stage);
stage='refresh and re-login retain report data';await page.reload();await page.getByRole('heading',{name:'Attendance by section'}).waitFor();await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Email',{exact:true}).waitFor();stage='report re-login';await login('principal',true);await page.goto(base+'/reports');await page.getByRole('heading',{name:'Attendance by section'}).waitFor();pass(stage);
stage='foreign school report has no original-school fee rows';await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Email',{exact:true}).waitFor();stage='report re-login';await login('otherPrincipal',true);await page.goto(base+'/reports');await page.getByRole('heading',{name:'Attendance by section'}).waitFor();await page.getByRole('button',{name:'Fee collection',exact:true}).click();await page.getByText('No fee records yet.',{exact:true}).waitFor();pass(stage);
assert.equal(evidence.console_errors,0);await db.query('rollback');evidence.application_data_writes=false;evidence.success=true;
} catch(error){
  evidence.success=false;evidence.failure={stage,pathname:new URL(page.url()).pathname,code:error.code??error.name??'FAILED'};
  console.error(JSON.stringify(evidence.failure));process.exitCode=1;
} finally {
  await db.end().catch(()=>{});await context.close();await browser.close();
  const file=`test-results/showcase-reports-browser-${Date.now()}.json`;
  await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});
  console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));
}
