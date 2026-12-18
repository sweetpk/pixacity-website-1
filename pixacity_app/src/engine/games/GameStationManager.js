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
    this._occupiedCache = new Map();
    this._activeSpotScratch = { spot: null, spotIdx: null, color: 0x22c55e };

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
      sprite.matrixAutoUpdate = false;
      sprite.updateMatrix();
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
      const table = gameTables?.[station.id] || {
        players: [],
        spectators: [],
        playerSpots: {},
        status: 'lobby',
      };
      const players = table.players || [];
      const status = table.status === 'playing' ? 'playing' : 'lobby';
      this.tableState.set(station.id, {
        players: [...players],
        playerSpots: { ...(table.playerSpots || {}) },
        status,
      });

      const entry = this.badges.get(station.id);
      if (!entry) continue;
      const baseLabel = shortTitle(station);

      if (station.mode === 'multiplayer') {
        const minPlayers = station.minPlayers || 2;
        if (players.length === 0) {
          this._drawBadge(entry, baseLabel, 'Walk up to play', '#22c55e', '#ffffff');
        } else if (status === 'playing') {
          this._drawBadge(
            entry,
            `${baseLabel} · Live`,
            `${players.length}P playing · Watch`,
            '#ff6b1a',
            '#ffffff'
          );
        } else if (players.length >= station.maxPlayers) {
          this._drawBadge(
            entry,
            `${baseLabel} (${players.length}/${station.maxPlayers})`,
            'Lobby full · Watch',
            '#ff6b1a',
            '#ffffff'
          );
        } else {
          this._drawBadge(
            entry,
            `${baseLabel} (${players.length}/${station.maxPlayers})`,
            players.length < minPlayers ? `Wait: ${nameOf(players[0])}` : 'Join lobby',
            '#facc15',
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
    let cached = this._occupiedCache.get(station.id);
    if (!cached) {
      cached = new Set();
      this._occupiedCache.set(station.id, cached);
    }
    cached.clear();
    const st = this.tableState.get(station.id);
    const players = st?.players || [];
    const spotMap = st?.playerSpots || {};

    for (let i = 0; i < players.length; i += 1) {
      const idx = spotMap[players[i]];
      if (Number.isInteger(idx)) cached.add(idx);
    }

    // Fallback if table came from an older snapshot without explicit spot indices
    if (cached.size === 0 && players.length > 0) {
      const count = Math.min(players.length, station.playerSpots.length);
      for (let i = 0; i < count; i += 1) {
        cached.add(i);
      }
    }
    return cached;
  }

  getActiveSpotFor(station, playerPos) {
    if (!station) return null;
    const st = this.tableState.get(station.id);
    const players = st?.players || [];
    const status = st?.status || 'lobby';
    const res = this._activeSpotScratch;

    if (station.mode === 'singleplayer') {
      if (players.length >= 1) return null;
      res.spot = station.playerSpots[0];
      res.spotIdx = 0;
      res.color = 0x22c55e;
      return res;
    }

    if (status === 'playing' || players.length >= station.maxPlayers) {
      if (station.spectateSpot) {
        res.spot = station.spectateSpot;
        res.spotIdx = null;
        res.color = 0x0ea5e9;
        return res;
      }
      return null;
    }

    // Open lobby: highlight the closest unoccupied player spot around the table
    const occupied = this._getOccupiedSpotSet(station);
    let bestSpot = null;
    let bestIdx = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < station.playerSpots.length; i += 1) {
      if (occupied.has(i)) continue;
      const spot = station.playerSpots[i];
      if (!playerPos) {
        bestSpot = spot;
        bestIdx = i;
        break;
      }
      const dx = playerPos.x - spot.x;
      const dz = playerPos.z - spot.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSpot = spot;
        bestIdx = i;
      }
    }

    if (!bestSpot) return null;
    res.spot = bestSpot;
    res.spotIdx = bestIdx;
    res.color = 0x22c55e;
    return res;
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

      const status = st?.status || 'lobby';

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

      if (status === 'playing' || players.length >= station.maxPlayers) {
        // Match live or lobby full: allow spectating near spectateSpot or table center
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
      } else {
        // Open lobby: allow joining from closest free spot or near table perimeter
        const active = this.getActiveSpotFor(station, playerPos);
        if (!active?.spot) continue;
        const dx = playerPos.x - active.spot.x;
        const dz = playerPos.z - active.spot.z;
        const spotDistSq = dx * dx + dz * dz;
        const centerDistSq =
          (playerPos.x - station.pos[0]) ** 2 + (playerPos.z - station.pos[2]) ** 2;
        const rSq = station.interactRadius * station.interactRadius;
        if (spotDistSq <= 1.45 * 1.45 || centerDistSq <= rSq) {
          const checkDistSq = Math.min(spotDistSq, centerDistSq);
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
