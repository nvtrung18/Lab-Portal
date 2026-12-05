-- ============================================================
-- V76__seed_root_and_demo_roles.sql (LOCAL ONLY)
-- Tài khoản demo cho mô hình phân quyền mới. Mật khẩu: "admin123" (cùng hash với V2).
-- Không đặt file này trong db/migration vì production không được có tài khoản mặc định.
-- ============================================================
INSERT INTO users (email, username, password, full_name, phone, status, active, deleted, created_at, updated_at) VALUES
    ('root@labportal.local',      'root',      '$2a$12$LJ3m4ysWnOKRDjey0vKO4.OGaqJDvATqhMJYVRuBjRaC.3mKHaOFa', 'Root Account',     NULL, 'ACTIVE', TRUE, FALSE, NOW(6), NOW(6)),
    ('labhead@labportal.local',   'labhead',   '$2a$12$LJ3m4ysWnOKRDjey0vKO4.OGaqJDvATqhMJYVRuBjRaC.3mKHaOFa', 'Lab Head',         NULL, 'ACTIVE', TRUE, FALSE, NOW(6), NOW(6)),
    ('approver@labportal.local',  'approver',  '$2a$12$LJ3m4ysWnOKRDjey0vKO4.OGaqJDvATqhMJYVRuBjRaC.3mKHaOFa', 'Project Lead (1)',  NULL, 'ACTIVE', TRUE, FALSE, NOW(6), NOW(6));

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'root' AND r.name = 'ROOT';

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'labhead' AND r.name IN ('ADMIN', 'LAB_HEAD');

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'approver' AND r.name IN ('STUDENT', 'PROJECT_APPROVER');
