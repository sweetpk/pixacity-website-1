# `src/assets/` — Project Media & Static Assets

Organize your project media files into dedicated subfolders here:

- **`src/assets/images/`** — Logos, icons, illustrations, backgrounds, and UI graphics (currently holds `logo_transparent.png`).
- **`src/assets/models/`** *(optional)* — 3D `.glb` / `.gltf` models or textures.
- **`src/assets/audio/`** *(optional)* — Sound effects or ambient music.

### How to use assets in React components or HTML
Vite automatically bundles and optimizes any file referenced from `src/assets/`:

```jsx
import logo from '../assets/images/logo_transparent.png';
```
