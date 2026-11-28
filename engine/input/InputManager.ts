import { ControlInputs, InputSettings, WheelPedalCalibration } from '../types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function applyCurve(raw: number, deadzone: number, gamma: number): number {
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / Math.max(1e-4, 1 - deadzone);
  return Math.sign(raw) * Math.pow(clamp(scaled, 0, 1), gamma);
}

export interface HIDDeviceInfo {
  id: string;
  productName: string;
  vendorId: number;
  productId: number;
  connected: boolean;
}

interface WebHIDInputReportEvent {
  data: DataView;
}

interface WebHIDDevice {
  opened: boolean;
  vendorId: number;
  productId: number;
  productName: string;
  open(): Promise<void>;
  addEventListener(type: 'inputreport', listener: (evt: WebHIDInputReportEvent) => void): void;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
}

interface WebHIDApi {
  requestDevice(options: { filters: unknown[] }): Promise<WebHIDDevice[]>;
}

/**
 * Unified input manager supporting:
 * - Keyboard (speed-sensitive steering curve, tap-smoothing, customizable keybinds)
 * - Mouse steering mode
 * - Gamepad API (analog triggers + rumble/haptic feedback)
 * - Steering Wheel & Pedals (multi-axis Gamepad API + WebHID with 360° F1 lock & FFB output)
 */
export class InputManager {
  private settings: InputSettings;
  private keysDown = new Set<string>();
  private mouseSteerNormalized = 0;
  private mouseButtonsDown = new Set<number>();
  private kbSteerState = 0;
  private hidDevice: WebHIDDevice | null = null;
  private hidAxes = { steer: 0, throttle: 0, brake: 0, clutch: 0 };
  private lastRumbleTime = 0;

  public onCameraCycle?: () => void;
  public onResetCar?: () => void;

  private prevCamKey = false;
  private prevResetKey = false;

  constructor(settings: InputSettings) {
    this.settings = settings;
  }

  public setSettings(settings: InputSettings): void {
    this.settings = settings;
  }

