import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { unlock, uiTick } from '../audio/engine';

type Props = {
  onEnter: () => void;
};

// First thing a visitor sees: a quiet title card over the palette of the
// world, with a real loading readout (drei's global loading manager tracks
// the HDR environment and any other fetched assets). "Begin" doubles as the
// user gesture that unlocks WebAudio.
export function TitleScreen({ onEnter }: Props) {
  const { active, progress } = useProgress();
  const [leaving, setLeaving] = useState(false);

  // Safety valve: if some asset load wedges, never leave the visitor stranded
  // on the title screen — everything essential is generated in code anyway.
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setTimedOut(true), 12000);
    return () => window.clearTimeout(id);
  }, []);

  const ready = !active || progress >= 100 || timedOut;

  const begin = () => {
    if (!ready || leaving) return;
    unlock();
    uiTick();
    setLeaving(true);
    window.setTimeout(onEnter, 1000);
  };

  return (
    <div
      className={`absolute inset-0 z-40 flex flex-col items-center justify-center transition-opacity duration-1000 ${
        leaving ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(120% 90% at 50% 110%, #cf8a8a 0%, #7a5e94 38%, #2a2547 78%, #1a1530 100%)',
      }}
    >
      <div className="title-fade-in flex flex-col items-center px-6 text-center">
        <h1
          className="text-6xl font-light italic tracking-wide text-white/95"
          style={{ fontFamily: 'Georgia, "Times New Roman", serif', textShadow: '0 0 40px rgba(232,194,121,0.35)' }}
        >
          MyDreams
        </h1>
        <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/60">
          A twilight garden where strangers leave dreams for strangers to find.
          Wander. Read what was left for you. Leave something behind.
        </p>

        <div className="mt-12 h-14">
          {ready ? (
            <button
              type="button"
              onClick={begin}
              className="title-fade-in rounded-full border border-white/25 bg-white/5 px-10 py-3 text-sm tracking-[0.25em] text-white/90 backdrop-blur transition hover:border-white/60 hover:bg-white/10 hover:shadow-[0_0_30px_rgba(232,194,121,0.25)]"
            >
              BEGIN
            </button>
          ) : (
            <div className="w-56">
              <div className="h-px w-full overflow-hidden rounded bg-white/15">
                <div
                  className="h-full bg-white/70 transition-[width] duration-300"
                  style={{ width: `${Math.max(5, progress)}%` }}
                />
              </div>
              <p className="mt-3 text-[11px] uppercase tracking-[0.3em] text-white/40">
                gathering starlight
              </p>
            </div>
          )}
        </div>

        <p className="mt-10 text-[11px] tracking-wider text-white/35">
          WASD walk · mouse look · Shift run · Space jump · E leave a dream
        </p>
      </div>
    </div>
  );
}
