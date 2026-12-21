-- 宝宝照护说明：家庭共享，按版本号防止多人编辑相互覆盖。
-- 生产先备份，再执行 bash run-sql.sh docs/sql/care-guide-2026-12.sql
CREATE TABLE IF NOT EXISTS `baby_care_guides` (
  `baby_id` varchar(255) NOT NULL,
  `content` text NOT NULL,
  `version` int NOT NULL DEFAULT 1,
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`baby_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 家庭待办与补货清单；逐条更新，避免家人并发操作互相覆盖。
CREATE TABLE IF NOT EXISTS `baby_care_items` (
  `id` varchar(36) NOT NULL,
  `baby_id` varchar(255) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `title` varchar(100) NOT NULL,
  `done` tinyint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_care_items_baby` (`baby_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
