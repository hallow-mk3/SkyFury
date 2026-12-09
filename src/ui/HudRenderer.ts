import * as THREE from 'three';
import type {
  ContractState,
  EnemyEntity,
  FloatingDamage,
  HitIndicator,
  HomingMissile,
  KillFeedItem,
  SecondaryWeaponId,
  Torpedo
} from '../types';

export interface HudFrameData {
  playerPos: THREE.Vector3;
  playerQuat: THREE.Quaternion;
  speed: number;
  maxSpeed: number;
  afterburner: boolean;
  afterburnerLocked: boolean;
  altitude: number;
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  hp: number;
  maxHp: number;
  carrierPos: THREE.Vector3;
  carrierHp: number;
  carrierMaxHp: number;
  tankerPos: THREE.Vector3;
  supplyPodPositions: THREE.Vector3[];
  enemies: EnemyEntity[];
  torpedoes: Torpedo[];
  wingmanPos: THREE.Vector3 | null;
  wingmanThought: string;
  ecmActive: boolean;
  overdriveActive: boolean;
  lockedTargetId: number | null;
  multiLockIds: number[];
  lockProgress: number; // 0..1
  activeWeapon: SecondaryWeaponId;
  incomingMissiles: HomingMissile[];
  hitIndicators: HitIndicator[];
  floatingHits: FloatingDamage[];
  killFeed: KillFeedItem[];
  contract: ContractState | null;
  gLoad: number;
  sonicFlash: number;
  rearming: boolean;
  camera: THREE.PerspectiveCamera;
  mouseNormX: number;
  mouseNormY: number;
  mouseSteerActive: boolean;
  hitMarkerTimer: number;
}

export class HudRenderer {
  private hudCanvas: HTMLCanvasElement;
  private hudCtx: CanvasRenderingContext2D;
  private radarCanvas: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();

