import {
  EffectComposer,
  Bloom,
  Vignette,
  BrightnessContrast,
  HueSaturation,
  Noise,
  SMAA,
} from '@react-three/postprocessing';
import { BlendFunction, KernelSize } from 'postprocessing';
import { useQualityProfile } from '../../settings/quality';

// The grade, in order:
//   Bloom     — threshold sits above the (compressed) sky so only genuine
//               emissives glow. This is what makes glowy things glow.
//   Sat/BC    — deeper saturation + slightly darker base so the painted
//               palette pops and emissives contrast.
//   Noise     — fine animated grain; reads as watercolor-paper tooth and
//               kills gradient banding in the sky.
//   Vignette  — draws the eye center-frame.
//   SMAA      — canvas antialias is off (the post chain resolves its own
//               buffer), so edges are smoothed here. Skipped on Low quality.
export function Postprocess() {
  const { smaa } = useQualityProfile();

  // QA escape hatch: append ?nopost to the URL to see the raw, ungraded scene.
  if (new URLSearchParams(window.location.search).has('nopost')) return null;

  const effects = [
    <Bloom
      key="bloom"
      intensity={1.15}
      luminanceThreshold={0.55}
      luminanceSmoothing={0.35}
      kernelSize={KernelSize.HUGE}
      mipmapBlur
    />,
    <HueSaturation key="sat" saturation={0.24} />,
    <BrightnessContrast key="bc" brightness={-0.03} contrast={0.14} />,
    <Noise key="grain" premultiply blendFunction={BlendFunction.SCREEN} opacity={0.35} />,
    <Vignette key="vignette" offset={0.18} darkness={0.65} blendFunction={BlendFunction.NORMAL} />,
  ];
  if (smaa) effects.push(<SMAA key="smaa" />);

  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {effects}
    </EffectComposer>
  );
}
