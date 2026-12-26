Holographic Core Audio Visualizer v4.0 — Wallpaper Engine Setup
===============================================================

100% Pure Web Assets — Workshop Clean & Offline Self-Contained:
- Zero executables, .bat, .cmd, or .ps1 scripts bundled (safe for Steam Workshop).
- Three.js r128 + GLTFLoader are bundled locally in vendor/ (no internet or CDN needed).
- Watertight PBR CAD 3D models (pedestal, core gimbal, crown emitter, chamber pylons) engineered with wrong-nebula/sculta (source in models/src/*.sculta, binaries in models/*.glb, embedded offline in js/models-bundle.js).
- Deferred script loading (zero CORS issues under Wallpaper Engine CEF file://).

7 Independently Remappable Visual Elements (Wallpaper Engine Properties):
1. Central Core Sphere: Bass Pulse, Beat/BPM Heartbeat, Album Art Hologram, Digital Clock Core, PC CPU Load (Thermal), PC GPU Load & Temp, Off.
2. Top Crown Ring: Media Track Progress (0-100%), 60-Second Clock Sweep, High-Freq Treble Ring, Stereo L/R Balance Arc, PC RAM Usage Gauge, PC GPU Temp Gauge, Off.
3. 96-Bar Radial Equalizer: Full Stereo Spectrum, Bass Focus, Mid/Vocal Focus, Treble Focus, 60-Tick Radial Clock, Track Progress Dial, PC 4-Quadrant (CPU/GPU/RAM/Temp), Off.
4. 128-Bar Pedestal Ring: Full Stereo Spectrum, Bass Foundation, Treble Shimmer, Stereo L/R VU Meter, Track Progress Rim, PC CPU (L) & RAM (R), Off.
5. Flanking 3D Plasma Ribbons: Mid/Vocal Stereo Wave, Bass Surge, Treble Harmonics, Dual L/R Waves, Ambient Time Tide, PC CPU/GPU/RAM Load Wave, Off.
6. Comets & Bokeh Field: Beat & High-Freq Velocity, Playback-State Reactive, Cursor Gravity Swirl, PC CPU/GPU Activity, Ambient Tranquil Drift, Off.
7. Background HUD Blades (Asymmetric Left/Right Real Data): Now Playing + Album Art + Audio Spectrum, System Clock + FFT, Stereo Audio Analyzer (L/R, dB, Est. BPM), PC Telemetry Monitor, Off.

Dynamic Color Sources:
- Cyber Cyan & Violet (default), Album Art Auto-Color Sync, Nebula, Solar, Emerald, Crimson, Custom RGB.

Optional PC Hardware Telemetry (LibreHardwareMonitor / OpenHardwareMonitor):
- Wallpaper Engine has no native API for CPU/GPU/RAM/Temp sensors.
- Community best practice is to connect to trusted, open-source LibreHardwareMonitor (or OpenHardwareMonitor):
  1. Download & launch LibreHardwareMonitor as Administrator (needed for kernel sensor reads).
  2. Click Options -> Remote Web Server -> Run (default port: 8085).
  3. Allow Private Network access if Windows Firewall prompts.
  4. In Wallpaper Engine settings, enable "Enable LibreHardwareMonitor / OHM Polling" (default URL: http://localhost:8085/data.json).
- Also auto-detects custom flat JSON endpoints returning { cpu, ram, gpu, gpuTemp, ramUsedGb, ramTotalGb, netDownKbps, netUpKbps }.

Browser Preview Controls (automatically hidden inside Wallpaper Engine):
- H: Hide / Show UI
- Space: Play / Stop 124 BPM synthwave demo
- 1–5: Switch color themes
- Properties -> PC Telemetry -> "Simulate PC Telemetry" lets you preview hardware modes instantly.
