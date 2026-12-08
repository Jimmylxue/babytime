-- 2026-12-07 站内信（消息中心）
-- 背景：公告从「首页弹一次」升级为消息中心 —— 全部公告可查历史、每条可配置是否弹窗强提醒、
--       已读状态改由服务端按用户记录（多端同步、未读数准确）。
-- 生产库 DB_SYNCHRONIZE=false 不会自动加列/建表，部署含此功能的服务端前先执行本文件。
-- 对应实体：apps/server/src/modules/announcement/entities/announcement.entity.ts（加列）
--           apps/server/src/modules/announcement/entities/user-announcement-read.entity.ts（新表）
-- 执行方式（服务器上）：
--   bash backup-db.sh pre-deploy
--   bash run-sql.sh docs/sql/message-center-2026-12.sql
-- 验证：SHOW COLUMNS FROM announcements LIKE 'force_popup';
--       SHOW CREATE TABLE user_announcement_reads\G

-- 1/3 announcements 加 force_popup 列（MySQL 不支持 ADD COLUMN IF NOT EXISTS，需先预检）
-- 预检：SHOW COLUMNS FROM `announcements` LIKE 'force_popup';
--   仅当上面无结果时才执行下面的 ALTER；若已存在则跳过（重复执行报 Duplicate column name 时
--   确认列已存在后，用 bash run-sql.sh --mark docs/sql/message-center-2026-12.sql 登记即可）。
-- 存量公告默认 force_popup=1（弹窗强提醒），由下面第 3 步统一收敛为「只有最新一条」。
ALTER TABLE `announcements`
  ADD COLUMN `force_popup` tinyint(1) NOT NULL DEFAULT 1 COMMENT '是否弹窗强提醒（全局仅一条启用公告可开）';

-- 2/3 用户已读记录表（幂等，重复执行安全）
CREATE TABLE IF NOT EXISTS `user_announcement_reads` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` varchar(64) NOT NULL COMMENT '用户 ID',
  `announcement_id` varchar(64) NOT NULL COMMENT '公告 ID',
  `read_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '已读时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_announcement` (`user_id`, `announcement_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='站内信已读记录';

-- 3/3 弹窗强提醒互斥：全局只保留最新一条「启用」公告的强提醒，其余关闭
-- 幂等：重复执行结果一致（最新启用公告=1，其余=0）；后台再次开启强提醒时服务端会自动互斥替换
UPDATE `announcements` a
LEFT JOIN (
  SELECT `id` FROM `announcements`
  WHERE `is_active` = 1
  ORDER BY `published_at` DESC, `id` DESC
  LIMIT 1
) keep ON keep.`id` = a.`id`
SET a.`force_popup` = IF(keep.`id` IS NULL, 0, 1);
