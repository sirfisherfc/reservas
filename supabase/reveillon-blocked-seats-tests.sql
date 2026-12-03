-- Run inside a transaction and roll back. Requires the reactivation fixture helpers.
do $test$
declare
  v_admin uuid; v_event uuid; v_type uuid; v_bistro uuid; v_t uuid; v_t2 uuid; v_b uuid;
  v_expired uuid; v_err text; v_summary jsonb;
begin
  select auth_user_id into v_admin from public.app_users where role = 'admin' and active and auth_user_id is not null limit 1;
  assert v_admin is not null;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  insert into public.rv_events(slug, name, starts_at, ends_at, emails_enabled, seat_limit)
  values ('test-block-' || gen_random_uuid(), 'Test', now()+interval '60 days', now()+interval '61 days', false, 12) returning id into v_event;
  insert into public.rv_table_types(event_id, code, name, min_people, included_people, max_people, counts_toward_limit)
  values (v_event, 'normal', 'Test', 1, 8, 16, true) returning id into v_type;
  insert into public.rv_table_types(event_id, code, name, min_people, included_people, max_people, counts_toward_limit)
  values (v_event, 'bistro', 'Test', 1, 2, 2, false) returning id into v_bistro;
  insert into public.rv_tables(event_id, table_type_id, label) values (v_event, v_type, 'T1') returning id into v_t;
  insert into public.rv_tables(event_id, table_type_id, label) values (v_event, v_type, 'T2') returning id into v_t2;
  insert into public.rv_tables(event_id, table_type_id, label) values (v_event, v_bistro, 'B1') returning id into v_b;
  update public.rv_tables set blocked = true where id = v_t;
  assert public.rv_seats_used(v_event) = 8, 'legacy default';
  perform public.rv_admin_set_table_block_seats(v_t, true, 'test', 5);
  perform public.rv_admin_set_table_block_seats(v_b, true, 'test', 2);
  assert public.rv_seats_used(v_event) = 5, 'custom and bistro exclusion';
  v_summary := public.rv_admin_summary((select slug from public.rv_events where id = v_event));
  assert (v_summary->'totals'->>'seats_blocked')::int = 5 and (v_summary->'totals'->>'seats_used')::int = 5, 'summary';
  v_err := pg_temp.rv_test_err(format('select public.rv_admin_set_table_block_seats(%L,true,%L,8)',v_t2,'test'));
  assert v_err like 'SEAT_LIMIT:%', 'limit for block';
  perform public.rv_admin_set_table_block_seats(v_t2, true, 'test', 7);
  assert public.rv_seats_used(v_event) = 12, 'limit exact';
  perform public.rv_admin_set_table_block(v_t2, false, null);
  assert public.rv_seats_used(v_event) = 5, 'unblock';
  v_expired := pg_temp.rv_test_booking(v_event, v_t, 8, 'expirada', null);
  perform public.rv_admin_reactivate(v_expired, now()+interval '24 hours', true);
  assert public.rv_seats_used(v_event) = 8, 'reactivation replaces block';
  assert not has_function_privilege('anon','public.rv_admin_set_table_block_seats(uuid,boolean,text,integer)','execute'), 'anonymous grant';
end;
$test$;
