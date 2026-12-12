import type { IScannerControls } from '@zxing/browser';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { CheckCircle2, Clock3, QrCode, ScanFace, X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Response } from '../../../shared/types';
import { queryKeys } from '../../../shared/api';
import { Badge, Button, CameraStage, EmptyState, ErrorState, Modal, PageHeader, ResponsiveTable } from '../../../shared/components';
import { usePortalBasePath } from '../../../shared/hooks';
import { translateBackendMessage, useI18n } from '../../../shared/i18n';
import { cameraErrorMessage } from '../../../shared/utils';
import { Avatar, DetailTabs, SectionCard } from '../../research/components/DetailKit';
import { useOperationalLogs } from '../../operations/hooks';
import type { FaceCheckinLog } from '../../operations/types';
import { ManagerFaceCheckinPanel } from '../../face/components/ManagerFaceCheckinPanel';
import { getFaceCheckinCandidates } from '../../face/api';
import type { BookingResponse } from '../api';
import { useConfirmCheckIn, useManualCheckIn, usePendingCheckinQrRequests, useReviewCheckinQrRequest } from '../hooks';
import { getCheckinQrReasonLabel } from '../utils';

type CheckinTab = 'QR' | 'FACE' | 'MANUAL';

const faceResultKeys: Record<string, string> = {
  SUCCESS: 'common.success',
  FAILED: 'operations.failed',
  DENIED: 'operations.denied',
};

const faceResultVariants: Record<string, 'success' | 'danger' | 'warning'> = {
  SUCCESS: 'success',
  FAILED: 'danger',
  DENIED: 'warning',
};

const faceFailureKeys: Record<string, string> = {
  NO_MATCH: 'operations.noMatch',
  NO_FACE: 'operations.noFace',
  MULTIPLE_FACES: 'operations.multipleFaces',
  LOW_QUALITY: 'operations.lowQuality',
  SPOOF_DETECTED: 'operations.spoofDetected',
  CHALLENGE_MISSING: 'face.challengeMissing',
  CHALLENGE_INVALID: 'face.challengeInvalid',
  CHALLENGE_FACE_INVALID: 'face.observationInvalid',
  CHALLENGE_START_NOT_FRONTAL: 'face.notFrontal',
  CHALLENGE_TURN_NOT_DETECTED: 'face.challengeInvalid',
  OBSERVATION_TOO_SHORT: 'face.observationTooShort',
  OBSERVATION_FACE_INVALID: 'face.observationInvalid',
  OBSERVATION_NOT_FRONTAL: 'face.notFrontal',
  OBSERVATION_NOT_LIVE: 'face.notLive',
  SERVICE_ERROR: 'operations.serviceError',
};

function getErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    const response = error.response?.data as Partial<Response<unknown>> | undefined;
    return translateBackendMessage(response?.message ?? response?.errors?.[0]) ?? fallback;
  }
  return translateBackendMessage(error instanceof Error ? error.message : null) ?? fallback;
}

