import axios from 'axios';
import { Camera, CircleCheck, ScanFace, Shield, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { getStoredRole } from '../../../shared/api';
import { Badge, Button, CameraStage, ConfirmDialog, EmptyState, ErrorState, Modal } from '../../../shared/components';
import { translate, translateBackendMessage, useI18n } from '../../../shared/i18n';
import type { Response } from '../../../shared/types';
import { cameraErrorMessage, openCamera } from '../../../shared/utils';
import { useProfile } from '../../user/hooks';
import { getFaceGuidance, readFaceImage, startFaceChallenge } from '../api';
import { useFaceProfile, useFaceProfileActions, useFaceProfiles } from '../hooks';
import type { FaceChallenge, FaceGuidanceResult, FaceImageRequest } from '../types';

function errorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as Partial<Response<unknown>> | undefined;
    return translateBackendMessage(body?.message ?? body?.errors?.[0]) ?? translate('face.error');
  }
  return translateBackendMessage(error instanceof Error ? error.message : null) ?? translate('face.error');
}

type FacePosition = Pick<FaceGuidanceResult, 'centerX' | 'centerY' | 'faceWidthRatio' | 'faceHeightRatio'>;
type CapturePhase = 'IDLE' | 'FRONT' | 'LEFT_PREPARE' | 'LEFT_CAPTURE' | 'RIGHT_PREPARE' | 'RIGHT_CAPTURE' | 'COMPLETE';

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function readCameraFrame(video: HTMLVideoElement, maxWidth?: number, quality = 0.82) {
  const scale = maxWidth && video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error(translate('face.readCameraError')));
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise<Pick<FaceImageRequest, 'imageBase64' | 'contentType'>>((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error(translate('face.imageReadFailed')));
        return;
      }
      try {
        resolve(await readFaceImage(new File([blob], 'camera-face.jpg', { type: 'image/jpeg' })));
      } catch (error) {
        reject(error);
      }
    }, 'image/jpeg', quality);
  });
}

async function readChallengeFrames(video: HTMLVideoElement, onProgress: (captured: number) => void) {
  const frames: Array<Pick<FaceImageRequest, 'imageBase64' | 'contentType'>> = [];
  for (let index = 0; index < 6; index += 1) {
    await wait(450);
    frames.push(await readCameraFrame(video, undefined, 0.92));
    onProgress(index + 1);
  }
  return frames;
}

function isStablePosition(previous: FacePosition | null, current: FaceGuidanceResult) {
  if (!previous || previous.centerX === null || previous.centerY === null
      || previous.faceWidthRatio === null || previous.faceHeightRatio === null
      || current.centerX === null || current.centerY === null
      || current.faceWidthRatio === null || current.faceHeightRatio === null) return false;
  return Math.abs(previous.centerX - current.centerX) <= 0.025
    && Math.abs(previous.centerY - current.centerY) <= 0.025
    && Math.abs(previous.faceWidthRatio - current.faceWidthRatio) <= 0.035
    && Math.abs(previous.faceHeightRatio - current.faceHeightRatio) <= 0.035;
}

interface FaceProfilePageProps {
  embedded?: boolean;
}

