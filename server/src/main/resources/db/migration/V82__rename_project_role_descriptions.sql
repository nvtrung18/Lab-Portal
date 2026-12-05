-- Rename the two project levels shown to people: "Project Lead (1)" becomes "Senior Manager" and
-- "Project Lead (2)" becomes "Project Manager". Only the descriptions change; role names (codes) stay.
UPDATE roles SET description = 'Senior Manager: approves projects submitted by Project Managers'
WHERE name = 'PROJECT_APPROVER';

UPDATE roles SET description = 'Project Manager: may create projects and submit them for approval'
WHERE name = 'PROJECT_LEAD';
