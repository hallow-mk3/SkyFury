import './style.css';
import {
  AIRCRAFT_SPECS,
  DIFFICULTIES,
  type CameraMode,
  type DifficultyId,
  type FlamePreset,
  type LiveryPreset,
  type PlayableJetId,
  type SecondaryWeaponId,
  type UpgradeLevels,
  type WeatherMode
} from './types';
import { GameEngine } from './game/GameEngine';
import { getPilotRank, type PlayerSaveData } from './progression/SaveData';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
const radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;

const loadingOverlay = document.getElementById('loading-overlay')!;
const loadBar = document.getElementById('load-bar')!;
const loadText = document.getElementById('load-text')!;

const hangarUi = document.getElementById('hangar-ui')!;
const hudUi = document.getElementById('hud-ui')!;
const pauseUi = document.getElementById('pause-ui')!;
const gameoverUi = document.getElementById('gameover-ui')!;

const hangarRankEl = document.getElementById('hangar-rank')!;
const hangarCreditsEl = document.getElementById('hangar-credits')!;
const hangarBestEl = document.getElementById('hangar-best')!;
const diffTaglineEl = document.getElementById('diff-tagline')!;
const jetCardsEl = document.getElementById('jet-cards')!;
const jetDetailEl = document.getElementById('jet-detail')!;
const upgradeGridEl = document.getElementById('upgrade-grid')!;
const launchBtn = document.getElementById('launch-btn') as HTMLButtonElement;
const launchBtnTitle = document.getElementById('launch-btn-title')!;
const launchBtnSub = document.getElementById('launch-btn-sub')!;

const hangarSensInput = document.getElementById('hangar-sens') as HTMLInputElement;
const hangarSensVal = document.getElementById('hangar-sens-val')!;
const pauseSensInput = document.getElementById('pause-sens') as HTMLInputElement;
const pauseSensVal = document.getElementById('pause-sens-val')!;

const weatherBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#weather-group .seg-btn'));
const diffBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#diff-group .seg-btn'));
const tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
const tabBodies = Array.from(document.querySelectorAll<HTMLElement>('.tab-body'));

const hudBanner = document.getElementById('hud-banner')!;
const hudCarrierPct = document.getElementById('hud-carrier-pct')!;
const hudCarrierBar = document.getElementById('hud-carrier-bar')!;
const hudWave = document.getElementById('hud-wave')!;
const hudWaveTitle = document.getElementById('hud-wave-title')!;
const hudHostiles = document.getElementById('hud-hostiles')!;
const hudDiffTag = document.getElementById('hud-diff-tag')!;
const hudScore = document.getElementById('hud-score')!;
const hudCreditsEl = document.getElementById('hud-credits')!;
const hudCombo = document.getElementById('hud-combo')!;
const hudHpVal = document.getElementById('hud-hp-val')!;
const hudHpBar = document.getElementById('hud-hp-bar')!;
const hudFlares = document.getElementById('hud-flares')!;
const hudGear = document.getElementById('hud-gear')!;

const ammoHastaEl = document.getElementById('wpn-ammo-hasta')!;
const ammoSalvoEl = document.getElementById('wpn-ammo-salvo')!;
const ammoRocketsEl = document.getElementById('wpn-ammo-rockets')!;
const ammoJdamEl = document.getElementById('wpn-ammo-jdam')!;
const ammoRailEl = document.getElementById('wpn-ammo-railgun')!;
const weaponSlots = Array.from(document.querySelectorAll<HTMLButtonElement>('.wpn-tab'));
const camPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.cam-pill'));

