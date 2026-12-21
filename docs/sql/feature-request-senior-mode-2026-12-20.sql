-- 将 2026-12-07 的客服反馈作为历史需求展示，不关联用户账号或公开 OpenID。
-- 固定 ID 防止重复插入；历史整理记录使用专用作者标识，不伪造用户或附议。
INSERT INTO `feature_requests`
  (`id`, `author_user_id`, `category`, `title`, `content`, `status`,
   `official_reply`, `reply_updated_at`, `created_at`, `updated_at`)
SELECT 'b96a7f38-d003-40c7-89a5-2c7953f0c4e1', 'historical-feedback',
       'improvement', '希望增加大字模式，方便长辈使用',
       '用户曾反馈字体太小，家里的老人看不清，希望能把字体放大。',
       'shipped',
       '感谢反馈！大字模式已经做好，可在「我的 → 通用 → 大字模式」开启；未登录时也可以在「我的」页面开启。',
       CURRENT_TIMESTAMP(6), '2026-12-07 09:36:00', CURRENT_TIMESTAMP(6)
WHERE NOT EXISTS (
  SELECT 1 FROM `feature_requests` WHERE `id` = 'b96a7f38-d003-40c7-89a5-2c7953f0c4e1'
);
