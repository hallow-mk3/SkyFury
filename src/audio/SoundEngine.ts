export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineOscGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private lastLockBeep = 0;
  private lastAlertBeep = 0;
  public musicEnabled = true;
  public voiceEnabled = true;
  private lastSpeechAt = 0;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private nextBeatTime = 0;
  private beatStep = 0;

  constructor() {
    this.pickBestVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', () => this.pickBestVoice());
    }
  }

  private pickBestVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;
    const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pool = enVoices.length ? enVoices : voices;
    const preferred = [
      /ryan|libby|sonia|guy|andrew|christopher|steffan|brian|eric/i,
      /natural/i,
      /google uk english male/i,
      /google us english/i,
      /daniel|oliver|george/i
    ];
    for (const pat of preferred) {
      const match = pool.find((v) => pat.test(v.name));
      if (match) {
        this.selectedVoice = match;
        return;
      }
    }
    this.selectedVoice = pool[0] ?? null;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public speakRadio(text: string, urgent = false): void {
    if (this.muted || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();
    if (!urgent && now - this.lastSpeechAt < 18000) return;
    if (urgent && now - this.lastSpeechAt < 6000) return;
    this.lastSpeechAt = now;
    if (!this.selectedVoice) this.pickBestVoice();
    this.playRadioChirp();
    try {
      if (urgent) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.selectedVoice) u.voice = this.selectedVoice;
      u.rate = 1.08;
      u.pitch = 1.02;
      u.volume = 0.72;
      window.speechSynthesis.speak(u);
    } catch {
      // Ignore synthesis availability issues
    }
  }

  public updateMusic(active: boolean, intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.musicEnabled || !active) {
      if (this.ctx) this.nextBeatTime = this.ctx.currentTime + 0.05;
      return;
    }

    const bpm = intensity > 1.3 ? 138 : intensity > 0.8 ? 126 : 114;
    const stepSec = 60 / bpm / 2; // 8th-note pulse
    const now = this.ctx.currentTime;
    if (this.nextBeatTime < now - 0.1) this.nextBeatTime = now + 0.02;

    while (this.nextBeatTime < now + 0.12) {
      this.scheduleMusicStep(this.nextBeatTime, this.beatStep, intensity);
      this.nextBeatTime += stepSec;
      this.beatStep = (this.beatStep + 1) % 32;
    }
  }

  private scheduleMusicStep(t: number, step: number, intensity: number): void {
    if (!this.ctx || !this.masterGain) return;

    // Driving D-minor tactical synth bass progression (D2 - Bb1 - C2 - A1)
    const bar = Math.floor(step / 8);
    const bassRoots = [73.42, 58.27, 65.41, 55.0];
    const bassFreq = bassRoots[bar];

    // 8th-note pulsing sub/saw bass
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(step % 2 === 1 ? bassFreq * 2 : bassFreq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240 + intensity * 180, t);
    filter.frequency.exponentialRampToValueAtTime(110, t + 0.18);
    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.21);

    // Kick thump on beats 0 & 4
    if (step % 4 === 0) {
      const kOsc = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(115, t);
      kOsc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      kGain.gain.setValueAtTime(0.14, t);
      kGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      kOsc.connect(kGain);
      kGain.connect(this.masterGain);
      kOsc.start(t);
      kOsc.stop(t + 0.14);
    }

    // Crisp hi-hat tick on off-beats when combat intensity > 0.7
    if (this.noiseBuffer && intensity > 0.7 && step % 2 === 1) {
      const hSrc = this.ctx.createBufferSource();
      hSrc.buffer = this.noiseBuffer;
      const hFilt = this.ctx.createBiquadFilter();
      hFilt.type = 'highpass';
      hFilt.frequency.value = 6500;
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(0.025, t);
      hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      hSrc.connect(hFilt);
      hFilt.connect(hGain);
      hGain.connect(this.masterGain);
      hSrc.start(t);
      hSrc.stop(t + 0.05);
    }

    // High-energy arpeggio lead during Boss waves or CRANKED 11
    if (intensity > 1.15) {
      const arpNotes = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 293.66];
      const lead = this.ctx.createOscillator();
      const lGain = this.ctx.createGain();
      lead.type = 'triangle';
      lead.frequency.setValueAtTime(arpNotes[step % arpNotes.length], t);
      lGain.gain.setValueAtTime(0.038, t);
      lGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      lead.connect(lGain);
      lGain.connect(this.masterGain);
      lead.start(t);
      lead.stop(t + 0.15);
    }
  }

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous Jet Turbine Loop
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'bandpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 0.8;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    src.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    src.start();

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 65;
    this.engineOscGain = this.ctx.createGain();
    this.engineOscGain.gain.value = 0.0;
    this.engineOsc.connect(this.engineOscGain);
    this.engineOscGain.connect(this.masterGain);
    this.engineOsc.start();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  public playAfterburnerEngage(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(140, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.45);
  }

  public playBossSiren(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.28;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.22);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  public updateEngine(active: boolean, throttleNorm: number, afterburner: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.engineOsc || !this.engineOscGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      this.engineOscGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const baseVol = 0.12 + throttleNorm * 0.16 + (afterburner ? 0.14 : 0);
    const freq = 160 + throttleNorm * 320 + (afterburner ? 280 : 0);
    this.engineGain.gain.setTargetAtTime(baseVol, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(55 + throttleNorm * 45 + (afterburner ? 35 : 0), now, 0.08);
    this.engineOscGain.gain.setTargetAtTime(0.025 + throttleNorm * 0.03, now, 0.08);
  }

  public playCannon(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playMissileLaunch(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.5);
  }

  public playExplosion(distanceFactor = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const vol = Math.max(0.08, Math.min(0.6, distanceFactor));
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 0.75);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.85);
  }

  public playHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.055);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playFlare(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.27);
  }

  public playRocket(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playRailgun(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.26);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playBombDrop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.35);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playSonicBoom(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(48, now + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.65);
  }

  public playCarrierKlaxon(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.22;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.linearRampToValueAtTime(290, t + 0.16);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.19);
    }
  }

  public playRadioChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1920, now + 0.03);
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public updateLockTone(locked: boolean, acquiring: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    const interval = locked ? 110 : 320;
    if (!locked && !acquiring) return;
    if (nowMs - this.lastLockBeep < interval) return;
    this.lastLockBeep = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = locked ? 1320 : 760;
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public updateMissileWarning(active: boolean): void {
    if (!active || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastAlertBeep < 280) return;
    this.lastAlertBeep = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(620, now + 0.06);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }
}