const btnAb = document.getElementById('btn-ab')!;
const btnEcm = document.getElementById('btn-ecm')!;
const btnWingman = document.getElementById('btn-wingman')!;
const btnWeather = document.getElementById('btn-weather')!;
const btnCobra = document.getElementById('btn-cobra')!;
const btnMouse = document.getElementById('btn-mouse')!;
const btnInvert = document.getElementById('btn-invert')!;
const btnVoice = document.getElementById('btn-voice')!;
const btnMusic = document.getElementById('btn-music')!;
const btnMute = document.getElementById('btn-mute')!;
const btnPause = document.getElementById('btn-pause')!;
const hudQuickstart = document.getElementById('hud-quickstart')!;
const hangarMedalsEl = document.getElementById('hangar-medals')!;
const hangarLbEl = document.getElementById('hangar-lb')!;
const goMedalsEl = document.getElementById('go-medals')!;
const goLbEl = document.getElementById('go-leaderboard')!;
const liveryBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#livery-strip .swatch'));
const flameBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#flame-strip .swatch'));
const practiceBtn = document.getElementById('practice-btn') as HTMLButtonElement;

const ALL_JETS: PlayableJetId[] = ['f22', 'su30', 'su57', 'b2_spirit', 'f22_darkstar', 'su57_ace'];
let inspectedJet: PlayableJetId = 'f22';

for (const tb of tabBtns) {
  tb.addEventListener('click', () => {
    const target = tb.dataset.tab;
    for (const b of tabBtns) b.classList.toggle('active', b === tb);
    for (const body of tabBodies) body.classList.toggle('active', body.id === `tab-${target}`);
  });
}

function renderHangar(save: PlayerSaveData): void {
  const rank = getPilotRank(save.totalKills);
  hangarRankEl.textContent = rank.nextKills ? `${rank.title} (${save.totalKills}/${rank.nextKills})` : rank.title;
  hangarCreditsEl.textContent = `${save.credits.toLocaleString()} CR`;
  hangarBestEl.textContent = save.bestScore.toLocaleString();
  hangarSensInput.value = String(save.sensitivity);
  hangarSensVal.textContent = `${save.sensitivity.toFixed(2)}x`;
  pauseSensInput.value = String(save.sensitivity);
  pauseSensVal.textContent = `${save.sensitivity.toFixed(2)}x`;

  for (const wb of weatherBtns) {
    wb.classList.toggle('active', wb.dataset.weather === save.weather);
  }
  for (const db of diffBtns) {
    db.classList.toggle('active', db.dataset.diff === save.difficulty);
  }
  for (const lb of liveryBtns) {
    lb.classList.toggle('active', lb.dataset.livery === save.livery);
  }
  for (const fb of flameBtns) {
    fb.classList.toggle('active', fb.dataset.flame === save.flamePreset);
  }

  const diffCfg = DIFFICULTIES[save.difficulty];
  diffTaglineEl.textContent = `${diffCfg.label} // ${diffCfg.tagline}`;
  diffTaglineEl.classList.toggle('cranked', save.difficulty === 'cranked11');

  jetCardsEl.innerHTML = '';
  for (const id of ALL_JETS) {
    const spec = AIRCRAFT_SPECS[id];
    const owned = save.unlockedJets.includes(id);
    const card = document.createElement('button');
    card.className = `jet-card ${id === inspectedJet ? 'selected' : ''} ${owned ? '' : 'locked'}`;
    card.innerHTML = `
      <div class="jc-name">${spec.name}</div>
      <div class="jc-role">${spec.designation}</div>
      <div class="jc-cost ${owned ? 'owned' : ''}">${owned ? 'READY' : `${spec.unlockCost.toLocaleString()} CR`}</div>
    `;
    card.addEventListener('click', () => {
      inspectedJet = id;
      engine.previewJet(id);
      renderHangar(engine.save);
    });
    jetCardsEl.appendChild(card);
  }

  const spec = AIRCRAFT_SPECS[inspectedJet];
  const statRow = (label: string, val: number) => `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track"><div class="stat-fill" style="width:${val}%"></div></div>
      <span>${val}</span>
    </div>
  `;
  jetDetailEl.innerHTML = `
    <div class="jet-detail-name">${spec.name}</div>
    <div class="jet-detail-desc">${spec.description}</div>
    ${statRow('SPEED', spec.stats.speed)}
    ${statRow('AGILITY', spec.stats.agility)}
    ${statRow('ARMOR', spec.stats.armor)}
    ${statRow('ORDNANCE', spec.stats.firepower)}
  `;

  const upgDefs: { key: keyof UpgradeLevels; name: string; bonus: string }[] = [
    { key: 'engine', name: 'TURBINE', bonus: '+12% SPD' },
    { key: 'agility', name: 'VECTORING', bonus: '+12% TURN' },
    { key: 'armor', name: 'HULL PLATING', bonus: '+30 HP' },
    { key: 'ordnance', name: 'HARDPOINTS', bonus: '+4 MSL' }
  ];
  upgradeGridEl.innerHTML = '';
  for (const u of upgDefs) {
    const lvl = save.upgrades[u.key];
    const cost = (lvl + 1) * 450;
    const maxed = lvl >= 3;
    const canAfford = !maxed && save.credits >= cost;
    const btn = document.createElement('button');
    btn.className = 'upg-btn';
    btn.disabled = maxed || !canAfford;
    btn.innerHTML = `
      <div>
        <div class="upg-name">${u.name}</div>
        <div class="upg-lvl">LV ${lvl}/3 (${u.bonus})</div>
      </div>
      <div class="upg-cost">${maxed ? 'MAX' : `${cost} CR`}</div>
    `;
    btn.addEventListener('click', () => {
      if (engine.buyUpgrade(u.key)) {
        renderHangar(engine.save);
      }
    });
    upgradeGridEl.appendChild(btn);
  }

  const allMedals = ['FIRST SPLASH', 'BOSS SLAYER', 'SUB HUNTER', 'TRAP ACE', 'CONTRACT PRO', 'CRANKED WARRIOR'];
  hangarMedalsEl.innerHTML = allMedals
    .map((m) => `<span class="medal-pill ${save.medals.includes(m) ? '' : 'locked'}">${m}</span>`)
    .join('');

  if (save.leaderboard.length === 0) {
    hangarLbEl.innerHTML = '<div class="upg-hint">COMPLETE A SORTIE TO RECORD HIGH SCORES</div>';
  } else {
    hangarLbEl.innerHTML = save.leaderboard
      .map(
        (e, i) =>
          `<div class="lb-row"><span>#${i + 1} ${AIRCRAFT_SPECS[e.jet]?.name ?? e.jet}</span><span>W${e.wave} // ${e.score.toLocaleString()}</span></div>`
      )
      .join('');
  }

  const isOwned = save.unlockedJets.includes(inspectedJet);
  if (isOwned) {
    launchBtn.classList.remove('unlock-mode');
    launchBtn.disabled = false;
    launchBtnTitle.textContent = 'LAUNCH SORTIE';
    launchBtnSub.textContent = `${spec.name} // ${diffCfg.label} (${diffCfg.rewardMult}X)`;
  } else {
    const canUnlock = save.credits >= spec.unlockCost;
    launchBtn.classList.add('unlock-mode');
    launchBtn.disabled = !canUnlock;
    launchBtnTitle.textContent = canUnlock
      ? `UNLOCK ${spec.name}`
      : `NEED ${(spec.unlockCost - save.credits).toLocaleString()} CR`;
    launchBtnSub.textContent = `${spec.unlockCost.toLocaleString()} CR`;
  }
}

