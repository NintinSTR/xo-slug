import React, { useEffect, useRef, useState } from 'react';
import { TouchControlSize } from '../game/types';

export interface TouchInputPatch {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  shoot: boolean;
  jump: boolean;
  grenade: boolean;
  slide: boolean;
}

interface TouchControlsProps {
  size: TouchControlSize;
  opacity: number;
  onChange: (patch: Partial<TouchInputPatch>) => void;
  onEdgeTrigger: (action: 'jump' | 'grenade' | 'slide' | 'shoot') => void;
}

type RightActionKey = 'shoot' | 'jump' | 'grenade' | 'slide';

interface SizeMetrics {
  dpadSize: number;
  dpadArmThick: number;
  btnDiameter: number;
  diamondOffset: number;
  hitPadding: number;
  iconSize: number;
  labelClass: string;
}

const SIZE_METRICS: Record<TouchControlSize, SizeMetrics> = {
  SMALL: {
    dpadSize: 136,
    dpadArmThick: 44,
    btnDiameter: 56,
    diamondOffset: 46,
    hitPadding: 18,
    iconSize: 16,
    labelClass: 'text-[7px]',
  },
  MEDIUM: {
    dpadSize: 152,
    dpadArmThick: 50,
    btnDiameter: 62,
    diamondOffset: 51,
    hitPadding: 20,
    iconSize: 18,
    labelClass: 'text-[8px]',
  },
  LARGE: {
    dpadSize: 170,
    dpadArmThick: 56,
    btnDiameter: 70,
    diamondOffset: 58,
    hitPadding: 22,
    iconSize: 20,
    labelClass: 'text-[9px]',
  },
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  size,
  opacity,
  onChange,
  onEdgeTrigger,
}) => {
  const metrics = SIZE_METRICS[size] ?? SIZE_METRICS.MEDIUM;
  const diamondSpan = metrics.diamondOffset * 2 + metrics.btnDiameter;

  const dpadZoneRef = useRef<HTMLDivElement | null>(null);
  const dpadVisualRef = useRef<HTMLDivElement | null>(null);
  const rightZoneRef = useRef<HTMLDivElement | null>(null);
  const rightDiamondRef = useRef<HTMLDivElement | null>(null);

  const onChangeRef = useRef(onChange);
  const onEdgeRef = useRef(onEdgeTrigger);
  const metricsRef = useRef(metrics);

  onChangeRef.current = onChange;
  onEdgeRef.current = onEdgeTrigger;
  metricsRef.current = metrics;

  const [dpadVisual, setDpadVisual] = useState({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  const [rightVisual, setRightVisual] = useState<Record<RightActionKey, boolean>>({
    shoot: false,
    jump: false,
    grenade: false,
    slide: false,
  });

  // Reset all touch inputs cleanly if unmounted or window loses focus
  useEffect(() => {
    const clearAll = () => {
      onChangeRef.current({
        left: false,
        right: false,
        up: false,
        down: false,
        shoot: false,
        jump: false,
        grenade: false,
        slide: false,
      });
    };
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('blur', clearAll);
      clearAll();
    };
  }, []);

  // Left 8-Way Sliding D-Pad with non-passive touch events
  useEffect(() => {
    const zoneEl = dpadZoneRef.current;
    if (!zoneEl) return;

    let activeTouchId: number | null = null;
    let cur = { up: false, down: false, left: false, right: false };

    const applyDir = (next: { up: boolean; down: boolean; left: boolean; right: boolean }) => {
      if (
        next.up === cur.up &&
        next.down === cur.down &&
        next.left === cur.left &&
        next.right === cur.right
      ) {
        return;
      }
      cur = next;
      setDpadVisual(next);
      onChangeRef.current(next);
    };

    const computeFromPoint = (clientX: number, clientY: number) => {
      const visualEl = dpadVisualRef.current;
      if (!visualEl) return;
      const rect = visualEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const deadzone = rect.width * 0.13;

      if (dist < deadzone) {
        applyDir({ up: false, down: false, left: false, right: false });
        return;
      }

      // 8-way sector mapping: cardinal arrows + smooth diagonals by sliding between arms
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      let up = false;
      let down = false;
      let left = false;
      let right = false;

      if (deg >= -22.5 && deg < 22.5) {
        right = true;
      } else if (deg >= 22.5 && deg < 67.5) {
        right = true;
        down = true;
      } else if (deg >= 67.5 && deg < 112.5) {
        down = true;
      } else if (deg >= 112.5 && deg < 157.5) {
        left = true;
        down = true;
      } else if (deg >= 157.5 || deg < -157.5) {
        left = true;
      } else if (deg >= -157.5 && deg < -112.5) {
        left = true;
        up = true;
      } else if (deg >= -112.5 && deg < -67.5) {
        up = true;
      } else {
        right = true;
        up = true;
      }

      applyDir({ up, down, left, right });
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        computeFromPoint(t.clientX, t.clientY);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          computeFromPoint(t.clientX, t.clientY);
          break;
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          activeTouchId = null;
          applyDir({ up: false, down: false, left: false, right: false });
          break;
        }
      }
    };

    zoneEl.addEventListener('touchstart', onTouchStart, { passive: false });
    zoneEl.addEventListener('touchmove', onTouchMove, { passive: false });
    zoneEl.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    zoneEl.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      zoneEl.removeEventListener('touchstart', onTouchStart);
      zoneEl.removeEventListener('touchmove', onTouchMove);
      zoneEl.removeEventListener('touchend', onTouchEndOrCancel);
      zoneEl.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, []);

  // Right 4-Button PlayStation Diamond with full multi-touch & generous invisible touch areas
  useEffect(() => {
    const zoneEl = rightZoneRef.current;
    if (!zoneEl) return;

    const touchToAction = new Map<number, RightActionKey | null>();
    let cur: Record<RightActionKey, boolean> = {
      shoot: false,
      jump: false,
      grenade: false,
      slide: false,
    };

    const hitTestAction = (clientX: number, clientY: number): RightActionKey | null => {
      const diamondEl = rightDiamondRef.current;
      if (!diamondEl) return null;
      const rect = diamondEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const m = metricsRef.current;
      const offset = m.diamondOffset;
      const maxHitR = m.btnDiameter * 0.5 + m.hitPadding;

      const centers: { key: RightActionKey; x: number; y: number }[] = [
        { key: 'slide', x: cx, y: cy - offset }, // Top = SLIDE
        { key: 'grenade', x: cx - offset, y: cy }, // Left = BOMB
        { key: 'shoot', x: cx + offset, y: cy }, // Right = FIRE
        { key: 'jump', x: cx, y: cy + offset }, // Bottom = JUMP
      ];

      let bestKey: RightActionKey | null = null;
      let bestDist = Infinity;
      for (const c of centers) {
        const d = Math.hypot(clientX - c.x, clientY - c.y);
        if (d <= maxHitR && d < bestDist) {
          bestDist = d;
          bestKey = c.key;
        }
      }
      return bestKey;
    };

    const syncButtons = () => {
      const next: Record<RightActionKey, boolean> = {
        shoot: false,
        jump: false,
        grenade: false,
        slide: false,
      };
      touchToAction.forEach((act) => {
        if (act) next[act] = true;
      });

      const changed =
        next.shoot !== cur.shoot ||
        next.jump !== cur.jump ||
        next.grenade !== cur.grenade ||
        next.slide !== cur.slide;

      if (!changed) return;

      const newlyPressed: RightActionKey[] = [];
      (['shoot', 'jump', 'grenade', 'slide'] as RightActionKey[]).forEach((k) => {
        if (next[k] && !cur[k]) newlyPressed.push(k);
      });

      cur = next;
      setRightVisual(next);
      onChangeRef.current(next);
      for (const act of newlyPressed) {
        onEdgeRef.current(act);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        touchToAction.set(t.identifier, hitTestAction(t.clientX, t.clientY));
      }
      syncButtons();
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (touchToAction.has(t.identifier)) {
          touchToAction.set(t.identifier, hitTestAction(t.clientX, t.clientY));
        }
      }
      syncButtons();
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        touchToAction.delete(e.changedTouches[i].identifier);
      }
      syncButtons();
    };

    zoneEl.addEventListener('touchstart', onTouchStart, { passive: false });
    zoneEl.addEventListener('touchmove', onTouchMove, { passive: false });
    zoneEl.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    zoneEl.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      zoneEl.removeEventListener('touchstart', onTouchStart);
      zoneEl.removeEventListener('touchmove', onTouchMove);
      zoneEl.removeEventListener('touchend', onTouchEndOrCancel);
      zoneEl.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, []);

  const clampedOpacity = Math.max(0.15, Math.min(0.9, opacity));
  const armLen = Math.round((metrics.dpadSize - metrics.dpadArmThick) / 2);
  const armThick = metrics.dpadArmThick;

  const armStyle = (active: boolean): React.CSSProperties => ({
    backgroundColor: active ? 'rgba(255, 255, 255, 0.48)' : 'rgba(255, 255, 255, 0.17)',
    borderColor: active ? 'rgba(255, 255, 255, 0.98)' : 'rgba(255, 255, 255, 0.78)',
    boxShadow: active
      ? '0 0 12px rgba(255, 255, 255, 0.55), inset 0 0 8px rgba(255, 255, 255, 0.35)'
      : 'inset 0 0 4px rgba(0, 0, 0, 0.25)',
    transform: active ? 'scale(0.93)' : 'scale(1)',
    transition: 'transform 60ms ease, background-color 60ms ease, box-shadow 60ms ease',
  });

  const renderActionBtn = (
    action: RightActionKey,
    label: string,
    posStyle: React.CSSProperties,
    icon: React.ReactNode
  ) => {
    const active = rightVisual[action];
    return (
      <div
        className="pointer-events-none absolute rounded-full flex flex-col items-center justify-center select-none"
        style={{
          ...posStyle,
          width: `${metrics.btnDiameter}px`,
          height: `${metrics.btnDiameter}px`,
          border: active ? '2px solid rgba(255, 255, 255, 1)' : '1.5px solid rgba(255, 255, 255, 0.82)',
          backgroundColor: active ? 'rgba(255, 255, 255, 0.46)' : 'rgba(255, 255, 255, 0.16)',
          boxShadow: active
            ? '0 0 14px rgba(255, 255, 255, 0.65), inset 0 0 10px rgba(255, 255, 255, 0.35)'
            : '0 2px 6px rgba(0, 0, 0, 0.35), inset 0 0 6px rgba(255, 255, 255, 0.08)',
          transform: active ? 'scale(0.91)' : 'scale(1)',
          transition: 'transform 55ms ease, background-color 55ms ease, box-shadow 55ms ease',
        }}
      >
        <div className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{icon}</div>
        <span
          className={`font-pixel ${metrics.labelClass} leading-none text-white mt-0.5 tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]`}
        >
          {label}
        </span>
      </div>
    );
  };

  const half = diamondSpan / 2;
  const r = metrics.btnDiameter / 2;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-25 flex items-end justify-between select-none touch-none"
      style={{
        paddingLeft: 'max(10px, env(safe-area-inset-left))',
        paddingRight: 'max(10px, env(safe-area-inset-right))',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* LEFT SIDE: PSP-Style Transparent Plus D-Pad with generous invisible touch margin */}
      <div
        ref={dpadZoneRef}
        className="pointer-events-auto relative flex items-center justify-center touch-none select-none"
        style={{
          width: `${metrics.dpadSize + metrics.hitPadding * 2}px`,
          height: `${metrics.dpadSize + metrics.hitPadding * 2}px`,
          marginLeft: `-${Math.round(metrics.hitPadding * 0.45)}px`,
          marginBottom: `-${Math.round(metrics.hitPadding * 0.45)}px`,
          opacity: clampedOpacity,
        }}
      >
        <div
          ref={dpadVisualRef}
          className="pointer-events-none relative"
          style={{
            width: `${metrics.dpadSize}px`,
            height: `${metrics.dpadSize}px`,
          }}
        >
          {/* Center pivot */}
          <div
            className="absolute rounded-md"
            style={{
              left: `${armLen}px`,
              top: `${armLen}px`,
              width: `${armThick}px`,
              height: `${armThick}px`,
              backgroundColor: 'rgba(255, 255, 255, 0.14)',
              border: '1px solid rgba(255, 255, 255, 0.35)',
            }}
          >
            <div className="w-3 h-3 rounded-full border border-white/45 bg-white/10 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>

          {/* UP ARM */}
          <div
            className="absolute rounded-t-xl border-[1.5px] flex items-center justify-center"
            style={{
              left: `${armLen}px`,
              top: 0,
              width: `${armThick}px`,
              height: `${armLen + 2}px`,
              borderBottomWidth: 0,
              ...armStyle(dpadVisual.up),
            }}
          >
            <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
              <path
                d="M8 2L14 11H2L8 2Z"
                fill="rgba(255,255,255,0.92)"
                stroke="rgba(0,0,0,0.45)"
                strokeWidth="1"
              />
            </svg>
          </div>

          {/* DOWN ARM */}
          <div
            className="absolute rounded-b-xl border-[1.5px] flex items-center justify-center"
            style={{
              left: `${armLen}px`,
              bottom: 0,
              width: `${armThick}px`,
              height: `${armLen + 2}px`,
              borderTopWidth: 0,
              ...armStyle(dpadVisual.down),
            }}
          >
            <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
              <path
                d="M8 12L2 3H14L8 12Z"
                fill="rgba(255,255,255,0.92)"
                stroke="rgba(0,0,0,0.45)"
                strokeWidth="1"
              />
            </svg>
          </div>

          {/* LEFT ARM */}
          <div
            className="absolute rounded-l-xl border-[1.5px] flex items-center justify-center"
            style={{
              left: 0,
              top: `${armLen}px`,
              width: `${armLen + 2}px`,
              height: `${armThick}px`,
              borderRightWidth: 0,
              ...armStyle(dpadVisual.left),
            }}
          >
            <svg width="14" height="16" viewBox="0 0 14 16" fill="none">
              <path
                d="M2 8L11 2V14L2 8Z"
                fill="rgba(255,255,255,0.92)"
                stroke="rgba(0,0,0,0.45)"
                strokeWidth="1"
              />
            </svg>
          </div>

          {/* RIGHT ARM */}
          <div
            className="absolute rounded-r-xl border-[1.5px] flex items-center justify-center"
            style={{
              right: 0,
              top: `${armLen}px`,
              width: `${armLen + 2}px`,
              height: `${armThick}px`,
              borderLeftWidth: 0,
              ...armStyle(dpadVisual.right),
            }}
          >
            <svg width="14" height="16" viewBox="0 0 14 16" fill="none">
              <path
                d="M12 8L3 14V2L12 8Z"
                fill="rgba(255,255,255,0.92)"
                stroke="rgba(0,0,0,0.45)"
                strokeWidth="1"
              />
            </svg>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE: PlayStation-Style 4-Button Transparent Diamond (Right=FIRE, Bottom=JUMP, Left=BOMB, Top=SLIDE) */}
      <div
        ref={rightZoneRef}
        className="pointer-events-auto relative flex items-center justify-center touch-none select-none"
        style={{
          width: `${diamondSpan + metrics.hitPadding * 2}px`,
          height: `${diamondSpan + metrics.hitPadding * 2}px`,
          marginRight: `-${Math.round(metrics.hitPadding * 0.45)}px`,
          marginBottom: `-${Math.round(metrics.hitPadding * 0.45)}px`,
          opacity: clampedOpacity,
        }}
      >
        <div
          ref={rightDiamondRef}
          className="pointer-events-none relative"
          style={{
            width: `${diamondSpan}px`,
            height: `${diamondSpan}px`,
          }}
        >
          {/* TOP = SLIDE */}
          {renderActionBtn(
            'slide',
            'SLIDE',
            { left: `${half - r}px`, top: `${half - metrics.diamondOffset - r}px` },
            <svg width={metrics.iconSize} height={metrics.iconSize} viewBox="0 0 24 24" fill="none">
              <path
                d="M4 17L12 12L4 7V17ZM13 17L21 12L13 7V17Z"
                fill="currentColor"
              />
            </svg>
          )}

          {/* LEFT = BOMB */}
          {renderActionBtn(
            'grenade',
            'BOMB',
            { left: `${half - metrics.diamondOffset - r}px`, top: `${half - r}px` },
            <svg width={metrics.iconSize} height={metrics.iconSize} viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="14" r="6.5" stroke="currentColor" strokeWidth="2.2" fill="rgba(255,255,255,0.2)" />
              <path d="M15 8.5L17.5 6M17.5 6L19.5 4.5M17.5 6L20 7.5M17.5 6L16 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}

          {/* RIGHT = FIRE */}
          {renderActionBtn(
            'shoot',
            'FIRE',
            { left: `${half + metrics.diamondOffset - r}px`, top: `${half - r}px` },
            <svg width={metrics.iconSize} height={metrics.iconSize} viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <path d="M12 2V6M12 18V22M2 12H6M18 12H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}

          {/* BOTTOM = JUMP */}
          {renderActionBtn(
            'jump',
            'JUMP',
            { left: `${half - r}px`, top: `${half + metrics.diamondOffset - r}px` },
            <svg width={metrics.iconSize} height={metrics.iconSize} viewBox="0 0 24 24" fill="none">
              <path
                d="M12 4L4 14H9.5V20H14.5V14H20L12 4Z"
                fill="currentColor"
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
};
