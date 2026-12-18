import * as THREE from 'three';
import { SCREEN_CONFIG } from '../../config/hangoutSpaceConfig.js';

const GRAVITY = -19.0;
const JUMP_SPEED = 6.6;
const WALK_SPEED = 3.2;
const RUN_SPEED = 5.4;
const COYOTE_TIME = 0.1;
const WHISKER_OFFSETS = [0, -0.18, 0.18];

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class PlayerController {
  constructor(domElement, collisionSystem, options = {}) {
    this.domElement = domElement;
    this.collision = collisionSystem;
    this.isTouchDevice = Boolean(options.isTouchDevice);

    this.position = new THREE.Vector3(0, 0, 0.65);
    this.velocityY = 0;
    this.yaw = Math.PI;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.floorY = 0;
    this.jumpHeight = 0;
    this.animState = 'idle';
    this.isMoving = false;
    this.isRunning = false;

    // Third-person camera orbit & collision state
    this.camYaw = 0;
    this.camPitch = 0.24;
    this.camDist = 4.0;
    this.currentCamDist = 4.0;
    this.sensitivity = 1.0;

    this.camLookPos = new THREE.Vector3(0, 1.4, 0.65);
    this.camPos = new THREE.Vector3(0, 2.5, 4.8);
    this.camInitialized = false;

    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._raySide = new THREE.Vector3();
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._targetLook = new THREE.Vector3();
    this._outCamPos = new THREE.Vector3();
    this._presCam = new THREE.Vector3();
    this._presLook = new THREE.Vector3();
    this._seatLook = new THREE.Vector3();
    this._motionSnapshot = {
      animState: 'idle',
      isMoving: false,
      isRunning: false,
      jumpHeight: 0,
      velocityY: 0,
    };

    // Input state
    this.keys = new Set();
    this.joystick = { x: 0, y: 0, sprint: false };
    this.jumpQueued = false;
    this.inputDisabled = false;

    // Seating state
    this.seatedSeat = null;
    this.seatGlideTimer = 0;
    this.seatStartPos = new THREE.Vector3();
    this.presentationFreeLook = false;

    // Pointer state
    this.isDragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.activeDragPointerId = null;
    this._wasPointerLocked = false;

    this.onInteractPressed = options.onInteractPressed || null;
    this.onStandRequested = options.onStandRequested || null;
    this.onToggleMicRequested = options.onToggleMicRequested || null;
    this.onToggleFreeLookRequested = options.onToggleFreeLookRequested || null;
    this.onFreeLookChanged = options.onFreeLookChanged || null;
    this.onPointerLockChange = options.onPointerLockChange || null;

    this._bindEvents();
  }

  setCameraObstacles(meshes) {
    this.cameraObstacles = Array.isArray(meshes) ? meshes : [];
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.3, Math.min(2.5, Number(val) || 1.0));
  }

  setInputDisabled(disabled) {
    this.inputDisabled = Boolean(disabled);
    if (disabled) {
      this.keys.clear();
      this.joystick.x = 0;
      this.joystick.y = 0;
      this.joystick.sprint = false;
      this.isDragging = false;
      this.activeDragPointerId = null;
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  requestPointerLock() {
    if (
      this.isTouchDevice ||
      this.inputDisabled ||
      !this.domElement.isConnected ||
      document.visibilityState !== 'visible' ||
      document.pointerLockElement === this.domElement
    ) {
      return;
    }
    try {
      Promise.resolve(this.domElement.requestPointerLock?.()).catch(() => {});
    } catch {
      // Fallback drag-to-look remains active if pointer lock is blocked
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  setSpawn(spawn) {
    this.position.set(spawn.x, spawn.y ?? 0, spawn.z);
    this.yaw = spawn.yaw ?? Math.PI;
    this.velocityY = 0;
    this.grounded = true;
    this.floorY = this.collision.getFloorHeight(this.position.x, this.position.z);
    this.jumpHeight = 0;
    this.camYaw = normalizeAngle(this.yaw + Math.PI);
    this.camPitch = 0.24;
    this.currentCamDist = this.camDist;
    this.camInitialized = false;
  }

  snapToSpot(spot) {
    if (!spot) return;
    this.position.set(spot.x, spot.y ?? 0, spot.z);
    this.collision.resolveMovement(this.position);
    this.floorY = this.collision.getFloorHeight(this.position.x, this.position.z);
    this.yaw = spot.yaw ?? this.yaw;
    this.velocityY = 0;
    this.grounded = true;
    this.jumpHeight = 0;
    this.animState = 'idle';
    this.isMoving = false;
    this.isRunning = false;
  }

  setJoystick(x, y, sprint = false) {
    this.joystick.x = x;
    this.joystick.y = y;
    this.joystick.sprint = Boolean(sprint);
  }

  triggerJump() {
    this.jumpQueued = true;
  }

  rotateCamera(deltaX, deltaY) {
    if (Math.abs(deltaX) > 250 || Math.abs(deltaY) > 250) return;
    const scale = 0.0028 * this.sensitivity;
    this.camYaw = normalizeAngle(this.camYaw - deltaX * scale);
    this.camPitch = Math.max(-0.18, Math.min(1.05, this.camPitch + deltaY * scale));

    if (this.seatedSeat?.isPresentationSeat && !this.presentationFreeLook) {
      this.presentationFreeLook = true;
      this.onFreeLookChanged?.(true);
    }
  }

  setPresentationFreeLook(freeLook) {
    this.presentationFreeLook = Boolean(freeLook);
    this.onFreeLookChanged?.(this.presentationFreeLook);
  }

  enterSeat(seat) {
    this.seatedSeat = seat;
    this.seatGlideTimer = 0.22;
    this.seatStartPos.copy(this.position);
    this.velocityY = 0;
    this.grounded = true;
    this.jumpHeight = 0;
    this.presentationFreeLook = false;
    this.onFreeLookChanged?.(false);

    if (seat.isPresentationSeat) {
      this.camYaw = 0;
      this.camPitch = 0.14;
    } else {
      this.camYaw = normalizeAngle(seat.facingYaw + Math.PI);
      this.camPitch = 0.26;
    }
  }

  exitSeat(overrideSeat = null) {
    const seat = overrideSeat || this.seatedSeat;
    if (!seat) return;
    const [ex, ey, ez] = seat.exitPos;
    this.position.set(ex, ey ?? this.collision.getFloorHeight(ex, ez), ez);
    this.collision.resolveMovement(this.position);
    this.floorY = this.collision.getFloorHeight(this.position.x, this.position.z);
    this.yaw = seat.facingYaw;
    this.seatedSeat = null;
    this.presentationFreeLook = false;
    this.onFreeLookChanged?.(false);
    this.velocityY = 0;
    this.grounded = true;
    this.jumpHeight = 0;
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (this.inputDisabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'KeyF' && !e.repeat && this.seatedSeat?.isPresentationSeat) {
        this.onToggleFreeLookRequested?.();
        return;
      }

      if (e.code === 'KeyE' && !e.repeat) {
        this.onInteractPressed?.();
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (this.seatedSeat) {
          this.onStandRequested?.();
        } else {
          this.jumpQueued = true;
        }
      }

      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.keys.clear();
      this.joystick.x = 0;
      this.joystick.y = 0;
      this.joystick.sprint = false;
      this.jumpQueued = false;
      this.isDragging = false;
      this.activeDragPointerId = null;
    };

    this._onCanvasClick = () => {
      if (!this.isTouchDevice && !this.inputDisabled) {
        this.requestPointerLock();
      }
    };

    this._onPointerDown = (e) => {
      if (this.inputDisabled || this.isTouchDevice) return;
      if (document.pointerLockElement === this.domElement) return;
      if (e.button !== 0 && e.button !== 2) return;
      this.isDragging = true;
      this.activeDragPointerId = e.pointerId;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
    };

    this._onPointerMove = (e) => {
      if (this.inputDisabled) return;
      if (document.pointerLockElement === this.domElement) {
        this.rotateCamera(e.movementX, e.movementY);
        return;
      }
      if (!this.isDragging || e.pointerId !== this.activeDragPointerId) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      this.rotateCamera(dx * 1.4, dy * 1.4);
    };

    this._onPointerUp = (e) => {
      if (e.pointerId === this.activeDragPointerId) {
        this.isDragging = false;
        this.activeDragPointerId = null;
      }
    };

    this._onWheel = (e) => {
      if (this.inputDisabled) return;
      this.camDist = Math.max(2.1, Math.min(6.4, this.camDist + e.deltaY * 0.0025));
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    this._onPointerLockChange = () => {
      const locked = document.pointerLockElement === this.domElement;
      if (!locked && this.inputDisabled && !this._wasPointerLocked) {
        return;
      }
      if (locked === this._wasPointerLocked) {
        return;
      }
      this._wasPointerLocked = locked;
      this.onPointerLockChange?.(locked);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.domElement.addEventListener('click', this._onCanvasClick);
    this.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    this.domElement.addEventListener('wheel', this._onWheel, { passive: true });
    this.domElement.addEventListener('contextmenu', this._onContextMenu);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
  }

  _resolveCameraWithRaycast(origin, desiredDist, yaw, pitch, dt) {
    const cosPitch = Math.cos(pitch);
    const offsetX = Math.sin(yaw) * cosPitch;
    const offsetY = Math.sin(pitch);
    const offsetZ = Math.cos(yaw) * cosPitch;

    this._rayDir.set(offsetX, offsetY, offsetZ).normalize();
    let maxAllowedDist = desiredDist;

    if (desiredDist > 0.4) {
      this._raySide.crossVectors(this._rayDir, this._upVec);
      if (this._raySide.lengthSq() > 1e-5) {
        this._raySide.normalize();
      } else {
        this._raySide.set(1, 0, 0);
      }

      const maxTestDist = desiredDist + 0.25;
      for (let i = 0; i < WHISKER_OFFSETS.length; i += 1) {
        this._rayOrigin.copy(origin).addScaledVector(this._raySide, WHISKER_OFFSETS[i]);
        const hitDist = this.collision.raycastCamera(
          this._rayOrigin.x,
          this._rayOrigin.y,
          this._rayOrigin.z,
          this._rayDir.x,
          this._rayDir.y,
          this._rayDir.z,
          maxTestDist
        );
        if (hitDist < maxTestDist) {
          const safe = Math.max(0.5, hitDist - 0.28);
          if (safe < maxAllowedDist) {
            maxAllowedDist = safe;
          }
        }
      }
    }

    // Pull in almost instantaneously to avoid clipping; ease back out smoothly
    const rate = maxAllowedDist < this.currentCamDist ? 32 : 10;
    this.currentCamDist += (maxAllowedDist - this.currentCamDist) * (1 - Math.exp(-rate * dt));

    this._outCamPos.copy(origin).addScaledVector(this._rayDir, this.currentCamDist);
    this.collision.clampCameraPosition(this._outCamPos);
    this._outCamPos.y = Math.max(0.4, Math.min(4.62, this._outCamPos.y));
    return this._outCamPos;
  }

  update(dt, camera) {
    const clampedDt = Math.min(dt, 0.05);

    if (this.seatedSeat) {
      this._updateSeated(clampedDt, camera);
      return;
    }

    // 1. Gather movement vector (keyboard + mobile joystick)
    let moveForward = 0;
    let moveRight = 0;

    if (!this.inputDisabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

      if (Math.abs(this.joystick.x) > 0.05 || Math.abs(this.joystick.y) > 0.05) {
        moveRight += this.joystick.x;
        moveForward += this.joystick.y;
      }
    }

    const inputMag = Math.hypot(moveRight, moveForward);
    const clampedMag = Math.min(1, inputMag);
    const isMoving = clampedMag > 0.06;

    const keyboardSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const joystickSprint =
      Boolean(this.joystick.sprint) &&
      this.joystick.x * this.joystick.x + this.joystick.y * this.joystick.y > 0.0225;
    const isSprinting = isMoving && (keyboardSprint || joystickSprint);

    this.isMoving = isMoving;
    this.isRunning = isSprinting;

    if (isMoving) {
      const normR = moveRight / inputMag;
      const normF = moveForward / inputMag;

      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      const worldX = fwdX * normF + rightX * normR;
      const worldZ = fwdZ * normF + rightZ * normR;

      const effectiveMag = isSprinting ? Math.max(clampedMag, 0.92) : clampedMag;
      const speed = (isSprinting ? RUN_SPEED : WALK_SPEED) * effectiveMag;
      this.position.x += worldX * speed * clampedDt;
      this.position.z += worldZ * speed * clampedDt;

      // Smoothly turn character toward movement direction
      const targetYaw = Math.atan2(worldX, worldZ);
      const diff = normalizeAngle(targetYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + diff * (1 - Math.exp(-13 * clampedDt)));
    }

    this.collision.resolveMovement(this.position);

    // 2. Smooth step-up floor + Gravity + Jump
    const targetFloor = this.collision.getFloorHeight(this.position.x, this.position.z);
    this.floorY += (targetFloor - this.floorY) * Math.min(1, clampedDt * 14);

    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - clampedDt);
    }

    if (this.jumpQueued && !this.inputDisabled) {
      if (this.grounded || this.coyoteTimer > 0) {
        this.velocityY = JUMP_SPEED;
        this.grounded = false;
        this.coyoteTimer = 0;
      }
    }
    this.jumpQueued = false;

    this.velocityY += GRAVITY * clampedDt;
    this.position.y += this.velocityY * clampedDt;

    if (this.position.y <= this.floorY) {
      this.position.y = this.floorY;
      this.velocityY = 0;
      this.grounded = true;
    } else if (this.position.y > this.floorY + 0.04) {
      this.grounded = false;
    }

    this.jumpHeight = Math.max(0, this.position.y - this.floorY);

    // 3. Determine animation state
    if (!this.grounded && this.jumpHeight > 0.04) {
      this.animState = this.velocityY > 0.25 ? 'jump' : 'fall';
    } else if (isMoving) {
      this.animState = isSprinting ? 'run' : 'walk';
    } else {
      this.animState = 'idle';
    }

    // 4. Third-person camera with raycast obstacle avoidance
    this._targetLook.set(this.position.x, this.position.y + 1.34, this.position.z);

    if (!this.camInitialized) {
      this.camLookPos.copy(this._targetLook);
    } else {
      // Lock horizontal look target rigidly to avatar to eliminate screen-space jitter,
      // while smoothing vertical jump/step changes gracefully.
      this.camLookPos.x = this._targetLook.x;
      this.camLookPos.z = this._targetLook.z;
      const yLerp = 1 - Math.exp(-18 * clampedDt);
      this.camLookPos.y += (this._targetLook.y - this.camLookPos.y) * yLerp;
    }

    const desiredCam = this._resolveCameraWithRaycast(
      this.camLookPos,
      this.camDist,
      this.camYaw,
      this.camPitch,
      clampedDt
    );

    this.camPos.copy(desiredCam);
    this.camInitialized = true;

    camera.position.copy(this.camPos);
    camera.lookAt(this.camLookPos);
  }

  _updateSeated(dt, camera) {
    const seat = this.seatedSeat;
    const [sx, sy, sz] = seat.seatPos;
    this.jumpHeight = 0;

    if (this.seatGlideTimer > 0) {
      this.seatGlideTimer = Math.max(0, this.seatGlideTimer - dt);
      const t = 1 - this.seatGlideTimer / 0.22;
      const smooth = t * t * (3 - 2 * t);
      this.position.set(
        THREE.MathUtils.lerp(this.seatStartPos.x, sx, smooth),
        THREE.MathUtils.lerp(this.seatStartPos.y, sy, smooth),
        THREE.MathUtils.lerp(this.seatStartPos.z, sz, smooth)
      );
      this.isMoving = true;
      this.isRunning = false;
      this.animState = 'walk';
    } else {
      this.position.set(sx, sy, sz);
      this.isMoving = false;
      this.isRunning = false;
      this.animState = seat.seatStyle === 'barstool' ? 'sit_barstool' : 'sit';
    }

    const yawDiff = normalizeAngle(seat.facingYaw - this.yaw);
    this.yaw = normalizeAngle(this.yaw + yawDiff * (1 - Math.exp(-14 * dt)));

    if (seat.isPresentationSeat && !this.presentationFreeLook) {
      const halfFovRad = THREE.MathUtils.degToRad((camera.fov || 52) * 0.5);
      const tanHalfFov = Math.tan(halfFovRad);
      const aspect = Math.max(0.85, camera.aspect || 1.77);
      const distForH = (SCREEN_CONFIG.height * 0.58) / tanHalfFov;
      const distForW = (SCREEN_CONFIG.width * 0.56) / (tanHalfFov * aspect);
      const viewDist = Math.min(4.85, Math.max(3.55, distForH, distForW));
      const camZ = SCREEN_CONFIG.center[2] + viewDist;
      this._presCam.set(sx * 0.08, 2.78, camZ);
      this._presLook.set(
        SCREEN_CONFIG.center[0],
        SCREEN_CONFIG.center[1] - 0.02,
        SCREEN_CONFIG.center[2]
      );
      const lerpRate = 1 - Math.exp(-8.5 * dt);
      this.camPos.lerp(this._presCam, lerpRate);
      this.camLookPos.lerp(this._presLook, lerpRate);
      camera.position.copy(this.camPos);
      camera.lookAt(this.camLookPos);
      return;
    }

    const seatTopY = seat.surfaceY ?? 0.42;
    this._seatLook.set(sx, seatTopY + 0.68, sz);
    const desiredCam = this._resolveCameraWithRaycast(
      this._seatLook,
      3.1,
      this.camYaw,
      this.camPitch,
      dt
    );
    const lookLerp = 1 - Math.exp(-12 * dt);
    this.camPos.copy(desiredCam);
    this.camLookPos.lerp(this._seatLook, lookLerp);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLookPos);
  }

  getMotionSnapshot() {
    const snap = this._motionSnapshot;
    snap.animState = this.animState;
    snap.isMoving = this.isMoving;
    snap.isRunning = this.isRunning;
    snap.jumpHeight = this.jumpHeight;
    snap.velocityY = this.velocityY;
    return snap;
  }

  dispose() {
    this.exitPointerLock();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.domElement.removeEventListener('click', this._onCanvasClick);
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
  }
}
