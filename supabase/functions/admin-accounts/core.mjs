import { fetchJson, readText, HttpLimitError } from '../_shared/http.mjs';
import { localDemoConfigured } from '../_shared/demo-stack.mjs';
// Portable Web API handler for school account administration, exercised by
// Node tests and hosted by Deno. Only this server ever holds the service key.
class AdminError extends Error {
 constructor(status,message){super(message);this.status=status;}
}
const fail=(status,message)=>{throw new AdminError(status,message);};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const CREATABLE_ROLES=['ADMIN','ACCOUNTANT','TEACHER','CLASS_TEACHER','PARENT','STUDENT','TRANSPORT_MANAGER','LIBRARIAN'];

// Reads the assurance level from a bearer token. Only called after GoTrue has accepted the
// token (deps.authUser), so the claim comes from a signature-checked JWT.
function tokenClaims(bearer){
 try{
  const part=bearer.slice(7).split('.')[1];
  const b64=part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=');
  return JSON.parse(atob(b64));
 }catch{return {};}
}

function tempPassword(){
 const bytes=crypto.getRandomValues(new Uint8Array(12));
 return Array.from(bytes,b=>((b%36)).toString(36)).join('')+'!R1';
}

export function createAdminDependencies(env){
 return {
  enabled:env.ADMIN_ACCOUNTS_ENABLED==='true',
  demoConfigured:localDemoConfigured(env),
  async demoActor(actor) {
   return this.db('rpc/revenex_demo_edge_actor','POST',{p_actor:actor});
  },
  invitationRedirect() {
   // Callback is operator configuration and must match the hook allowlist.
   const redirect = env.ADMIN_INVITE_REDIRECT;
   const allowed = (env.AUTH_EMAIL_ALLOWED_REDIRECTS ?? '').split(',').map(value=>value.trim());
   if (!redirect || !allowed.includes(redirect)) fail(503,'Invitation callback is not configured.');
   return redirect;
  },
  async invite(email) {
   const redirect = this.invitationRedirect();
   const { response, data } = await fetchJson(`${env.SUPABASE_URL}/auth/v1/invite?redirect_to=${encodeURIComponent(redirect)}`, {
    method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},
    body:JSON.stringify({email}),
   });
   if (!response.ok) fail(response.status===422?409:502,'Invitation was not accepted by the account store.');
   return data;
  },
  async authUser(bearer){
   const {response:res,data}=await fetchJson(`${env.SUPABASE_URL}/auth/v1/user`,{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:bearer}});
   if(!res.ok)return null;
   return data;
  },
  async admin(path,method='GET',body){
   const {response:res,data:parsed}=await fetchJson(`${env.SUPABASE_URL}/auth/v1/admin${path}`,{method,
    headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined});
   if(!res.ok){
    if(path==='/users'&&method==='POST'&&['email_exists','user_already_exists'].includes(parsed?.error_code??parsed?.code)){
     fail(409,'An account with this email already exists. Use its invitation or password recovery workflow.');
    }
    fail(502,`Account store rejected the request (${res.status}).`);
   }
   return parsed;
  },
  async db(path,method='GET',body,prefer){
   const {response:res,data:parsed}=await fetchJson(`${env.SUPABASE_URL}/rest/v1/${path}`,{method,
    headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},
    body:body?JSON.stringify(body):undefined});
   if(!res.ok){
    if(parsed?.code==='42501')fail(403,'School account access denied.');
    if(['23514','23505'].includes(parsed?.code))fail(409,'Account state changed or the request conflicts with school policy.');
    fail(502,`School database rejected the request (${res.status}).`);
   }
   return parsed;
  }
 };
}

async function callerProfile(deps,uid){
 const rows=await deps.db(`profiles?id=eq.${uid}&select=id,school_id,session_id,role,name,email,deactivated_at`);
 const me=Array.isArray(rows)?rows[0]:null;
 // A deactivated admin can still hold a live JWT; refuse them here, as the database helpers do.
 if(me&&me.deactivated_at)fail(403,'This account is deactivated.');
 if(!me||!['PRINCIPAL','ADMIN'].includes(me.role))fail(403,'Only the principal or school administrator can manage accounts.');
 return me;
}

