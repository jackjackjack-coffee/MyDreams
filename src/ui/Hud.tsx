import { useAimedDream } from '../dreams/aim';
import { DREAM_COLORS } from '../dreams/types';

const KIND_LABEL = { text: 'a written dream', image: 'a picture dream', video: 'a moving dream' } as const;

type Props = {
  locked: boolean;
};

// In-game HUD: a whisper of a crosshair at screen center that blooms into a
// ring when a dream marker is in reach, plus the interaction prompt.
export function Hud({ locked }: Props) {
  const aimed = useAimedDream();
  if (!locked) return null;

  const color = aimed ? DREAM_COLORS[aimed.kind] : 'rgba(255,255,255,0.6)';

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* Crosshair */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className="rounded-full transition-all duration-200"
          style={
            aimed
              ? {
                  width: 22,
                  height: 22,
                  border: `1.5px solid ${color}`,
                  boxShadow: `0 0 12px ${color}`,
                  background: 'transparent',
                }
              : {
                  width: 4,
                  height: 4,
                  background: color,
                  boxShadow: '0 0 6px rgba(255,255,255,0.5)',
                }
          }
        />
      </div>

      {/* Interaction prompt */}
      {aimed && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 text-center">
          <p className="text-sm text-white/90 drop-shadow" style={{ textShadow: `0 0 14px ${color}` }}>
            {KIND_LABEL[aimed.kind]}
          </p>
          <p className="mt-0.5 text-[11px] uppercase tracking-[0.25em] text-white/50">
            click to open
          </p>
        </div>
      )}

      {/* Bottom hint */}
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2">
        <p className="text-[11px] tracking-[0.2em] text-white/30">
          E — leave a dream · Esc — release cursor
        </p>
      </div>
    </div>
  );
}
