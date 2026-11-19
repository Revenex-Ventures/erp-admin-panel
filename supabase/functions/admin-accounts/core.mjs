// Portable Web API handler for school account administration, exercised by
// Node tests and hosted by Deno. Only this server ever holds the service key.
class AdminError extends Error {
 constructor(status,message){super(message);this.status=status;}
}
const fail=(status,message)=>{throw new AdminError(status,message);};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const CREATABLE_ROLES=['ADMIN','ACCOUNTANT','TEACHER','CLASS_TEACHER','PARENT','STUDENT','TRANSPORT_MANAGER','LIBRARIAN'];
const HOURLY_LIMIT=100;

function tempPassword(){
 const bytes=crypto.getRandomValues(new Uint8Array(12));
 return Array.from(bytes,b=>((b%36)).toString(36)).join('')+'!R1';
}

export function createAdminDependencies(env){
 return {
  enabled:env.ADMIN_ACCOUNTS_ENABLED==='true',
  async authUser(bearer){
   const res=await fetch(`${env.SUPABASE_URL}/auth/v1/user`,{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:bearer}});
   if(!res.ok)return null;
   return res.json();
  },
  async admin(path,method='GET',body){
   const res=await fetch(`${env.SUPABASE_URL}/auth/v1/admin${path}`,{method,
    headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined});
   const text=await res.text();
   let parsed=null;try{parsed=text?JSON.parse(text):null;}catch{parsed=null;}
   if(!res.ok)fail(502,`Account store rejected the request (${res.status}).`);
   return parsed;
  },
  async db(path,method='GET',body,prefer){
   const res=await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`,{method,
    headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},
    body:body?JSON.stringify(body):undefined});
   const text=await res.text();
   let parsed=null;try{parsed=text?JSON.parse(text):null;}catch{parsed=null;}
   if(!res.ok)fail(502,`School database rejected the request (${res.status}).`);
   return parsed;
  }
 };
}

async function callerProfile(deps,uid){
 const rows=await deps.db(`profiles?id=eq.${uid}&select=id,school_id,session_id,role,name,email`);
 const me=Array.isArray(rows)?rows[0]:null;
 if(!me||!['PRINCIPAL','ADMIN'].includes(me.role))fail(403,'Only the principal or school administrator can manage accounts.');
 return me;
}

async function rateLimit(deps,me){
 const since=new Date(Date.now()-3600000).toISOString();
 const rows=await deps.db(`audit_logs?actor_id=eq.${me.id}&table_name=eq.accounts&created_at=gte.${since}&select=id`);
 if(Array.isArray(rows)&&rows.length>=HOURLY_LIMIT)fail(429,'Too many account changes this hour. Try again later.');
}

async function audit(deps,me,action,recordId){
 await deps.db('audit_logs','POST',{school_id:me.school_id,session_id:me.session_id,actor_id:me.id,action,table_name:'accounts',record_id:recordId});
}

async function targetProfile(deps,me,userId){
 if(!uuid(userId))fail(400,'Invalid account id.');
 const rows=await deps.db(`profiles?id=eq.${userId}&school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&select=id,role,name,email`);
 const target=Array.isArray(rows)?rows[0]:null;
 if(!target)fail(404,'No such account in this school.');
 if(target.id===me.id)fail(409,'Use your own profile settings for your own account.');
 return target;
}

async function listAccounts(deps,me){
 const profiles=await deps.db(`profiles?school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&select=id,role,name,email&order=name`);
 const users=await deps.admin('/users?per_page=1000');
 const byId=new Map((users?.users??[]).map(u=>[u.id,u]));
 return json({accounts:(profiles??[]).map(p=>{
  const u=byId.get(p.id);
  const bannedUntil=u?.banned_until?Date.parse(u.banned_until):0;
  return {id:p.id,role:p.role,name:p.name,email:p.email,active:!(bannedUntil&&bannedUntil>Date.now())};
 })});
}

async function createAccount(deps,me,body){
 const role=body.role;
 if(!CREATABLE_ROLES.includes(role))fail(400,'Role cannot be provisioned here. Principals are created by the operator.');
 const name=String(body.name??'').trim();
 if(name.length<3||name.length>120)fail(400,'Name must be 3-120 characters.');
 const email=String(body.email??'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>160)fail(400,'Invalid email address.');
 let password=body.password,generated=false;
 if(password==null||password===''){password=tempPassword();generated=true;}
 if(typeof password!=='string'||password.length<8||password.length>72)fail(400,'Password must be 8-72 characters.');
 if(['STUDENT','PARENT'].includes(role)!==true&&body.student_id)fail(400,'Student links apply to student and parent accounts only.');
 const user=await deps.admin('/users','POST',{email,password,email_confirm:true});
 if(!uuid(user?.id))fail(502,'Account store did not return the new account.');
 const uid=user.id;
 try{
  await deps.db('profiles','POST',{id:uid,school_id:me.school_id,session_id:me.session_id,role,name,email});
 }catch(e){
  await deps.admin(`/users/${uid}`,'DELETE').catch(()=>{});
  throw e;
 }
 const linked={};
 if((role==='TEACHER'||role==='CLASS_TEACHER')&&body.teacher&&typeof body.teacher==='object'){
  const t=body.teacher;
  const teacherId=`t_${uid.replace(/-/g,'').slice(0,16)}`;
  const payload={
   id:teacherId,employeeId:String(t.employeeId??'').slice(0,40),name,dob:'',gender:String(t.gender??'Unspecified'),
   department:String(t.department??'').slice(0,80),designation:String(t.designation??'Teacher').slice(0,80),
   qualification:String(t.qualification??'').slice(0,120),email,phone:String(t.phone??'').slice(0,24),
   assignedClasses:[],subjects:Array.isArray(t.subjects)?t.subjects.map(s=>String(s).slice(0,60)).slice(0,12):[],
   weeklyPeriods:0,attendancePercent:0,experienceYears:0,joiningDate:new Date().toISOString().slice(0,10),
   schoolId:me.school_id,sessionId:me.session_id,status:'ACTIVE'
  };
  await deps.db('teachers','POST',{id:teacherId,school_id:me.school_id,session_id:me.session_id,profile_id:uid,payload});
  linked.teacher_id=teacherId;
  if(Array.isArray(body.section_ids)){
   for(const sec of body.section_ids.slice(0,12)){
    if(typeof sec!=='string'||!sec)continue;
    const rows=await deps.db(`sections?id=eq.${sec}&school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&select=id,class_id,division`);
    const section=Array.isArray(rows)?rows[0]:null;
    if(!section)continue;
    await deps.db('section_teachers','POST',{id:`st_${teacherId}_${sec}`.slice(0,120),school_id:me.school_id,session_id:me.session_id,section_id:sec,profile_id:uid});
    const cls=await deps.db(`classes?id=eq.${section.class_id}&select=grade`);
    const grade=Array.isArray(cls)&&cls[0]?`${cls[0].grade}-${section.division}`:null;
    if(grade&&!payload.assignedClasses.includes(grade))payload.assignedClasses.push(grade);
   }
   await deps.db(`teachers?id=eq.${teacherId}`,'PATCH',{payload},'return=minimal');
  }
 }
 if(role==='PARENT'&&Array.isArray(body.student_ids)){
  for(const sid of body.student_ids.slice(0,12)){
   if(typeof sid!=='string'||!sid)continue;
   await deps.db('parent_student_links','POST',{id:`link_${uid.replace(/-/g,'').slice(0,12)}_${sid}`.slice(0,120),school_id:me.school_id,session_id:me.session_id,parent_id:uid,student_id:sid});
  }
  linked.student_ids=body.student_ids;
 }
 if(role==='STUDENT'&&typeof body.student_id==='string'&&body.student_id){
  await deps.db(`students?id=eq.${body.student_id}&school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&profile_id=is.null`,'PATCH',{profile_id:uid},'return=minimal');
  linked.student_id=body.student_id;
 }
 await audit(deps,me,'create_account',uid);
 return json({user_id:uid,role,email,...(generated?{temporary_password:password}:{}),linked});
}

async function resetPassword(deps,me,body){
 const target=await targetProfile(deps,me,body.user_id);
 const password=tempPassword();
 await deps.admin(`/users/${target.id}`,'PUT',{password});
 await audit(deps,me,'reset_password',target.id);
 return json({user_id:target.id,email:target.email,temporary_password:password});
}

async function setActive(deps,me,body){
 const target=await targetProfile(deps,me,body.user_id);
 if(typeof body.active!=='boolean')fail(400,'Invalid active flag.');
 // Any non-self account may be deactivated, but never the school's last
 // active administrator: that would strand the school with no one able to
 // manage accounts.
 if(body.active===false&&['PRINCIPAL','ADMIN'].includes(target.role)){
  const others=await deps.db(`profiles?school_id=eq.${me.school_id}&role=in.(PRINCIPAL,ADMIN)&deactivated_at=is.null&id=neq.${target.id}&select=id`);
  if(!Array.isArray(others)||others.length===0)fail(409,'This is the only active administrator. Create or reactivate another admin first.');
 }
 await deps.admin(`/users/${target.id}`,'PUT',{ban_duration:body.active?'0s':'876000h'});
 // The API gateway keeps honoring already-issued JWTs after a ban, so data
 // access is cut at the database: migration 17's helpers treat a profile with
 // deactivated_at set as having no access at all.
 await deps.db(`profiles?id=eq.${target.id}`,'PATCH',{deactivated_at:body.active?null:new Date().toISOString()},'return=minimal');
 await audit(deps,me,body.active?'reactivate_account':'deactivate_account',target.id);
 return json({user_id:target.id,email:target.email,active:body.active});
}

export async function handleAdminRequest(request,deps){
 try{
  if(request.method!=='POST')return json({message:'POST required'},405);
  if(!deps.enabled)fail(503,'Account administration is not configured on the server.');
  const bearer=request.headers.get('authorization');
  if(!bearer?.startsWith('Bearer ')||bearer.length<10)fail(401,'Sign in to the school account first.');
  const user=await deps.authUser(bearer);
  if(!user?.id)fail(401,'School session expired. Sign in again.');
  const me=await callerProfile(deps,user.id);
  await rateLimit(deps,me);
  let body;try{body=JSON.parse(await request.text());}catch{fail(400,'Invalid JSON');}
  const allowed={list:['action'],create:['action','role','name','email','password','student_id','student_ids','section_ids','teacher'],reset_password:['action','user_id'],set_active:['action','user_id','active']};
  if(!body||!Object.hasOwn(allowed,body.action)||Object.keys(body).some(key=>!allowed[body.action].includes(key)))fail(400,'Invalid account request.');
  if(body.action==='list')return await listAccounts(deps,me);
  if(body.action==='create')return await createAccount(deps,me,body);
  if(body.action==='reset_password')return await resetPassword(deps,me,body);
  return await setActive(deps,me,body);
 }catch(e){
  if(e instanceof AdminError)return json({message:e.message},e.status);
  return json({message:'Account administration failed. No change was confirmed.'},500);
 }
}
