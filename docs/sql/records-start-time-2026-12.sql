-- 2026-12-10 后台「记录明细」页：按记录时间 start_time 做全局日期范围过滤 + 倒序分页
-- 现有 idx_records_baby_type_start_time 以 baby_id 打头，全局查询用不上；
-- idx_records_created_at 只覆盖看板聚合（按录入时间），不覆盖记录时间范围查询。
-- 生产库 DB_SYNCHRONIZE=false，实体上的 @Index 不会自动落地，部署含此功能的服务端前先执行本文件。
-- 对应实体：apps/server/src/modules/record/entities/record.entity.ts
--
-- 执行前先查现有索引：
--   SHOW INDEX FROM records;
-- 幂等说明：MySQL 的 ADD INDEX 不支持 IF NOT EXISTS，这里先查 information_schema 再决定是否执行，
-- 重复执行不会报错。当前 records 约 1.8 万行，INPLACE 在线 DDL，秒级完成。
--
-- 执行方式（服务器上）：
--   bash run-sql.sh docs/sql/records-start-time-2026-12.sql
-- 验证：
--   SHOW INDEX FROM records;  -- 确认出现 idx_records_start_time

SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'records' AND INDEX_NAME = 'idx_records_start_time'
);
SET @sql := IF(
  @idx = 0,
  'ALTER TABLE `records` ADD INDEX `idx_records_start_time` (`start_time`)',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
