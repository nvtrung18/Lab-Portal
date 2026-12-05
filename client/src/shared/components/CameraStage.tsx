import type { ReactNode } from 'react';

export type CameraStageTone = 'guide' | 'ready' | 'busy' | 'error';

interface CameraStageProps {
  /** The `<video>` element, or nothing while the camera is still opening. */
  children?: ReactNode;
  /** Shown instead of the video until the camera is running. */
  placeholder: ReactNode;
  active: boolean;
  /** What to draw over the picture: a face oval or a square QR frame. */
  shape: 'oval' | 'square';
  /** Live instruction under the picture ("Move closer", "Searching for a QR code"). */
  status: string;
  tone: CameraStageTone;
  /** Camera or scan problem, shown on top of the picture. */
  error?: string;
  /** Steps of a timed capture, e.g. 3 of 6 frames. */
  progress?: { current: number; total: number } | null;
  /** The picture is mirrored for a face (like a mirror) and not for a QR code. */
  mirrored?: boolean;
  /** Anything laid over the picture, e.g. a countdown or a "capture now" button. */
  overlay?: ReactNode;
}

const TONE_CLASSES: Record<CameraStageTone, { frame: string; pill: string }> = {
  guide: { frame: 'border-white/90', pill: 'bg-slate-950/80 text-white' },
  ready: { frame: 'border-emerald-300', pill: 'bg-emerald-600/95 text-white' },
  busy: { frame: 'border-sky-300', pill: 'bg-sky-600/95 text-white' },
  error: { frame: 'border-rose-400', pill: 'bg-rose-700/95 text-white' },
};

/** The camera picture of a check-in dialog: a guide frame, a live status line and a problem banner. */
export function CameraStage({ children, placeholder, active, shape, status, tone, error, progress, mirrored = false, overlay }: CameraStageProps) {
  const classes = TONE_CLASSES[error ? 'error' : tone];
  const guide = shape === 'oval'
    // `rounded-full` (not an arbitrary radius): the theme squares every other rounded box.
    // Sized by height (3:4) so the oval stays an oval in a tall phone, a wide laptop or a short landscape window.
    ? 'left-1/2 top-[5%] bottom-[17%] aspect-[3/4] -translate-x-1/2 rounded-full'
    : 'left-1/2 top-1/2 aspect-square w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-3xl sm:w-[46%]';

  return (
    <div className="mx-auto w-full max-w-2xl">
      {/* dvh cap: the picture never outgrows a short phone in landscape or a browser with a tall address bar. */}
      <div className="camera-stage relative aspect-[3/4] max-h-[calc(100dvh-14rem)] min-h-40 w-full overflow-hidden rounded-2xl bg-slate-950 shadow-lg ring-1 ring-slate-900/10 sm:aspect-[4/3]">
        {active ? (
          <div className={`h-full w-full [&>video]:h-full [&>video]:w-full [&>video]:object-cover ${mirrored ? '[&>video]:-scale-x-100' : ''}`}>{children}</div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-300">{placeholder}</div>
        )}

        {active ? (
          <>
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute border-[3px] shadow-[0_0_0_999px_rgba(15,23,42,0.55)] transition-colors duration-300 ${guide} ${classes.frame} ${tone === 'guide' && !error ? 'border-dashed' : ''}`}
            >
              {shape === 'square' ? <span className="camera-scan-line absolute inset-x-3 top-0 h-0.5 rounded-full bg-emerald-300/90 shadow-[0_0_12px_rgba(110,231,183,0.9)]" /> : null}
            </div>
            {progress ? (
              <div className="absolute inset-x-6 top-4 flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.current}>
                {Array.from({ length: progress.total }).map((_, index) => (
                  <span className={`h-1.5 flex-1 rounded-full ${index < progress.current ? 'bg-sky-300' : 'bg-white/30'}`} key={index} />
                ))}
              </div>
            ) : null}
            <p
              aria-live="polite"
              className={`absolute inset-x-4 bottom-4 mx-auto w-fit max-w-full rounded-full px-4 py-2 text-center text-sm font-semibold shadow-lg backdrop-blur transition-colors duration-300 ${classes.pill}`}
            >
              {status}
            </p>
          </>
        ) : null}

        {overlay}

        {error ? (
          <p className="absolute inset-x-4 top-4 rounded-xl bg-rose-700/95 px-4 py-2.5 text-center text-sm font-medium text-white shadow-lg" role="alert">{error}</p>
        ) : null}
      </div>
    </div>
  );
}