export function FaceProfilePage({ embedded = false }: FaceProfilePageProps = {}) {
  const { locale, t } = useI18n();
  const isAdmin = getStoredRole()?.replace(/^ROLE_/, '') === 'ADMIN';
  const currentUser = useProfile();
  const hasActiveLabMembership = currentUser.data?.memberships?.some(
    (membership) => membership.status?.toUpperCase() === 'ACTIVE',
  ) ?? false;
  const [targetInput, setTargetInput] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState<'WITHDRAW_CONSENT' | 'REMOVE_PROFILE' | null>(null);
  const targetUserId = isAdmin && Number(targetInput) > 0 ? Number(targetInput) : null;
  const enabled = isAdmin ? targetUserId !== null : hasActiveLabMembership;
  const adminProfiles = useFaceProfiles(isAdmin);
  const { consent, profile } = useFaceProfile(targetUserId, enabled);
  const actions = useFaceProfileActions(targetUserId);
  const [image, setImage] = useState<(Awaited<ReturnType<typeof readFaceImage>>
    & Pick<FaceImageRequest, 'challengeToken' | 'challengeFrames' | 'sideImages'>) | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [localError, setLocalError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraDialogOpen, setCameraDialogOpen] = useState(false);
  const [faceSaveComplete, setFaceSaveComplete] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [guidance, setGuidance] = useState<FaceGuidanceResult | null>(null);
  const [stable, setStable] = useState(false);
  const [challenge, setChallenge] = useState<FaceChallenge | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturePhase, setCapturePhase] = useState<CapturePhase>('IDLE');
  const [turnCountdown, setTurnCountdown] = useState<number | null>(null);
  const [capturedChallengeFrames, setCapturedChallengeFrames] = useState(0);
  const previousPositionRef = useRef<FacePosition | null>(null);
  const stablePassesRef = useRef(0);
  const guidanceReadyRef = useRef(false);
  const captureCameraRef = useRef<() => void>(() => undefined);
  const capturingRef = useRef(false);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraActive]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  useEffect(() => {
    if (!cameraActive || !cameraReady) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    const evaluate = async () => {
      const video = videoRef.current;
      if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || capturingRef.current) {
        timer = window.setTimeout(evaluate, 800);
        return;
      }
      try {
        const result = await getFaceGuidance(targetUserId, await readCameraFrame(video, 640, 0.76));
        if (cancelled) return;
        const positionStable = isStablePosition(previousPositionRef.current, result);
        const serverChecksPassed = result.singleFace && result.faceInGuide && result.facingForward
          && result.landmarksVisible && result.lightingGood && result.sharpnessGood;
        previousPositionRef.current = result.singleFace ? result : null;
        guidanceReadyRef.current = serverChecksPassed && positionStable;
        stablePassesRef.current = guidanceReadyRef.current ? stablePassesRef.current + 1 : 0;
        setGuidance(result);
        setStable(positionStable);
        setLocalError('');
        if (stablePassesRef.current >= 3) setCountdown((current) => current ?? 3);
        if (!guidanceReadyRef.current) setCountdown(null);
      } catch (error) {
        if (cancelled) return;
        guidanceReadyRef.current = false;
        stablePassesRef.current = 0;
        previousPositionRef.current = null;
        setGuidance(null);
        setStable(false);
        setCountdown(null);
        setLocalError(errorMessage(error));
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(evaluate, 800);
        }
      }
    };
    void evaluate();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [cameraActive, cameraReady, targetUserId]);

  useEffect(() => {
    if (countdown === null || !cameraActive) return undefined;
    if (!guidanceReadyRef.current) {
      setCountdown(null);
      return undefined;
    }
    if (countdown === 0) {
      setCountdown(null);
      captureCameraRef.current();
      return undefined;
    }
    const timer = window.setTimeout(() => setCountdown((current) => current === null ? null : current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cameraActive, countdown]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const startCamera = async () => {
    setCameraDialogOpen(true);
    setFaceSaveComplete(false);
    setImage(null);
    setPreviewUrl('');
    try {
      streamRef.current = await openCamera('user');
      const nextChallenge = await startFaceChallenge(targetUserId);
      setChallenge(nextChallenge);
      actions.save.reset();
      setCameraReady(false);
      setGuidance(null);
      setStable(false);
      setCountdown(null);
      setCapturePhase('IDLE');
      setTurnCountdown(null);
      setCapturedChallengeFrames(0);
      previousPositionRef.current = null;
      stablePassesRef.current = 0;
      guidanceReadyRef.current = false;
      setCameraActive(true);
      setLocalError('');
    } catch (cameraError) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setChallenge(null);
      setLocalError(cameraErrorMessage(cameraError));
    }
  };

  const requestConsentAndOpenCamera = () => {
    if (consent.data?.status === 'GRANTED') {
      void startCamera();
      return;
    }
    if (!privacyAccepted) {
      setLocalError(t('face.profile.consentRequired'));
      return;
    }
    setLocalError('');
    actions.consent.mutate(
      { status: 'GRANTED' },
      { onSuccess: () => void startCamera() },
    );
  };

  const withdrawConsent = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
    setCameraDialogOpen(false);
    setCameraReady(false);
    setImage(null);
    setPreviewUrl('');
    setPrivacyAccepted(false);
    actions.consent.mutate(
      { status: 'WITHDRAWN' },
      { onSuccess: () => setPendingConfirmation(null) },
    );
  };

  const confirmFaceAction = () => {
    if (pendingConfirmation === 'WITHDRAW_CONSENT') {
      withdrawConsent();
    } else if (pendingConfirmation === 'REMOVE_PROFILE') {
      actions.remove.mutate(undefined, { onSuccess: () => setPendingConfirmation(null) });
    }
  };

  const captureCamera = () => {
    const video = videoRef.current;
    if (!video || !cameraReady || !guidanceReadyRef.current || video.videoWidth === 0 || capturingRef.current) {
      setLocalError(t('face.profile.captureRequirements'));
      return;
    }
    capturingRef.current = true;
    setCapturePhase('FRONT');
    setCapturedChallengeFrames(0);
    void (async () => {
      try {
        const result = await readCameraFrame(video, undefined, 0.92);
        setCapturePhase('LEFT_PREPARE');
        for (let remaining = 3; remaining > 0; remaining -= 1) {
          setTurnCountdown(remaining);
          await wait(1000);
        }
        setTurnCountdown(null);
        setCapturePhase('LEFT_CAPTURE');
        const leftFrames = await readChallengeFrames(video, (captured) => setCapturedChallengeFrames(captured));
        setCapturePhase('RIGHT_PREPARE');
        for (let remaining = 3; remaining > 0; remaining -= 1) {
          setTurnCountdown(remaining);
          await wait(1000);
        }
        setTurnCountdown(null);
        setCapturePhase('RIGHT_CAPTURE');
        const rightFrames = await readChallengeFrames(video, (captured) => setCapturedChallengeFrames(6 + captured));
        const challengeFrames = [...leftFrames.slice(-3), ...rightFrames.slice(-3)];
        setCapturePhase('COMPLETE');
        await wait(800);
        setImage({
          ...result,
          challengeToken: challenge?.challengeToken,
          challengeFrames,
          sideImages: [leftFrames[leftFrames.length - 1], rightFrames[rightFrames.length - 1]],
        });
        setPreviewUrl(`data:${result.contentType};base64,${result.imageBase64}`);
        streamRef.current?.getTracks().forEach((track) => track.stop());
        setCameraActive(false);
        setCameraReady(false);
        setGuidance(null);
        setStable(false);
        setCountdown(null);
        setLocalError('');
      } catch (error) {
        setLocalError(errorMessage(error));
      } finally {
        capturingRef.current = false;
        setCapturePhase('IDLE');
        setTurnCountdown(null);
      }
    })();
  };

  captureCameraRef.current = captureCamera;

  const saveCapturedFace = () => {
    if (!image) {
      setLocalError(t('face.profile.modalCameraSubtitle'));
      return;
    }
    setLocalError('');
    actions.save.mutate(
      { request: { ...image, livenessRequired: true }, update: Boolean(profile.data) },
      { onSuccess: () => setFaceSaveComplete(true) },
    );
  };

  const closeCameraDialog = () => {
    if (actions.save.isPending || capturingRef.current) return;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
    setCameraReady(false);
    setCameraDialogOpen(false);
    setGuidance(null);
    setCountdown(null);
    setLocalError('');
  };

  const mutationError = actions.consent.error ?? actions.save.error ?? actions.remove.error;
  const allConditionsPassed = Boolean(guidance?.singleFace && guidance.faceInGuide
    && guidance.facingForward && guidance.landmarksVisible && guidance.lightingGood
    && guidance.sharpnessGood && stable);
  const adjustmentInstruction = !cameraReady
    ? t('face.capturing')
    : !guidance?.singleFace
      ? guidance?.detectedFaces === 0 ? t('face.putOneFace') : t('face.multipleFaces')
      : !guidance.faceInGuide
        ? t('face.centerFace')
        : !guidance.facingForward || !guidance.landmarksVisible
          ? t('face.lookForward')
          : !guidance.lightingGood
            ? t('face.frontLighting')
            : !guidance.sharpnessGood || !stable
              ? t('face.keepStill')
              : t('face.ready');
  const captureInstruction = capturePhase === 'FRONT'
    ? t('face.profile.captureFront')
    : capturePhase === 'LEFT_PREPARE'
      ? t('face.profile.prepareLeft', undefined, { seconds: turnCountdown ?? 0 })
      : capturePhase === 'LEFT_CAPTURE'
        ? t('face.profile.captureLeft', undefined, { captured: capturedChallengeFrames })
        : capturePhase === 'RIGHT_PREPARE'
          ? t('face.profile.prepareRight', undefined, { seconds: turnCountdown ?? 0 })
          : capturePhase === 'RIGHT_CAPTURE'
            ? t('face.profile.captureRight', undefined, { captured: capturedChallengeFrames })
        : capturePhase === 'COMPLETE'
          ? t('face.profile.captureComplete')
          : adjustmentInstruction;
  return (
    <section className={embedded ? 'min-w-0 w-full' : 'mx-auto min-w-0 max-w-5xl'}>
      <header className="mb-4">
        <p className="flex items-center gap-2 text-sm font-semibold tracking-normal text-slate-500 dark:text-slate-400"><Shield aria-hidden="true" className="h-4 w-4" /> {t('face.profile.badge')}</p>
        {embedded ? <h2 className="mt-1 text-xl font-semibold text-slate-950 dark:text-white">{t('face.profile.title')}</h2> : <h1 className="mt-1 text-2xl font-semibold text-slate-950 dark:text-white">{t('face.profile.title')}</h1>}
      </header>

      {isAdmin ? (
        <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">{t('face.profile.adminProfiles')}</h2>
            </div>
            <label className="block w-full max-w-xs text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="face-target-user">
              {t('face.profile.targetUser')}
              <input id="face-target-user" className="mt-2 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-slate-950 dark:text-white" min={1} type="number" value={targetInput} onChange={(event) => setTargetInput(event.target.value)} />
            </label>
          </div>
          {adminProfiles.isLoading ? <div className="mt-4 h-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            : adminProfiles.isError ? <ErrorState className="mt-4" onRetry={() => void adminProfiles.refetch()}>{t('face.profile.loadProfilesFailed')}</ErrorState>
              : (adminProfiles.data?.length ?? 0) === 0 ? <EmptyState className="mt-4">{t('face.profile.emptyProfiles')}</EmptyState>
                : <div aria-label={t('face.profile.adminProfiles')} className="mt-4 max-w-full overscroll-x-contain overflow-x-auto" role="region" tabIndex={0}><table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b border-slate-200 text-xs font-semibold tracking-normal text-slate-600 dark:border-slate-700 dark:text-slate-300"><tr><th className="px-3 py-2">{t('face.profile.userId')}</th><th className="px-3 py-2">{t('face.profile.status')}</th><th className="px-3 py-2">{t('face.profile.model')}</th><th className="px-3 py-2">{t('face.profile.updated')}</th><th className="px-3 py-2 text-right">{t('face.profile.actions')}</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{adminProfiles.data?.map((item) => <tr className={targetUserId === item.userId ? 'bg-blue-50 dark:bg-blue-950/30' : ''} key={item.userId}><td className="px-3 py-3 font-semibold text-slate-950 dark:text-white">{item.userId}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{t(`face.profile.status.${item.status.toLowerCase()}`, item.status)}</td><td className="break-all px-3 py-3 text-slate-600 dark:text-slate-300">{item.embeddingModel}</td><td className="px-3 py-3 text-slate-600 dark:text-slate-300">{new Date(item.updatedAt).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}</td><td className="px-3 py-3 text-right"><Button type="button" variant="outline" onClick={() => setTargetInput(String(item.userId))}>{t('face.profile.manage')}</Button></td></tr>)}</tbody></table></div>}
        </section>
      ) : null}

      {!isAdmin && currentUser.isLoading ? <div className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" aria-label={t('face.profile.checkingAccess')} /> : !enabled ? <EmptyState>{isAdmin ? t('face.profile.adminTargetRequired') : t('face.profile.membershipRequired')}</EmptyState> : (
        <div>
          <section className="app-surface-elevated min-w-0 rounded-2xl p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3 text-lg font-semibold text-slate-950 dark:text-white">
                <span className="app-icon-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"><ScanFace aria-hidden="true" className="h-5 w-5" /></span>
                {t('face.profile.sample')}
              </h2>
              {profile.data ? <Badge variant="success">{t(`face.profile.status.${profile.data.status.toLowerCase()}`, profile.data.status)}</Badge> : !profile.isLoading && !profile.isError ? <Badge variant="warning">{t('face.profile.status.missing')}</Badge> : null}
            </div>
            {profile.isLoading ? <div className="mt-4 h-20 animate-pulse rounded bg-slate-100 dark:bg-slate-800" /> : profile.isError ? <ErrorState className="mt-4" onRetry={() => void profile.refetch()}>{t('face.profile.loadFailed')}</ErrorState> : (
              <div className="mt-4">
                {profile.data ? <div className="mb-4 break-words rounded-xl bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-300"><p className="break-all">{t('face.profile.model')}: {profile.data.embeddingModel}</p></div> : <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">{t('face.profile.notRegistered')}</p>}
                {consent.isLoading ? <div className="mb-4 h-28 animate-pulse rounded bg-slate-100 dark:bg-slate-800" aria-label={t('common.loading')} /> : consent.isError ? <ErrorState className="mb-4" onRetry={() => void consent.refetch()}>{t('face.profile.consentLoadFailed')}</ErrorState> : (
                  <div className={`mb-5 rounded-xl border p-4 ${consent.data?.status === 'GRANTED' ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40' : 'border-teal-200 bg-teal-50/70 dark:border-teal-900 dark:bg-teal-950/30'}`}>
                    <div className="flex items-start gap-3">
                      <Shield aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-950 dark:text-white">{t('face.profile.privacyStatus')}</h3>
                        {consent.data?.status === 'GRANTED' ? (
                          <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-200">{t('face.profile.consentGranted')}</p>
                        ) : (
                          <>
                            <p className="mt-1 text-sm leading-6 text-slate-700 dark:text-slate-200">{t('face.profile.consentQuestion')}</p>
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                              <li>{t('face.profile.consentCamera')}</li>
                              <li>{t('face.profile.consentStorage')}</li>
                              <li>{t('face.profile.consentWithdraw')}</li>
                            </ul>
                            <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-teal-200 bg-white p-3 text-sm font-medium text-slate-800 dark:border-teal-900 dark:bg-slate-900 dark:text-slate-100">
                              <input className="mt-0.5 h-5 w-5 shrink-0 accent-teal-600" type="checkbox" checked={privacyAccepted} onChange={(event) => { setPrivacyAccepted(event.target.checked); setLocalError(''); }} />
                              <span>{t('face.profile.consentCheckbox')}</span>
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button className="w-full sm:w-auto" type="button" variant={consent.data?.status === 'GRANTED' ? 'outline' : 'success'} disabled={consent.isLoading || consent.isError || (consent.data?.status !== 'GRANTED' && !privacyAccepted)} loading={actions.consent.isPending} loadingText={t('common.loading')} onClick={requestConsentAndOpenCamera}><Camera aria-hidden="true" className="h-4 w-4" /> {consent.data?.status === 'GRANTED' ? t('face.profile.openCamera') : t('face.profile.acceptAndOpenCamera')}</Button>
                  {profile.data ? <Button aria-label={t('face.profile.remove')} loading={actions.remove.isPending} variant="danger" onClick={() => setPendingConfirmation('REMOVE_PROFILE')}><Trash2 aria-hidden="true" className="h-4 w-4" /> {t('face.profile.remove')}</Button> : null}
                  {consent.data?.status === 'GRANTED' ? <Button type="button" loading={actions.consent.isPending} variant="outline" onClick={() => setPendingConfirmation('WITHDRAW_CONSENT')}>{t('face.profile.withdraw')}</Button> : null}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <Modal
        backdropBlur
        centered
        closeDisabled={actions.save.isPending || capturePhase !== 'IDLE'}
        closeOnEscape
        isOpen={cameraDialogOpen}
        onClose={closeCameraDialog}
        size={faceSaveComplete ? 'md' : 'xl'}
        title={faceSaveComplete ? t('face.profile.modalSavedTitle') : image && !cameraActive ? t('face.profile.modalReviewTitle') : t('face.profile.modalCameraTitle')}
      >
        {faceSaveComplete ? (
          <div className="flex flex-col items-center py-8 text-center" role="status">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CircleCheck aria-hidden="true" className="h-9 w-9" /></span>
            <h3 className="mt-4 text-xl font-semibold text-slate-950">{t('face.profile.saved')}</h3>
            <p className="mt-2 max-w-lg text-sm text-slate-600">{t('face.profile.savedDetail')}</p>
            <Button className="mt-6" type="button" onClick={closeCameraDialog}>{t('face.profile.finish')}</Button>
          </div>
        ) : image && !cameraActive ? (
          <div className="mx-auto max-w-2xl">
            <img alt={t('face.profile.capturedImageAlt')} className="aspect-[3/4] w-full rounded-md border border-slate-200 object-cover sm:aspect-video" src={previewUrl} />
            <div className="mt-4 flex items-start gap-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800" role="status"><CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>{t('face.profile.captured')}</span></div>
            {actions.save.error ? <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{errorMessage(actions.save.error)}</p> : null}
            <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
              <Button disabled={actions.save.isPending} type="button" variant="outline" onClick={() => void startCamera()}>{t('face.profile.retake')}</Button>
              <Button loading={actions.save.isPending} loadingText={t('common.loading')} type="button" onClick={saveCapturedFace}>{profile.data ? t('face.profile.updateSample') : t('face.profile.registerSample')}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <CameraStage
              active={cameraActive}
              error={localError || undefined}
              mirrored
              overlay={(
                <>
                  {countdown !== null ? <div aria-live="assertive" className="absolute inset-0 flex items-center justify-center"><span className="flex h-24 w-24 items-center justify-center rounded-full bg-slate-950/80 text-5xl font-bold text-white">{countdown || '✓'}</span></div> : null}
                  {cameraActive && cameraReady && allConditionsPassed && capturePhase === 'IDLE' ? <Button className="absolute right-3 top-3" type="button" onClick={captureCamera}>{t('face.profile.captureNow')}</Button> : null}
                </>
              )}
              placeholder={<><Camera aria-hidden="true" className="h-14 w-14" /><p className="text-sm">{t('face.profile.cameraNotReady')}</p></>}
              shape="oval"
              status={cameraActive ? captureInstruction : t('face.profile.cameraNotReady')}
              tone={capturePhase !== 'IDLE' ? 'busy' : allConditionsPassed ? 'ready' : 'guide'}
            >
              <video ref={videoRef} autoPlay controlsList="nodownload nofullscreen noremoteplayback" disablePictureInPicture muted playsInline aria-label={t('face.profile.liveCamera')} onLoadedMetadata={() => setCameraReady(true)} />
            </CameraStage>
            <div className="flex justify-end">
              <Button disabled={actions.save.isPending || capturePhase !== 'IDLE'} onClick={closeCameraDialog} type="button" variant="secondary">{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        confirmLabel={pendingConfirmation === 'REMOVE_PROFILE' ? t('face.profile.removeConfirmLabel') : t('face.profile.withdrawConfirmLabel')}
        isOpen={pendingConfirmation !== null}
        isPending={actions.remove.isPending || actions.consent.isPending}
        message={pendingConfirmation === 'REMOVE_PROFILE' ? t('face.profile.removeMessage') : t('face.profile.withdrawMessage')}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={confirmFaceAction}
        title={pendingConfirmation === 'REMOVE_PROFILE' ? t('face.profile.removeConfirm') : t('face.profile.withdrawConfirm')}
      />

      {!cameraDialogOpen && (localError || mutationError) ? <p className="mt-5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200" role="alert">{localError || errorMessage(mutationError)}</p> : null}
    </section>
  );
}