  constructor(hudCanvas: HTMLCanvasElement, radarCanvas: HTMLCanvasElement) {
    this.hudCanvas = hudCanvas;
    this.hudCtx = hudCanvas.getContext('2d')!;
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas.getContext('2d')!;
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.hudCanvas.width = window.innerWidth * dpr;
    this.hudCanvas.height = window.innerHeight * dpr;
    this.hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rSize = 176;
    this.radarCanvas.width = rSize * dpr;
    this.radarCanvas.height = rSize * dpr;
    this.radarCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public render(data: HudFrameData, time: number): void {
    this.renderMainHud(data, time);
    this.renderRadar(data, time);
  }

  private renderMainHud(data: HudFrameData, time: number): void {
    const ctx = this.hudCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);

    const hudGreen = '#4ef2a1';
    const hudDim = 'rgba(78, 242, 161, 0.42)';
    const warnAmber = '#ffbe3d';
    const alertRed = '#ff4757';

    ctx.save();
    ctx.strokeStyle = hudGreen;
    ctx.fillStyle = hudGreen;
    ctx.font = '600 12px "JetBrains Mono", "Consolas", monospace';
    ctx.lineWidth = 1.6;

    // 1. Artificial Horizon / Pitch Ladder (subtle, clipped center)
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 170, cy - 140, 340, 280);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-THREE.MathUtils.degToRad(data.rollDeg));

    const pxPerDeg = 4.2;
    const pitchOffset = data.pitchDeg * pxPerDeg;
    ctx.strokeStyle = hudDim;
    ctx.fillStyle = hudDim;
    ctx.lineWidth = 1.2;

    for (let deg = -60; deg <= 60; deg += 10) {
      const y = pitchOffset - deg * pxPerDeg;
      if (Math.abs(y) > 150) continue;
      if (deg === 0) {
        // Horizon line
        ctx.beginPath();
        ctx.moveTo(-115, y);
        ctx.lineTo(-32, y);
        ctx.moveTo(32, y);
        ctx.lineTo(115, y);
        ctx.stroke();
      } else {
        const half = 48;
        ctx.beginPath();
        if (deg < 0) ctx.setLineDash([5, 4]);
        else ctx.setLineDash([]);
        ctx.moveTo(-half, y);
        ctx.lineTo(-22, y);
        ctx.moveTo(22, y);
        ctx.lineTo(half, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillText(`${deg}`, -half - 24, y + 4);
      }
    }
    ctx.restore();

    // 2. Center Bore Reticle & Seeker Ring
    ctx.strokeStyle = hudGreen;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy);
    ctx.lineTo(cx + 14, cy);
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy + 5);
    ctx.lineTo(cx, cy + 14);
    ctx.stroke();

    // Hit marker flash
    if (data.hitMarkerTimer > 0) {
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2.2;
      const r1 = 8;
      const r2 = 17;
      ctx.beginPath();
      ctx.moveTo(cx - r2, cy - r2); ctx.lineTo(cx - r1, cy - r1);
      ctx.moveTo(cx + r2, cy - r2); ctx.lineTo(cx + r1, cy - r1);
      ctx.moveTo(cx - r2, cy + r2); ctx.lineTo(cx - r1, cy + r1);
      ctx.moveTo(cx + r2, cy + r2); ctx.lineTo(cx + r1, cy + r1);
      ctx.stroke();
    }

    // Seeker circle
    const seekerRadius = Math.min(w, h) * 0.16;
    ctx.strokeStyle = data.lockProgress >= 1 ? alertRed : 'rgba(78, 242, 161, 0.25)';
    ctx.lineWidth = data.lockProgress >= 1 ? 2 : 1.2;
    ctx.beginPath();
    ctx.setLineDash([8, 6]);
    ctx.arc(cx, cy, seekerRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Mouse steering cursor indicator
    if (data.mouseSteerActive) {
      const mx = cx + data.mouseNormX * (w * 0.35);
      const my = cy + data.mouseNormY * (h * 0.35);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Speed & Altitude Tapes
    const speedKnots = Math.round(data.speed * 3.4);
    const altFeet = Math.max(0, Math.round(data.altitude * 12));

    // Left: Speed Box
    const spdX = cx - 235;
    ctx.strokeStyle = hudGreen;
    ctx.fillStyle = 'rgba(8, 20, 30, 0.55)';
    ctx.fillRect(spdX - 72, cy - 18, 72, 36);
    ctx.strokeRect(spdX - 72, cy - 18, 72, 36);
    ctx.fillStyle = data.afterburner ? warnAmber : hudGreen;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${speedKnots}`, spdX - 8, cy + 5);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = hudDim;
    ctx.fillText(
      data.afterburnerLocked ? 'A/B LOCK' : data.afterburner ? 'A/B KTS' : 'SPD KTS',
      spdX - 8,
      cy + 28
    );

    // G-Force indicator badge below Speed box
    const gNum = Math.max(1.0, 1.0 + data.gLoad * 6.5);
    ctx.fillStyle = gNum > 7.0 ? alertRed : gNum > 4.2 ? warnAmber : hudGreen;
    ctx.fillText(`${gNum.toFixed(1)}G`, spdX - 8, cy + 44);

    // Right: Altitude Box
    const altX = cx + 235;
    ctx.fillStyle = 'rgba(8, 20, 30, 0.55)';
    ctx.fillRect(altX, cy - 18, 76, 36);
    ctx.strokeStyle = altFeet < 180 ? alertRed : hudGreen;
    ctx.strokeRect(altX, cy - 18, 76, 36);
    ctx.fillStyle = altFeet < 180 ? alertRed : hudGreen;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${altFeet}`, altX + 8, cy + 5);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = hudDim;
    ctx.fillText('ALT FT', altX + 8, cy + 28);

    // Top Heading Ribbon
    ctx.textAlign = 'center';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = hudGreen;
    const hdgStr = String(Math.round(data.headingDeg)).padStart(3, '0');
    ctx.fillText(`HDG ${hdgStr}°`, cx, 36);

    // 4. Carrier Marker + Glideslope Approach + Wingman Marker
    const carrierDist = data.carrierPos.distanceTo(data.playerPos);
    this.projectPoint(data.carrierPos.clone().add(new THREE.Vector3(0, 38, 0)), data.camera, w, h, (sx, sy, inFront, dist) => {
      if (!inFront) return;
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - 10, sy - 10, 20, 20);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`CVN-68 ${(dist / 1000).toFixed(1)}km`, sx, sy - 14);
      if (carrierDist < 680 && data.altitude < 120 && !data.rearming) {
        ctx.fillStyle = '#4ef2a1';
        ctx.fillText('TRAP APPROACH — FLY DECK FOR FULL REARM', sx, sy + 24);
      }
    });

    // Sky Tanker Refuel Ring & Parachute Supply Pod Markers
    this.projectPoint(data.tankerPos, data.camera, w, h, (sx, sy, inFront, dist) => {
      if (!inFront || sx < 20 || sx > w - 20 || sy < 20 || sy > h - 20) return;
      ctx.strokeStyle = '#10b981';
      ctx.fillStyle = '#10b981';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`SKY TANKER ${(dist / 1000).toFixed(1)}km`, sx, sy - 15);
    });

    for (const podPos of data.supplyPodPositions) {
      this.projectPoint(podPos, data.camera, w, h, (sx, sy, inFront, dist) => {
        if (!inFront) return;
        ctx.strokeStyle = '#34d399';
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 8); ctx.lineTo(sx + 8, sy); ctx.lineTo(sx, sy + 8); ctx.lineTo(sx - 8, sy);
        ctx.closePath();
        ctx.stroke();
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`SUPPLY ${Math.round(dist)}m`, sx, sy - 12);
      });
    }

    if (data.wingmanPos) {
      this.projectPoint(data.wingmanPos, data.camera, w, h, (sx, sy, inFront) => {
        if (!inFront || sx < 30 || sx > w - 30 || sy < 30 || sy > h - 30) return;
        ctx.strokeStyle = '#5bc0eb';
        ctx.fillStyle = '#5bc0eb';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 10);
        ctx.lineTo(sx + 8, sy + 6);
        ctx.lineTo(sx - 8, sy + 6);
        ctx.closePath();
        ctx.stroke();
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`VIPER-2`, sx, sy - 14);
      });
    }

    // Surface Torpedo markers
    for (const torp of data.torpedoes) {
      this.projectPoint(torp.position, data.camera, w, h, (sx, sy, inFront, dist) => {
        if (!inFront) return;
        ctx.strokeStyle = '#ef4444';
        ctx.fillStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 9); ctx.lineTo(sx + 9, sy); ctx.lineTo(sx, sy + 9); ctx.lineTo(sx - 9, sy);
        ctx.closePath();
        ctx.stroke();
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`TORPEDO ${Math.round(dist)}m`, sx, sy - 13);
      });
    }

    // 5. Enemy Brackets + Lock Diamond + Multi-Lock + Lead Pipper
    let nearestOffscreen: { angle: number; label: string; dist: number; locked: boolean } | null = null;

    for (const enemy of data.enemies) {
      const isPrimaryLocked = enemy.id === data.lockedTargetId;
      const isMultiLocked = data.activeWeapon === 'salvo' && data.multiLockIds.includes(enemy.id);
      const isLocked = isPrimaryLocked || isMultiLocked;
      const dist = enemy.position.distanceTo(data.playerPos);

      this.projectPoint(enemy.position, data.camera, w, h, (sx, sy, inFront) => {
        const margin = 46;
        const onScreen = inFront && sx >= margin && sx <= w - margin && sy >= margin && sy <= h - margin;

        if (!onScreen) {
          const dir = enemy.position.clone().sub(data.playerPos).applyQuaternion(data.playerQuat.clone().invert());
          const ang = Math.atan2(dir.x, -dir.y);
          if (!nearestOffscreen || isLocked || (!nearestOffscreen.locked && dist < nearestOffscreen.dist)) {
            nearestOffscreen = { angle: ang, label: enemy.label, dist, locked: isLocked };
          }
          return;
        }

        const color = isMultiLocked
          ? '#f43f5e'
          : isPrimaryLocked
            ? data.lockProgress >= 1
              ? alertRed
              : warnAmber
            : enemy.kind === 'b2'
              ? '#fb923c'
              : enemy.kind === 'sam_site'
                ? '#fbbf24'
                : enemy.kind === 'cruiser'
                  ? '#f43f5e'
                  : enemy.kind === 'submarine'
                    ? '#38bdf8'
                    : hudGreen;

        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = isLocked ? 2 : 1.4;

        // Target box
        const bs = isLocked ? 22 : 16;
        const cl = 6;
        ctx.beginPath();
        // 4 corners
        ctx.moveTo(sx - bs, sy - bs + cl); ctx.lineTo(sx - bs, sy - bs); ctx.lineTo(sx - bs + cl, sy - bs);
        ctx.moveTo(sx + bs - cl, sy - bs); ctx.lineTo(sx + bs, sy - bs); ctx.lineTo(sx + bs, sy - bs + cl);
        ctx.moveTo(sx - bs, sy + bs - cl); ctx.lineTo(sx - bs, sy + bs); ctx.lineTo(sx - bs + cl, sy + bs);
        ctx.moveTo(sx + bs - cl, sy + bs); ctx.lineTo(sx + bs, sy + bs); ctx.lineTo(sx + bs, sy + bs - cl);
        ctx.stroke();

        // Lock diamond animation
        if (isLocked) {
          const prog = isMultiLocked ? 1 : data.lockProgress;
          const diamondSize = 28 - prog * 10;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = prog >= 1 && Math.floor(time * 10) % 2 === 0 ? '#ffffff' : color;
          ctx.strokeRect(-diamondSize, -diamondSize, diamondSize * 2, diamondSize * 2);
          ctx.restore();

          if (isPrimaryLocked) {
            // 2-pass ballistic intercept lead reticle (accounts for projectile velocity & target velocity)
            const projSpd = data.activeWeapon === 'rockets' ? 380 + data.speed : 540;
            let leadTime = Math.min(1.8, dist / projSpd);
            const leadPos = enemy.position.clone().addScaledVector(enemy.velocity, leadTime);
            leadTime = Math.min(1.8, leadPos.distanceTo(data.playerPos) / projSpd);
            leadPos.copy(enemy.position).addScaledVector(enemy.velocity, leadTime);

            this.projectPoint(leadPos, data.camera, w, h, (lx, ly, lFront) => {
              if (!lFront) return;
              const aimErr = Math.hypot(lx - cx, ly - cy);
              const onTarget = aimErr < 30;
              ctx.strokeStyle = onTarget ? '#4ef2a1' : '#fde047';
              ctx.fillStyle = onTarget ? '#4ef2a1' : '#fde047';
              ctx.lineWidth = onTarget ? 2.2 : 1.5;
              ctx.beginPath();
              ctx.arc(lx, ly, onTarget ? 10 : 8, 0, Math.PI * 2);
              ctx.stroke();
              // Cross ticks on lead pip
              ctx.beginPath();
              ctx.moveTo(lx - 13, ly); ctx.lineTo(lx - 6, ly);
              ctx.moveTo(lx + 6, ly); ctx.lineTo(lx + 13, ly);
              ctx.moveTo(lx, ly - 13); ctx.lineTo(lx, ly - 6);
              ctx.moveTo(lx, ly + 6); ctx.lineTo(lx, ly + 13);
              ctx.stroke();

              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(lx, ly);
              ctx.strokeStyle = onTarget ? 'rgba(78, 242, 161, 0.55)' : 'rgba(253, 224, 71, 0.35)';
              ctx.lineWidth = 1.2;
              ctx.stroke();

              if (onTarget && dist < 1600) {
                ctx.font = '800 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText('SHOOT', lx, ly - 15);
              }
            });
          }

          // Boss glowing turbine weakpoint markers
          if (enemy.isBoss && dist < 1600) {
            for (const wx of [-4.2, 4.2]) {
              const wp = new THREE.Vector3(wx, 0.4, 5.2).applyQuaternion(enemy.quaternion).add(enemy.position);
              this.projectPoint(wp, data.camera, w, h, (wpx, wpy, wFront) => {
                if (!wFront) return;
                ctx.strokeStyle = '#38bdf8';
                ctx.fillStyle = '#38bdf8';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(wpx, wpy - 6); ctx.lineTo(wpx + 6, wpy); ctx.lineTo(wpx, wpy + 6); ctx.lineTo(wpx - 6, wpy);
                ctx.closePath();
                ctx.stroke();
              });
            }
          }
        }

        // Label + distance + HP bar
        ctx.font = enemy.isBoss ? '800 11px "JetBrains Mono", monospace' : '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        const distTxt = dist > 999 ? `${(dist / 1000).toFixed(1)}km` : `${Math.round(dist)}m`;
        const bossPrefix = enemy.isBoss ? 'ACE BOSS // ' : '';
        ctx.fillText(`${bossPrefix}${enemy.label} ${distTxt}`, sx, sy - bs - 7);

        if (isMultiLocked) {
          ctx.fillStyle = '#f43f5e';
          ctx.fillText('MULTI-LOCK', sx, sy + bs + 22);
        } else if (isPrimaryLocked && data.lockProgress >= 1) {
          ctx.fillStyle = alertRed;
          ctx.fillText('LOCK [F / RMB]', sx, sy + bs + 22);
        }

        // Mini HP bar
        const barW = enemy.isBoss ? 54 : 32;
        const hpFrac = Math.max(0, enemy.hp / enemy.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(sx - barW / 2, sy + bs + 5, barW, 4);
        ctx.fillStyle = enemy.isBoss ? '#f43f5e' : color;
        ctx.fillRect(sx - barW / 2, sy + bs + 5, barW * hpFrac, 4);
      });
    }

    // Offscreen edge arrow for nearest / locked enemy
    if (nearestOffscreen) {
      const off = nearestOffscreen as { angle: number; label: string; dist: number; locked: boolean };
      const r = Math.min(cx, cy) - 52;
      const ax = cx + Math.sin(off.angle) * r;
      const ay = cy - Math.cos(off.angle) * r;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(off.angle);
      ctx.fillStyle = off.locked ? alertRed : warnAmber;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(9, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 6. Alerts (Low Altitude, Incoming Missile Threat Chevrons, Carrier Rearm)
    const activeIncomingList = data.incomingMissiles.filter((m) => !m.fromPlayer && !m.flaredOff && !m.targetCarrier);
    if (activeIncomingList.length > 0) {
      const invQ = data.playerQuat.clone().invert();
      const ringR = Math.min(cx, cy) * 0.43;
      const blink = Math.floor(time * 10) % 2 === 0;
      for (const m of activeIncomingList) {
        const rel = m.position.clone().sub(data.playerPos).applyQuaternion(invQ);
        const ang = Math.atan2(rel.x, -rel.y);
        const distM = Math.round(m.position.distanceTo(data.playerPos));
        const ax = cx + Math.sin(ang) * ringR;
        const ay = cy - Math.cos(ang) * ringR;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = blink ? alertRed : warnAmber;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(8, 7);
        ctx.lineTo(0, 3);
        ctx.lineTo(-8, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = blink ? alertRed : warnAmber;
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`MSL ${distM}m`, cx + Math.sin(ang) * (ringR + 18), cy - Math.cos(ang) * (ringR + 18) + 3);
      }

      if (Math.floor(time * 8) % 2 === 0) {
        ctx.fillStyle = alertRed;
        ctx.font = '800 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('⚠ MISSILE ALERT — FLARES [X] / COBRA [K] ⚠', cx, cy - 168);
      }
    } else if (data.altitude < 14) {
      ctx.fillStyle = alertRed;
      ctx.font = '800 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PULL UP — LOW ALTITUDE', cx, cy + 165);
    }

    if (data.rearming) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('USS NIMITZ: TRAP REARM & REPAIR', cx, cy + 190);
    }

    // 7. Directional Hit Indicators
    for (const hit of data.hitIndicators) {
      const localDir = hit.sourceWorld.clone().sub(data.playerPos).applyQuaternion(data.playerQuat.clone().invert());
      const ang = Math.atan2(localDir.x, -localDir.z);
      const alpha = Math.max(0, hit.life / hit.maxLife);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.9})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(cx, cy) * 0.34, -Math.PI / 2 - 0.32, -Math.PI / 2 + 0.32);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Supersonic Afterburner Edge Speed-Lines
    if (data.afterburner) {
      const maxR = Math.hypot(cx, cy);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + Math.sin(time * 7 + i) * 0.04;
        const pulse = ((time * 4.5 + i * 0.37) % 1);
        const rInner = maxR * (0.58 + pulse * 0.16);
        const rOuter = rInner + 48 + pulse * 36;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
        ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
        ctx.stroke();
      }
    }

    // 9. Floating Damage / Crit Popups
    for (const fh of data.floatingHits) {
      this.projectPoint(fh.worldPos, data.camera, w, h, (fx, fy, inFront) => {
        if (!inFront) return;
        const t = 1 - fh.life / fh.maxLife;
        const rise = t * 34;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fh.life / (fh.maxLife * 0.45)));
        ctx.fillStyle = fh.color;
        ctx.font = fh.text.includes('CRIT') || fh.text.includes('SPLASH') ? '800 13px "JetBrains Mono", monospace' : '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(fh.text, fx, fy - 18 - rise);
        ctx.restore();
      });
    }

    // 10. High-G Blackout Vignette & Mach Shockwave Ring
    if (data.gLoad > 0.25) {
      const gAlpha = Math.min(0.45, (data.gLoad - 0.25) * 0.42);
      const gGrad = ctx.createRadialGradient(cx, cy, Math.min(cx, cy) * 0.45, cx, cy, Math.hypot(cx, cy));
      gGrad.addColorStop(0, 'rgba(0,0,0,0)');
      gGrad.addColorStop(1, `rgba(2, 6, 12, ${gAlpha})`);
      ctx.fillStyle = gGrad;
      ctx.fillRect(0, 0, w, h);
    }

    if (data.sonicFlash > 0) {
      const prog = 1 - data.sonicFlash;
      const rad = Math.min(w, h) * (0.14 + prog * 0.65);
      ctx.strokeStyle = `rgba(224, 242, 254, ${data.sonicFlash * 0.55})`;
      ctx.lineWidth = 3 * data.sonicFlash + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (data.ecmActive) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#d8b4fe';
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ECM STEALTH CLOAK ACTIVE — RADARS SCRAMBLED', cx, 58);
    }
    if (data.overdriveActive) {
      ctx.fillStyle = '#34d399';
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('OVERDRIVE ACTIVE // FAST RELOAD', cx, 74);
    }

    // 11. Active Bonus Contract + VIPER-2 Cognitive Feed + Tactical Kill Feed
    let leftY = 82;
    ctx.textAlign = 'left';
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#5bc0eb';
    ctx.fillText(`VIPER-2: ${data.wingmanThought}`, 20, leftY + 9);
    leftY += 16;
    if (data.contract) {
      const c = data.contract;
      ctx.fillStyle = 'rgba(8, 12, 17, 0.58)';
      ctx.fillRect(18, leftY, 248, 28);
      ctx.strokeStyle = c.completed ? '#4ef2a1' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, leftY);
      ctx.lineTo(18, leftY + 28);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = c.completed ? '#4ef2a1' : '#fde047';
      ctx.fillText(c.completed ? `CONTRACT DONE // +${c.rewardCr} CR` : `CONTRACT: ${c.title}`, 26, leftY + 12);
      ctx.fillStyle = '#d1d5db';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillText(c.completed ? 'BONUS CREDITS AWARDED' : `PROGRESS ${c.progress}/${c.target}  (+${c.rewardCr} CR)`, 26, leftY + 23);
      leftY += 36;
    }

    for (const kf of data.killFeed.slice(-3)) {
      ctx.textAlign = 'left';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = kf.color;
      ctx.globalAlpha = Math.min(1, kf.life * 1.4);
      ctx.fillText(`» ${kf.text}`, 20, leftY + 10);
      ctx.globalAlpha = 1;
      leftY += 15;
    }

    ctx.restore();
  }

  private renderRadar(data: HudFrameData, time: number): void {
    const ctx = this.radarCtx;
    const size = 176;
    const cx = size / 2;
    const cy = size / 2;
    const rad = size / 2 - 8;
    const radarRange = 2800;

    ctx.clearRect(0, 0, size, size);

    // Background circle
    ctx.fillStyle = 'rgba(5, 18, 28, 0.84)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(78, 242, 161, 0.25)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rad * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs + FOV cone
    ctx.beginPath();
    ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
    ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad);
    ctx.stroke();

    ctx.fillStyle = 'rgba(78, 242, 161, 0.08)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rad, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    // Sweep line
    const sweepAngle = (time * 2.4) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(78, 242, 161, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepAngle) * rad, cy + Math.sin(sweepAngle) * rad);
    ctx.stroke();

    // Compute player forward yaw in XZ plane to rotate contacts into player-heading-up space
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(data.playerQuat);
    const yaw = Math.atan2(fwd.x, -fwd.z);

    const worldToRadar = (pos: THREE.Vector3): [number, number] => {
      const dx = pos.x - data.playerPos.x;
      const dz = pos.z - data.playerPos.z;
      const rx = dx * Math.cos(yaw) + dz * Math.sin(yaw);
      const rz = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const scale = rad / radarRange;
      const px = cx + rx * scale;
      const py = cy + rz * scale;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist > rad - 5) {
        const k = (rad - 5) / dist;
        return [cx + (px - cx) * k, cy + (py - cy) * k];
      }
      return [px, py];
    };

    // USS Nimitz on radar
    const [nx, ny] = worldToRadar(data.carrierPos);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(nx - 4, ny - 6, 8, 12);

    // Enemies
    for (const enemy of data.enemies) {
      const [ex, ey] = worldToRadar(enemy.position);
      const isLocked = enemy.id === data.lockedTargetId;
      ctx.fillStyle = enemy.kind === 'b2' ? '#fb923c' : enemy.kind === 'submarine' ? '#22d3ee' : '#ff4757';
      ctx.beginPath();
      if (enemy.kind === 'b2') {
        ctx.moveTo(ex, ey - 5); ctx.lineTo(ex + 5, ey); ctx.lineTo(ex, ey + 5); ctx.lineTo(ex - 5, ey);
      } else if (enemy.kind === 'submarine') {
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
      } else {
        ctx.moveTo(ex, ey - 5); ctx.lineTo(ex + 4, ey + 4); ctx.lineTo(ex - 4, ey + 4);
      }
      ctx.closePath();
      ctx.fill();

      if (isLocked) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(ex - 6, ey - 6, 12, 12);
      }
    }

    // Wingman on radar
    if (data.wingmanPos) {
      const [wx, wy] = worldToRadar(data.wingmanPos);
      ctx.fillStyle = '#5bc0eb';
      ctx.beginPath();
      ctx.arc(wx, wy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Surface Torpedoes on radar
    for (const torp of data.torpedoes) {
      const [tx, ty] = worldToRadar(torp.position);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(tx - 2, ty - 2, 4, 4);
    }

    // Incoming enemy missiles
    for (const m of data.incomingMissiles) {
      if (m.fromPlayer || m.flaredOff) continue;
      const [mx, my] = worldToRadar(m.position);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Player chevron center
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.closePath();
    ctx.fill();
  }

  private projectPoint(
    worldPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number,
    cb: (sx: number, sy: number, inFront: boolean, dist: number) => void
  ): void {
    const dist = worldPos.distanceTo(camera.position);
    this.tmpVec.copy(worldPos).project(camera);
    this.tmpVec2.copy(worldPos).sub(camera.position);
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const inFront = this.tmpVec2.dot(camFwd) > 0;
    const sx = (this.tmpVec.x * 0.5 + 0.5) * w;
    const sy = (-this.tmpVec.y * 0.5 + 0.5) * h;
    cb(sx, sy, inFront, dist);
  }
}
