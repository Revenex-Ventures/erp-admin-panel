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
await db.connect();await login('principal',true);await page.goto(base+'/transport');
stage='browser vehicle save and independent SQL read-back';await page.getByRole('button',{name:'Add vehicle',exact:true}).click();const number='UI-'+Date.now();await page.getByLabel('Vehicle number',{exact:true}).fill(number);await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('cell',{name:number}).waitFor();const row=(await db.query("select id,payload from public.transport_vehicles where school_id=$1 and payload->>'vehicleNumber'=$2",[fixture.school,number])).rows[0];assert(row);pass(stage);
stage='browser vehicle persists through refresh';await page.reload();await page.getByRole('cell',{name:number}).waitFor();pass(stage);
stage='browser crew assignment persists and refreshes route';const route=(await db.query('select route_id from public.transport_allocations where school_id=$1 and student_id=$2',[fixture.school,fixture.studentId])).rows[0];assert(route);await page.getByRole('button',{name:'Crew',exact:true}).first().click();await page.getByLabel('Vehicle',{exact:true}).selectOption(row.id);await page.getByLabel('Reason for the change (kept in the history)',{exact:true}).fill('Synthetic browser crew acceptance');await page.getByRole('button',{name:'Save crew',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});const crew=(await db.query('select vehicle_id from public.transport_route_crew where school_id=$1 and route_id=$2',[fixture.school,route.route_id])).rows[0];assert.equal(crew.vehicle_id,row.id);pass(stage);
stage='browser re-login retains fleet registry';await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Email',{exact:true}).waitFor();await login('principal',true);await page.goto(base+'/transport');await page.getByRole('cell',{name:number}).waitFor();pass(stage);
assert.equal(evidence.console_errors,0);evidence.success=true;
} catch(error){
  evidence.success=false;evidence.failure={stage,code:error.code??error.name??'FAILED',alerts:await page.locator('.error-box').allTextContents(),path:new URL(page.url()).pathname};
  console.error(JSON.stringify(evidence.failure));process.exitCode=1;
} finally {
  await db.end().catch(()=>{});await context.close();await browser.close();
  const file=`test-results/showcase-fleet-browser-${Date.now()}.json`;
  await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});
  console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));
}
