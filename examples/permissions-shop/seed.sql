-- Dev data of the shop example: 10 people, 4 groups, their roles and profiles, about 340 orders.
truncate invoices, deliveries, orders, clients, scope_user_groups, scope_group_paths, scope_groups, profiles_user_profiles, permissions_user_roles, permissions_done, auth_users cascade;
insert into scope_groups(id,name,parent_id) values ('g_france','France',null),('g_paris','Paris','g_france'),('g_lyon','Lyon','g_france'),('g_paris_n','Paris Nord','g_paris');
insert into scope_group_paths values ('g_france','g_france',0),('g_paris','g_paris',0),('g_france','g_paris',1),('g_lyon','g_lyon',0),('g_france','g_lyon',1),('g_paris_n','g_paris_n',0),('g_paris','g_paris_n',1),('g_france','g_paris_n',2);
insert into auth_users(id,provider,name) values ('alice','demo','Alice'),('bob','demo','Bob'),('carol','demo','Camille'),('dave','demo','David'),('eve','demo','Eve'),('frank','demo','François'),('gina','demo','Gina'),('hank','demo','Hank'),('ivan','demo','Ivan'),('zed','demo','Zoé');
insert into permissions_user_roles(user_id,role_id) values ('alice','r_admin'),('bob','r_manager'),('carol','r_support'),('dave','r_user'),('eve','r_user'),('frank','r_user'),('gina','r_user'),('ivan','r_manager');
insert into profiles_user_profiles(user_id,profile_id) values ('carol','p_seller'),('dave','p_seller'),('eve','p_courier'),('frank','p_accounting'),('ivan','p_accounting');
insert into scope_user_groups values ('bob','g_france'),('carol','g_paris'),('dave','g_paris'),('eve','g_paris'),('frank','g_lyon'),('gina','g_paris'),('ivan','g_paris'),('zed','g_paris');
insert into clients(name,email,owner_id,team_id)
  select 'Client '||g, 'client'||g||'@example.test', (array['dave','eve','frank','carol'])[1+g%4], (array['g_paris','g_paris','g_lyon','g_paris_n'])[1+g%4] from generate_series(1,60) g;
insert into orders(client_id,total,status,owner_id,team_id)
  select c.id, 20+(row_number() over ())::int%300, (array['pending','paid','shipped','cancelled'])[1+(row_number() over ())::int%4], c.owner_id, c.team_id
  from clients c cross join generate_series(1,6) s limit 340;
insert into deliveries(order_id,status,courier_id,team_id)
  select id, 'pending', (array['eve','eve','frank'])[1+(row_number() over ())::int%3], team_id from orders where status in ('paid','shipped');
insert into invoices(order_id,amount,status,team_id)
  select id, total, 'sent', team_id from orders where status<>'cancelled';
