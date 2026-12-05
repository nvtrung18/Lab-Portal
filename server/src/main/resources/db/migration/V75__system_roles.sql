-- ============================================================
-- V75__system_roles.sql
-- Phân quyền theo spec docs/architecture/Phan-quyen-Lab-Portal.md:
-- thêm các role hệ thống mới. Role STUDENT được giữ làm role cơ bản
-- của người dùng (Guest/Member được suy ra từ membership dự án).
-- ============================================================
INSERT INTO roles (name, description, active, deleted, created_at, updated_at) VALUES
    ('ROOT',             'Root account: only grants the ADMIN role and assigns the Lab Head',        TRUE, FALSE, NOW(6), NOW(6)),
    ('LAB_HEAD',         'Lab Head (Admin 1): admin who also assigns the system-wide Project Approver', TRUE, FALSE, NOW(6), NOW(6)),
    ('PROJECT_APPROVER', 'Project Lead (1): approves projects submitted by Project Leads (2)',       TRUE, FALSE, NOW(6), NOW(6)),
    ('PROJECT_LEAD',     'Project Lead (2): may create projects and submit them for approval',       TRUE, FALSE, NOW(6), NOW(6)),
    ('FACILITY_MANAGER', 'Facility manager (CSVC): manages shifts, cleaning and check-in',           TRUE, FALSE, NOW(6), NOW(6));
