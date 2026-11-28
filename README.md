# Pixacity Website (`www.pixacity.com`)

A cel-shaded 3D interactive web experience built with **React**, **Vite**, **Tailwind CSS**, and **Three.js**.

---

## Project Folder & File Structure (Labeled Guide)

The project is organized into a modular structure under `src/` so new pages, UI components, 3D objects, shaders, and settings can be added easily without clutter.

```text
pixacity-website-1/
│
├── 📂 src/                              # ✏️ SOURCE CODE (Edit all your code here!)
│   │
│   ├── 📂 config/                       # ⚙️ Central settings, colors, text & 3D scene data
│   │   └── sceneConfig.js               # Badge text, cel color palettes, cloud & sparkle layouts
│   │
│   ├── 📂 three/                        # 🧊 Modular 3D Three.js Engine
│   │   ├── 📂 entities/                 # Individual 3D objects in the scene (add new 3D models here)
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
│   │   └── 📂 ui/                       # 2D HTML/Tailwind overlay components (buttons, badges, nav)
│   │       ├── StatusBadge.jsx          # Cel-shaded "RETURNING SOON" pill badge
│   │       ├── SunRaysOverlay.jsx       # Diagonal atmospheric sunbeam overlay
│   │       └── index.js                 # Barrel export for 2D UI components
│   │
│   ├── 📂 pages/                        # 📄 Top-Level Page Views (add new pages here)
│   │   ├── ReturningSoonPage.jsx        # Current "Returning Soon" landing page
│   │   └── index.js                     # Barrel export for page views
│   │
│   ├── 📂 styles/                       # 🎨 Stylesheets
│   │   └── index.css                    # Global resets, Tailwind import, sky gradients & animations
│   │
│   ├── 📂 hooks/                        # 🪝 Custom React Hooks (ready for future hooks)
│   │   └── index.js                     # Export custom hooks here (e.g. useAudio, useTheme)
│   │
│   ├── 📂 assets/                       # 🖼️ Project Media & Static Assets
│   │   ├── 📂 images/                   # Dedicated folder for logos, icons & graphics
│   │   │   └── logo_transparent.png     # Site favicon & transparent brand emblem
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

## How to Add New Things Easily

| What you want to do | Where to go |
| :--- | :--- |
| **Change colors, badge text, or cloud positions** | Edit [`src/config/sceneConfig.js`](./src/config/sceneConfig.js) |
| **Add a new 2D UI element (button, navbar, modal, footer)** | Create a component in [`src/components/ui/`](./src/components/ui/) and export it in `src/components/ui/index.js` |
| **Add a new 3D object to the sky/scene** | Create an entity builder in [`src/three/entities/`](./src/three/entities/), export it in `src/three/index.js`, and call it in [`src/components/canvas/CelShadedCanvas.jsx`](./src/components/canvas/CelShadedCanvas.jsx) |
| **Create a new page (e.g. Home, About, Shop)** | Create a page component in [`src/pages/`](./src/pages/) and render it in [`src/App.jsx`](./src/App.jsx) |
| **Edit global CSS, sky gradient, or animations** | Edit [`src/styles/index.css`](./src/styles/index.css) |
| **Add a new image, logo, or icon** | Place it inside [`src/assets/images/`](./src/assets/images/) |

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
