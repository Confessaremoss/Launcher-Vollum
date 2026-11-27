-- Cada FK usada em consultas, joins ou deleções deve ter índice de cobertura.
begin;
select plan(4);

select has_index('public', 'entitlements', 'entitlements_product_id_idx',
  'entitlements.product_id tem índice para a FK de products');
select has_index('public', 'launcher_connect_requests', 'launcher_connect_requests_user_id_idx',
  'launcher_connect_requests.user_id tem índice para a FK de auth.users');
select has_index('public', 'licenses', 'licenses_created_by_idx',
  'licenses.created_by tem índice para a FK de auth.users');
select has_index('public', 'licenses', 'licenses_product_id_idx',
  'licenses.product_id tem índice para a FK de products');

select * from finish();
rollback;
