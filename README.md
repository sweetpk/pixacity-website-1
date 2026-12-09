# Pixacity Website (`www.pixacity.com`)

A minimal, responsive, cel-shaded 3D one-page website for **Pixacity** — a browser-based 3D social app for private rooms, proximity voice chat, and multiplayer games — built with **React**, **Vite**, **Tailwind CSS**, and **Three.js**.

---

## Project Folder & File Structure (Labeled Guide)

The project is organized into a modular structure under `src/` so new pages, UI components, 3D objects, shaders, and settings can be added easily without clutter.

```text
pixacity-website-1/
│
├── 📂 src/                              # ✏️ SOURCE CODE (Edit all your code here!)
│   │
│   ├── 📂 config/                       # ⚙️ Central settings, copy, colors & 3D scene data
│   │   ├── sceneConfig.js               # Cel color palettes, cloud & sparkle layouts
│   │   └── siteConfig.js                # Hero copy, spaces showcase data & live app URL
│   │
│   ├── 📂 three/                        # 🧊 Modular 3D Three.js Engine
│   │   ├── 📂 entities/                 # Individual 3D objects in the scene
│   │   │   ├── createLogo.js            # Sculpted dual-layer 3D Pixacity emblem
│   │   │   ├── createSun.js             # Cel-shaded sun disc, radial bloom & pulsing halo ring
│   │   │   ├── createClouds.js          # Multi-layered Ghibli-style cumulus clouds
│   │   │   └── createParticles.js       # Floating 3D star sparkles & golden sunlit dust motes
│   │   ├── 📂 materials/                # Custom GLSL shaders & Three.js materials
│   │   │   └── celMaterials.js          # 3-band toon shader, cloud shader, world & screen outlines
│   │   ├── 📂 utils/                    # 3D math & geometry helpers
│   │   │   └── geometryUtils.js         # Angle-weighted smooth normals & camera frustum helpers
│   │   └── index.js                     # Barrel file exporting all 3D utilities & entities
│   │
│   ├── 📂 components/                   # 🧩 Reusable React Components
│   │   ├── 📂 canvas/                   # 3D WebGL canvas wrappers
│   │   │   ├── CelShadedCanvas.jsx      # Interactive Three.js scene orchestrator & animation loop
│   │   │   └── index.js                 # Barrel export for canvas components
│   │   └── 📂 ui/                       # 2D HTML/Tailwind overlay & page components
│   │       ├── ActionButton.jsx         # Cel-shaded primary/secondary app launch CTA
│   │       ├── AudienceCard.jsx         # Cel-shaded "Who it’s for" audience card
│   │       ├── CloudHorizon.jsx         # Cel-shaded cumulus cloud horizon divider
│   │       ├── Header.jsx               # Minimal floating top bar with brand & CTA
│   │       ├── LaunchModal.jsx          # Accessible private-room create / join code dialog
│   │       ├── SpaceCard.jsx            # Hangout Space & Games Space showcase card
│   │       ├── SunRaysOverlay.jsx       # Diagonal atmospheric sunbeam overlay
│   │       └── index.js                 # Barrel export for 2D UI components
│   │
│   ├── 📂 pages/                        # 📄 Top-Level Page Views
│   │   ├── HomePage.jsx                 # Minimal one-page Pixacity landing experience
│   │   └── index.js                     # Barrel export for page views
│   │
│   ├── 📂 styles/                       # 🎨 Stylesheets
│   │   └── index.css                    # Global resets, Tailwind import, sky gradients & cel tokens
│   │
│   ├── 📂 hooks/                        # 🪝 Custom React Hooks
│   │   ├── useReveal.js                 # Lightweight scroll-reveal IntersectionObserver hook
│   │   └── index.js                     # Barrel export for custom hooks
│   │
│   ├── 📂 assets/                       # 🖼️ Project Media & Static Assets
│   │   ├── 📂 images/                   # Brand emblem & optimized space renders
│   │   │   ├── logo_transparent.png     # Site favicon & transparent brand emblem
│   │   │   ├── hangout-space.jpg        # Hangout Space showcase render
│   │   │   ├── obstacle-rush.jpg        # Games Space — Obstacle Rush render
│   │   │   └── arena-shooter.jpg        # Games Space — Arena Chowk render
│   │   └── README.md                    # Guide on organizing images, models & audio
│   │
│   ├── App.jsx                          # Root React component (mounts the active page)
│   ├── main.jsx                         # React DOM entry point
│   └── index.html                       # Source HTML template (edit <head>, title & fonts here)
│
├── ---------------------------------------------------------------------------
├── 🚀 AUTO-GENERATED & DEPLOYMENT FILES (In Repository Root for GitHub Pages)
├── ---------------------------------------------------------------------------
├── 📂 assets/                           # [AUTO-GENERATED] Compiled JS/CSS/image bundles from `npm run build`
├── index.html                           # [AUTO-GENERATED] Compiled production HTML from `npm run build`
├── CNAME                                # GitHub Pages custom domain config (www.pixacity.com)
├── .nojekyll                            # Tells GitHub Pages to serve files without Jekyll processing
├── vite.config.js                       # Vite build & development server configuration
├── package.json                         # Project dependencies & npm scripts
└── README.md                            # Project documentation & folder map
```

---

## How to Connect the Live App & Customize

| What you want to do | Where to go |
| :--- | :--- |
| **Point all CTAs straight to the live Pixacity app URL** | Set `APP_CONFIG.url` in [`src/config/siteConfig.js`](./src/config/siteConfig.js) |
| **Change hero copy, spaces, or quick-start steps** | Edit [`src/config/siteConfig.js`](./src/config/siteConfig.js) |
| **Change 3D cel palettes, cloud positions, or sparkles** | Edit [`src/config/sceneConfig.js`](./src/config/sceneConfig.js) |
| **Add a new 2D UI element** | Create a component in [`src/components/ui/`](./src/components/ui/) and export it in `src/components/ui/index.js` |
| **Edit global CSS, sky gradient, or cel-shaded utilities** | Edit [`src/styles/index.css`](./src/styles/index.css) |

---

## Development & Build Commands

### 1. Run Local Development Server
```bash
npm install
npm run dev
```
Opens the local live-reloading server at `http://localhost:3000`.

### 2. Build for Production (GitHub Pages)
```bash
npm run build
```
> **Important:** Always run `npm run build` before committing and pushing to GitHub. It automatically updates the root `index.html` and `assets/` folder that GitHub Pages serves at `www.pixacity.com`.
