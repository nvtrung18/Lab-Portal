-- STUDENT is the base role of every registered user; Guest/Member is derived from project membership.
-- Accounts that came from the old LAB_MANAGER model (facility managers, project leads, the project approver) were
-- seeded without it, so the member screens (my sessions, penalties, my cleaning duties, reports) answered 403 for
-- them. Give the base role to every such account. Re-running is harmless (INSERT IGNORE on the primary key).
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT DISTINCT ur.user_id, student.id
FROM user_roles ur
JOIN roles staff ON staff.id = ur.role_id
JOIN roles student ON student.name = 'STUDENT'
WHERE staff.name IN ('LAB_MANAGER', 'FACILITY_MANAGER', 'PROJECT_LEAD', 'PROJECT_APPROVER');
