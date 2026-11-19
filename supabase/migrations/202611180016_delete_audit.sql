begin;
-- Delete-aware audit for the panel's own managed tables. The original
-- capture_change (migration 2) reads NEW, which is null on DELETE, so its
-- triggers skip deletes by design; this OLD-aware variant keeps the same
-- audit_logs shape and the no-op update skip. Only panel-created tables
-- (expenses, pta_members, pta_meetings) switch to it here; the app's
-- pre-existing tables keep their current behavior.
create or replace function erp_private.capture_change_full() returns trigger
language plpgsql security definer set search_path='' as $$
declare s text; a text; r text;
begin
 if tg_op='UPDATE' and to_jsonb(new)=to_jsonb(old) then return new; end if;
 if tg_op='DELETE' then s:=old.school_id; a:=old.session_id; r:=old.id::text;
 else s:=new.school_id; a:=new.session_id; r:=new.id::text; end if;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(s,a,auth.uid(),tg_op,tg_table_name,r);
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function erp_private.capture_change_full() from public, anon;
grant execute on function erp_private.capture_change_full() to authenticated;

drop trigger if exists audit_expenses on public.expenses;
create trigger audit_expenses after insert or update or delete on public.expenses
 for each row execute function erp_private.capture_change_full();
drop trigger if exists audit_pta_members on public.pta_members;
create trigger audit_pta_members after insert or update or delete on public.pta_members
 for each row execute function erp_private.capture_change_full();
drop trigger if exists audit_pta_meetings on public.pta_meetings;
create trigger audit_pta_meetings after insert or update or delete on public.pta_meetings
 for each row execute function erp_private.capture_change_full();
commit;
