// Imperative cross-Canvas-boundary state: Player.tsx writes the live position
// every frame; the place-a-dream form reads it on submit.
let pos = { x: 0, y: 0, z: 0 };

export function setPlayerPos(x: number, y: number, z: number) {
  pos.x = x;
  pos.y = y;
  pos.z = z;
  // Dev-only hook so automated tests (headless browser) can read the live
  // position without reaching into module state.
  if (import.meta.env.DEV) {
    (window as unknown as { __playerPos?: typeof pos }).__playerPos = pos;
  }
}

export function getPlayerPos() {
  return { ...pos };
}
