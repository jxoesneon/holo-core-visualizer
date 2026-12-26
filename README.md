# Holographic Core Audio Visualizer v4.0

A **3D Holographic Core Audio Visualizer** for **Wallpaper Engine** featuring **true HDR Dual-Filter Kawase Bloom**, **real-time planar floor reflections**, **watertight PBR CAD geometry** built with [`wrong-nebula/sculta`](https://github.com/wrong-nebula/sculta), native **Wallpaper Engine Media Integration**, **7 independently remappable visual elements**, and optional **LibreHardwareMonitor / OpenHardwareMonitor** hardware telemetry support.

100% **pure web assets**, **offline self-contained**, and **Steam Workshop–clean** (zero bundled executables, `.bat`, `.cmd`, or `.ps1` scripts).

![Cyber Cyan & Violet (Default)](docs/hero_cyber.png)

![Solar Amber & Gold Theme](docs/hero_solar.png)

---

## Features

- **True HDR Multi-Pass Post-Processing (`js/post-pipeline.js`)**: `HalfFloatType` detection with automatic framebuffer completeness fallback, 4-level Dual-Filter Kawase Bloom pyramid with Karis-average firefly suppression, horizontal anamorphic peak glare, beat-reactive chromatic aberration, ACES Filmic tone mapping, vignette, and micro-dither across **Ultra**, **High**, and **Performance** quality tiers.
- **Real-Time Planar Floor Reflections (`js/scene-chamber.js`)**: Half-res mirrored floor reflection pass with 5-tap micro-roughness blur, Fresnel falloff, and seamless horizon fog into `#010308`.
- **Watertight Sculta PBR CAD Geometry (`models/src/*.sculta` → `models/*.glb`)**:
  - `pedestal.glb` — Multi-stepped revolved turbine emitter, chrome bevel collar, gunmetal trim ring, 12 contoured armor buttresses, 24 hex flange bolts, and 4 armored diagonal power conduits with mounting clamps.
  - `core_gimbal.glb` — Counter-rotating 3D beveled outer collar (optical calibration brackets) and inner gimbal (4 inward-facing micro-projector emitter pods).
  - `crown_emitter.glb` — Sculpted upper projector ring with 8 radial micro-fin stabilizers cradling the glowing 0–100% progress shader gauge.
  - `chamber_arches.glb` — Tapered architectural bulkhead pylons with recessed vertical slots framing the chamber flanks.
  - Procedural `THREE.PMREMGenerator` studio softbox environment map so obsidian, titanium, and chrome bevels gleam crisply in the dark chamber.
  - Embedded offline via `js/models-bundle.js` + `THREE.GLTFLoader.parse()` (zero XHR/CORS errors under Wallpaper Engine CEF `file://`).
- **Custom-Shader Instanced Equalizers (`js/scene-equalizers.js`)**: 96-bar hero radial ring & 128-bar pedestal spectrum using per-instance buffer attributes (zero CPU matrix rebuilds per frame), world-height-consistent LED dashes, HDR peak emission, and tightly coupled peak-hold caps.
- **Camera-Facing 3D Plasma Ribbons, Braided Comets & DOF Bokeh (`js/scene-ribbons.js`)**: Zero-GC billboarded 240-segment flanking plasma waves, 6 sweeping braided upper/lower comet arcs, and depth-of-field bokeh particles.
- **Native Wallpaper Engine Media Integration (`js/signal-hub.js`)**: Full support for Track Title/Artist/Album, Album Art Hologram projection, smooth interpolated Track Progress, Playback State, and **Album Art Auto-Color Sync**.
- **Pause/Resume Lifecycle (`js/main.js`)**: Clean `setPaused` and `visibilitychange` handling for 0% GPU/CPU usage when hidden.

---

## 7 Independently Remappable Visual Elements

Every visual element serves a real purpose and can be remapped directly in Wallpaper Engine's properties panel:

| Element | Property | Available Modes |
|---|---|---|
| **Central Core Sphere** | `mapcore` | Bass Pulse · Beat / BPM Heartbeat · **Album Art Hologram** · Digital Clock Core · PC CPU Load (Thermal) · PC GPU Load & Temp · Off |
| **Top Crown Ring** | `mapcrown` | **Media Track Progress (0–100%)** · 60-Second Clock Sweep · High-Freq Treble Ring · Stereo L/R Balance Arc · PC RAM Usage Gauge · PC GPU Temp Gauge · Off |
| **96-Bar Radial EQ** | `mapradialeq` | Full Stereo Spectrum · Bass / Mid / Treble Focus · **60-Tick Radial Clock** · Track Progress Dial · **PC 4-Quadrant (CPU/GPU/RAM/Temp)** · Off |
| **128-Bar Pedestal Ring** | `mappedestaleq` | Full Stereo Spectrum · Bass Foundation · Treble Shimmer · Stereo L/R VU Meter · Track Progress Rim · PC CPU (L) & RAM (R) · Off |
| **Flanking 3D Ribbons** | `mapribbons` | Mid / Vocal Stereo Wave · Bass Surge · Treble Harmonics · Dual L/R Waves · Ambient Time Tide · **PC CPU/GPU/RAM Load Wave** · Off |
| **Comets & Bokeh Field** | `mapcomets` | Beat & High-Freq Velocity · **Playback-State Reactive** · Cursor Gravity Swirl · PC CPU/GPU Activity · Ambient Drift · Off |
| **Background HUD Blades** | `maphud` | **Now Playing + Album Art + FFT** · System Clock + FFT · Stereo Audio Analyzer (L/R, dB, Est. BPM) · **PC Telemetry Monitor** · Off |

---

## Optional PC Hardware Telemetry (LibreHardwareMonitor / OHM)

Wallpaper Engine provides no native API for CPU/GPU/RAM/temperature sensors. Rather than bundling untrusted scripts or executables, this visualizer follows the Steam Workshop gold standard and parses the built-in Remote Web Server JSON from open-source **LibreHardwareMonitor** or **OpenHardwareMonitor**:

1. Download and run **LibreHardwareMonitor** as Administrator.
2. Open **Options → Remote Web Server → Run** (default port `8085`).
3. Allow Private Network access if Windows Firewall prompts.
4. Enable **Enable LibreHardwareMonitor / OHM Polling** in Wallpaper Engine settings (default URL: `http://localhost:8085/data.json`).

Uses a plain CORS simple `fetch()` request (no preflight headers) and handles both US and European comma-decimal sensor strings. Flat custom JSON payloads (`{ cpu, ram, gpu, gpuTemp, ramUsedGb, ramTotalGb, netDownKbps, netUpKbps }`) are also auto-detected.

---

## Installation

1. Copy the project files (`index.html`, `project.json`, `preview.jpg`, `README.txt`, `js/`, `models/`, `vendor/`) into:
   ```
   C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine\projects\myprojects\holo_core_visualizer
   ```
   *(Do **not** include `.git/` inside Wallpaper Engine's `myprojects` folder, as Wallpaper Engine uploads every file present in the directory.)*
2. Open **Wallpaper Engine** — *Holographic Core Audio Visualizer* appears automatically in your **Installed** list.

### Browser Preview Controls *(auto-hidden inside Wallpaper Engine)*
- **`H`** — Hide / Show UI
- **`Space`** — Play / Stop built-in 124 BPM Web Audio synthwave demo
- **`1`–`5`** — Switch color themes (Cyber, Nebula, Solar, Emerald, Crimson)
- **Properties** drawer — Full mirror of Wallpaper Engine settings including all 7 element remapping slots and a **Simulate PC Telemetry** toggle.

---

## License

MIT — © 2026 Eduardo Rojas ([`jxoesneon`](https://github.com/jxoesneon))