async function rateLimit(deps,me){
 const accepted=await deps.db('rpc/reserve_account_request','POST',{p_actor_id:me.id});
 if(accepted!==true)fail(429,'Too many account changes this hour. Try again later.');
}

async function audit(deps,me,action,recordId){
 await deps.db('audit_logs','POST',{school_id:me.school_id,session_id:me.session_id,actor_id:me.id,action,table_name:'accounts',record_id:recordId});
}

async function targetProfile(deps,me,userId){
 if(!uuid(userId))fail(400,'Invalid account id.');
 const rows=await deps.db(`profiles?id=eq.${userId}&school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&select=id,role,name,email,deactivated_at`);
 const target=Array.isArray(rows)?rows[0]:null;
 if(!target)fail(404,'No such account in this school.');
 if(target.id===me.id)fail(409,'Use your own profile settings for your own account.');
 return target;
}

async function listAccounts(deps,me){
 const profiles=await deps.db(`profiles?school_id=eq.${me.school_id}&session_id=eq.${me.session_id}&select=id,role,name,email,deactivated_at&order=name&limit=1000`);
 return json({accounts:(profiles??[]).map(p=>({id:p.id,role:p.role,name:p.name,email:p.email,active:!p.deactivated_at}))});
}

const idList=ids=>ids.map(encodeURIComponent).join(',');

// Every id the caller supplies must exist in the caller's own school and
// session. Checked before any account is created, so a bad request leaves
// nothing behind.
async function validateLinks(deps,me,role,body){
 const out={studentIds:[],studentId:null,sectionIds:[],linked:{}};
 const scope=`school_id=eq.${me.school_id}&session_id=eq.${me.session_id}`;
 const isTeacher=role==='TEACHER'||role==='CLASS_TEACHER';
 if(body.student_id!=null&&role!=='STUDENT')fail(400,'student_id applies to student accounts only.');
 if(body.student_ids!=null&&role!=='PARENT')fail(400,'student_ids applies to parent accounts only.');
 if(body.section_ids!=null&&!isTeacher)fail(400,'section_ids applies to teacher accounts only.');
 if(body.teacher!=null&&!isTeacher)fail(400,'Teacher details apply to teacher accounts only.');
 if(role==='STUDENT'&&body.student_id){
  if(typeof body.student_id!=='string')fail(400,'Invalid student id.');
  const rows=await deps.db(`students?id=eq.${encodeURIComponent(body.student_id)}&${scope}&select=id,profile_id`);
  const row=Array.isArray(rows)?rows[0]:null;
  if(!row)fail(400,'Student not found in this school.');
  if(row.profile_id)fail(409,'This student already has a login.');
  out.studentId=body.student_id;
 }
 if(role==='PARENT'&&body.student_ids!=null){
  if(!Array.isArray(body.student_ids)||body.student_ids.length>12||body.student_ids.some(x=>typeof x!=='string'||!x))fail(400,'student_ids must be up to 12 student ids.');
  const ids=[...new Set(body.student_ids)];
  if(ids.length){
   const rows=await deps.db(`students?id=in.(${idList(ids)})&${scope}&select=id`);
   const found=new Set((Array.isArray(rows)?rows:[]).map(r=>r.id));
   if(ids.some(x=>!found.has(x)))fail(400,'One or more students are not in this school.');
  }
  out.studentIds=ids;
 }
 if(isTeacher&&body.section_ids!=null){
  if(!Array.isArray(body.section_ids)||body.section_ids.length>12||body.section_ids.some(x=>typeof x!=='string'||!x))fail(400,'section_ids must be up to 12 section ids.');
  const ids=[...new Set(body.section_ids)];
  const sections=[];
  for(const sec of ids){
   const rows=await deps.db(`sections?id=eq.${encodeURIComponent(sec)}&${scope}&select=id,class_id,division`);
   const section=Array.isArray(rows)?rows[0]:null;
   if(!section)fail(400,'One or more sections are not in this school.');
   sections.push(section);
  }
  out.sectionIds=ids;
  out.sections=sections;
 }
 return out;
}

