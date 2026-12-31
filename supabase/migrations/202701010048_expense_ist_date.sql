-- Migration 48: Use Asia/Kolkata school date in save_expense future-date check.
-- Fixes mismatch where expenses dated "today" between 00:00 and 05:30 IST were
-- rejected because UTC current_date was still yesterday. Matches recordedAt and
-- attendance_summaries timezone convention.
-- Rollback: restore `d::date > current_date` in public.save_expense.

begin;

create or replace function public.save_expense(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.expenses; rid text; d text; cat text; clean jsonb; why text; amt bigint; res public.expenses;
begin
 a:=erp_private.admissions_actor();
 perform erp_private.check_keys(p_payload, array['date','category','paidTo','amountPaise','note'], 'expense');
 d:=erp_private.admission_text(p_payload,'date',10,true);
 if d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Date must be YYYY-MM-DD' using errcode='23514'; end if;
 begin perform d::date; exception when others then raise exception 'Date is not a real date' using errcode='23514'; end;
 if d::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'An expense cannot be dated in the future' using errcode='23514'; end if;
 cat:=erp_private.admission_text(p_payload,'category',20,true);
 if cat not in ('SUPPLIES','REPAIRS','UTILITIES','SALARY','TRANSPORT','EVENTS','OTHER') then raise exception 'Unknown expense category' using errcode='23514'; end if;
 amt:=erp_private.whole_number(p_payload,'amountPaise',1,1000000000000);
 clean:=jsonb_build_object('date',d,'category',cat,'paidTo',erp_private.admission_text(p_payload,'paidTo',120,true),
  'amountPaise',amt,'note',erp_private.admission_text(p_payload,'note',500));
 if length(clean->>'paidTo')<2 then raise exception 'paidTo is too short' using errcode='23514'; end if;
 if p_id is null or btrim(p_id)='' then
  rid:='exp_'||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  insert into public.expenses(id,school_id,session_id,payload)
  values (rid,a.school_id,a.session_id,clean||jsonb_build_object('id',rid,'status','ACTIVE','recordedBy',a.name,'recordedAt',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS"+05:30"')))
  returning * into res;
  perform erp_private.revise(a,'expenses',rid,'CREATE',null,res.payload,coalesce(p_reason,''));
 else
  why:=erp_private.need_reason(p_reason,'change an expense');
  select * into old from public.expenses where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
  if not found then raise exception 'Expense not found' using errcode='P0002'; end if;
  if coalesce(old.payload->>'status','ACTIVE')='VOID' then raise exception 'A voided expense cannot be edited' using errcode='23514'; end if;
  update public.expenses set payload=old.payload||clean||jsonb_build_object('lastEditedBy',a.name,'lastEditedAt',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS"+05:30"'))
   where id=old.id returning * into res;
  perform erp_private.revise(a,'expenses',old.id,'UPDATE',old.payload,res.payload,why);
 end if;
 return to_jsonb(res);
end $$;

commit;
