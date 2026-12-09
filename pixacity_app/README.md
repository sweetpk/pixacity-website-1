# Pixacity — Hangout Space (v1.1)

A browser-based 3D social application where users create private invite-only rooms, customize 3D avatars, walk around a shared golden-hour loft & sunset balcony, sit on interactive seating (including a dedicated presentation couch), talk with proximity or global voice chat, and share their screens onto the main display.

## Structure

- `public/models/` — 3D `.glb` assets (`hangout_space.glb`, `boy.glb`, `girl.glb`)
- `server/signalingServer.js` — Lightweight Node HTTP + WebSocket room & WebRTC signaling server for local or self-hosted deployments
- `src/config/` — Avatar customization palettes, Hangout Space colliders/spawns/seats, and network config
- `src/engine/` — Three.js PBR golden-hour lighting, GLB loading, procedural 25-bone skeletal animator, physics/collision, seating manager, and 16:9 screen-share display
- `src/networking/` — Automatic signaling (`PeerJSSignalingAdapter` on static hosts like GitHub Pages; WebSocket `SignalingClient` on localhost/self-hosted), WebRTC perfect-negotiation mesh (`PeerManager`), and host-authoritative `RoomController`
- `src/media/` — Spatial Web Audio API `VoiceEngine` (proximity + global) and `ScreenShareEngine`
- `src/components/` — Landing view, live 3D `PreJoinLobby`, `MobileOrientationGate`, and responsive Desktop & Mobile HUD

## Running Locally

```bash
cd pixacity_app
npm install
npm run dev
```

- Client runs on `http://localhost:5173` (with `--host` enabled so phones on the same Wi-Fi LAN can join too)
- Signaling server runs on `http://localhost:3001` (proxied automatically by Vite on `/ws` and `/api`)
- Add `?signaling=peerjs` to test GitHub Pages serverless P2P signaling locally

## Production Build & Deployment

```bash
cd pixacity_app
npm run build
```

This builds static GitHub Pages-ready output (`index.html`, `assets/`, `models/`, `logo_transparent.png`) directly inside `pixacity_app/` using relative `./` paths, so the app works at `https://www.pixacity.com/pixacity_app/` with automatic PeerJS serverless signaling—or run `npm start` to self-host with the built-in Node WebSocket server.

## Optional Environment Variables

- `PORT` — Signaling/static server port (default `3001`)
- `VITE_SIGNALING_URL` — Explicit WebSocket signaling URL if hosted separately
- `VITE_ICE_SERVERS` — JSON array of STUN/TURN `RTCIceServer` objects for restrictive NAT traversal