const engine = new GameEngine(canvas, hudCanvas, radarCanvas, {
  onLoadProgress: (pct, text) => {
    loadBar.style.width = `${pct}%`;
    loadText.textContent = text;
  },
  onReady: (save) => {
    inspectedJet = save.selectedJet;
    loadingOverlay.classList.remove('active');
    hangarUi.classList.add('active');
    renderHangar(save);
  },
  onSaveChanged: (save) => {
    renderHangar(save);
  },
  onHudUpdate: (s) => {
    const cPct = Math.max(0, Math.round((s.carrierHp / s.carrierMaxHp) * 100));
    hudCarrierPct.textContent = `${cPct}%`;
    hudCarrierBar.style.width = `${cPct}%`;

    hudWave.textContent = String(s.wave);
    hudWaveTitle.textContent = s.waveTitle;
    hudHostiles.textContent = String(s.enemiesRemaining);

    const diffCfg = DIFFICULTIES[s.difficulty];
    hudDiffTag.textContent = diffCfg.label;
    hudDiffTag.className = `diff-tag ${s.difficulty}`;

    hudScore.textContent = s.score.toLocaleString();
    hudCreditsEl.textContent = `${s.totalCredits.toLocaleString()} CR`;
    hudCombo.textContent = `x${s.combo}`;

    const hpPct = Math.max(0, Math.round((s.hp / s.maxHp) * 100));
    hudHpVal.textContent = `${hpPct}%`;
    hudHpBar.style.width = `${hpPct}%`;

    hudFlares.textContent = `${s.flares}/${s.maxFlares}`;
    hudGear.textContent = s.gearDeployed ? 'DOWN' : 'UP';
    hudGear.className = s.gearDeployed ? 'val-amber' : 'val-cyan';

    ammoHastaEl.textContent = String(s.loadout.hasta);
    ammoSalvoEl.textContent = String(s.loadout.salvoAmmo);
    ammoRocketsEl.textContent = String(s.loadout.rockets);
    ammoJdamEl.textContent = String(s.loadout.jdam);
    ammoRailEl.textContent = `${Math.floor(s.loadout.railCharge)}%`;

    for (const slot of weaponSlots) {
      slot.classList.toggle('active', slot.dataset.wpn === s.activeWeapon);
    }
    for (const pill of camPills) {
      pill.classList.toggle('active', pill.dataset.cam === s.cameraMode);
    }

    const orderTag = s.wingmanOrder === 'attack' ? 'ATK' : s.wingmanOrder === 'cover' ? 'COV' : 'CVN';
    btnAb.textContent = s.afterburnerLocked ? 'A/B [U]: LOCK' : 'A/B [U]: STD';
    btnEcm.textContent = s.ecmActive ? 'ECM: ACTIVE' : s.ecmCooldown > 0 ? `ECM: ${Math.ceil(s.ecmCooldown)}s` : 'ECM [J]: RDY';
    btnWingman.textContent = `VIPER: ${orderTag} [Z]`;
    btnWeather.textContent = `SKY: ${s.weather.toUpperCase()}`;
    btnCobra.textContent = s.cobraReady ? 'FLIP [K]: RDY' : 'FLIP: COOL';
    btnMouse.textContent = s.mouseSteer ? 'MOUSE: ON' : 'MOUSE: OFF';
    btnInvert.textContent = s.invertPitch ? 'PITCH: INV' : 'PITCH: STD';
    btnVoice.textContent = s.voiceRadio ? 'VOICE: ON' : 'VOICE: OFF';
    btnMusic.textContent = s.musicEnabled ? 'MUSIC: ON' : 'MUSIC: OFF';
    btnMute.textContent = s.muted ? 'AUDIO: OFF' : 'AUDIO: ON';
    hudQuickstart.classList.toggle('hidden', !s.quickStartVisible);

    if (s.bannerMsg) {
      hudBanner.textContent = s.bannerMsg;
      hudBanner.classList.remove('hidden');
    } else {
      hudBanner.classList.add('hidden');
    }
  },
  onGameOver: (summary) => {
    hudUi.classList.remove('active');
    pauseUi.classList.remove('active');
    gameoverUi.classList.add('active');

    document.getElementById('go-reason')!.textContent = summary.reason;
    document.getElementById('go-score')!.textContent = summary.score.toLocaleString();
    document.getElementById('go-credits')!.textContent = `+${summary.creditsEarned.toLocaleString()} CR`;
    document.getElementById('go-total-cr')!.textContent = `${summary.totalCredits.toLocaleString()} CR`;
    document.getElementById('go-wave')!.textContent = `${DIFFICULTIES[summary.difficulty].label} // W${summary.wave}`;
    document.getElementById('go-air')!.textContent = `${summary.kills.fighters} / ${summary.kills.bombers}`;
    document.getElementById('go-subs')!.textContent = `${summary.kills.submarines} / ${summary.survivalSec}s`;

    goMedalsEl.innerHTML = summary.newMedals
      .map((m) => `<span class="medal-pill">★ ${m}</span>`)
      .join('');
    goLbEl.innerHTML = summary.leaderboard
      .map(
        (e, i) =>
          `<div class="lb-row"><span>#${i + 1} ${AIRCRAFT_SPECS[e.jet]?.name ?? e.jet} (${DIFFICULTIES[e.difficulty]?.label ?? e.difficulty})</span><span>W${e.wave} // ${e.score.toLocaleString()}</span></div>`
      )
      .join('');
  },
  onPauseChanged: (paused) => {
    if (paused) pauseUi.classList.add('active');
    else pauseUi.classList.remove('active');
  }
});

