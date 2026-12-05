-- Everyone who leads a project (projects.manager_id) must hold the PROJECT_LEAD role, otherwise the research
-- screens and the create/submit endpoints answer 403 for them. V77 converted the projects but did not grant the
-- role to every manager, so grant it here. Re-running is harmless (INSERT IGNORE on the (user_id, role_id) key).
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT DISTINCT p.manager_id, r.id
FROM projects p
JOIN roles r ON r.name = 'PROJECT_LEAD'
WHERE p.manager_id IS NOT NULL
  AND p.deleted = FALSE;
