-- Smoke test: pgTAP runs and the extensions the schema needs are available.
begin;
select plan(2);
select ok(exists(select 1 from pg_available_extensions where name = 'pg_trgm'), 'pg_trgm is available');
select is(current_setting('server_encoding'), 'UTF8', 'database is UTF8 (needed for normalize())');
select * from finish();
rollback;
