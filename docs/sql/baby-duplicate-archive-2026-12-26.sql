-- 单次数据修复。仅限已核对的 32 个 ID，归档无业务关联的 27 份重复档案。
-- 在仓库根目录用 bash run-sql.sh 执行。MySQL 8.0.16+，任一 CHECK 失败即中止并回滚。
CREATE TABLE IF NOT EXISTS babies_archive_20261226 LIKE babies;
CREATE TEMPORARY TABLE repair_guard (
  step VARCHAR(48) PRIMARY KEY,
  passed TINYINT NOT NULL CHECK (passed = 1)
);
CREATE TEMPORARY TABLE repair_batch LIKE babies;
SET SESSION group_concat_max_len = 8192;
SET SESSION innodb_lock_wait_timeout = 5;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;

INSERT INTO repair_guard SELECT 'empty_archive', COUNT(*) = 0 FROM babies_archive_20261226;
INSERT INTO repair_batch
SELECT b.* FROM babies b
WHERE b.created_at >= '2026-12-26 13:10:00' AND b.created_at < '2026-12-26 14:15:00'
  AND b.name = '宝宝'
FOR UPDATE;

-- 不把用户或宝宝 ID 写进仓库。名单、分组或资料发生变化时，停止归档。
INSERT INTO repair_guard
SELECT 'verified_batch', COUNT(*) = 32 AND COUNT(DISTINCT user_id) = 5
  AND COUNT(DISTINCT birthday, gender) = 1 AND SUM(updated_at <> created_at) = 0
  AND SHA2(GROUP_CONCAT(id ORDER BY id SEPARATOR ','), 256)
    = '81354e03f83b3044116f5e3f30f44cf434bbdf998edabea5b4566367c5a6c4eb'
FROM repair_batch;

-- 如出现新的业务关联，整批停下重新核对。疫苗计划另行处理，绝不触发级联删除。
INSERT INTO repair_guard
SELECT 'no_other_links', COUNT(*) = 0 FROM repair_batch b
WHERE EXISTS (SELECT 1 FROM baby_care_guides x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM baby_care_items x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM baby_milestones x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM expense_budgets x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM expenses x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM family_invites x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM family_members x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM moments x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM photos x WHERE x.baby_id = b.id)
   OR EXISTS (SELECT 1 FROM records x WHERE x.baby_id = b.id);

CREATE TEMPORARY TABLE repair_rank AS
SELECT b.id, b.user_id, COUNT(v.id) AS plans,
       ROW_NUMBER() OVER (PARTITION BY b.user_id ORDER BY COUNT(v.id) DESC, b.created_at, b.id) AS pos
FROM repair_batch b LEFT JOIN vaccine_plans v ON v.baby_id = b.id
GROUP BY b.id, b.user_id, b.created_at;

INSERT INTO repair_guard
SELECT 'keep_all_plans', SUM(pos = 1) = 5 AND SUM(plans > 0) = 2 AND SUM(plans) = 6
       AND SUM(pos > 1 AND plans > 0) = 0
FROM repair_rank;

INSERT INTO babies_archive_20261226
SELECT b.* FROM repair_batch b JOIN repair_rank r ON r.id = b.id WHERE r.pos > 1 AND r.plans = 0;
INSERT INTO repair_guard SELECT 'archived', COUNT(*) = 27 FROM babies_archive_20261226;

DELETE b FROM babies b
JOIN babies_archive_20261226 a ON a.id = b.id
JOIN repair_rank r ON r.id = b.id
WHERE r.pos > 1 AND NOT EXISTS (SELECT 1 FROM vaccine_plans v WHERE v.baby_id = b.id);
SET @moved = ROW_COUNT();
INSERT INTO repair_guard
SELECT 'kept_one_each', @moved = 27 AND COUNT(*) = 5 AND COUNT(DISTINCT b.user_id) = 5
FROM babies b JOIN repair_rank r ON r.id = b.id;
INSERT INTO repair_guard
SELECT 'plans_intact', COUNT(*) = 6 AND COUNT(DISTINCT v.baby_id) = 2
FROM vaccine_plans v JOIN babies b ON b.id = v.baby_id JOIN repair_rank r ON r.id = b.id;
COMMIT;

SELECT @moved AS archived, COUNT(*) AS kept, COUNT(DISTINCT b.user_id) AS accounts
FROM babies b JOIN repair_rank r ON r.id = b.id;
