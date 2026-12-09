# Skyfall: Carrier Strike

A 3D naval air-combat & carrier-defense game built with **Three.js**, **TypeScript**, **Vite**, and **Electron** — featuring custom GLSL ocean & afterburner shaders, responsive 360° flight physics, 6 playable aircraft, 5 ordnance systems, 8 camera views, procedural synth music, and a standalone Windows `.exe` build.

> **Play in Browser (GitHub Pages):** `https://hallow-mk3.github.io/SkyFury/` *(enable Pages → Source: GitHub Actions in repo Settings)*

---

## Highlights & Systems

- **6 Playable Aircraft + Persistent Armory & Ranks** ([src/types.ts](src/types.ts), [src/progression/SaveData.ts](src/progression/SaveData.ts))
  - **Starter Jets:** `F-22 Raptor`, `Su-30 Flanker`
  - **Unlockable via Combat Credits (`CR`):** `Su-57 Felon`, `B-2 Spirit` (flying-wing stealth bomber), `F-22X Darkstar` (prototype), and `Su-57M Terminator`
  - **4 Fleet Upgrades (Lv 1–3):** Turbine Speed, Thrust Vectoring, Hull Plating, and Hardpoints
  - **Pilot Rank Progression:** `CADET` → `ENSIGN` → `LIEUTENANT` → `COMMANDER` → `WING ACE` → `APEX LEGEND`

- **4 Difficulty Modes** ([src/types.ts](src/types.ts))
  - `EASY` · `MID` · `HARD` · **`CRANKED 11`** (overdrive enemy swarms, +28% player speed, 2× weapon cooldown speed, and 2.5× Credit/Score rewards)

- **Multi-Threat Naval & Air Waves** ([src/game/GameEngine.ts](src/game/GameEngine.ts))
  - **Enemy Dogfighters:** `Su-30` and `Su-57` interceptors with contrails and glowing engine plumes
  - **Stealth Bomber Raids:** High-altitude `B-2 Spirit` bombers opening bomb bays to strike the `USS Nimitz`
  - **Livery Paint & Flame Customizer + Free-Flight Practice:** Customize hull paint presets (`Slate`, `Arctic`, `Crimson`, `Gold`) & afterburner flame plumes live in the Hangar, or launch **Free-Flight Training** for stunt/trap practice
  - **Coastal Archipelago Islands, SAM Batteries & Missile Cruisers:** 6 volcanic sea-stack islands with destructible `SAM BATTERY` radar emplacements plus armored guided-missile `CRUISER` flagships every 2 waves
  - **Diving Submarines & Surface Torpedoes:** `Type XXI` submarines alternating between surface patrols and periscope dives with white V-wake foam ribbons and interceptable torpedoes
  - **Ace Bosses (Every 3 Waves):** Crimson-liveried `Su-57 Apex` bosses deploying countermeasure flares, glowing **2.2× Critical Weakpoint Turbines**, siren arrivals, and **Slow-Mo Kill-Cam** splashes
  - **Human-Like AI Teammate (`VIPER-2`) With Voice Radio (`Z`):** Evaluates combat threats in real time (`HUNTING BOSS`, `CLEARING SIX`, `GUARDING CVN-68`), speaks tactical callouts via Web Speech synthesis, and obeys `Attack` / `Cover` / `Carrier` orders
  - **Sky Tanker Refuel Orbit & Parachute Supply Crates:** High-altitude `480m` refueling ring + descending emerald supply pods granting hull repair & `10s` Weapon Overdrive
  - **Dynamic Wave Contracts, Medals, Floating Damage & Ace Leaderboard:** Per-wave bonus contracts, unlockable Hangar Medals, rising `+CRIT`/`SPLASH` hit popups, G-force vignette, Mach shockwave flash, and Top-5 Sortie High Scores

- **5 Secondary Ordnance Modes + 20mm Vulcan** ([src/assets/OrdnanceBuilder.ts](src/assets/OrdnanceBuilder.ts))
  - `Space` / `LMB`: **20mm Vulcan Rotary Cannon** (magnetic lead assist + HUD lead pipper)
  - `1`: **Hasta AAM** (homing air-to-air missile)
  - `2` / `R`: **4× Multi-Lock Salvo** (locks up to 4 targets simultaneously)
  - `3`: **Hydra 8× Rocket Pod** (finned unguided barrage)
  - `4` / `B`: **JDAM Heavy Strike Bomb** (guided AoE anti-ship/sub strike)
  - `5`: **Twin Hypersonic Railgun** (instant-hit recharging energy beam)