// Writes the role-specific rows. Each write registers its own undo so a
// failure part-way leaves no teacher, link or section rows behind.
async function linkAccount(deps,me,uid,role,name,email,body,links,undo){
 const linked=links.linked;
 const dup='resolution=ignore-duplicates,return=minimal';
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
  undo.push(()=>deps.db(`teachers?id=eq.${teacherId}`,'DELETE'));
  linked.teacher_id=teacherId;
  for(const section of links.sections??[]){
   const stId=`st_${teacherId}_${section.id}`.slice(0,120);
   await deps.db('section_teachers','POST',{id:stId,school_id:me.school_id,session_id:me.session_id,section_id:section.id,profile_id:uid},dup);
   undo.push(()=>deps.db(`section_teachers?id=eq.${encodeURIComponent(stId)}`,'DELETE'));
   const cls=await deps.db(`classes?id=eq.${encodeURIComponent(section.class_id)}&school_id=eq.${me.school_id}&select=grade`);
   const grade=Array.isArray(cls)&&cls[0]?`${cls[0].grade}-${section.division}`:null;
   if(grade&&!payload.assignedClasses.includes(grade))payload.assignedClasses.push(grade);
  }
  if(links.sections?.length)await deps.db(`teachers?id=eq.${teacherId}`,'PATCH',{payload},'return=minimal');
 }
 for(const sid of links.studentIds){
  const linkId=`link_${uid.replace(/-/g,'').slice(0,12)}_${sid}`.slice(0,120);
  await deps.db('parent_student_links','POST',{id:linkId,school_id:me.school_id,session_id:me.session_id,parent_id:uid,student_id:sid},dup);
  undo.push(()=>deps.db(`parent_student_links?id=eq.${encodeURIComponent(linkId)}`,'DELETE'));
 }
 if(links.studentIds.length)linked.student_ids=links.studentIds;
 if(links.studentId){
  const scope=`school_id=eq.${me.school_id}&session_id=eq.${me.session_id}`;
  // Register the ownership-scoped undo before the request in case its response is lost.
  undo.push(()=>deps.db(`students?id=eq.${encodeURIComponent(links.studentId)}&${scope}&profile_id=eq.${uid}`,'PATCH',{profile_id:null},'return=minimal'));
  const rows=await deps.db(`students?id=eq.${encodeURIComponent(links.studentId)}&${scope}&profile_id=is.null&select=id,profile_id`,'PATCH',{profile_id:uid},'return=representation');
  if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==links.studentId||rows[0].profile_id!==uid){
   fail(409,'Student login could not be linked. Reload the student and check whether a login already exists.');
  }
  linked.student_id=links.studentId;
 }
}

