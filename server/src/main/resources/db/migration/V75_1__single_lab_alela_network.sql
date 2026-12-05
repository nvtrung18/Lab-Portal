-- ============================================================
-- V75_1__single_lab_alela_network.sql
-- Hệ thống chỉ còn MỘT PTN duy nhất: "ALELA Network".
-- Giữ lại dòng laboratories có id nhỏ nhất (tạo mới nếu chưa có), chuyển mọi dữ liệu
-- gắn lab_id về dòng đó, rồi xoá các PTN còn lại.
-- ============================================================

INSERT INTO laboratories (lab_name, description, location, capacity, status, active, deleted, created_at, updated_at)
SELECT 'ALELA Network', 'PTN ALELA Network', 'ALELA Network', 1, 'AVAILABLE', TRUE, FALSE, NOW(6), NOW(6)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM laboratories WHERE deleted = FALSE);

SET @alela_lab_id := (SELECT MIN(id) FROM laboratories WHERE deleted = FALSE);

-- Dữ liệu không thể gộp theo unique key / sẽ bị bỏ ở các giai đoạn sau: xoá của các PTN khác.
DELETE FROM laboratory_allowed_networks WHERE laboratory_id <> @alela_lab_id;
DELETE FROM memberships                 WHERE lab_id <> @alela_lab_id;

-- Dữ liệu còn lại: chuyển về PTN ALELA Network.
UPDATE applications               SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE time_slots                 SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE bookings                   SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE penalties                  SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE research_groups            SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE research_topics            SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE projects                   SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE research_projects          SET lab_id = @alela_lab_id WHERE lab_id <> @alela_lab_id;
UPDATE ai_conversation            SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE ai_usage_log               SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE ai_rag_document            SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE ai_rag_chunk               SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE face_checkin_log           SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;
UPDATE student_self_checkin_log   SET lab_id = @alela_lab_id WHERE lab_id IS NOT NULL AND lab_id <> @alela_lab_id;

DELETE FROM laboratories WHERE id <> @alela_lab_id;

UPDATE laboratories
SET lab_name = 'ALELA Network',
    active   = TRUE,
    deleted  = FALSE,
    updated_at = NOW(6)
WHERE id = @alela_lab_id;
