-- approve_event_request 改为返回 void。
--
-- 原因：@cloudbase/js-sdk 的 rdb().rpc() 会把成功响应当成 JSON 解析，
-- 而 PostgreSQL 函数返回 uuid 时 PostgREST 回的是裸标量文本（`beb8fcb0-2...`），
-- 于是客户端抛 `SyntaxError: Unexpected token 'b' ... is not valid JSON`，
-- 让「审核通过」看起来失败（其实服务端已经执行）。返回 void 时响应体为空，
-- SDK 的适配层会兜住，行为与 reject_event_request 一致。
--
-- 注意：PostgreSQL 不允许 CREATE OR REPLACE 改返回类型，必须先 DROP。

DROP FUNCTION IF EXISTS public.approve_event_request(uuid, text);

CREATE OR REPLACE FUNCTION public.approve_event_request(p_request_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  req public.event_requests;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception '只有站点管理员可以审核活动申请';
  end if;

  select * into req from public.event_requests where id = p_request_id for update;
  if not found then
    raise exception '申请不存在';
  end if;
  if req.status <> 'pending' then
    raise exception '该申请已被处理';
  end if;

  if req.kind = 'create' then
    v_slug := public.next_event_slug(coalesce(req.payload->>'slug', 'event'));

    insert into public.events (
      slug, title, subtitle, summary, cover_url, rules_md,
      signup_opens_at, submit_opens_at, signup_closes_at, submit_closes_at, rating_closes_at,
      competition_type, format, is_invitational, invite_accounts,
      owner_id, created_by, review_status
    ) values (
      v_slug,
      req.payload->>'title',
      nullif(req.payload->>'subtitle', ''),
      nullif(req.payload->>'summary', ''),
      nullif(req.payload->>'cover_url', ''),
      nullif(req.payload->>'rules_md', ''),
      (req.payload->>'signup_opens_at')::timestamptz,
      (req.payload->>'submit_opens_at')::timestamptz,
      (req.payload->>'signup_closes_at')::timestamptz,
      (req.payload->>'submit_closes_at')::timestamptz,
      (req.payload->>'rating_closes_at')::timestamptz,
      coalesce(req.payload->>'competition_type', 'chart_creation'),
      coalesce(req.payload->>'format', 'solo_normal'),
      coalesce((req.payload->>'is_invitational')::boolean, false),
      coalesce(
        (select array_agg(value) from jsonb_array_elements_text(coalesce(req.payload->'invite_accounts', '[]'::jsonb)) as value),
        '{}'::text[]
      ),
      req.requester_id,
      auth.uid(),
      'published'
    );

  elsif req.kind = 'update' then
    if req.target_event_id is null then
      raise exception '缺少目标活动';
    end if;

    update public.events set
      title            = coalesce(req.payload->>'title', title),
      subtitle         = nullif(req.payload->>'subtitle', ''),
      summary          = nullif(req.payload->>'summary', ''),
      cover_url        = nullif(req.payload->>'cover_url', ''),
      rules_md         = nullif(req.payload->>'rules_md', ''),
      signup_opens_at  = coalesce((req.payload->>'signup_opens_at')::timestamptz, signup_opens_at),
      submit_opens_at  = coalesce((req.payload->>'submit_opens_at')::timestamptz, submit_opens_at),
      signup_closes_at = coalesce((req.payload->>'signup_closes_at')::timestamptz, signup_closes_at),
      submit_closes_at = coalesce((req.payload->>'submit_closes_at')::timestamptz, submit_closes_at),
      rating_closes_at = coalesce((req.payload->>'rating_closes_at')::timestamptz, rating_closes_at),
      competition_type = coalesce(req.payload->>'competition_type', competition_type),
      format           = coalesce(req.payload->>'format', format),
      is_invitational  = coalesce((req.payload->>'is_invitational')::boolean, is_invitational),
      invite_accounts  = coalesce(
        (select array_agg(value) from jsonb_array_elements_text(coalesce(req.payload->'invite_accounts', '[]'::jsonb)) as value),
        invite_accounts
      ),
      updated_at       = now()
    where id = req.target_event_id;

  elsif req.kind = 'delete' then
    update public.events
      set review_status = 'removed', updated_at = now()
      where id = req.target_event_id;
  end if;

  update public.event_requests
    set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
    where id = p_request_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, details, reason)
  values (auth.uid(), 'approve_event_request', 'event_request', p_request_id::text, to_jsonb(req), p_note);
end;
$function$;
