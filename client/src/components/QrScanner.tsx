import { useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { Camera, CameraOff, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui';

export function QrScanner({
  onResult,
  active = false
}: {
  onResult: (text: string) => void;
  active?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onResultRef = useRef(onResult);
  const [starting, setStarting] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (!active) {
      return;
    }
    let stopped = false;
    let stopControls: (() => void) | null = null;
    const reader = new BrowserQRCodeReader();

    async function start() {
      if (!videoRef.current) {
        return;
      }
      setStarting(true);
      setError('');
      try {
        const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
          if (result) {
            onResultRef.current(result.getText());
          }
        });
        if (stopped) {
          controls.stop();
          return;
        }
        stopControls = () => controls.stop();
        setRunning(true);
      } catch (err) {
        setError(
          err instanceof Error && /permission|denied/i.test(err.message)
            ? 'Camera permission was denied. Allow camera access or enter the code manually.'
            : 'The camera could not be started. Use manual code entry instead.'
        );
      } finally {
        setStarting(false);
      }
    }

    void start();
    return () => {
      stopped = true;
      stopControls?.();
      setRunning(false);
    };
  }, [active]);

  if (!active) {
    return (
      <div className="flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
        <CameraOff className="h-7 w-7 text-slate-400" aria-hidden="true" />
        <p className="text-sm text-slate-500">Camera scanning is off.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-navy-950">
        <video ref={videoRef} className="aspect-video w-full object-cover" muted playsInline />
        {starting ? (
          <div className="absolute inset-0 flex items-center justify-center bg-navy-950/70 text-white">
            <LoaderCircle className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
            Starting camera…
          </div>
        ) : null}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-40 w-40 rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(11,21,38,0.35)]" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {running ? 'Point the camera at a CampusTrack QR label.' : 'Camera preview is starting.'}
        </p>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          Rear camera preferred
        </span>
      </div>
      {error ? (
        <div className="rounded-xl border border-danger-100 bg-danger-50 p-3 text-xs text-danger-700">
          {error}
          <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => window.location.reload()}>
            Retry camera
          </Button>
        </div>
      ) : null}
    </div>
  );
}
