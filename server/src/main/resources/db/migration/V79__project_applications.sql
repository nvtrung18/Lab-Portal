-- ============================================================
-- V79__project_applications.sql
-- Đơn ứng tuyển nay xin vào một DỰ ÁN (không còn xin vào PTN), do trưởng dự án duyệt hoặc từ chối kèm lý do.
-- Đơn demo gắn với PTN không còn nghĩa nên bị xoá.
-- Bảng memberships được giữ nguyên nhưng không còn được ghi: thành viên suy ra từ project_members.
-- ============================================================

DELETE FROM applications;

ALTER TABLE applications DROP FOREIGN KEY fk_app_lab;
ALTER TABLE applications DROP COLUMN lab_id;

ALTER TABLE applications
    ADD COLUMN project_id BIGINT NOT NULL,
    ADD COLUMN rejection_reason TEXT NULL,
    ADD COLUMN reviewed_by BIGINT NULL,
    ADD COLUMN reviewed_at TIMESTAMP(6) NULL,
    ADD CONSTRAINT fk_app_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_app_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id),
    ADD INDEX idx_app_project (project_id);
