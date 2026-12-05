import { ADMIN, FACILITY_MANAGER, LAB_HEAD, PROJECT_APPROVER, PROJECT_LEAD, ROOT } from '../../shared/constants/roles';

export type AssistantSuggestionKey =
  | 'assistant.suggestion.users'
  | 'assistant.suggestion.audit'
  | 'assistant.suggestion.policy'
  | 'assistant.suggestion.slots'
  | 'assistant.suggestion.booking'
  | 'assistant.suggestion.project'
  | 'assistant.suggestion.tasks'
  | 'assistant.suggestion.managed';

const ADMIN_ROLES: readonly string[] = [ADMIN, LAB_HEAD, ROOT];
const FACILITY_ROLES: readonly string[] = [FACILITY_MANAGER, LAB_HEAD];
const PROJECT_ROLES: readonly string[] = [PROJECT_LEAD, PROJECT_APPROVER];

/** Starter questions per role; the backend still decides what each user may actually read. */
export function suggestionKeysForRoles(roles: readonly string[] = []): AssistantSuggestionKey[] {
  const has = (group: readonly string[]) => roles.some((role) => group.includes(role));
  const keys: AssistantSuggestionKey[] = [];
  const adminTier = has(ADMIN_ROLES);
  if (adminTier) keys.push('assistant.suggestion.users', 'assistant.suggestion.audit');
  if (has(FACILITY_ROLES) || adminTier) keys.push('assistant.suggestion.managed');
  keys.push('assistant.suggestion.policy', 'assistant.suggestion.slots');
  // The admin tier only reads operations; research data follows project membership and leadership.
  if (!adminTier) keys.push('assistant.suggestion.booking');
  if (!adminTier || has(PROJECT_ROLES)) keys.push('assistant.suggestion.project', 'assistant.suggestion.tasks');
  return [...new Set(keys)].slice(0, 6);
}
