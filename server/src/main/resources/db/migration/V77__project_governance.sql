-- ============================================================
-- V77__project_governance.sql
-- Luồng duyệt dự án, thư ký dự án và thành viên dự án (spec Phan-quyen-Lab-Portal.md).
-- ============================================================

ALTER TABLE projects
    ADD COLUMN approval_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN rejection_reason TEXT NULL,
    ADD COLUMN submitted_at TIMESTAMP(6) NULL,
    ADD COLUMN reviewed_by BIGINT NULL,
    ADD COLUMN reviewed_at TIMESTAMP(6) NULL,
    ADD COLUMN approved_at TIMESTAMP(6) NULL,
    ADD COLUMN secretary_id BIGINT NULL,
    ADD CONSTRAINT fk_project_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id),
    ADD CONSTRAINT fk_project_secretary FOREIGN KEY (secretary_id) REFERENCES users (id),
    ADD INDEX idx_project_approval_status (approval_status),
    ADD INDEX idx_project_secretary (secretary_id);

-- Dự án đã có trước khi có luồng duyệt được coi là đã duyệt để không làm mất dữ liệu đang dùng.
UPDATE projects SET approval_status = 'APPROVED', approved_at = NOW(6);
UPDATE projects SET status = 'PLANNED' WHERE status = 'WAITING_REVIEW';

CREATE TABLE project_members (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    project_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    source VARCHAR(30) NOT NULL,
    added_by BIGINT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT fk_project_member_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
    CONSTRAINT fk_project_member_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_project_member_added_by FOREIGN KEY (added_by) REFERENCES users (id),
    CONSTRAINT uk_project_member UNIQUE (project_id, user_id),
    INDEX idx_project_member_project (project_id),
    INDEX idx_project_member_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Thành viên nhóm hiện có trở thành thành viên của dự án chứa nhóm đó.
INSERT INTO project_members (project_id, user_id, source, added_by, created_at, updated_at, active, deleted)
SELECT g.project_id, gm.user_id, 'ADMIN_ASSIGNMENT', NULL, NOW(6), NOW(6), TRUE, FALSE
FROM group_members gm
JOIN research_groups g ON g.id = gm.group_id
WHERE g.project_id IS NOT NULL AND gm.active = TRUE AND gm.deleted = FALSE
GROUP BY g.project_id, gm.user_id;

-- Bảng của entity ResearchProject không còn code dùng.
DROP TABLE IF EXISTS research_projects;
