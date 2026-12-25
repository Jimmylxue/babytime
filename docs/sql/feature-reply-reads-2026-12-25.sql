-- 每个用户每条需求仅保留最后看过的回复版本，历史回复按参与时间自然进入未读。
CREATE TABLE IF NOT EXISTS feature_request_reply_reads (
  user_id varchar(36) NOT NULL,
  request_id varchar(36) NOT NULL,
  reply_updated_at datetime(6) NOT NULL,
  PRIMARY KEY (user_id, request_id),
  KEY idx_reply_reads_request (request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
