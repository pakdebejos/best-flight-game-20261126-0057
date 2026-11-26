// Alpine Dusk renderer: a pseudo-3D chase view painted on one canvas.
// The camera sits at the plane and looks along its nose; the sky, sun, clouds,
// ridges, ground strips, runway and rings are all projected from the plane's
// own position and heading, then the aircraft sprite, the instruments and the
// HUD are painted over them. Screens are overlays on the same scene.
import { AURORA, COURSE, FIELD, FONT, PALETTE, SUN } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const W = FIELD.width;
const H = FIELD.height;
const FOCAL = 620;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function parseColor(color) {
  if (color[0] === '#') {
    const n = Number.parseInt(color.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const match = color.match(/(\d+),\s*(\d+),\s*(\d+)/);
  return match ? [+match[1], +match[2], +match[3]] : [0, 0, 0];
}

function lerpColor(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function shade(color, factor) {
  const c = parseColor(color);
  const r = Math.round(clamp(c[0] * factor, 0, 255));
  const g = Math.round(clamp(c[1] * factor, 0, 255));
  const b = Math.round(clamp(c[2] * factor, 0, 255));
  return `rgb(${r},${g},${b})`;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function createRenderer(canvas) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  function drawSky(horizonY) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(clamp(horizonY / H - 0.22, 0.05, 0.85), PALETTE.skyMid);
    g.addColorStop(clamp(horizonY / H, 0.1, 0.95), PALETTE.skyHorizon);
    g.addColorStop(1, PALETTE.groundHigh);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }


  /** Aurora ribbons: translucent bands that shimmer slowly above the horizon. */
  function drawAurora(horizonY, state) {
    const bands = [
      { drop: 210, amp: 26, color: 'rgba(125,232,168,0.20)', phase: 0 },
      { drop: 150, amp: 34, color: 'rgba(140,180,255,0.16)', phase: 1.7 },
      { drop: 95, amp: 22, color: 'rgba(190,140,255,0.12)', phase: 3.1 },
    ];
    for (const band of bands) {
      const top = horizonY - band.drop;
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.moveTo(0, top + 60);
      for (let sx = 0; sx <= W; sx += 24) {
        const y = top + band.amp * Math.sin(sx * 0.008 + band.phase + state.time * 0.15)
          + band.amp * 0.5 * Math.sin(sx * 0.021 + band.phase * 2);
        ctx.lineTo(sx, y);
      }
      ctx.lineTo(W, top + 60);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Stars: fixed points in the upper sky that twinkle slowly. */
  function drawStars(state) {
    for (let i = 0; i < 90; i += 1) {
      const sx = (i * 137.5) % W;
      const sy = (i * 89.3) % 200;
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(state.time * 0.7 + i));
      ctx.globalAlpha = twinkle * 0.8;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawSun(project) {
    const point = project(
      Math.sin(SUN.azimuth) * 4000,
      SUN.elevation,
      Math.cos(SUN.azimuth) * 4000,
    );
    if (!point || point.x < -120 || point.x > W + 120 || point.y < -120 || point.y > H + 120) return;
    const glow = ctx.createRadialGradient(point.x, point.y, 4, point.x, point.y, 150);
    glow.addColorStop(0, PALETTE.sunGlow);
    glow.addColorStop(0.35, 'rgba(255,179,71,0.45)');
    glow.addColorStop(1, 'rgba(255,179,71,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(point.x - 150, point.y - 150, 300, 300);
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawClouds(project, clouds) {
    for (const cloud of clouds) {
      const point = project(cloud.x, cloud.y, cloud.z);
      if (!point || point.d < 8 || point.d > 2200) continue;
      const rx = (FOCAL * cloud.rx) / point.d;
      if (rx < 3) continue;
      ctx.globalAlpha = cloud.alpha * clamp(1.4 - point.d / 2200, 0.15, 1);
      ctx.fillStyle = PALETTE.cloud;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, rx, rx * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(point.x - rx * 0.45, point.y + rx * 0.08, rx * 0.55, rx * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawRidges(horizonY, heading) {
    const layers = [
      { amp: 52, color: PALETTE.ridgeFar, phase: heading * 3.1, alpha: 0.85 },
      { amp: 88, color: PALETTE.ridgeNear, phase: heading * 5.3 + 1.7, alpha: 1 },
    ];
    for (const layer of layers) {
      ctx.globalAlpha = layer.alpha;
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 2);
      for (let sx = 0; sx <= W; sx += 16) {
        const y = horizonY
          - layer.amp * 0.55
          - layer.amp * 0.3 * Math.sin(sx * 0.011 + layer.phase)
          - layer.amp * 0.18 * Math.sin(sx * 0.023 + 2.2 + layer.phase * 0.5);
        ctx.lineTo(sx, y);
      }
      ctx.lineTo(W, horizonY + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(project, state, terrainHeight) {
    const sinH = Math.sin(state.heading);
    const cosH = Math.cos(state.heading);
    const dirX = sinH;
    const dirZ = cosH;
    const rightX = cosH;
    const rightZ = -sinH;
    let d = 26;
    let strip = 0;
    while (d < 1500) {
      const dNext = d * 1.16;
      // The visible half-width at this distance, plus margin: sampling wider
      // than the screen only puts points beside or behind the camera, which
      // project to nothing and would drop the whole strip.
      const lim = d * 1.15 + 30;
      const count = 21;
      const stepT = (lim * 2) / (count - 1);
      const near = [];
      const far = [];
      const heights = [];
      let ok = true;
      for (let i = 0; i < count; i += 1) {
        const t = -lim + i * stepT;
        const nx = state.x + dirX * d + rightX * t;
        const nz = state.z + dirZ * d + rightZ * t;
        const fx = state.x + dirX * dNext + rightX * t;
        const fz = state.z + dirZ * dNext + rightZ * t;
        const nh = terrainHeight(nx, nz);
        const fh = terrainHeight(fx, fz);
        const np = project(nx, nh, nz);
        const fp = project(fx, fh, fz);
        if (!np || !fp) {
          ok = false;
          break;
        }
        near.push(np);
        far.push(fp);
        heights.push((nh + fh) / 2);
      }
      if (ok) {
        // Split the strip into lateral segments, each coloured by its own
        // ground height: the valley floor stays lit while the peaks
        // read as darker rock. Colouring the whole strip by one average
        // height made every strip dark, because the walls dominate the width.
        const per = 4;
        for (let seg = 0; seg < count - 1; seg += per) {
          const end = Math.min(seg + per, count - 1);
          let height = 0;
          for (let i = seg; i <= end; i += 1) height += heights[i];
          height /= (end - seg + 1);
          let base = lerpColor(PALETTE.groundSand, PALETTE.groundRock, clamp(height / 90, 0, 1));
          base = lerpColor(base, PALETTE.groundHigh, clamp((height - 60) / 90, 0, 1));
          const hazed = lerpColor(base, PALETTE.groundHaze, clamp(d / 1500, 0, 1) * 0.55);
          ctx.fillStyle = strip % 2 ? shade(hazed, 0.94) : hazed;
          ctx.beginPath();
          ctx.moveTo(near[seg].x, near[seg].y);
          for (let i = seg; i <= end; i += 1) ctx.lineTo(near[i].x, near[i].y);
          for (let i = end; i >= seg; i -= 1) ctx.lineTo(far[i].x, far[i].y);
          ctx.closePath();
          ctx.fill();
        }
      }
      d = dNext;
      strip += 1;
    }
  }

  function drawRunway(project, state) {
    const z0 = COURSE.runwayZ;
    const z1 = COURSE.runwayZ + COURSE.runwayLength;
    if (z1 < state.z - 60 || z0 > state.z + 1700) return;
    const half = COURSE.runwayWidth / 2;
    const corners = [
      project(-half, COURSE.runwayElevation + 0.4, z0),
      project(half, COURSE.runwayElevation + 0.4, z0),
      project(half, COURSE.runwayElevation + 0.4, z1),
      project(-half, COURSE.runwayElevation + 0.4, z1),
    ];
    if (corners.some((p) => !p)) return;
    ctx.fillStyle = PALETTE.runway;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (const p of corners.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.runwayLine;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Centreline dashes.
    ctx.fillStyle = PALETTE.runwayLine;
    for (let z = z0 + 40; z < z1 - 20; z += 70) {
      const a = project(-1.4, COURSE.runwayElevation + 0.5, z);
      const b = project(1.4, COURSE.runwayElevation + 0.5, z);
      const c = project(1.4, COURSE.runwayElevation + 0.5, z + 32);
      const d = project(-1.4, COURSE.runwayElevation + 0.5, z + 32);
      if (!a || !b || !c || !d) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
    // Threshold bars and edge lights.
    for (const z of [z0 + 8, z1 - 8]) {
      const a = project(-half + 3, COURSE.runwayElevation + 0.5, z);
      const b = project(half - 3, COURSE.runwayElevation + 0.5, z);
      if (!a || !b) continue;
      ctx.strokeStyle = PALETTE.runwayLine;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd76a';
    for (let z = z0 + 60; z < z1; z += 120) {
      for (const side of [-1, 1]) {
        const p = project(side * (half + 4), COURSE.runwayElevation + 1, z);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawRings(project, state, rings) {
    let nextSeen = false;
    for (const ring of rings) {
      if (ring.z < state.z - 20 || ring.z > state.z + 1700) continue;
      const point = project(ring.x, ring.y, ring.z);
      if (!point) continue;
      const rx = (FOCAL * ring.r) / point.d;
      if (rx < 2) continue;
      // The next ring to fly is amber so it reads as the target; passed rings
      // are green, the rest pale blue.
      let color;
      if (ring.state === 'done') color = PALETTE.ringDone;
      else if (ring.state === 'missed') color = 'rgba(255,90,78,0.7)';
      else if (!nextSeen) {
        color = PALETTE.ringNext;
        nextSeen = true;
      } else color = PALETTE.ringTodo;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, rx * 0.13);
      ctx.globalAlpha = ring.state === 'todo' ? 0.95 : 0.8;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, rx, rx * 0.94, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = Math.max(4, rx * 0.3);
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, rx, rx * 0.94, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawPlane(state) {
    const cx = W / 2 + state.bank * 42;
    const cy = H * 0.74 + Math.sin(state.time * 2.2) * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.bank * 0.45);
    ctx.scale(1.18, 1.18);
    // Wings.
    ctx.fillStyle = PALETTE.planeWing;
    ctx.beginPath();
    ctx.moveTo(-104, 8);
    ctx.lineTo(-16, -8);
    ctx.lineTo(16, -8);
    ctx.lineTo(104, 8);
    ctx.lineTo(90, 18);
    ctx.lineTo(-90, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeTrim;
    ctx.fillRect(-104, 8, 208, 3);
    // Tailplane.
    ctx.fillStyle = PALETTE.planeWing;
    ctx.beginPath();
    ctx.moveTo(-38, 34);
    ctx.lineTo(-10, 26);
    ctx.lineTo(10, 26);
    ctx.lineTo(38, 34);
    ctx.lineTo(30, 40);
    ctx.lineTo(-30, 40);
    ctx.closePath();
    ctx.fill();
    // Fuselage, nose away from the viewer.
    const body = ctx.createLinearGradient(-14, 0, 14, 0);
    body.addColorStop(0, shade(PALETTE.planeBody, 0.75));
    body.addColorStop(0.5, PALETTE.planeBody);
    body.addColorStop(1, shade(PALETTE.planeBody, 0.75));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-13, 38);
    ctx.lineTo(-9, -58);
    ctx.quadraticCurveTo(0, -72, 9, -58);
    ctx.lineTo(13, 38);
    ctx.quadraticCurveTo(0, 46, -13, 38);
    ctx.closePath();
    ctx.fill();
    // Canopy.
    ctx.fillStyle = '#bfe8ff';
    ctx.beginPath();
    ctx.ellipse(0, -38, 7, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tail fin.
    ctx.fillStyle = PALETTE.planeTrim;
    ctx.beginPath();
    ctx.moveTo(-4, 40);
    ctx.lineTo(0, 12);
    ctx.lineTo(4, 40);
    ctx.closePath();
    ctx.fill();
    // Propeller blur at the nose.
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, -66, 26, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHud(state, world) {
    const speedKts = Math.round(state.speed * 1.94);
    const headingDeg = Math.round(((state.heading * 180) / Math.PI % 360 + 360) % 360);
    // Top-left: score, rings, mission.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.font = '700 26px ' + FONT;
    ctx.fillText(`SCORE ${state.score}`, 22, 40);
    ctx.font = '600 18px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`RINGS ${state.ringsPassed}/${COURSE.ringCount}  ·  ${world.missions[state.mission].name}`, 22, 66);
    // Compass tape, top centre.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,24,38,0.55)';
    ctx.fillRect(W / 2 - 190, 12, 380, 34);
    for (let offset = -75; offset <= 75; offset += 15) {
      const h = Math.round((headingDeg + offset + 360) % 360);
      const x = W / 2 + offset * 2.4;
      ctx.fillStyle = PALETTE.text;
      if (h % 45 === 0) {
        ctx.font = '700 15px ' + FONT;
        ctx.fillText(COMPASS[Math.round(h / 45) % 8], x, 28);
        ctx.fillRect(x - 1, 32, 2, 8);
      } else {
        ctx.fillRect(x - 1, 34, 2, 6);
      }
    }
    ctx.fillStyle = PALETTE.warn;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 6, 46);
    ctx.lineTo(W / 2 + 6, 46);
    ctx.lineTo(W / 2, 54);
    ctx.closePath();
    ctx.fill();
    // Top-right: ALT / SPD / HDG boxes.
    const boxes = [
      [`ALT`, `${Math.round(state.y)} m`],
      [`SPD`, `${speedKts} kt`],
      [`HDG`, `${String(headingDeg).padStart(3, '0')}°`],
    ];
    ctx.textAlign = 'left';
    boxes.forEach(([label, value], i) => {
      const x = W - 300 + i * 98;
      ctx.fillStyle = 'rgba(20,24,38,0.55)';
      ctx.fillRect(x, 12, 90, 46);
      ctx.strokeStyle = PALETTE.panelEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, 12, 90, 46);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 12px ' + FONT;
      ctx.fillText(label, x + 8, 28);
      ctx.fillStyle = PALETTE.text;
      ctx.font = '700 18px ' + FONT;
      ctx.fillText(value, x + 8, 50);
    });
    // Mission message, centre.
    if (state.time < state.messageUntil) {
      ctx.textAlign = 'center';
      ctx.font = '700 20px ' + FONT;
      ctx.fillStyle = PALETTE.warn;
      ctx.fillText(state.message, W / 2, 92);
    }
    // Next-ring edge arrow.
    const target = world.nextRing();
    if (target && state.phase === 'fly') {
      const dx = target.x - state.x;
      const dy = target.y - state.y;
      const dz = Math.max(1, target.z - state.z);
      const ahead = dz > 0 && Math.abs(Math.atan2(dx, dz) - state.heading) < 0.9;
      if (!ahead) {
        const angle = Math.atan2(dx, dz) - state.heading;
        const arrowX = W / 2 + clamp(Math.sin(angle) * 420, -560, 560);
        ctx.fillStyle = PALETTE.ringNext;
        ctx.font = '700 16px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(`NEXT RING ${Math.round(Math.hypot(dx, dy, dz))} m ${Math.sin(angle) > 0 ? '→' : '←'}`, arrowX, 130);
      }
    }
    // Flight-path marker at screen centre.
    ctx.strokeStyle = 'rgba(255,246,232,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.44, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 16, H * 0.44);
    ctx.lineTo(W / 2 - 6, H * 0.44);
    ctx.moveTo(W / 2 + 6, H * 0.44);
    ctx.lineTo(W / 2 + 16, H * 0.44);
    ctx.moveTo(W / 2, H * 0.44 - 16);
    ctx.lineTo(W / 2, H * 0.44 - 6);
    ctx.stroke();
    drawInstruments(state);
  }

  function drawInstruments(state) {
    const panelY = H - 118;
    ctx.fillStyle = 'rgba(20,24,38,0.88)';
    ctx.fillRect(0, panelY, W, 118);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, panelY, W, 2);
    // Artificial horizon.
    const hx = 74;
    const hy = panelY + 59;
    const hr = 44;
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(hx, hy);
    ctx.rotate(-state.bank);
    ctx.translate(0, state.pitch * 130);
    ctx.fillStyle = '#7fb6e8';
    ctx.fillRect(-hr, -hr * 2, hr * 2, hr * 2);
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(-hr, 0, hr * 2, hr * 2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-hr, -1.5, hr * 2, 3);
    ctx.restore();
    ctx.strokeStyle = PALETTE.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.warn;
    ctx.beginPath();
    ctx.moveTo(hx - 8, hy);
    ctx.lineTo(hx + 8, hy);
    ctx.lineTo(hx, hy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', hx, panelY + 112);
    // Speed tape.
    drawTape(168, panelY, 60, 96, Math.round(state.speed * 1.94), 10, 'KT');
    // Altitude tape.
    drawTape(1130, panelY, 60, 96, Math.round(state.y), 20, 'M');
    // Throttle bar.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px ' + FONT;
    ctx.fillText('THR', 1022, panelY + 18);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(1010, panelY + 26, 24, 76);
    ctx.fillStyle = state.throttle > 0.85 ? PALETTE.bad : PALETTE.good;
    ctx.fillRect(1010, panelY + 102 - 76 * state.throttle, 24, 76 * state.throttle);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '700 13px ' + FONT;
    ctx.fillText(`${Math.round(state.throttle * 100)}%`, 1022, panelY + 114);
    // Fuel bar.
    const fuelRatio = state.fuel / 100;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px ' + FONT;
    ctx.fillText('FUEL', 300, panelY + 18);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(300, panelY + 26, 260, 16);
    ctx.fillStyle = fuelRatio > 0.5 ? PALETTE.good : fuelRatio > 0.25 ? PALETTE.warn : PALETTE.bad;
    ctx.fillRect(300, panelY + 26, 260 * fuelRatio, 16);
    if (fuelRatio <= 0.25 && state.phase === 'fly' && Math.floor(state.time * 2) % 2 === 0) {
      ctx.fillStyle = PALETTE.bad;
      ctx.font = '700 16px ' + FONT;
      ctx.fillText('LOW FUEL', 580, panelY + 40);
    }
    // Vertical speed and time.
    ctx.fillStyle = PALETTE.text;
    ctx.font = '700 18px ' + FONT;
    ctx.fillText(`V/S ${state.vy >= 0 ? '+' : ''}${state.vy.toFixed(1)} m/s`, 300, panelY + 72);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 14px ' + FONT;
    const minutes = Math.floor(state.time / 60);
    const seconds = Math.floor(state.time % 60);
    ctx.fillText(`TIME ${minutes}:${String(seconds).padStart(2, '0')}`, 300, panelY + 98);
    ctx.fillText(`MISSION ${state.mission + 1}/3 — ${worldMissionName(state)}`, 560, panelY + 98);
  }

  function worldMissionName(state) {
    return ['RING RUN', 'CANYON SLALOM', 'FINAL APPROACH'][state.mission];
  }

  function drawTape(x, panelY, width, height, value, stepSize, unit) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, panelY + 10, width, height);
    ctx.textAlign = 'center';
    const centre = panelY + 10 + height / 2;
    const stepPx = 14;
    for (let v = value - 30; v <= value + 30; v += stepSize) {
      const y = centre - (v - value) * (stepPx / stepSize) * 2;
      if (y < panelY + 14 || y > panelY + 102) continue;
      ctx.fillStyle = v === value ? PALETTE.text : PALETTE.muted;
      ctx.font = v === value ? '700 14px ' + FONT : '600 11px ' + FONT;
      ctx.fillText(String(v), x + width / 2, y + 4);
    }
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(x, centre - 1, width, 2);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px ' + FONT;
    ctx.fillText(unit, x + width / 2, panelY + 114);
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(24,16,32,0.45)';
    ctx.fillRect(0, 0, W, 430);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 72px ' + FONT;
    ctx.fillText('ALPINE DUSK', W / 2, 130);
    ctx.fillStyle = PALETTE.sunGlow;
    ctx.font = '700 26px ' + FONT;
    ctx.fillText('AURORA RIDGE — A FLIGHT GAME', W / 2, 172);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 19px ' + FONT;
    ctx.fillText('Thread ten rings between snowy peaks, then land on Ridge Strip.', W / 2, 216);
    ctx.fillText('Mind your throttle, your fuel and the ridges.', W / 2, 244);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 17px ' + FONT;
    ctx.fillText('↑ ↓ pitch      ← → bank      W / S throttle      P pause      M mute', W / 2, 292);
    ctx.fillText('SPACE or click to fly', W / 2, 322);
    if (Math.floor(state.time * 1.6) % 2 === 0) {
      ctx.fillStyle = PALETTE.warn;
      ctx.font = '800 24px ' + FONT;
      ctx.fillText('PRESS SPACE TO FLY', W / 2, 372);
    }
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 16px ' + FONT;
      ctx.fillText(`BEST ${best}`, W / 2, 404);
    }
  }

  function drawOver(state, best) {
    const done = state.phase === 'landed';
    ctx.fillStyle = 'rgba(24,16,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    const panelW = 620;
    const panelH = 380;
    const px = (W - panelW) / 2;
    const py = (H - panelH) / 2 - 20;
    ctx.fillStyle = 'rgba(20,24,38,0.94)';
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeStyle = done ? PALETTE.good : PALETTE.bad;
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, panelW, panelH);
    ctx.textAlign = 'center';
    ctx.fillStyle = done ? PALETTE.good : PALETTE.bad;
    ctx.font = '800 44px ' + FONT;
    ctx.fillText(done ? 'MISSION COMPLETE' : 'CRASHED', W / 2, py + 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText(done
      ? (state.landedOnStrip ? 'Touchdown on Ridge Strip — the ridge is yours.' : 'Down safe beside the strip — the ridge is yours.')
      : state.crashedReason, W / 2, py + 98);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 20px ' + FONT;
    ctx.textAlign = 'left';
    const lines = [
      [`Rings threaded`, `${state.ringsPassed}/${COURSE.ringCount}`, `+${state.ringsPassed * 100}`],
      [`Landing bonus`, done ? 'Ridge Strip' : '—', done ? `+${state.landingBonus}` : '+0'],
      [`Fuel bonus`, `${Math.round(state.fuel)} units left`, done ? `+${state.fuelBonus}` : '+0'],
    ];
    lines.forEach(([label, detail, points], i) => {
      const y = py + 142 + i * 34;
      ctx.fillText(label, px + 36, y);
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(detail, px + 250, y);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'right';
      ctx.fillText(points, px + panelW - 36, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(px + 36, py + 252, panelW - 72, 2);
    ctx.font = '800 28px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('TOTAL SCORE', px + 36, py + 296);
    ctx.textAlign = 'right';
    ctx.fillText(String(state.score), px + panelW - 36, py + 296);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 16px ' + FONT;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, W / 2, py + 330);
    if (Math.floor(state.time * 1.6) % 2 === 0) {
      ctx.fillStyle = PALETTE.warn;
      ctx.font = '800 20px ' + FONT;
      ctx.fillText('PRESS SPACE TO FLY AGAIN', W / 2, py + 362);
    }
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(24,16,32,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 52px ' + FONT;
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 20px ' + FONT;
    ctx.fillText('Press P or Space to keep flying', W / 2, H / 2 + 30);
  }

  function draw(world, screen, best) {
    const state = world.state;
    const cx = W / 2;
    const cy = H * 0.44;
    const cosH = Math.cos(state.heading);
    const sinH = Math.sin(state.heading);
    const cosP = Math.cos(state.pitch);
    const sinP = Math.sin(state.pitch);
    const horizonY = cy + FOCAL * Math.tan(state.pitch);

    function project(x, y, z) {
      const dx = x - state.x;
      const dy = y - state.y;
      const dz = z - state.z;
      const rx = dx * cosH - dz * sinH;
      const rz = dx * sinH + dz * cosH;
      const ry = dy * cosP - rz * sinP;
      const rz2 = dy * sinP + rz * cosP;
      if (rz2 < 2) return null;
      return {
        x: cx + (FOCAL * rx) / rz2,
        y: cy - (FOCAL * ry) / rz2,
        d: rz2,
      };
    }

    drawSky(horizonY);
    if (AURORA) {
      drawAurora(horizonY, state);
      drawStars(state);
    }
    drawSun(project);
    drawClouds(project, world.clouds);
    drawRidges(horizonY, state.heading);
    drawGround(project, state, world.terrainHeight);
    drawRunway(project, state);
    drawRings(project, state, world.rings);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawPlane(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER) {
      drawHud(state, world);
    }
    if (screen === SCREEN_TITLE) {
      drawPlane(state);
      drawTitle(state, best);
    } else if (screen === SCREEN_PAUSED) {
      drawPaused();
    } else if (screen === SCREEN_OVER) {
      drawOver(state, best);
    }
  }

  return { draw };
}
