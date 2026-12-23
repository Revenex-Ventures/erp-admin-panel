// Compare source bodies while ignoring only line endings and outer whitespace.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { statements, commandText } from './lib/sql-statements.mjs';
const source = new Map();
for (const root of ['D:/VS Code/Revenex Android', '.']) {
  const folder = `${root}/supabase/migrations`;
  for (const f of (await readdir(folder)).filter(f=>f.endsWith('.sql')).sort()) {
    for (const sql of statements(await readFile(`${folder}/${f}`,'utf8'))) {
      const s=commandText(sql);
      const rename=s.match(/^alter function\s+(\w+)\.(\w+)\(([\s\S]*?)\)\s+rename to\s+(\w+)/i);
      if(rename){
        const arity=rename[3].trim()?rename[3].split(',').length:0;
        const old=`${rename[1]}.${rename[2]}/${arity}`;
        if(source.has(old)) source.set(`${rename[1]}.${rename[4]}/${arity}`,source.get(old));
      }
      const signature=s.match(/^create (?:or replace )?function\s+(\w+\.\w+)\(([\s\S]*?)\)\s+returns/i);
      const body=s.match(/\bas\s+(\$(?:\w+)?\$)([\s\S]*?)\1\s*;/i);
      if (!signature || !body) continue;
      const arity=signature[2].trim() ? signature[2].split(',').length : 0;
      source.set(`${signature[1]}/${arity}`,{file:f,body:body[2].replace(/\r/g,'').trim()});
    }
  }
}
const result={observed_at:new Date().toISOString(), matched:[],changed:[],hosted_only:[]};
let c;
try {
  const u=new URL(process.env.SHOWCASE_DB_URL);
  if (!(u.hostname==='db.nhaxnuaxyqkgnlkwpqkw.supabase.co' || (u.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(u.username)==='postgres.nhaxnuaxyqkgnlkwpqkw'))) throw new Error();
  c=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});await c.connect();
  await c.query('begin read only');
  const {rows}=await c.query("select n.nspname||'.'||p.proname as name,p.pronargs as arity,p.prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','erp_private') and p.prokind='f' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')");
  for(const row of rows){
    const key=`${row.name}/${row.arity}`,expected=source.get(key);
    if(!expected){result.hosted_only.push(key);continue;}
    (expected.body===row.prosrc.replace(/\r/g,'').trim()?result.matched:result.changed).push({name:key,source:expected.file});
  }
  await c.query('rollback');
  const path=`test-results/showcase-source-comparison-${Date.now()}.json`;
  await writeFile(path,JSON.stringify(result,null,2),{flag:'wx'});
  console.log(JSON.stringify({matched:result.matched.length,changed:result.changed,hosted_only:result.hosted_only,evidence:path},null,2));
}catch(error){console.error(JSON.stringify({code:error.code??'COMPARE_FAILED'}));process.exitCode=1;}
finally{await c?.end().catch(()=>{});}
