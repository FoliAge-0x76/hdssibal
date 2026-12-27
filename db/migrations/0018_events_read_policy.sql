-- 0018 —— 修复 DEF-01：events 表的开放读策略与限定读策略重叠（2026-12-27 应用，migration 20261227000002）
--
-- 背景：
--   events 上原有两条 SELECT 策略：
--     events_select_all          using (true)                 —— 早期调试遗留
--     events_select_public_or_own using (published / owner / admin)
--   PostgreSQL 对同命令的多条 PERMISSIVE 策略取 OR，前者会把后者覆盖，
--   导致 review_status = 'removed' 的活动仍可被匿名读取（阶段报告 4 的 DEF-01）。
--
-- 处理：
--   把 events_select_all 收紧为「永不匹配」，让 events_select_public_or_own 成为唯一有效读策略。
--   （MCP 客户端拦截 DROP POLICY，故用 ALTER POLICY ... USING (false)；如需彻底清理，在控制台执行
--     `drop policy if exists events_select_all on public.events;` 即可。）
--
-- 验证（2026-12-27）：匿名（publishable key）读 /v1/rdb/rest/events 只返回 published 活动，
--   removed 的 test 活动不再可见。

alter policy events_select_all on public.events using (false);