for (const slot of weaponSlots) {
  slot.addEventListener('click', () => {
    const wpn = slot.dataset.wpn as SecondaryWeaponId | undefined;
    if (wpn) engine.selectWeapon(wpn);
  });
}

for (const pill of camPills) {
  pill.addEventListener('click', () => {
    const cam = pill.dataset.cam as CameraMode | undefined;
    if (cam) engine.setCameraMode(cam);
  });
}

for (const wb of weatherBtns) {
  wb.addEventListener('click', () => {
    const w = wb.dataset.weather as WeatherMode | undefined;
    if (w) engine.setWeather(w);
  });
}

for (const db of diffBtns) {
  db.addEventListener('click', () => {
    const d = db.dataset.diff as DifficultyId | undefined;
    if (d) engine.setDifficulty(d);
  });
}

hangarSensInput.addEventListener('input', () => {
  engine.setSensitivity(parseFloat(hangarSensInput.value));
});
pauseSensInput.addEventListener('input', () => {
  engine.setSensitivity(parseFloat(pauseSensInput.value));
});

launchBtn.addEventListener('click', () => {
  if (!engine.save.unlockedJets.includes(inspectedJet)) {
    engine.unlockOrSelectJet(inspectedJet);
    return;
  }
  hangarUi.classList.remove('active');
  gameoverUi.classList.remove('active');
  hudUi.classList.add('active');
  engine.startMission(inspectedJet, false);
});

