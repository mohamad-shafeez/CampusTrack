import { useState, type FormEvent } from 'react';
import { Camera, CameraOff, Clock3, ExternalLink, QrCode, ScanLine, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  PageHeader
} from '@/components/ui';
import { QrScanner } from '@/components/QrScanner';
import { apiFetch, ApiClientError } from '@/services/api-client';

interface ScanResult {
  code: string;
  label: string;
  at: string;
}

export function ScannerPage() {
  const navigate = useNavigate();
  const [scanning, setScanning] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<ScanResult[]>([]);

  function record(code: string, label: string) {
    setRecent((items) => [{ code, label, at: new Date().toISOString() }, ...items].slice(0, 8));
  }

  function handleScan(text: string) {
    setScanning(false);
    const match = text.match(/\/a\/([A-Za-z0-9_-]+)/);
    if (match?.[1]) {
      void lookup(match[1]);
      return;
    }
    if (/^https?:\/\//i.test(text)) {
      setError('This QR code does not belong to a CampusTrack asset.');
      return;
    }
    if (text.trim()) {
      setManualCode(text.trim());
      void lookup(text.trim());
    }
  }

  async function lookup(code: string) {
    if (!code.trim()) {
      return;
    }
    setLookingUp(true);
    setError('');
    try {
      const result = await apiFetch<{
        asset: {
          id: string | null;
          assetCode: string;
          name: string;
          publicToken: string;
          canViewProfile: boolean;
        };
      }>(`/assets/lookup?code=${encodeURIComponent(code.trim())}`);
      record(result.asset.assetCode, result.asset.name);
      navigate(result.asset.id ? `/assets/${result.asset.id}` : `/a/${result.asset.publicToken}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'No asset matches that code.');
    } finally {
      setLookingUp(false);
    }
  }

  function onManualSubmit(event: FormEvent) {
    event.preventDefault();
    void lookup(manualCode);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Scan and identify"
        title="QR Scanner"
        description="Scan an asset label or enter its code to open the record allowed for your role. Use Physical Verification for counted audits."
        actions={
          <Button
            variant={scanning ? 'secondary' : 'primary'}
            onClick={() => setScanning((value) => !value)}
            leftIcon={scanning ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          >
            {scanning ? 'Stop camera' : 'Start camera'}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle>Camera scanner</CardTitle>
            <CardDescription>Place the full QR label inside the frame. Nothing is uploaded.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <QrScanner active={scanning} onResult={handleScan} />
            <form className="space-y-3 border-t border-slate-100 pt-4" onSubmit={onManualSubmit}>
              <Input
                label="Or enter an asset code"
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="CSE-LAP-0001"
              />
              <div className="flex gap-2">
                <Button type="submit" loading={lookingUp} leftIcon={<Search className="h-4 w-4" />}>
                  Find asset
                </Button>
                <Button type="button" variant="ghost" onClick={() => { setManualCode(''); setError(''); }}>
                  Clear
                </Button>
              </div>
            </form>
            {error ? (
              <div className="rounded-xl border border-danger-100 bg-danger-50 p-3 text-sm text-danger-700">{error}</div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Recent scans</CardTitle>
              <CardDescription>Local to this browser session.</CardDescription>
            </CardHeader>
            <CardContent>
              {recent.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <ScanLine className="h-7 w-7 text-slate-300" aria-hidden="true" />
                  <p className="text-sm text-slate-500">No scans yet. Start the camera or enter a code.</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {recent.map((item) => (
                    <li key={`${item.code}-${item.at}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-800">{item.label}</p>
                        <p className="font-mono text-[11px] text-slate-500">{item.code}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <Clock3 className="h-3 w-3" aria-hidden="true" />
                        {new Date(item.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Scanning tips</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-5 text-slate-500">
              <p>Hold the label flat and avoid glare. The code opens a public asset page without exposing purchase or holder details.</p>
              <p>
                Conducting a stock audit?{' '}
                <Link to="/verification" className="font-medium text-brand-700 hover:text-brand-800">
                  Open Physical Verification <ExternalLink className="inline h-3 w-3" />
                </Link>
              </p>
              <Badge tone="info">Camera requires browser permission and HTTPS or localhost</Badge>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