export function CheckInPage() {
  const { locale, t } = useI18n();
  const portalBase = usePortalBasePath();
  const [activeTab, setActiveTab] = useState<CheckinTab>('FACE');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [qrCameraDialogOpen, setQrCameraDialogOpen] = useState(false);
  const [lastSuccess, setLastSuccess] = useState<{
    method: CheckinTab;
    bookingId: number;
    studentName?: string | null;
    booking?: BookingResponse;
  } | null>(null);
  const confirmCheckIn = useConfirmCheckIn();
  const manualCheckIn = useManualCheckIn();
  const qrRequests = usePendingCheckinQrRequests(activeTab === 'QR');
  const reviewQrRequest = useReviewCheckinQrRequest();
  const faceLogs = useOperationalLogs('face-checkins', {}, 0, 50);
  const candidates = useQuery({
    queryKey: queryKeys.face.checkinCandidates,
    queryFn: getFaceCheckinCandidates,
  });
  const [manualBookingId, setManualBookingId] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualError, setManualError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerControlsRef = useRef<IScannerControls | null>(null);
  const scannerSessionRef = useRef(0);
  const handledTokenRef = useRef(false);

  const stopCamera = () => {
    scannerSessionRef.current += 1;
    scannerControlsRef.current?.stop();
    scannerControlsRef.current = null;
    const video = videoRef.current;
    if (video?.srcObject instanceof MediaStream) {
      video.srcObject.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => stopCamera, []);

  const confirmToken = (value: string) => {
    const normalizedToken = value.trim();
    if (!normalizedToken) {
      setError(t('checkin.qrTokenRequired'));
      return;
    }

    setError('');
    setLastSuccess(null);
    confirmCheckIn.mutate(normalizedToken, {
      onSuccess: (result) => {
        setLastSuccess({ method: 'QR', bookingId: result.booking.id, booking: result.booking });
        setToken('');
        handledTokenRef.current = false;
      },
      onError: (submitError) => {
        setError(getErrorMessage(submitError, t('common.serverFailure')));
        handledTokenRef.current = false;
      },
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    confirmToken(token);
  };

  const startCamera = async () => {
    setCameraError('');
    setError('');
    setLastSuccess(null);
    handledTokenRef.current = false;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('checkin.cameraPermissionHint'));
      return;
    }

    try {
      setQrCameraDialogOpen(true);
      setIsCameraActive(true);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const session = scannerSessionRef.current + 1;
      scannerSessionRef.current = session;
      const video = videoRef.current;
      if (!video) {
        setCameraError(t('checkin.cameraNotFound'));
        setIsCameraActive(false);
        return;
      }
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 200 });
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        video,
        (result, _scanError, activeControls) => {
          if (scannerSessionRef.current !== session) {
            activeControls.stop();
            return;
          }
          const scannedToken = result?.getText().trim();
          if (!scannedToken || handledTokenRef.current) return;
          handledTokenRef.current = true;
          setToken(scannedToken);
          scannerSessionRef.current += 1;
          activeControls.stop();
          scannerControlsRef.current = null;
          setIsCameraActive(false);
          confirmToken(scannedToken);
        },
      );
      if (scannerSessionRef.current !== session) {
        controls.stop();
        return;
      }
      scannerControlsRef.current = controls;
    } catch (cameraError) {
      setCameraError(`${cameraErrorMessage(cameraError)} ${t('checkin.cameraManualHint')}`);
      stopCamera();
    }
  };

  const closeQrCameraDialog = () => {
    if (confirmCheckIn.isPending) return;
    stopCamera();
    setQrCameraDialogOpen(false);
    setCameraError('');
  };

  const handleManualCheckin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (Number(manualBookingId) <= 0 || !manualReason.trim()) {
      setManualError(t('checkin.manualReasonRequired'));
      return;
    }
    setManualError('');
    manualCheckIn.mutate(
      { bookingId: Number(manualBookingId), reason: manualReason.trim() },
      { onSuccess: (result) => {
        setLastSuccess({ method: 'MANUAL', bookingId: result.booking.id, booking: result.booking });
        setManualBookingId('');
        setManualReason('');
      } },
    );
  };

  const faceAttempts = (faceLogs.data?.items ?? []).filter(
    (item): item is FaceCheckinLog => 'method' in item && item.method === 'FACE',
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        actions={(
          <p className="inline-flex w-fit items-center gap-2 rounded-xl bg-teal-50 px-3 py-2 text-sm font-medium text-teal-900 dark:bg-teal-950/40 dark:text-teal-100">
            <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />{t('manager.checkinWindow')}
          </p>
        )}
        icon={ScanFace}
        title={t('checkin.title')}
      />

      <DetailTabs
        active={activeTab}
        label={t('checkin.managerTabs')}
        onChange={(id) => { stopCamera(); setActiveTab(id); }}
        tabs={[
          { value: 'FACE', label: t('checkin.tabFace') },
          { value: 'QR', label: t('checkin.tabQr') },
          { value: 'MANUAL', label: t('checkin.tabManual') },
        ]}
      />

      <div className="space-y-6">
        {lastSuccess ? (
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" role="status">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1"><p className="font-semibold">{t('checkin.successWithMethod', undefined, { method: lastSuccess.method === 'FACE' ? t('checkin.tabFace') : lastSuccess.method === 'QR' ? 'QR' : t('checkin.tabManual') })}</p><p className="mt-1">{t('checkin.successDetail', undefined, { bookingId: String(lastSuccess.bookingId), student: lastSuccess.studentName ?? lastSuccess.booking?.studentName ?? lastSuccess.booking?.studentEmail ?? `${t('common.user')} #${lastSuccess.booking?.userId ?? ''}` })}</p></div>
            <button aria-label={t('common.close')} className="-m-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:hover:bg-emerald-900/50" onClick={() => setLastSuccess(null)} type="button"><X aria-hidden="true" className="h-4 w-4" /></button>
          </div>
        ) : null}

        {activeTab === 'QR' ? <>
          <div className="grid items-stretch gap-5 lg:grid-cols-2">
            <SectionCard title={t('checkin.tabQr')}>
              <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
                <span aria-hidden="true" className="app-icon-badge flex h-14 w-14 items-center justify-center rounded-2xl"><QrCode className="h-7 w-7" /></span>
                <Button disabled={confirmCheckIn.isPending || isCameraActive} onClick={startCamera} type="button">
                  {isCameraActive ? t('checkin.scanningQr') : t('checkin.openQrCamera')}
                </Button>
              </div>
              {cameraError && !qrCameraDialogOpen ? <p className="mt-3 text-sm font-medium text-amber-700 dark:text-amber-300" role="alert">{cameraError}</p> : null}
            </SectionCard>

            <SectionCard title={t('checkin.fallbackCode')}>
              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="sr-only" htmlFor="checkin-token">{t('checkin.fallbackCode')}</label>
                <textarea
                  id="checkin-token"
                  className="min-h-32 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:ring-slate-700"
                  placeholder={t('checkin.tokenPlaceholder')}
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                />
                {error ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200" role="alert">{error}</div>
                ) : null}
                <Button className="w-full sm:w-auto" loading={confirmCheckIn.isPending} loadingText={t('checkin.confirming')} type="submit">{t('common.confirm')}</Button>
              </form>
            </SectionCard>
          </div>

          <SectionCard
            action={qrRequests.data?.length ? <Badge variant="warning">{qrRequests.data.length}</Badge> : undefined}
            title={t('checkin.qrPendingRequests')}
          >
            {qrRequests.isLoading ? <div aria-busy="true" className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /> : qrRequests.isError ? <ErrorState onRetry={() => void qrRequests.refetch()}>{t('checkin.qrLoadFailed')}</ErrorState> : !qrRequests.data?.length ? <EmptyState>{t('checkin.qrEmptyPending')}</EmptyState> : (
              <ul className="grid gap-3 lg:grid-cols-2">{qrRequests.data.map((request) => {
                const name = request.studentName ?? `${t('common.user')} #${request.studentId}`;
                return (
                  <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/10" key={request.requestId}>
                    <div className="flex items-start gap-3">
                      <Avatar name={name} />
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-slate-950 dark:text-white">{name}</p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{t('checkin.bookingLabel')} #{request.bookingId}</p>
                        <p className="mt-1 break-words text-sm text-slate-700 dark:text-slate-200">{t('checkin.reason')}: {getCheckinQrReasonLabel(request.fallbackReason, request.reason, locale)}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button disabled={reviewQrRequest.isPending} size="sm" variant="dangerOutline" onClick={() => reviewQrRequest.mutate({ requestId: request.requestId, approved: false })}>{t('common.reject')}</Button>
                      <Button disabled={reviewQrRequest.isPending} size="sm" onClick={() => reviewQrRequest.mutate({ requestId: request.requestId, approved: true })}>{t('checkin.approveAndIssueQr')}</Button>
                    </div>
                  </li>
                );
              })}</ul>
            )}
          </SectionCard>
        </> : null}

        {activeTab === 'FACE' ? <div className="space-y-6" role="tabpanel">
          <SectionCard title={t('face.managerResultTitle')}>
            <ManagerFaceCheckinPanel onCompleted={(result) => { if (result.bookingId !== null) setLastSuccess({ method: 'FACE', bookingId: result.bookingId, studentName: result.studentName }); void faceLogs.refetch(); }} />
          </SectionCard>
          <SectionCard
            action={<div className="flex flex-wrap gap-2"><Button size="sm" type="button" variant="outline" onClick={() => void faceLogs.refetch()}>{t('common.retry')}</Button><Link className="app-button app-button-outline inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[var(--lab-brand-radius)] border px-3 py-1 text-xs font-semibold" to={`${portalBase}/operational-logs`}>{t('checkin.viewAllLogs')}</Link></div>}
            title={t('checkin.recentFaceLogs')}
          >
          {faceLogs.isLoading ? <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /> : faceLogs.isError ? <ErrorState onRetry={() => void faceLogs.refetch()}>{t('checkin.logsLoadFailed')}</ErrorState> : faceAttempts.length === 0 ? <EmptyState>{t('checkin.logsEmpty')}</EmptyState> : (
            <>
              <div className="mt-4 space-y-3 md:hidden">
                {faceAttempts.map((attempt) => (
                  <article className="min-w-0 rounded-lg border border-slate-200 p-4 text-sm" key={attempt.id}>
                    <p className="break-words font-semibold text-slate-950">#{attempt.bookingId} · {attempt.studentName ?? `${t('common.user')} #${attempt.userId}`}</p>
                    <dl className="mt-3 space-y-2">
                      <div><dt className="text-slate-500">{t('operations.time')}</dt><dd className="mt-1 text-slate-800">{new Date(attempt.createdAt).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}</dd></div>
                      <div><dt className="text-slate-500">{t('operations.result')}</dt><dd className="mt-1"><Badge variant={faceResultVariants[attempt.result] ?? 'neutral'}>{t(faceResultKeys[attempt.result] ?? '', attempt.result)}</Badge></dd></div>
                      <div><dt className="text-slate-500">{t('operations.safeDetail')}</dt><dd className="mt-1 break-words text-slate-800">{attempt.failureReason ? t(faceFailureKeys[attempt.failureReason] ?? '', attempt.failureReason) : t('operations.noFailure')}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
              <ResponsiveTable className="mt-4 hidden md:block"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-normal text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"><tr><th className="px-4 py-3 font-semibold">{t('operations.time')}</th><th className="px-4 py-3 font-semibold">{t('operations.bookingId')}</th><th className="px-4 py-3 font-semibold">{t('layout.studentRole')}</th><th className="px-4 py-3 font-semibold">{t('operations.result')}</th><th className="px-4 py-3 font-semibold">{t('operations.safeDetail')}</th></tr></thead><tbody className="divide-y divide-slate-200">{faceAttempts.map((attempt) => <tr key={attempt.id}><td className="whitespace-nowrap px-4 py-3">{new Date(attempt.createdAt).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}</td><td className="px-4 py-3 font-medium">#{attempt.bookingId}</td><td className="px-4 py-3">{attempt.studentName ?? `${t('common.user')} #${attempt.userId}`}</td><td className="px-4 py-3"><Badge variant={faceResultVariants[attempt.result] ?? 'neutral'}>{t(faceResultKeys[attempt.result] ?? '', attempt.result)}</Badge></td><td className="px-4 py-3">{attempt.failureReason ? t(faceFailureKeys[attempt.failureReason] ?? '', attempt.failureReason) : t('operations.noFailure')}</td></tr>)}</tbody></table></ResponsiveTable>
            </>
          )}
          </SectionCard>
        </div> : null}

        {activeTab === 'MANUAL' ? <section className="app-surface-elevated rounded-2xl border-l-4 !border-l-amber-400 p-5 sm:p-6" role="tabpanel">
          <p className="text-sm font-semibold tracking-normal text-amber-700 dark:text-amber-300">{t('checkin.controlledFallback')}</p>
          <h2 className="mt-1 text-xl font-semibold text-slate-950 dark:text-white">{t('checkin.manualTitle')}</h2>
          {candidates.isError ? <ErrorState className="mt-5" onRetry={() => void candidates.refetch()}>{t('checkin.bookingWindowLoadFailed')}</ErrorState> : null}
          <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={handleManualCheckin}>
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2" htmlFor="manual-booking-id">{t('checkin.memberAndSession')}<select id="manual-booking-id" className="mt-2 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white" disabled={candidates.isLoading || candidates.isError} value={manualBookingId} onChange={(event) => setManualBookingId(event.target.value)}><option value="">{candidates.isLoading ? t('common.loading') : t('checkin.chooseBookingWindow')}</option>{candidates.data?.map((candidate) => <option key={candidate.bookingId} value={candidate.bookingId}>{candidate.studentName ?? candidate.studentEmail} — {new Date(candidate.startTime).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2" htmlFor="manual-checkin-reason">{t('checkin.manualReasonLabel')}<textarea id="manual-checkin-reason" className="mt-2 min-h-24 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white" maxLength={1000} value={manualReason} onChange={(event) => setManualReason(event.target.value)} /></label>
            {manualError ? <p className="text-sm font-medium text-red-700 sm:col-span-2" role="alert">{manualError}</p> : null}
            <Button className="sm:col-span-2 sm:justify-self-start" loading={manualCheckIn.isPending} loadingText={t('checkin.confirming')} type="submit" variant="danger">{t('checkin.confirmManual')}</Button>
          </form>
        </section> : null}
      </div>

      <Modal
        backdropBlur
        centered
        closeDisabled={confirmCheckIn.isPending}
        closeOnEscape
        isOpen={qrCameraDialogOpen}
        onClose={closeQrCameraDialog}
        size={lastSuccess?.method === 'QR' ? 'md' : 'xl'}
        title={lastSuccess?.method === 'QR' ? t('checkin.qrScanResult') : t('checkin.qrCameraTitle')}
      >
        {lastSuccess?.method === 'QR' ? (
          <div className="flex flex-col items-center py-8 text-center" role="status">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50 dark:bg-emerald-900/50 dark:text-emerald-300 dark:ring-emerald-950"><CheckCircle2 aria-hidden="true" className="h-10 w-10" /></span>
            <h3 className="mt-5 text-xl font-semibold text-slate-950 dark:text-white">{t('face.managerSuccessTitle')}</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t('checkin.successDetail', undefined, { bookingId: String(lastSuccess.bookingId), student: lastSuccess.booking?.studentName ?? lastSuccess.booking?.studentEmail ?? `${t('common.user')} #${lastSuccess.booking?.userId ?? ''}` })}</p>
            <Button className="mt-6" type="button" onClick={closeQrCameraDialog}>{t('common.confirm')}</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-center text-sm text-slate-600 dark:text-slate-300">{t('checkin.qrCameraSubtitle')}</p>
            <CameraStage
              active={isCameraActive || confirmCheckIn.isPending}
              error={cameraError || error || undefined}
              placeholder={<><QrCode aria-hidden="true" className="h-14 w-14" /><p className="text-sm">{t('checkin.cameraStopped')}</p></>}
              shape="square"
              status={confirmCheckIn.isPending ? t('checkin.qrReadConfirming') : isCameraActive ? t('checkin.searchingQr') : t('checkin.cameraStopped')}
              tone={confirmCheckIn.isPending ? 'busy' : 'guide'}
            >
              <video ref={videoRef} autoPlay controlsList="nodownload nofullscreen noremoteplayback" disablePictureInPicture muted playsInline aria-label={t('checkin.qrCameraTitle')} />
            </CameraStage>
            <div className="flex flex-wrap justify-end gap-2">
              {!isCameraActive && !confirmCheckIn.isPending ? <Button onClick={startCamera} type="button">{t('common.retry')}</Button> : null}
              <Button disabled={confirmCheckIn.isPending} onClick={closeQrCameraDialog} type="button" variant="secondary">{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