practiceBtn.addEventListener('click', () => {
  if (!engine.save.unlockedJets.includes(inspectedJet)) {
    engine.unlockOrSelectJet(inspectedJet);
  }
  hangarUi.classList.remove('active');
  gameoverUi.classList.remove('active');
  hudUi.classList.add('active');
  engine.startMission(inspectedJet, true);
});

for (const lb of liveryBtns) {
  lb.addEventListener('click', () => {
    const l = lb.dataset.livery as LiveryPreset | undefined;
    if (l) engine.setLivery(l);
  });
}

for (const fb of flameBtns) {
  fb.addEventListener('click', () => {
    const f = fb.dataset.flame as FlamePreset | undefined;
    if (f) engine.setFlamePreset(f);
  });
}

document.getElementById('resume-btn')!.addEventListener('click', () => engine.togglePause());
document.getElementById('abort-btn')!.addEventListener('click', () => {
  pauseUi.classList.remove('active');
  hudUi.classList.remove('active');
  hangarUi.classList.add('active');
  engine.returnToHangar();
});

document.getElementById('relaunch-btn')!.addEventListener('click', () => {
  gameoverUi.classList.remove('active');
  hudUi.classList.add('active');
  engine.startMission(inspectedJet);
});

document.getElementById('hangar-btn')!.addEventListener('click', () => {
  gameoverUi.classList.remove('active');
  hangarUi.classList.add('active');
  engine.returnToHangar();
});

btnAb.addEventListener('click', () => engine.toggleAfterburnerLock());
btnEcm.addEventListener('click', () => engine.triggerEcmStealth());
btnWingman.addEventListener('click', () => engine.cycleWingmanOrder());
btnWeather.addEventListener('click', () => engine.cycleWeather());
btnCobra.addEventListener('click', () => engine.triggerCobraFlip());
btnMouse.addEventListener('click', () => engine.toggleMouseSteer());
btnInvert.addEventListener('click', () => engine.toggleInvertPitch());
btnVoice.addEventListener('click', () => engine.toggleVoiceRadio());
btnMusic.addEventListener('click', () => engine.toggleMusic());
btnMute.addEventListener('click', () => engine.toggleMute());
btnPause.addEventListener('click', () => engine.togglePause());

void engine.init();
