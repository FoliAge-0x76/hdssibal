-- =============================================================================
-- event_requests 插入策略加固：修改 / 删除申请只能由该届主催（或管理员）提交
--
-- 背景：0003 的 event_requests_insert_own_pending 只校验了
-- `requester_id = auth.uid() and status = 'pending'`，没有限定 target_event_id 归谁所有。
-- 结果是任何登录用户都能替别人的活动提交「申请删除」——虽然要管理员审核通过才生效，
-- 但审核队列会被无关申请污染，也不符合 FR-6.1.2「主催可对已上架活动提交申请」。
--
-- 规则：
--   create                    任意登录用户都可提交（就是申请办新一届）
--   update / delete           必须 target_event_id 指向的活动 owner_id = auth.uid()
--   管理员                    不受限（控制台也能代主催提交）
--
-- 用 ALTER POLICY 原地改 WITH CHECK，不 DROP 重建：策略名与适用角色不变，迁移幂等。
-- =============================================================================

alter policy event_requests_insert_own_pending on public.event_requests
  with check (
    requester_id = auth.uid()
    and status = 'pending'
    and (
      public.is_admin()
      or kind = 'create'
      or exists (
        select 1 from public.events e
        where e.id = event_requests.target_event_id
          and e.owner_id = auth.uid()
      )
    )
  );