- **Custom Shaders, Buoyancy & Post-Processing** ([src/world/Environment.ts](src/world/Environment.ts), [src/fx/AfterburnerRig.ts](src/fx/AfterburnerRig.ts), [src/fx/CockpitRig.ts](src/fx/CockpitRig.ts))
  - **Radial-Dense Gerstner + 6-Octave Wave Ocean:** Fine triangle density near the carrier/camera fading cleanly to a 9 km horizon, subsurface emerald-teal crest scattering, whitecap foam, 4 theatres (`TEMPEST`, `SUNSET`, `NOON`, `NIGHT`), storm rain, and bobbing navigation light-buoys
  - **4-Point Hull Buoyancy Physics:** Both the `USS Nimitz` and `Type XXI` submarines heave, pitch, and roll on live ocean swells
  - **GLSL Mach Shock-Diamond Afterburners** aligned to each aircraft's exact exhaust nozzles + **Sonic Vapor Cone** + **Supersonic HUD Speed-Lines** + subtle **UnrealBloomPass** post-processing
  - **Volumetric 3D Cloud Decks, Sun Lens Glare & Storm Lightning:** Infinite wrapping multi-altitude cloud layers, directional sun corona flare, thunder-flash lightning in `TEMPEST` storm mode, and live sky switching (`O`)
  - **Upgraded 3D Fighter Cockpit (`F3`), Animated Throttle, G-Meter & Missile LEDs:** Detailed side consoles, sliding HOTAS throttle grip, brow Missile/A-B/ECM/Fox-2 indicator lamps, live `G` gauge, and 3D holographic gun funnel ([src/fx/CockpitRig.ts](src/fx/CockpitRig.ts))
  - **Upgraded Explosion Shockwaves, Water Spray Rooster-Tail & Tracer Streaks:** Expanding additive shockwave rings, flying debris embers, `< 22m` sea-skimming mist plumes, and hyper-velocity 20mm tracer bolts ([src/fx/ParticleSystem.ts](src/fx/ParticleSystem.ts))
  - **Ballistic Intercept Reticle & 3D Missile Threat Chevrons:** Dynamic lead pipper with `SHOOT` alignment cue + pulsing directional RWR arrows around center HUD

---

## Controls

| Action | Input |
|---|---|
| **Steer / Pitch / Loops** | `Mouse` or `W / S / A / D` / `Arrow Keys` (Hold `W`/`Up` for 360° loops; auto-stabilizer levels wings) |
| **Sideways Slip / Barrel Roll** | `Q / E` |
| **Afterburner / A-B Lock / Brake** | `Shift` / `U` (Continuous Lock) / `Ctrl` or `C` |
| **ECM Stealth Jammer** | `J` (`4.8s` radar scramble) |
| **20mm Vulcan Cannon** | `Left Click` or `Space` |
| **Select Ordnance (1–5)** | `1`–`5` or `Mouse Wheel` |
| **Fire Selected Ordnance** | `Right Click` or `F` (`R` = 4× Salvo, `B` = JDAM Bomb) |
| **Countermeasure Flares** | `X` or `G` |
| **Cobra / Immelmann 180° Flip** | `K` |
| **Cycle Weather / Sky (`TEMPEST / SUNSET / NOON / NIGHT`)** | `O` |
| **Cycle Wingman Order (`VIPER-2`)** | `Z` (`Attack` / `Cover` / `Carrier`) |
| **Gamepad / Controller** | Left Stick Steer, `RT` Cannon, `LT` Afterburner, `X` Fire, `Y` Cobra Flip, `LB`/`RB` Weapon/Flares |
| **Cycle Target** | `Tab` |
| **8 Camera Views** | `V` or `F1`–`F8` (`Close`, `Wide`, `Cockpit`, `Wingman`, `Top`, `Nose`, `Rear`, `Target Lock`) |
| **Camera Zoom** | `[` / `]` or `Alt + Mouse Wheel` |
| **Gear / Music / Mute / Invert / Mouse** | `L` / `N` / `M` / `I` / `T` |
| **Pause / Fullscreen** | `Esc` / `F11` (in desktop `.exe`) |

---

## Running & Building

### Prerequisites
- Node.js 20+ and npm

### Run in Browser (Dev Server)
```bash
npm install
npm run dev
```

### Build Production Web Bundle
```bash
npm run build
```

### Package Standalone Windows `.exe`
```bash
npm run build:exe
```
Outputs the portable executable to `release/`.

---

## Project Structure

```text
├── build/icon.ico               # Custom application & executable icon
├── electron/main.cjs            # Electron desktop wrapper & local asset server
├── public/models/               # Extracted glTF / GLB / FBX 3D aircraft, carrier, sub & missile models
├── src/
│   ├── assets/
│   │   ├── ModelLoader.ts       # glTF/FBX normalization, livery tinting, and gear/bay animation rigs
│   │   └── OrdnanceBuilder.ts   # Finned JDAM, Hydra rocket, and torpedo builders
│   ├── audio/SoundEngine.ts     # Procedural Web Audio turbine, cannon, lock tone, boom & klaxon synth
│   ├── fx/
│   │   ├── AfterburnerRig.ts    # GLSL Mach shock-diamond exhaust shader
│   │   ├── CockpitRig.ts        # 3D cockpit frame, MFDs & supersonic vapor cone
│   │   └── ParticleSystem.ts    # Explosions, splashes, sparks & contrails
│   ├── game/GameEngine.ts       # Flight physics, AI, weapons, buoyancy, bloom & 8 cameras
│   ├── progression/SaveData.ts  # Credits, unlocks, upgrades & pilot rank persistence
│   ├── ui/HudRenderer.ts        # Tactical HUD canvas, multi-lock brackets, hit arcs & 360° radar
│   ├── world/Environment.ts     # Radial Gerstner + 6-octave wave ocean, buoys, rain & 4 sky theatres
│   ├── main.ts                  # Hangar/HUD DOM wiring
│   ├── style.css                # Tactical HUD & Hangar styles
│   └── types.ts                 # Aircraft specs, difficulty presets & entity interfaces
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## License

MIT — see [LICENSE](LICENSE).
