// One connected authorized test device, synthetic Principal only. Never logs inputs or UI dumps.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {totp} from './lib/totp.mjs';
const adb='C:/Users/Prasanna/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const f=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
const folder='.local/device-cloud-fixed-'+Date.now();await mkdir(folder);
const call=(...args)=>execFileSync(adb,args,{maxBuffer:4*1024*1024});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const evidence={observed_at:new Date().toISOString(),package:'com.revenex.erp',physical_device:true,checks:[],private_evidence:folder};let stage='welcome';let serial=0;let lastXml='';
async function dumpOnce(){const remote='/sdcard/revenex_check_'+Date.now()+'.xml';call('shell','uiautomator','dump',remote);const file=folder+'/'+(++serial)+'.xml';call('pull',remote,file);lastXml=await readFile(file,'utf8');return lastXml;}
async function dump(){for(let attempt=0;attempt<3;attempt++){try{return await dumpOnce();}catch(error){if(attempt===2)throw error;await pause(1000);}}}
function nodes(xml){return xml.match(/<node[^>]+>/g)||[];}
function text(node){return node.match(/text="([^"]*)"/)?.[1]??'';}
function tap(node){assert(node,'Expected UI control missing');const initial=node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);const x=(initial[0]+initial[2])/2,y=(initial[1]+initial[3])/2;const clickable=nodes(lastXml).filter(n=>n.includes('clickable="true"')).map(n=>({n,b:n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number)})).filter(v=>v.b[0]<=x&&v.b[2]>=x&&v.b[1]<=y&&v.b[3]>=y).sort((a,b)=>(a.b[2]-a.b[0])*(a.b[3]-a.b[1])-(b.b[2]-b.b[0])*(b.b[3]-b.b[1]));if(clickable.length)node=clickable[0].n;const b=node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);call('shell','input','touchscreen','-d','0','tap',String(Math.floor((b[0]+b[2])/2)),String(Math.floor((b[1]+b[3])/2)));}
async function waitFor(test){for(let i=0;i<12;i++){const xml=await dump();if(test(xml))return xml;await pause(1000);}throw Error('UI condition timed out');}
function pass(){evidence.checks.push(stage);console.log('PASS '+stage);}
try{
call('shell','am','start','-n','com.revenex.erp/com.example.MainActivity');await pause(2000);let xml=await waitFor(x=>x.includes('Principal sign-in')||x.includes('Verify your authenticator')||x.includes('Choose how to continue.'));if(!xml.includes('Verify your authenticator')){if(!xml.includes('Principal sign-in')){tap(nodes(xml).find(n=>text(n)==='Principal'));await pause(1000);}xml=await waitFor(x=>x.includes('Principal sign-in'));const inputs=nodes(xml).filter(n=>n.includes('class="android.widget.EditText"'));assert.equal(inputs.length,2);
tap(inputs[0]);call('shell','input','-d','0','text',f.users.principal.email);call('shell','input','-d','0','keyevent','4');tap(inputs[1]);call('shell','input','-d','0','text',f.users.principal.password);call('shell','input','-d','0','keyevent','4');xml=await dump();tap(nodes(xml).find(n=>text(n)==='Sign in'));
}
stage='physical password sign-in reaches MFA gate';xml=await waitFor(x=>x.includes('Verify your authenticator'));pass();
const codeInput=nodes(xml).find(n=>n.includes('class="android.widget.EditText"'));tap(codeInput);call('shell','input','-d','0','text',totp(f.users.principal.totpSecret));call('shell','input','-d','0','keyevent','4');xml=await dump();tap(nodes(xml).find(n=>text(n)==='Verify and continue'));
stage='physical MFA opens cloud Principal dashboard';xml=await waitFor(x=>x.includes('Good ')&&x.includes('Synthetic'));pass();
stage='legacy teacher records load without decoder failure';await pause(4000);xml=await dump();assert(!xml.includes('Required value'));assert(!xml.includes('JsonDataException'));assert(!xml.includes('Failed to load'));pass();
await writeFile(folder+'/dashboard.png',call('exec-out','screencap','-p'));
stage='physical staff directory opens';tap(nodes(xml).find(n=>text(n)==='Staff'));xml=await waitFor(x=>x.includes('Synthetic')&&!x.includes('Good '));assert(!xml.includes('Required value'));pass();await writeFile(folder+'/staff.png',call('exec-out','screencap','-p'));evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error?.code??'UI_ASSERTION'};process.exitCode=1;}finally{const file='test-results/showcase-android-principal-'+Date.now()+'.json';await writeFile(file,JSON.stringify(evidence,null,2));console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
