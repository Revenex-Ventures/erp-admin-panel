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
const page=await context.newPage();
const evidence={observed_at:new Date().toISOString(),ui:'Current local production build at 127.0.0.1:5182',backend:'Canonical hosted Supabase',checks:[]};
evidence.console_errors = 0;
page.on('console', message => { if (message.type() === 'error') evidence.console_errors++; });
let stage='connect';
const pass=name=>{evidence.checks.push(name);console.log(`PASS ${name}`);};
const base='http://127.0.0.1:5182';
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
  await db.connect();
  stage='browser real login and TOTP';
  await login('principal',true);pass(stage);
  stage='browser library save';
  await page.goto(`${base}/library`);
  await page.getByRole('button',{name:'Add book',exact:true}).click();
  const title=`[SYNTHETIC SHOWCASE UI] Read-back ${Date.now()}`;
  await page.getByLabel('Title',{exact:true}).fill(title);
  await page.getByLabel('Author',{exact:true}).fill('Synthetic Author');
  await page.getByLabel('Shelf location').fill('UI-VERIFIED');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByText('Book added.',{exact:true}).waitFor({timeout:20000});
  const row=(await db.query("select id,payload from public.library_books where school_id=$1 and payload->>'title'=$2",[fixture.school,title])).rows[0];
  assert(row);assert.equal(row.payload.shelfLocation,'UI-VERIFIED');
  evidence.synthetic_book_id=row.id;pass(stage);
  stage='browser refresh retains real saved record';
  await page.reload();
  await page.getByText(title,{exact:true}).waitFor({timeout:15000});pass(stage);
  stage='browser Accounts reads actual deployed account service';
  await page.goto(`${base}/accounts`);
  await page.getByRole('cell',{name:'Synthetic Edge Teacher',exact:true}).waitFor({timeout:20000});pass(stage);
  stage='browser private document upload and trusted inspection read-back';
  await page.goto(`${base}/documents`);
  const documentName=`synthetic-browser-${Date.now()}.pdf`;
  const bytes=Buffer.from('%PDF-1.7\nSynthetic browser acceptance only\n%%EOF');
  await page.locator('input[type=file]').setInputFiles({name:documentName,mimeType:'application/pdf',buffer:bytes});
  await page.getByRole('status').filter({hasText:`${documentName} uploaded.`}).waitFor({timeout:30000});
  const document=(await db.query('select id,inspected_at,content_sha256,object_path from public.file_metadata where school_id=$1 and name=$2',[fixture.school,documentName])).rows[0];
  assert(document?.inspected_at);assert(document.content_sha256);evidence.synthetic_document_id=document.id;
  assert.equal((await db.query("select count(*)::int n from storage.objects where bucket_id='erp-documents' and name=$1",[document.object_path])).rows[0].n,1);pass(stage);
  stage='browser refresh and private signed download';
  await page.reload();
  const documentRow=page.getByRole('row').filter({hasText:documentName});
  await documentRow.waitFor({timeout:15000});
  const signing=page.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/storage/v1/object/sign/erp-documents/'));
  await documentRow.getByRole('button',{name:'Open',exact:true}).click();
  const signedResponse=await signing;assert.equal(signedResponse.status(),200);
  const signed=await signedResponse.json();assert.equal(typeof signed.signedURL,'string');
  // Headless PDF viewers do not consistently emit DOMContentLoaded. Verify the
  // actual browser-generated signed link and its private bytes independently.
  const signedPath=signed.signedURL.startsWith('/storage/')?signed.signedURL:`/storage/v1${signed.signedURL}`;
  const downloaded=await context.request.get(new URL(signedPath,signedResponse.url()).href);assert.equal(downloaded.status(),200);
  assert.equal((await downloaded.body()).length,bytes.length);pass(stage);
  await page.goto(`${base}/library`);
  stage='browser logout, re-login and persistence';
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).waitFor();
  await login('principal',true);
  await page.goto(`${base}/library`);
  await page.getByText(title,{exact:true}).waitFor({timeout:15000});pass(stage);
  stage='browser cross-school isolation';
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).waitFor();
  await login('otherPrincipal',true);
  await page.goto(`${base}/library`);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.getByText(title,{exact:true}).count(),0);pass(stage);
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).waitFor();
  stage='browser parent linked-child portal';
  await login('parent',true);
  assert(new URL(page.url()).pathname.startsWith('/parent'));
  await page.getByLabel('Child',{exact:true}).waitFor({timeout:15000});
  assert.equal(await page.getByLabel('Child',{exact:true}).inputValue(),fixture.studentId);pass(stage);
  evidence.success=true;
} catch(error){
  evidence.success=false;evidence.failure={stage,code:error.code??error.name??'FAILED'};
  console.error(JSON.stringify(evidence.failure));process.exitCode=1;
} finally {
  await db.end().catch(()=>{});await context.close();await browser.close();
  const file=`test-results/showcase-browser-acceptance-${Date.now()}.json`;
  await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});
  console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));
}
