-- =============================================================================
-- 作品难度（来自 maidata.txt 的 &lv_N / &levels）落到 works.difficulties
--
--   为什么落库：作品墙对访客开放，而 works 桶的三件套只有登录用户可读 ——
--   匿名访客拿不到 maidata.txt，就没法在卡片上展示难度。
--   结构：jsonb 数组，按难度序号排列，例：[{"index":1,"level":"5"}, ...]
--   新投稿 / 编辑时由前端解析写入；老作品用 sync_work_difficulties 在
--   详情页解析后一次性回填（只在库里为空时才写）。
-- =============================================================================

alter table public.works add column if not exists difficulties jsonb;

create or replace function public.sync_work_difficulties(p_work_id uuid, p_difficulties jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid();
begin
  if v_uid is null then
    raise exception '请先登录' using errcode = '42501';
  end if;

  if p_difficulties is null
     or jsonb_typeof(p_difficulties) <> 'array'
     or jsonb_array_length(p_difficulties) = 0
     or jsonb_array_length(p_difficulties) > 5 then
    raise exception '难度数据格式不正确';
  end if;

  update public.works
  set difficulties = p_difficulties
  where id = p_work_id
    and status = 'published'
    and difficulties is null;
end;
$$;

revoke all on function public.sync_work_difficulties(uuid, jsonb) from public;
grant execute on function public.sync_work_difficulties(uuid, jsonb) to authenticated;