  public attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keysDown.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (this.settings.device !== 'mouse') return;
      const halfW = window.innerWidth * 0.5;
      const norm = (halfW - e.clientX) / Math.max(1, halfW); // left = +1, right = -1
      this.mouseSteerNormalized = clamp(norm * this.settings.mouseSensitivity, -1, 1);
    };
    const onMouseDown = (e: MouseEvent) => {
      this.mouseButtonsDown.add(e.button);
    };
    const onMouseUp = (e: MouseEvent) => {
      this.mouseButtonsDown.delete(e.button);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }

  public async connectWebHIDWheel(): Promise<HIDDeviceInfo | null> {
    const nav = navigator as Navigator & { hid?: WebHIDApi };
    if (!nav.hid) return null;
    try {
      const devices = await nav.hid.requestDevice({ filters: [] });
      if (!devices || devices.length === 0) return null;
      const dev = devices[0];
      if (!dev.opened) {
        await dev.open();
      }
      this.hidDevice = dev;
      dev.addEventListener('inputreport', (evt: WebHIDInputReportEvent) => {
        const bytes = new Uint8Array(evt.data.buffer);
        // Generic HID wheel/pedal report parser (16-bit or 8-bit axes fallback)
        if (bytes.length >= 6) {
          const rawSteer = ((bytes[1] << 8) | bytes[0]) / 32767.5 - 1;
          this.hidAxes.steer = clamp(-rawSteer, -1, 1);
          this.hidAxes.throttle = clamp(bytes[2] / 255, 0, 1);
          this.hidAxes.brake = clamp(bytes[3] / 255, 0, 1);
          this.hidAxes.clutch = clamp(bytes[4] / 255, 0, 1);
        }
      });
      return {
        id: `${dev.vendorId}:${dev.productId}`,
        productName: dev.productName || 'WebHID Steering Wheel',
        vendorId: dev.vendorId,
        productId: dev.productId,
        connected: true,
      };
    } catch {
      return null;
    }
  }

  public getConnectedGamepads(): Array<{ index: number; id: string; axes: number; buttons: number }> {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    const pads = navigator.getGamepads();
    const out: Array<{ index: number; id: string; axes: number; buttons: number }> = [];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p) {
        out.push({ index: p.index, id: p.id, axes: p.axes.length, buttons: p.buttons.length });
      }
    }
    return out;
  }

  public poll(dt: number, speedKph: number): ControlInputs {
    const kb = this.settings.keyBindings;
    const cal: WheelPedalCalibration = this.settings.calibration;

    // Edge-triggered actions from keyboard
    const camDown = this.keysDown.has(kb.cameraCycle);
    if (camDown && !this.prevCamKey) this.onCameraCycle?.();
    this.prevCamKey = camDown;

    const resetDown = this.keysDown.has(kb.resetCar);
    if (resetDown && !this.prevResetKey) this.onResetCar?.();
    this.prevResetKey = resetDown;

    let throttle = this.keysDown.has(kb.throttle) ? 1 : 0;
    let brake = this.keysDown.has(kb.brake) ? 1 : 0;
    let steer = 0;
    let clutch = 0;

    // Keyboard tap-smoothed & speed-sensitive steering
    const steerLeft = this.keysDown.has(kb.steerLeft) ? 1 : 0;
    const steerRight = this.keysDown.has(kb.steerRight) ? 1 : 0;
    const kbTarget = steerLeft - steerRight;

    // Speed-sensitive steering cap: F1 cars only need ~3-6 deg wheel angle at 200+ kph
    // (full ~20 deg lock is only for slow hairpins like Monaco)
    const speedSteerCap = clamp(1.0 - (speedKph - 45) / 260, 0.22, 1.0);
    const kbRate = this.settings.keyboardSteerSpeed * (1.6 - 0.6 * this.settings.keyboardTapSmoothing);
    if (kbTarget !== 0) {
      this.kbSteerState += kbTarget * kbRate * dt * 2.2;
      this.kbSteerState = clamp(this.kbSteerState, -speedSteerCap, speedSteerCap);
    } else {
      const recenterRate = 7.5 + (1 - this.settings.keyboardTapSmoothing) * 4.5;
      this.kbSteerState *= Math.max(0, 1 - recenterRate * dt);
    }

    let shiftUp = this.keysDown.has(kb.shiftUp);
    let shiftDown = this.keysDown.has(kb.shiftDown);
    let drsToggle = this.keysDown.has(kb.drsOrActiveAero);
    let ersBoost = this.keysDown.has(kb.ersBoost);
    let pitLimiterToggle = this.keysDown.has(kb.pitLimiter);

    if (this.settings.device === 'keyboard') {
      steer = this.kbSteerState;
    } else if (this.settings.device === 'mouse') {
      steer = this.mouseSteerNormalized;
      if (this.mouseButtonsDown.has(0)) throttle = 1;
      if (this.mouseButtonsDown.has(2)) brake = 1;
    } else if (this.settings.device === 'gamepad' || this.settings.device === 'wheel') {
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads[0] ?? pads[1] ?? pads[2] ?? pads[3] ?? null;

      if (this.settings.device === 'wheel' && this.hidDevice?.opened) {
        const lockScale = 360 / Math.max(180, cal.steeringLockDeg);
        steer = applyCurve(
          this.hidAxes.steer * (cal.invertSteerAxis ? -1 : 1) * lockScale,
          cal.steeringDeadzone,
          cal.steeringLinearity
        );
        throttle = Math.max(
          throttle,
          applyCurve(this.hidAxes.throttle, cal.throttleDeadzone, cal.throttleGamma)
        );
        brake = Math.max(
          brake,
          applyCurve(this.hidAxes.brake, cal.brakeDeadzone, cal.brakeGamma)
        );
        clutch = applyCurve(this.hidAxes.clutch, cal.clutchDeadzone, 1.0);
      } else if (pad) {
        if (this.settings.device === 'gamepad') {
          const rawSteer = -(pad.axes[0] ?? 0); // gamepad left is -1 -> our steer left is +1
          steer = applyCurve(rawSteer, cal.steeringDeadzone, cal.steeringLinearity) * speedSteerCap;
          const r2 = pad.buttons[7]?.value ?? 0;
          const l2 = pad.buttons[6]?.value ?? 0;
          throttle = Math.max(throttle, applyCurve(r2, cal.throttleDeadzone, cal.throttleGamma));
          brake = Math.max(brake, applyCurve(l2, cal.brakeDeadzone, cal.brakeGamma));
          shiftUp = shiftUp || Boolean(pad.buttons[5]?.pressed || pad.buttons[0]?.pressed);
          shiftDown = shiftDown || Boolean(pad.buttons[4]?.pressed || pad.buttons[2]?.pressed);
          drsToggle = drsToggle || Boolean(pad.buttons[3]?.pressed);
          ersBoost = ersBoost || Boolean(pad.buttons[1]?.pressed);
        } else {
          // Multi-axis Steering Wheel via Gamepad API
          const rawSteer = -(pad.axes[cal.steerAxisIndex] ?? 0) * (cal.invertSteerAxis ? -1 : 1);
          const lockScale = 360 / Math.max(180, cal.steeringLockDeg);
          steer = clamp(
            applyCurve(rawSteer * lockScale, cal.steeringDeadzone, cal.steeringLinearity),
            -1,
            1
          );
          const rawThr = pad.axes[cal.throttleAxisIndex] ?? -1;
          const thrNorm = clamp((cal.invertThrottleAxis ? -rawThr : rawThr) * 0.5 + 0.5, 0, 1);
          const rawBrk = pad.axes[cal.brakeAxisIndex] ?? -1;
          const brkNorm = clamp((cal.invertBrakeAxis ? -rawBrk : rawBrk) * 0.5 + 0.5, 0, 1);
          throttle = Math.max(throttle, applyCurve(thrNorm, cal.throttleDeadzone, cal.throttleGamma));
          brake = Math.max(brake, applyCurve(brkNorm, cal.brakeDeadzone, cal.brakeGamma));
          shiftUp = shiftUp || Boolean(pad.buttons[4]?.pressed || pad.buttons[0]?.pressed);
          shiftDown = shiftDown || Boolean(pad.buttons[5]?.pressed || pad.buttons[1]?.pressed);
          drsToggle = drsToggle || Boolean(pad.buttons[2]?.pressed);
          ersBoost = ersBoost || Boolean(pad.buttons[3]?.pressed);
        }
      } else {
        // Fallback to keyboard if gamepad/wheel disconnected
        steer = this.kbSteerState;
      }
    }

    return {
      throttle: clamp(throttle, 0, 1),
      brake: clamp(brake, 0, 1),
      steer: clamp(steer, -1, 1),
      clutch: clamp(clutch, 0, 1),
      shiftUp,
      shiftDown,
      drsToggle,
      ersBoost,
      pitLimiterToggle,
    };
  }

  /**
   * Dispatches haptic rumble to Gamepad API and simulated FFB report to WebHID wheel (if opened).
   */
  public sendForceFeedback(
    ffbTorqueNorm: number,
    kerbIntensity: number,
    lockupIntensity: number
  ): void {
    const now = performance.now();
    if (now - this.lastRumbleTime < 35) return;
    this.lastRumbleTime = now;

    if (this.settings.device === 'gamepad' && this.settings.gamepadRumble && navigator.getGamepads) {
      const pad = navigator.getGamepads()[0];
      const actuator = (pad as Gamepad & { vibrationActuator?: GamepadHapticActuator })
        ?.vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        const weak = clamp(Math.abs(ffbTorqueNorm) * 0.35 + lockupIntensity * 0.65, 0, 1);
        const strong = clamp(kerbIntensity * 0.75 + lockupIntensity * 0.4, 0, 1);
        if (weak > 0.04 || strong > 0.04) {
          actuator
            .playEffect('dual-rumble', {
              duration: 50,
              strongMagnitude: strong,
              weakMagnitude: weak,
            })
            .catch(() => {});
        }
      }
    }

    // WebHID FFB constant force output (standard PID report 0x01 best-effort)
    if (this.settings.device === 'wheel' && this.hidDevice?.opened) {
      const gained = clamp(
        ffbTorqueNorm * this.settings.calibration.ffbGain,
        -1,
        1
      );
      const signedForce = Math.round(gained * 127);
      try {
        const buf = new Int8Array([signedForce, Math.round(kerbIntensity * 60)]);
        this.hidDevice.sendReport(1, buf).catch(() => {});
      } catch {
        // Ignore wheels without PID output report 1
      }
    }
  }
}