async function createAccount(deps,me,body,invited=false){
 const role=body.role;
 if(!CREATABLE_ROLES.includes(role))fail(400,'Role cannot be provisioned here. Principals are created by the operator.');
 const name=String(body.name??'').trim();
 if(name.length<3||name.length>120)fail(400,'Name must be 3-120 characters.');
 const email=String(body.email??'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>160)fail(400,'Invalid email address.');
 let password=body.password,generated=false;
 if(!invited){
  if(password==null||password===''){password=tempPassword();generated=true;}
  if(typeof password!=='string'||password.length<8||password.length>72)fail(400,'Password must be 8-72 characters.');
 }
 const links=await validateLinks(deps,me,role,body);
 if(invited && typeof deps.invite!=='function')fail(503,'Invitation delivery is not configured.');
 if(invited)deps.invitationRedirect?.();
 // Create an identity we own before touching Postgres. The invite endpoint may reuse an
 // existing unconfirmed identity, which must never be treated as a new identity to undo.
 const user=await deps.admin('/users','POST',invited
  ? {email,email_confirm:false,app_metadata:{revenex_invitation:true}}
  : {email,password,email_confirm:true});
 if(!uuid(user?.id))fail(502,'Account store did not return the new account.');
 const uid=user.id;
 const undo=[];
 let loginId;
 try{
  await deps.db('profiles','POST',{id:uid,school_id:me.school_id,session_id:me.session_id,role,name,email});
  undo.push(()=>deps.db(`profiles?id=eq.${uid}`,'DELETE'));
  await linkAccount(deps,me,uid,role,name,email,body,links,undo);
  if(['STUDENT','TEACHER','CLASS_TEACHER'].includes(role)){
   loginId=(role==='STUDENT'?'S':'T')+uid.replace(/-/g,'').slice(0,24).toUpperCase();
   await deps.db('account_login_ids','POST',{user_id:uid,school_id:me.school_id,login_id:loginId,assigned_by:me.id});
   undo.push(()=>deps.db(`account_login_ids?user_id=eq.${uid}&school_id=eq.${me.school_id}`,'DELETE'));
  }
  await audit(deps,me,invited?'provision_invited_account':'create_account',uid);
 }catch(e){
  let incomplete=false;
  for(const step of undo.reverse()){
   try{await step();}catch{incomplete=true;}
  }
  try{await deps.admin(`/users/${uid}`,'DELETE');}catch{incomplete=true;}
  if(incomplete){
   try{await audit(deps,me,'ACCOUNT_PROVISIONING_REQUIRES_RECONCILIATION',uid);}catch{/* The HTTP error still exposes the operational failure without secrets. */}
   fail(503,'Account setup could not be fully reversed. An operator must reconcile the account before retrying.');
  }
  throw e;
 }
 if(invited){
  const delivered=await sendInvitation(deps,me,{id:uid,email},'invite_account');
  return json({user_id:uid,role,email,login_id:loginId,invited:delivered,linked:links.linked});
 }
 return json({user_id:uid,role,email,login_id:loginId,...(generated?{temporary_password:password}:{}),linked:links.linked});
}

async function sendInvitation(deps,me,target,action){
 try{
  const recipient=await deps.invite(target.email);
  if(recipient?.id!==target.id)fail(502,'Account store returned a different invitation recipient.');
 }catch{
  await audit(deps,me,'invitation_delivery_unconfirmed',target.id);
  return false;
 }
 await audit(deps,me,action,target.id);
 return true;
}

async function resendInvitation(deps,me,body){
 const target=await targetProfile(deps,me,body.user_id);
 if(target.deactivated_at)fail(409,'Reactivate this account before sending an invitation.');
 if(typeof deps.invite!=='function')fail(503,'Invitation delivery is not configured.');
 deps.invitationRedirect?.();
 const identity=await deps.admin(`/users/${target.id}`);
 if(identity?.id!==target.id||identity.email?.toLowerCase()!==target.email.toLowerCase()){
  fail(409,'The school account and Auth identity must be reconciled before sending an invitation.');
 }
 if(identity.email_confirmed_at||identity.confirmed_at)fail(409,'This account already accepted its invitation. Use password recovery if needed.');
 if(!identity.invited_at&&identity.app_metadata?.revenex_invitation!==true)fail(409,'No pending invitation exists for this account.');
 const delivered=await sendInvitation(deps,me,target,'resend_invitation');
 return json({user_id:target.id,invited:delivered});
}

async function protectRecoveryAuthority(deps,target){
 if(target.role==='ADMIN'&&await deps.db('rpc/principal_recovery_is_authority','POST',{p_user:target.id})!==false){
  fail(403,'This recovery administrator is managed by the project operator.');
 }
}

async function resetPassword(deps,me,body){
 const target=await targetProfile(deps,me,body.user_id);
 await protectRecoveryAuthority(deps,target);
 const password=tempPassword();
 await deps.admin(`/users/${target.id}`,'PUT',{password});
 await audit(deps,me,'reset_password',target.id);
 return json({user_id:target.id,email:target.email,temporary_password:password});
}

// Lost-device recovery: clear every authenticator on a same-school account so
// the person can enrol a fresh one at next sign-in. The caller is already
// AAL2 (checked before dispatch) and cannot target their own profile, so this
// cannot be used to downgrade the account that is actively signed in.
async function resetMfa(deps,me,body){
 const target=await targetProfile(deps,me,body.user_id);
 await protectRecoveryAuthority(deps,target);
 if(target.role==='PRINCIPAL')fail(403,'Principal MFA recovery requires an independent verification and approval case.');
 const factors=await deps.admin(`/users/${target.id}/factors`);
 const list=Array.isArray(factors)?factors:(Array.isArray(factors?.factors)?factors.factors:[]);
 let removed=0;
 for(const factor of list){
  if(!factor||typeof factor.id!=='string')continue;
  await deps.admin(`/users/${target.id}/factors/${encodeURIComponent(factor.id)}`,'DELETE');
  removed++;
 }
 await audit(deps,me,'reset_mfa',target.id);
 return json({user_id:target.id,email:target.email,removed_factors:removed});
}

async function managePrincipalRecovery(deps,me,body){
 const {action,user_id:target,case_id:caseId,evidence_ref:evidence}=body;
 if(action==='recovery_start'&&(!uuid(target)||typeof evidence!=='string'||body.attested!==true))fail(400,'Principal and case reference are required.');
 if(action==='recovery_approve'&&body.attested!==true)fail(400,'Independent review must be confirmed.');
 if(['recovery_approve','recovery_reject'].includes(action)&&!uuid(caseId))fail(400,'Invalid recovery case.');
 const run=(operation,lease=null)=>deps.db('rpc/principal_recovery_manage','POST',{
  p_actor:me.id,p_aal:'aal2',p_action:operation,p_target:target??null,p_case:caseId??null,
  p_evidence:evidence??null,p_lease:lease,
 });
 if(action==='recovery_list')return json(await run('list'));
 if(action==='recovery_start')return json(await run('start'));
 if(action==='recovery_reject')return json(await run('reject'));

 const claim=await run('claim');
 if(claim?.state==='EXPIRED')fail(409,'The approval window expired. Verify identity again and open a new case.');
 if(!uuid(claim?.target_id)||!uuid(claim?.lease)||claim.state!=='APPLYING'){
  fail(502,'Recovery claim was not confirmed.');
 }
 const factorPath=`/users/${claim.target_id}/factors`;
 const readFactors=async()=>{
  const raw=await deps.admin(factorPath);
  const factors=Array.isArray(raw)?raw:raw?.factors;
  if(!Array.isArray(factors)||factors.length>10||factors.some(f=>!uuid(f?.id)))throw new Error('Invalid MFA factor list');
  return factors;
 };
 try{
  for(const factor of await readFactors()){
   await deps.admin(`${factorPath}/${factor.id}`,'DELETE');
  }
  if((await readFactors()).length!==0)throw new Error('Factor removal could not be confirmed');
 }catch{
  try{await run('retry',claim.lease);}catch{/* Expired lease permits a safe retry. */}
  fail(503,'Factor removal could not be confirmed. The same approver can retry after the recovery lease expires.');
 }
 return json(await run('complete',claim.lease));
}

async function setActive(deps,me,body,bearer,assurance){
 const target=await targetProfile(deps,me,body.user_id);
 await protectRecoveryAuthority(deps,target);
 if(typeof body.active!=='boolean')fail(400,'Invalid active flag.');
 // Any non-self account may be deactivated, but never the school's last
 // active administrator: that would strand the school with no one able to
 // manage accounts.
 if(body.active===false&&['PRINCIPAL','ADMIN'].includes(target.role)){
  const others=await deps.db(`profiles?school_id=eq.${me.school_id}&role=in.(PRINCIPAL,ADMIN)&deactivated_at=is.null&id=neq.${target.id}&select=id`);
  if(!Array.isArray(others)||others.length===0)fail(409,'This is the only active administrator. Create or reactivate another admin first.');
 }
 // The API gateway keeps honoring already-issued JWTs after a ban, so data
 // access is cut at the database: migration 17's helpers treat a profile with
 // deactivated_at set as having no access at all.
 // Cut database access before asking Auth to ban. On reactivation, clear the
 // Auth ban first; database access stays denied until the atomic RPC succeeds.
 const transition=()=>deps.db('rpc/set_account_access','POST',{p_actor_id:me.id,p_user_id:target.id,p_active:body.active,p_aal:assurance});
 if(!body.active)await transition();
 await deps.admin(`/users/${target.id}`,'PUT',{ban_duration:body.active?'0s':'876000h'});
 if(body.active)await transition();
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
  // The local demo exception requires a signed aal1 token, local server config
  // and the synthetic actor marker in the isolated database. No JWT is changed.
  const claims=tokenClaims(bearer);
  const me=await callerProfile(deps,user.id);
  const demo=claims.aal==='aal1' && deps.demoConfigured===true && await deps.demoActor(me.id)===true;
  if(claims.aal!=='aal2'&&!demo)fail(403,'Two-step verification is required. Sign out, sign in again and enter your authenticator code.');
  if(!demo && me.role==='PRINCIPAL'&&!await deps.db('rpc/principal_recovery_actor_allowed','POST',{
   p_actor:me.id,p_aal:claims.aal,p_verified: String(Math.max(0, ...(Array.isArray(claims.amr) ? claims.amr : []).filter(entry => ['totp', 'mfa/totp'].includes(entry?.method) && Number.isSafeInteger(entry.timestamp)).map(entry => entry.timestamp))),
  }))fail(403,'Sign in again with a verified authenticator.');

  let body;try{body=JSON.parse(await readText(request.body,16384));}catch(e){if(e instanceof HttpLimitError)throw e;fail(400,'Invalid JSON');}
  const allowed={list:['action'],recovery_list:['action'],recovery_start:['action','user_id','evidence_ref','attested'],recovery_approve:['action','case_id','attested'],recovery_reject:['action','case_id'],create:['action','role','name','email','password','student_id','student_ids','section_ids','teacher'],invite:['action','role','name','email','student_id','student_ids','section_ids','teacher'],resend_invitation:['action','user_id'],reset_password:['action','user_id'],reset_mfa:['action','user_id'],set_active:['action','user_id','active']};
  if(!body||!Object.hasOwn(allowed,body.action)||Object.keys(body).some(key=>!allowed[body.action].includes(key)))fail(400,'Invalid account request.');
  if(demo && (body.action.startsWith('recovery_') || body.action==='reset_mfa'))fail(403,'Authenticator recovery is unavailable in the isolated demo.');
  if(body.action==='list')return await listAccounts(deps,me);
  if(body.action==='recovery_list')return await managePrincipalRecovery(deps,me,body);
  await rateLimit(deps,me);
  if(body.action.startsWith('recovery_'))return await managePrincipalRecovery(deps,me,body);
  if(body.action==='create')return await createAccount(deps,me,body);
  if(body.action==='invite')return await createAccount(deps,me,body,true);
  if(body.action==='resend_invitation')return await resendInvitation(deps,me,body);
  if(body.action==='reset_password')return await resetPassword(deps,me,body);
  if(body.action==='reset_mfa')return await resetMfa(deps,me,body);
  return await setActive(deps,me,body,bearer,demo?'demo_password':claims.aal);
 }catch(e){
  if(e instanceof AdminError || e instanceof HttpLimitError)return json({message:e.message},e.status);
  return json({message:'Account administration failed. No change was confirmed.'},500);
 }
}
