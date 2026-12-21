-- 公共需求征集：公开浏览、登录提交/附议、后台更新状态与官方回复。
-- 生产先做快照，再由 run-sql.sh 执行。执行后确认表存在与迁移已登记。
CREATE TABLE IF NOT EXISTS `feature_requests` (
  `id` varchar(36) NOT NULL,
  `author_user_id` varchar(36) NOT NULL,
  `category` varchar(16) NOT NULL,
  `title` varchar(60) NOT NULL,
  `content` text NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'evaluating',
  `official_reply` text NULL,
  `reply_updated_at` datetime(6) NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_feature_requests_status_created` (`status`, `created_at`),
  KEY `idx_feature_requests_author` (`author_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `feature_request_votes` (
  `id` varchar(36) NOT NULL,
  `request_id` varchar(36) NOT NULL,
  `user_id` varchar(36) NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_feature_request_votes_request_user` (`request_id`, `user_id`),
  KEY `idx_feature_request_votes_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
