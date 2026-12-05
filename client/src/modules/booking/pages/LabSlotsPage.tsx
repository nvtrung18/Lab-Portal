import { useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';

import { getManagedLabId } from '../../../shared/utils/membership';
import { Button, PageHeader } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import { DetailTabs } from '../../research/components/DetailKit';
import { CancelSlotModal, CreateSlotModal, SlotList } from '../components';
import { useCurrentUser } from '../../user/hooks';

export function LabSlotsPage() {
  const { t } = useI18n();
  const [view, setView] = useState<'active' | 'history'>('active');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [cancelSlotId, setCancelSlotId] = useState<number | null>(null);
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const managedLabId = getManagedLabId(currentUser);

  if (isLoadingUser) {
    return (
      <section aria-busy="true" className="space-y-6">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      </section>
    );
  }

  if (!managedLabId) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-slate-900 dark:text-amber-400">
        {t('layout.unassignedLab')}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        actions={(
          <Button className="w-full sm:w-auto" type="button" onClick={() => setIsCreateOpen(true)}>
            <Plus aria-hidden="true" className="h-4 w-4" /> {t('slots.create')}
          </Button>
        )}
        icon={CalendarDays}
        title={t('slots.manageTitle')}
      />

      <DetailTabs
        active={view}
        label={t('slots.tabs')}
        onChange={setView}
        tabs={[
          { value: 'active', label: t('slots.active') },
          { value: 'history', label: t('bookings.history') },
        ]}
      />

      <div role="tabpanel">
        <SlotList labId={managedLabId} canCreate mode="manager" view={view} onCancelSlot={setCancelSlotId} />
      </div>
      <CreateSlotModal
        labId={managedLabId}
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
      />
      <CancelSlotModal
        labId={managedLabId}
        slotId={cancelSlotId}
        isOpen={Boolean(cancelSlotId)}
        onClose={() => setCancelSlotId(null)}
      />
    </section>
  );
}
