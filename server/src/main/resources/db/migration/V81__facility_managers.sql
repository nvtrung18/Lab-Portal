-- ============================================================
-- V81__facility_managers.sql
-- Quản lý CSVC: người phụ trách các module ngoài dự án (ca sử dụng, vệ sinh, check-in, phạt) của PTN ALELA Network.
-- Cấp bằng role FACILITY_MANAGER (V75); bảng này chỉ ghi lại admin nào đã gán để biết ai cần được báo.
-- ============================================================
CREATE TABLE facility_managers (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    assigned_by BIGINT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT fk_facility_manager_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_facility_manager_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id),
    CONSTRAINT uk_facility_manager_user UNIQUE (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Người đang là LAB_MANAGER (vai trò cũ, quản lý ca/vệ sinh/check-in) trở thành Quản lý CSVC.
INSERT INTO user_roles (user_id, role_id)
SELECT ur.user_id, fm.id
FROM user_roles ur
JOIN roles lm ON lm.id = ur.role_id AND lm.name = 'LAB_MANAGER'
JOIN roles fm ON fm.name = 'FACILITY_MANAGER';

INSERT INTO facility_managers (user_id, assigned_by)
SELECT ur.user_id, NULL
FROM user_roles ur
JOIN roles fm ON fm.id = ur.role_id AND fm.name = 'FACILITY_MANAGER';
