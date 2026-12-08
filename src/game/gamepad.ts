import { GamepadBindings } from './types';

export const STICK_DEADZONE = 0.3;

export interface GamepadDebugSnapshot {
  connected: boolean;
  padName: string;
  mapping: string;
  pressedButtons: number[];
  activeAxes: Array<{ index: number; value: number }>;
}

export interface GamepadFrameState {
  connected: boolean;
  padName: string;
  mapping: string;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  shoot: boolean;
  grenade: boolean;
  pause: boolean;
  // Single-press rising edges (trigger once per press)
  jumpEdge: boolean;
  shootEdge: boolean;
  grenadeEdge: boolean;
  pauseEdge: boolean;
  selectEdge: boolean;
  confirmEdge: boolean;
  backEdge: boolean;
  navLeftEdge: boolean;
  navRightEdge: boolean;
  navUpEdge: boolean;
  navDownEdge: boolean;
  // Raw diagnostics & rebinding support
  pressedButtons: number[];
  newlyPressedButtons: number[];
  activeAxes: Array<{ index: number; value: number }>;
}

function isButtonPressed(gp: Gamepad, idx: number): boolean {
  if (idx < 0 || !gp.buttons || idx >= gp.buttons.length) return false;
  const btn = gp.buttons[idx] as GamepadButton | number | undefined;
  if (btn === undefined || btn === null) return false;
  if (typeof btn === 'number') return btn > 0.5;
  return Boolean(btn.pressed) || (typeof btn.value === 'number' && btn.value > 0.5);
}

export function findFirstGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  const pads = navigator.getGamepads();
  if (!pads) return null;
  let fallback: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p) {
      if (p.connected !== false) return p;
      if (!fallback) fallback = p;
    }
  }
  return fallback;
}

