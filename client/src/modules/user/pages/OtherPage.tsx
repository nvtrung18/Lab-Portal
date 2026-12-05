import { Building2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { PageHeader } from '../../../shared/components';
import { MyCleaningTasks, SlotList } from '../../booking/components';
import { getActiveMemberships, getMembershipLabId } from '../../../shared/utils/membership';
import { useI18n } from '../../../shared/i18n';
import { useCurrentUser } from '../hooks';

const ACTIVE_LAB_STORAGE_KEY = 'student.activeLabId';

export function OtherPage() {
  const { t } = useI18n();
  const { data: currentUser, isLoading } = useCurrentUser();
  const activeMemberships = useMemo(
    () => getActiveMemberships(currentUser),
    [currentUser],
  );
  const activeMembershipLabIds = useMemo(
    () =>
      activeMemberships
        .map(getMembershipLabId)
        .filter((labId): labId is number => Boolean(labId)),
    [activeMemberships],
  );
  const [activeLabId, setActiveLabId] = useState<number | null>(null);

  useEffect(() => {
    if (!activeMembershipLabIds.length) {
      setActiveLabId(null);
      return;
    }

    const storedLabId = Number(localStorage.getItem(ACTIVE_LAB_STORAGE_KEY));
    const nextLabId = activeMembershipLabIds.includes(storedLabId)
      ? storedLabId
      : activeMembershipLabIds[0];

    setActiveLabId(nextLabId);
  }, [activeMembershipLabIds]);

  useEffect(() => {
    if (activeLabId) {
      localStorage.setItem(ACTIVE_LAB_STORAGE_KEY, String(activeLabId));
    }
  }, [activeLabId]);


  if (isLoading) {
    return (
      <section className="app-surface-elevated rounded-lg border border-slate-200 p-4 shadow-sm sm:p-6" aria-label={t('common.loading')}>
        <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 h-24 animate-pulse rounded bg-slate-100" />
      </section>
    );
  }

  if (!activeMemberships.length) {
    return (
      <section className="app-surface-elevated rounded-xl border border-slate-200 p-4 text-sm text-slate-600 shadow-sm dark:border-slate-800 dark:text-slate-300 sm:p-6">
        {t('myLab.noMembership')}
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <PageHeader icon={Building2} title={t('myLab.title')} />

      <div>
        <h2 className="mb-4 text-lg font-semibold text-slate-950 dark:text-white">{t('myLab.slots')}</h2>
        <SlotList labId={activeLabId} mode="student" readonly />
      </div>

      <MyCleaningTasks />
    </section>
  );
}
