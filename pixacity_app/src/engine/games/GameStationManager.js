import * as THREE from 'three';
import { GAME_STATIONS } from '../../config/hangoutSpaceConfig.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shortTitle(station) {
  if (station.id === 'arcade_invaders') return 'Invaders';
  if (station.id === 'arcade_breaker') return 'Breaker';
  return station.label;
}

function clipText(str, maxLen) {
  const s = String(str || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1))}…`;
}

export class GameStationManager {
  constructor(scene) {
    this.scene = scene;
    this.stations = GAME_STATIONS;
    this.nearestStation = null;
    this.nearestSpotIdx = null;
    this.tableState = new Map();

    // Shared floor interaction ring shown beneath the closest valid station spot
    const ringGeo = new THREE.RingGeometry(0.45, 0.56, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.highlightRing = new THREE.Mesh(ringGeo, ringMat);
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    /** @type {Map<string, { sprite: THREE.Sprite, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, texture: THREE.CanvasTexture, lastSig: string }>} */
    this.badges = new Map();

    for (const station of this.stations) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 84;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;

      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(station.badgePos[0], station.badgePos[1], station.badgePos[2]);
      // Keep arcade badge width (< 0.88m cabinet spacing) so adjacent tags never overlap
      if (station.mode === 'singleplayer') {
        sprite.scale.set(0.76, 0.25, 1);
      } else {
        sprite.scale.set(1.12, 0.34, 1);
      }
      this.scene.add(sprite);

      const entry = { sprite, canvas, ctx, texture, lastSig: '' };
      this.badges.set(station.id, entry);
      this._drawBadge(
        entry,
        shortTitle(station),
        station.mode === 'singleplayer' ? 'High score' : 'Play',
        '#22c55e',
        '#ffffff'
      );
    }
  }

  _drawBadge(entry, title, subtitle, pillBg, textColor) {
    const sig = `${title}|${subtitle}|${pillBg}|${textColor}`;
    if (entry.lastSig === sig) return;
    entry.lastSig = sig;

    const { ctx, canvas, texture } = entry;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Compact dark backing with cel border
    roundRect(ctx, 6, 6, w - 12, h - 12, 20);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = pillBg;
    ctx.stroke();

    // Accent dot
    ctx.beginPath();
    ctx.arc(26, 28, 7, 0, Math.PI * 2);
    ctx.fillStyle = pillBg;
    ctx.fill();

    // Title
    ctx.fillStyle = textColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 20px Outfit, Inter, sans-serif';
    ctx.fillText(clipText(title, 18), 40, 28);

    // Subtitle
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.font = '700 15px Inter, sans-serif';
    ctx.fillText(clipText(subtitle, 24), 18, 57);

    texture.needsUpdate = true;
  }

  updateStationsState(gameTables = {}, highScores = {}, participants = []) {
    const nameOf = (peerId) =>
      clipText(participants.find((p) => p.peerId === peerId)?.name || 'Player', 9);

    for (const station of this.stations) {
      const table = gameTables?.[station.id] || { players: [], spectators: [], playerSpots: {} };
      const players = table.players || [];
      this.tableState.set(station.id, {
        players: [...players],
        playerSpots: { ...(table.playerSpots || {}) },
      });

      const entry = this.badges.get(station.id);
      if (!entry) continue;
      const baseLabel = shortTitle(station);

      if (station.mode === 'multiplayer') {
        if (players.length === 0) {
          this._drawBadge(entry, baseLabel, 'Walk up to play', '#22c55e', '#ffffff');
        } else if (players.length === 1) {
          this._drawBadge(
            entry,
            `${baseLabel} (1/2)`,
            `Wait: ${nameOf(players[0])}`,
            '#facc15',
            '#ffffff'
          );
        } else {
          this._drawBadge(
            entry,
            `${nameOf(players[0])} vs ${nameOf(players[1])}`,
            'Watch match',
            '#ff6b1a',
            '#ffffff'
          );
        }
      } else {
        const scores = highScores?.[station.id] || [];
        const top = scores[0];
        if (players.length >= 1) {
          this._drawBadge(
            entry,
            `${baseLabel} · Busy`,
            `${nameOf(players[0])} playing`,
            '#ff6b1a',
            '#ffffff'
          );
        } else if (top) {
          this._drawBadge(
            entry,
            baseLabel,
            `Top: ${clipText(top.name, 8)} ${top.score}`,
            '#38bdf8',
            '#ffffff'
          );
        } else {
          this._drawBadge(entry, baseLabel, 'High score', '#38bdf8', '#ffffff');
        }
      }
    }
  }

  _getOccupiedSpotSet(station) {
    const st = this.tableState.get(station.id);
    const players = st?.players || [];
    const spotMap = st?.playerSpots || {};
    const occupied = new Set();

    for (const pid of players) {
      const idx = spotMap[pid];
      if (Number.isInteger(idx)) occupied.add(idx);
    }

    // Fallback if table came from an older snapshot without explicit spot indices
    if (occupied.size === 0 && players.length > 0) {
      for (let i = 0; i < Math.min(players.length, station.playerSpots.length); i += 1) {
        occupied.add(i);
      }
    }
    return occupied;
  }

  getActiveSpotFor(station, playerPos) {
    if (!station) return null;
    const st = this.tableState.get(station.id);
    const players = st?.players || [];

    if (station.mode === 'singleplayer') {
      if (players.length >= 1) return null;
      return { spot: station.playerSpots[0], spotIdx: 0, color: 0x22c55e };
    }

    if (players.length >= 2) {
      if (station.spectateSpot) {
        return { spot: station.spectateSpot, spotIdx: null, color: 0x0ea5e9 };
      }
      return null;
    }

    if (players.length === 1) {
      const occupied = this._getOccupiedSpotSet(station);
      let freeIdx = 0;
      for (let i = 0; i < station.playerSpots.length; i += 1) {
        if (!occupied.has(i)) {
          freeIdx = i;
          break;
        }
      }
      const spot = station.playerSpots[freeIdx];
      return spot ? { spot, spotIdx: freeIdx, color: 0x22c55e } : null;
    }

    // 0 players: highlight the closer of the two opposing sides
    const s0 = station.playerSpots[0];
    const s1 = station.playerSpots[1];
    if (!s1 || !playerPos) return { spot: s0, spotIdx: 0, color: 0x22c55e };
    const d0 = (playerPos.x - s0.x) ** 2 + (playerPos.z - s0.z) ** 2;
    const d1 = (playerPos.x - s1.x) ** 2 + (playerPos.z - s1.z) ** 2;
    return d0 <= d1
      ? { spot: s0, spotIdx: 0, color: 0x22c55e }
      : { spot: s1, spotIdx: 1, color: 0x22c55e };
  }

  setRingVisible(visible) {
    this.highlightRing.visible = Boolean(visible);
  }

  update(elapsed, playerPos, isSeated) {
    if (isSeated) {
      this.nearestStation = null;
      this.nearestSpotIdx = null;
      this.highlightRing.visible = false;
      return null;
    }

    let best = null;
    let bestDistSq = Infinity;

    for (const station of this.stations) {
      const st = this.tableState.get(station.id);
      const players = st?.players || [];

      if (station.mode === 'singleplayer') {
        const s0 = station.playerSpots[0];
        const dx = playerPos.x - s0.x;
        const dz = playerPos.z - s0.z;
        const distSq = dx * dx + dz * dz;
        if (distSq <= 1.25 * 1.25 && distSq < bestDistSq) {
          bestDistSq = distSq;
          best = station;
        }
        continue;
      }

      if (players.length === 0) {
        const active = this.getActiveSpotFor(station, playerPos);
        if (!active?.spot) continue;
        const dx = playerPos.x - active.spot.x;
        const dz = playerPos.z - active.spot.z;
        const distSq = dx * dx + dz * dz;
        if (distSq <= 1.35 * 1.35 && distSq < bestDistSq) {
          bestDistSq = distSq;
          best = station;
        }
      } else if (players.length === 1) {
        // Strictly allow joining only from the remaining FREE side
        const active = this.getActiveSpotFor(station, playerPos);
        if (!active?.spot) continue;
        const dx = playerPos.x - active.spot.x;
        const dz = playerPos.z - active.spot.z;
        const distSq = dx * dx + dz * dz;
        if (distSq <= 1.35 * 1.35 && distSq < bestDistSq) {
          bestDistSq = distSq;
          best = station;
        }
      } else {
        // 2/2 Match in progress: allow spectating near spectateSpot or table center
        const spec = station.spectateSpot;
        const specDistSq = spec
          ? (playerPos.x - spec.x) ** 2 + (playerPos.z - spec.z) ** 2
          : Infinity;
        const centerDistSq =
          (playerPos.x - station.pos[0]) ** 2 + (playerPos.z - station.pos[2]) ** 2;
        const rSq = station.interactRadius * station.interactRadius;
        if (specDistSq <= 1.65 * 1.65 || centerDistSq <= rSq) {
          const checkDistSq = Math.min(specDistSq, centerDistSq);
          if (checkDistSq < bestDistSq) {
            bestDistSq = checkDistSq;
            best = station;
          }
        }
      }
    }

    this.nearestStation = best;
    const activeRing = best ? this.getActiveSpotFor(best, playerPos) : null;
    this.nearestSpotIdx = activeRing?.spotIdx ?? null;

    if (activeRing?.spot) {
      this.highlightRing.visible = true;
      this.highlightRing.position.set(activeRing.spot.x, 0.025, activeRing.spot.z);
      const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.07;
      this.highlightRing.scale.set(pulse, 1, pulse);
      this.highlightRing.material.color.setHex(activeRing.color);
    } else {
      this.highlightRing.visible = false;
    }

    return best;
  }

  dispose() {
    this.scene.remove(this.highlightRing);
    this.highlightRing.geometry.dispose();
    this.highlightRing.material.dispose();

    for (const entry of this.badges.values()) {
      this.scene.remove(entry.sprite);
      entry.texture.dispose();
      entry.sprite.material.dispose();
    }
    this.badges.clear();
  }
}
