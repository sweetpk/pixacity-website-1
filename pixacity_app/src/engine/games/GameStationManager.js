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

export class GameStationManager {
  constructor(scene) {
    this.scene = scene;
    this.stations = GAME_STATIONS;
    this.nearestStation = null;

    // Shared floor interaction ring shown beneath the closest station in range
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
      canvas.width = 384;
      canvas.height = 112;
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
      sprite.scale.set(1.55, 0.45, 1);
      this.scene.add(sprite);

      const entry = { sprite, canvas, ctx, texture, lastSig: '' };
      this.badges.set(station.id, entry);
      this._drawBadge(station, entry, station.label, 'Walk up to play', '#22c55e', '#ffffff');
    }
  }

  _drawBadge(station, entry, title, subtitle, pillBg, textColor) {
    const sig = `${title}|${subtitle}|${pillBg}|${textColor}`;
    if (entry.lastSig === sig) return;
    entry.lastSig = sig;

    const { ctx, canvas, texture } = entry;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark backing with cel border
    roundRect(ctx, 8, 8, w - 16, h - 16, 28);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = pillBg;
    ctx.stroke();

    // Accent dot
    ctx.beginPath();
    ctx.arc(38, 38, 10, 0, Math.PI * 2);
    ctx.fillStyle = pillBg;
    ctx.fill();

    // Title
    ctx.fillStyle = textColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 26px Outfit, Inter, sans-serif';
    ctx.fillText(title.slice(0, 22), 58, 38);

    // Subtitle
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(subtitle.slice(0, 30), 26, 76);

    texture.needsUpdate = true;
  }

  updateStationsState(gameTables = {}, highScores = {}, participants = []) {
    const nameOf = (peerId) =>
      participants.find((p) => p.peerId === peerId)?.name || 'Player';

    for (const station of this.stations) {
      const entry = this.badges.get(station.id);
      if (!entry) continue;
      const table = gameTables?.[station.id] || { players: [], spectators: [] };
      const players = table.players || [];

      if (station.mode === 'multiplayer') {
        if (players.length === 0) {
          this._drawBadge(station, entry, station.label, 'Walk up to play', '#22c55e', '#ffffff');
        } else if (players.length === 1) {
          this._drawBadge(
            station,
            entry,
            `${station.label} (1/2)`,
            `Waiting: ${nameOf(players[0])}`,
            '#facc15',
            '#ffffff'
          );
        } else {
          this._drawBadge(
            station,
            entry,
            `Playing: ${nameOf(players[0])} vs ${nameOf(players[1])}`,
            'Walk up to watch',
            '#ff6b1a',
            '#ffffff'
          );
        }
      } else {
        const scores = highScores?.[station.id] || [];
        const top = scores[0];
        if (players.length >= 1) {
          this._drawBadge(
            station,
            entry,
            `${station.label} · In Use`,
            `${nameOf(players[0])} is playing`,
            '#ff6b1a',
            '#ffffff'
          );
        } else if (top) {
          this._drawBadge(
            station,
            entry,
            station.label,
            `Top: ${top.name} · ${top.score}`,
            '#38bdf8',
            '#ffffff'
          );
        } else {
          this._drawBadge(
            station,
            entry,
            station.label,
            'Play for high score',
            '#38bdf8',
            '#ffffff'
          );
        }
      }
    }
  }

  update(elapsed, playerPos, isSeated) {
    if (isSeated) {
      this.nearestStation = null;
      this.highlightRing.visible = false;
      return null;
    }

    let best = null;
    let bestDistSq = Infinity;

    for (const station of this.stations) {
      const dx = playerPos.x - station.pos[0];
      const dz = playerPos.z - station.pos[2];
      const distSq = dx * dx + dz * dz;
      const rSq = station.interactRadius * station.interactRadius;
      if (distSq <= rSq && distSq < bestDistSq) {
        bestDistSq = distSq;
        best = station;
      }
    }

    this.nearestStation = best;
    if (best) {
      this.highlightRing.visible = true;
      const spot = best.playerSpots[0];
      this.highlightRing.position.set(spot.x, 0.025, spot.z);
      const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.07;
      this.highlightRing.scale.set(pulse, 1, pulse);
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