export const DEFAULT_INPUT_SETTINGS: InputSettings = {
  device: 'keyboard',
  keyboardSteerSpeed: 2.4,
  keyboardTapSmoothing: 0.45,
  mouseSensitivity: 1.2,
  gamepadRumble: true,
  keyBindings: {
    throttle: 'KeyW',
    brake: 'KeyS',
    steerLeft: 'KeyA',
    steerRight: 'KeyD',
    shiftUp: 'KeyE',
    shiftDown: 'KeyQ',
    drsOrActiveAero: 'KeyR',
    ersBoost: 'Space',
    pitLimiter: 'KeyP',
    cameraCycle: 'KeyC',
    resetCar: 'KeyX',
  },
  calibration: {
    steeringLockDeg: 360,
    steeringDeadzone: 0.02,
    steeringLinearity: 1.0,
    throttleDeadzone: 0.02,
    throttleGamma: 1.0,
    brakeDeadzone: 0.03,
    brakeGamma: 1.15,
    clutchDeadzone: 0.05,
    ffbGain: 0.85,
    ffbMinForce: 0.03,
    invertSteerAxis: false,
    invertThrottleAxis: false,
    invertBrakeAxis: false,
    steerAxisIndex: 0,
    throttleAxisIndex: 2,
    brakeAxisIndex: 5,
    clutchAxisIndex: 3,
  },
};
