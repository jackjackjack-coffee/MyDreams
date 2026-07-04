import { useAudioSettings, setVolume, setMuted } from '../audio/engine';
import { useQuality, setQuality, type Quality } from '../settings/quality';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sensitivity: number;
  onSensitivityChange: (v: number) => void;
  locked: boolean;
};

const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export function Settings({
  open,
  onOpenChange,
  sensitivity,
  onSensitivityChange,
  locked,
}: Props) {
  const audio = useAudioSettings();
  const quality = useQuality();

  return (
    <div className="absolute right-4 top-4 z-30 select-none">
      <button
        onClick={() => onOpenChange(!open)}
        disabled={locked}
        className="rounded-md bg-black/40 px-3 py-1.5 text-xs font-medium text-white/80 ring-1 ring-white/10 backdrop-blur transition hover:bg-black/60 disabled:opacity-40"
      >
        Settings
      </button>

      {open && !locked && (
        <div className="modal-pop mt-2 w-72 space-y-5 rounded-lg bg-black/70 p-4 text-sm text-white/90 ring-1 ring-white/10 backdrop-blur">
          <label className="block">
            <div className="mb-1.5 flex items-center justify-between">
              <span>Mouse sensitivity</span>
              <span className="tabular-nums text-white/60">
                {sensitivity.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={3}
              step={0.05}
              value={sensitivity}
              onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
              className="w-full accent-rose-400"
            />
            <div className="mt-1 flex justify-between text-[10px] text-white/40">
              <span>slower</span>
              <span>faster</span>
            </div>
          </label>

          <label className="block">
            <div className="mb-1.5 flex items-center justify-between">
              <span>Sound</span>
              <button
                type="button"
                onClick={() => setMuted(!audio.muted)}
                className={`rounded px-2 py-0.5 text-[11px] ring-1 transition ${
                  audio.muted
                    ? 'bg-rose-400/20 text-rose-200 ring-rose-300/30'
                    : 'bg-white/10 text-white/70 ring-white/15 hover:bg-white/20'
                }`}
              >
                {audio.muted ? 'Muted' : 'Mute'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audio.volume}
              disabled={audio.muted}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-full accent-rose-400 disabled:opacity-40"
            />
          </label>

          <div>
            <div className="mb-1.5">Graphics quality</div>
            <div className="grid grid-cols-3 gap-1.5">
              {QUALITY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setQuality(o.value)}
                  className={`rounded-md px-2 py-1.5 text-xs ring-1 transition ${
                    quality === o.value
                      ? 'bg-white/20 text-white ring-white/40'
                      : 'bg-white/5 text-white/60 ring-white/10 hover:bg-white/10'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-white/40">
              Resolution also adapts automatically to keep the frame rate
              smooth.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
