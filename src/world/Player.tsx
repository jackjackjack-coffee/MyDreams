import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useKeyboardControls } from '@react-three/drei';
import {
  RigidBody,
  CapsuleCollider,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import { setPlayerPos } from '../dreams/playerPos';
import { terrainHeight } from './terrain/heightmap';
import { footstep } from '../audio/engine';

const WALK_SPEED = 5;
const SPRINT_SPEED = 8;
const JUMP_VELOCITY = 5;
const PLAYER_EYE_HEIGHT = 0.6;

// How quickly horizontal velocity approaches the target. Higher = snappier.
// Exponential smoothing keeps it framerate-independent.
const ACCEL = 11;

// Wider tolerance so terrain bumps don't keep the player from being "grounded"
// while walking. Combined with a short post-jump cooldown to prevent double
// jumps when the player's velocity passes through 0 at the apex.
const GROUND_VY_TOL = 0.5;
const JUMP_COOLDOWN = 0.3;

// Furthest the player can wander from the world's center — the terrain mesh
// is 240x240, so stop well inside its rim (the fog hides the edge anyway).
const WORLD_RADIUS = 105;

// Head bob: subtle vertical bounce + slight side sway, scaled by speed.
// 1.7 strides/s ≈ 3.4 footfalls/s at walk speed — a relaxed stroll; the old
// 2.1 put footsteps at 4.2/s, which read as anxious machine-gun tapping.
const BOB_FREQUENCY = 1.7;
const BOB_VERTICAL = 0.045;
const BOB_LATERAL = 0.025;

const camDir = new THREE.Vector3();
const sideDir = new THREE.Vector3();
const movement = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function Player() {
  const body = useRef<RapierRigidBody>(null);
  const lastJumpAt = useRef(0);
  const bobPhase = useRef(0);
  const bobStrength = useRef(0);
  const lastStride = useRef(0);
  const [, get] = useKeyboardControls();
  const { camera } = useThree();

  useFrame(({ clock }, delta) => {
    if (!body.current) return;

    // Safety net — runs before anything else so the rest of the frame sees a
    // sane position. On very slow first loads (software rendering, shader
    // compilation stalls) the player body can start simulating a frame before
    // the terrain collider registers and fall straight through the world; and
    // the terrain mesh itself is finite, so wandering past its rim would
    // otherwise mean falling forever. Snap back onto the surface instead.
    {
      const p = body.current.translation();
      const r = Math.hypot(p.x, p.z);
      let x = p.x;
      let z = p.z;
      if (r > WORLD_RADIUS) {
        x = (p.x / r) * WORLD_RADIUS;
        z = (p.z / r) * WORLD_RADIUS;
      }
      const groundY = terrainHeight(x, z);
      if (p.y < groundY - 1 || r > WORLD_RADIUS) {
        body.current.setTranslation(
          { x, y: Math.max(p.y, groundY + 1.2), z },
          true,
        );
        if (p.y < groundY - 1) {
          body.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
    }

    const { forward, backward, left, right, jump, sprint } = get();

    camera.getWorldDirection(camDir);
    camDir.y = 0;
    camDir.normalize();
    sideDir.crossVectors(camDir, UP).normalize();

    const speed = sprint ? SPRINT_SPEED : WALK_SPEED;
    movement.set(0, 0, 0);
    if (forward) movement.add(camDir);
    if (backward) movement.sub(camDir);
    if (right) movement.add(sideDir);
    if (left) movement.sub(sideDir);
    if (movement.lengthSq() > 0) movement.normalize().multiplyScalar(speed);

    const linvel = body.current.linvel();
    const t = clock.elapsedTime;
    const onGround = Math.abs(linvel.y) < GROUND_VY_TOL;
    const wantsJump = jump && onGround && t - lastJumpAt.current > JUMP_COOLDOWN;
    if (wantsJump) lastJumpAt.current = t;

    // Ease toward the target velocity instead of snapping — small but it's
    // most of the difference between "demo" and "game" in the hands.
    const blend = 1 - Math.exp(-ACCEL * delta);
    const vx = THREE.MathUtils.lerp(linvel.x, movement.x, blend);
    const vz = THREE.MathUtils.lerp(linvel.z, movement.z, blend);

    body.current.setLinvel(
      { x: vx, y: wantsJump ? JUMP_VELOCITY : linvel.y, z: vz },
      true,
    );

    const pos = body.current.translation();
    setPlayerPos(pos.x, pos.y, pos.z);

    // --- head bob -----------------------------------------------------------
    const horizSpeed = Math.hypot(vx, vz);
    const moving = onGround && horizSpeed > 0.6;
    const targetStrength = moving ? Math.min(1, horizSpeed / WALK_SPEED) : 0;
    bobStrength.current = THREE.MathUtils.lerp(
      bobStrength.current,
      targetStrength,
      1 - Math.exp(-8 * delta),
    );

    if (moving) {
      bobPhase.current += delta * Math.PI * 2 * BOB_FREQUENCY * (horizSpeed / WALK_SPEED);
      // One footstep per half bob cycle (each foot).
      const stride = Math.floor(bobPhase.current / Math.PI);
      if (stride !== lastStride.current) {
        lastStride.current = stride;
        footstep();
      }
    }

    const s = bobStrength.current;
    const bobY = Math.sin(bobPhase.current * 2) * BOB_VERTICAL * s;
    const bobX = Math.sin(bobPhase.current) * BOB_LATERAL * s;

    camera.position.set(
      pos.x + sideDir.x * bobX,
      pos.y + PLAYER_EYE_HEIGHT + bobY,
      pos.z + sideDir.z * bobX,
    );
  });

  return (
    <RigidBody
      ref={body}
      colliders={false}
      mass={1}
      type="dynamic"
      position={[0, 2, 6]}
      enabledRotations={[false, false, false]}
      friction={0.2}
      // Continuous collision detection: the first frames after load can stall
      // for whole seconds (shader compilation), and without CCD the capsule
      // tunnels straight through the terrain trimesh and falls forever.
      ccd
    >
      <CapsuleCollider args={[0.5, 0.4]} />
    </RigidBody>
  );
}
