-- =============================================================================
-- 控制台（管理后台）写操作：作品下架 / 删除、评论隐藏 / 删除、角色授予 / 撤销
--
-- 统一走 SECURITY DEFINER 的 RPC：
--   - 在数据库层校验 is_admin()，不依赖前端隐藏按钮（REQUIREMENTS FR-6.9）
--   - 状态变更与审计日志在同一个事务里落地（FR-6.8）
--   - 一律返回 void（rdb().rpc() 对裸标量 JSON 解析会报错，见 0005）
--   - 已删除（removed）的作品在客户端会同步清理 Storage 对象，不能再恢复上架
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. admin_set_work_status：下架（hidden）/ 恢复上架（published）/ 删除（removed）
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_work_status(
  p_work_id uuid,
  p_status text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  before_row public.works;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception '只有站点管理员可以管理作品';
  end if;

  if p_status not in ('published', 'hidden', 'removed') then
    raise exception '未知的作品状态：%', p_status;
  end if;

  select * into before_row from public.works where id = p_work_id for update;
  if not found then
    raise exception '作品不存在';
  end if;

  if before_row.status = p_status then
    return;
  end if;

  if p_status = 'published' and before_row.status = 'removed' then
    raise exception '已删除的作品不能恢复上架（文件已清理），请让作者重新投稿';
  end if;

  if p_status <> 'published' and v_reason is null then
    raise exception '下架或删除作品必须填写原因';
  end if;

  update public.works
     set status = p_status,
         removed_reason = case when p_status = 'published' then null else v_reason end,
         updated_at = now()
   where id = p_work_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (
    auth.uid(),
    'set_work_status',
    'work',
    p_work_id::text,
    v_reason,
    jsonb_build_object('title', before_row.title, 'from', before_row.status, 'to', p_status)
  );
end;
$function$;

grant execute on function public.admin_set_work_status(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. admin_moderate_comment：隐藏 / 取消隐藏 / 删除评论
-- -----------------------------------------------------------------------------
create or replace function public.admin_moderate_comment(
  p_comment_id uuid,
  p_action text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  target public.comments;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception '只有站点管理员可以管理评论';
  end if;

  if p_action not in ('hide', 'unhide', 'delete') then
    raise exception '未知的评论操作：%', p_action;
  end if;

  select * into target from public.comments where id = p_comment_id for update;
  if not found then
    raise exception '评论不存在';
  end if;

  if p_action = 'delete' then
    delete from public.comments where id = p_comment_id;
  else
    update public.comments set hidden = (p_action = 'hide') where id = p_comment_id;
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (
    auth.uid(),
    'moderate_comment',
    'comment',
    p_comment_id::text,
    v_reason,
    jsonb_build_object(
      'action', p_action,
      'work_id', target.work_id,
      'user_id', target.user_id,
      'excerpt', left(target.body, 200)
    )
  );
end;
$function$;

grant execute on function public.admin_moderate_comment(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. admin_set_role：授予 / 撤销站点管理员（不能改自己的角色）
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_role(
  p_user_id varchar(64),
  p_role text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  target public.profiles;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception '只有站点管理员可以管理角色';
  end if;

  if p_role not in ('user', 'admin') then
    raise exception '未知的角色：%', p_role;
  end if;

  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception '用户档案不存在';
  end if;

  if target.role = p_role then
    return;
  end if;

  if p_user_id = auth.uid()::text then
    raise exception '不能修改自己的角色';
  end if;

  update public.profiles set role = p_role where id = p_user_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (
    auth.uid(),
    'set_role',
    'profile',
    p_user_id,
    v_reason,
    jsonb_build_object(
      'display_name', target.display_name,
      'github_login', target.github_login,
      'from', target.role,
      'to', p_role
    )
  );
end;
$function$;

grant execute on function public.admin_set_role(varchar, text, text) to authenticated;