export class GamepadPoller {
  private prevState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    shoot: false,
    grenade: false,
    pause: false,
    select: false,
  };
  private prevRawButtons = new Set<number>();
  private lastPadKey = '';
  private axisRest: number[] = [];
  private axisCentered: boolean[] = [];
  private hasPovHat9 = false;

  public poll(bindings: GamepadBindings): GamepadFrameState {
    const gp = findFirstGamepad();
    if (!gp) {
      this.prevState = {
        left: false,
        right: false,
        up: false,
        down: false,
        jump: false,
        shoot: false,
        grenade: false,
        pause: false,
        select: false,
      };
      this.prevRawButtons.clear();
      this.lastPadKey = '';
      return {
        connected: false,
        padName: '',
        mapping: '',
        left: false,
        right: false,
        up: false,
        down: false,
        jump: false,
        shoot: false,
        grenade: false,
        pause: false,
        jumpEdge: false,
        shootEdge: false,
        grenadeEdge: false,
        pauseEdge: false,
        selectEdge: false,
        confirmEdge: false,
        backEdge: false,
        navLeftEdge: false,
        navRightEdge: false,
        navUpEdge: false,
        navDownEdge: false,
        pressedButtons: [],
        newlyPressedButtons: [],
        activeAxes: [],
      };
    }

    const axes = gp.axes ?? [];
    const padKey = `${gp.index}:${gp.id}:${axes.length}:${gp.buttons?.length ?? 0}`;
    if (padKey !== this.lastPadKey) {
      this.lastPadKey = padKey;
      this.axisRest = [];
      this.axisCentered = [];
      this.hasPovHat9 = false;
      for (let i = 0; i < axes.length; i++) {
        const v = typeof axes[i] === 'number' && !Number.isNaN(axes[i]) ? axes[i] : 0;
        this.axisRest[i] = i < 2 ? 0 : v;
        this.axisCentered[i] = i < 2 ? true : Math.abs(v) < 0.25;
        if (i === 9 && Math.abs(v) > 1.1) {
          this.hasPovHat9 = true;
        }
      }
    } else {
      // Continuously refine axis baseline if an axis settles near 0 or shows POV hat neutral (>1.1)
      for (let i = 2; i < axes.length; i++) {
        const v = typeof axes[i] === 'number' && !Number.isNaN(axes[i]) ? axes[i] : 0;
        if (i === 9 && Math.abs(v) > 1.1) {
          this.hasPovHat9 = true;
        }
        if (Math.abs(v) < 0.15 && !(i === 9 && this.hasPovHat9)) {
          this.axisCentered[i] = true;
          this.axisRest[i] = 0;
        }
      }
    }

    // 1. Scan all raw buttons (works for both standard & non-standard pads)
    const pressedButtons: number[] = [];
    const newlyPressedButtons: number[] = [];
    const numButtons = gp.buttons?.length ?? 0;
    for (let i = 0; i < numButtons; i++) {
      if (isButtonPressed(gp, i)) {
        pressedButtons.push(i);
        if (!this.prevRawButtons.has(i)) {
          newlyPressedButtons.push(i);
        }
      }
    }
    this.prevRawButtons = new Set(pressedButtons);

    // 2. Scan active axes for live debug readout (deadzone 0.3)
    const activeAxes: Array<{ index: number; value: number }> = [];
    for (let i = 0; i < axes.length; i++) {
      const v = typeof axes[i] === 'number' && !Number.isNaN(axes[i]) ? axes[i] : 0;
      if (i < 2) {
        if (Math.abs(v) >= STICK_DEADZONE) {
          activeAxes.push({ index: i, value: v });
        }
      } else if (i === 9 && this.hasPovHat9) {
        if (v >= -1.05 && v <= 1.05) {
          activeAxes.push({ index: i, value: v });
        }
      } else {
        const rest = this.axisRest[i] ?? 0;
        if (Math.abs(v - rest) >= STICK_DEADZONE) {
          activeAxes.push({ index: i, value: v });
        }
      }
    }

    // 3. Directional input: Left Stick (axes[0], axes[1]) + D-Pad buttons + non-standard D-Pad axes
    const ax0 = axes[0] ?? 0;
    const ax1 = axes[1] ?? 0;
    let axisLeft = ax0 < -STICK_DEADZONE;
    let axisRight = ax0 > STICK_DEADZONE;
    let axisUp = ax1 < -STICK_DEADZONE;
    let axisDown = ax1 > STICK_DEADZONE;

    // Non-standard D-Pad as separate axes or DirectInput POV hat
    if (gp.mapping !== 'standard') {
      // POV hat on axis 9 (Chromium DirectInput: neutral ~3.29, directions -1.0..+1.0)
      if (this.hasPovHat9 && axes.length >= 10) {
        const hat = axes[9];
        if (hat >= -1.05 && hat <= 1.05) {
          if (hat <= -0.65 || hat >= 0.9) axisUp = true;
          if (hat >= -0.82 && hat <= -0.05) axisRight = true;
          if (hat >= -0.25 && hat <= 0.55) axisDown = true;
          if (hat >= 0.35 && hat <= 1.05) axisLeft = true;
        }
      }
      // Classic DirectInput / Linux D-pad X/Y on axes 6 & 7
      if (axes.length >= 8 && this.axisCentered[6] && this.axisCentered[7]) {
        if (axes[6] < -STICK_DEADZONE) axisLeft = true;
        if (axes[6] > STICK_DEADZONE) axisRight = true;
        if (axes[7] < -STICK_DEADZONE) axisUp = true;
        if (axes[7] > STICK_DEADZONE) axisDown = true;
      } else if (axes.length >= 6 && axes.length < 8 && this.axisCentered[4] && this.axisCentered[5]) {
        // 6-axis generic pad D-pad X/Y on axes 4 & 5 (only if resting at 0, not triggers at -1)
        if (axes[4] < -STICK_DEADZONE) axisLeft = true;
        if (axes[4] > STICK_DEADZONE) axisRight = true;
        if (axes[5] < -STICK_DEADZONE) axisUp = true;
        if (axes[5] > STICK_DEADZONE) axisDown = true;
      }
    }

    const left = axisLeft || isButtonPressed(gp, bindings.left);
    const right = axisRight || isButtonPressed(gp, bindings.right);
    const up = axisUp || isButtonPressed(gp, bindings.up);
    const down = axisDown || isButtonPressed(gp, bindings.down);

    // 4. Action buttons (read by bound index regardless of gp.mapping)
    const jump = isButtonPressed(gp, bindings.jump);
    const shoot = isButtonPressed(gp, bindings.shoot) || isButtonPressed(gp, bindings.shootAlt);
    const grenade = isButtonPressed(gp, bindings.grenade);
    const pause = isButtonPressed(gp, bindings.pause);
    const select = isButtonPressed(gp, 8);

    // 5. Rising edges (fire strictly once per press)
    const jumpEdge = jump && !this.prevState.jump;
    const shootEdge = shoot && !this.prevState.shoot;
    const grenadeEdge = grenade && !this.prevState.grenade;
    const pauseEdge = pause && !this.prevState.pause;
    const selectEdge = select && !this.prevState.select;
    const navLeftEdge = left && !this.prevState.left;
    const navRightEdge = right && !this.prevState.right;
    const navUpEdge = up && !this.prevState.up;
    const navDownEdge = down && !this.prevState.down;

    this.prevState = { left, right, up, down, jump, shoot, grenade, pause, select };

    return {
      connected: true,
      padName: (gp.id || 'Universal Controller').trim(),
      mapping: gp.mapping || 'non-standard',
      left,
      right,
      up,
      down,
      jump,
      shoot,
      grenade,
      pause,
      jumpEdge,
      shootEdge,
      grenadeEdge,
      pauseEdge,
      selectEdge,
      confirmEdge: jumpEdge,
      backEdge: grenadeEdge,
      navLeftEdge,
      navRightEdge,
      navUpEdge,
      navDownEdge,
      pressedButtons,
      newlyPressedButtons,
      activeAxes,
    };
  }
}
