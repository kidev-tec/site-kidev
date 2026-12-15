/* Kidev Tec — arte do banner: rede neural 3D em canvas (sem dependências).
   Nítida em qualquer resolução; pausa fora da tela; respeita prefers-reduced-motion. */
(function () {
  "use strict";
  var host = document.querySelector("[data-hero-art]");
  if (!host || !host.getContext) return;
  var ctx = host.getContext("2d");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var TEAL = [81, 174, 169], TEAL_D = [14, 122, 116], YEL = [252, 227, 0], WHITE = [235, 248, 247];
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }

  var W = 0, H = 0, DPR = 1, cx = 0, cy = 0, R = 0, mobile = false;
  var pts = [], edges = [], pulses = [], dust = [];
  var N = 170;

  // Pontos distribuídos numa esfera (Fibonacci) com leve "ruído" para parecer orgânico
  for (var i = 0; i < N; i++) {
    var y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963;
    var j = 0.9 + Math.random() * 0.18;
    pts.push({ x: Math.cos(th) * r * j, y: y * j, z: Math.sin(th) * r * j, hub: Math.random() < 0.08 });
  }
  // Conecta cada ponto aos 3 vizinhos mais próximos
  for (var a = 0; a < N; a++) {
    var d = [];
    for (var b = 0; b < N; b++) if (a !== b) {
      var dx = pts[a].x - pts[b].x, dy = pts[a].y - pts[b].y, dz = pts[a].z - pts[b].z;
      d.push([dx * dx + dy * dy + dz * dz, b]);
    }
    d.sort(function (p, q) { return p[0] - q[0]; });
    for (var k = 0; k < 3; k++) if (a < d[k][1]) edges.push([a, d[k][1]]);
  }
  function newPulse() {
    return { e: edges[(Math.random() * edges.length) | 0], t: 0, v: 0.006 + Math.random() * 0.012, gold: Math.random() < 0.18 };
  }
  for (var p = 0; p < 22; p++) { var np = newPulse(); np.t = Math.random(); pulses.push(np); }
  for (var s = 0; s < 90; s++) dust.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + 0.3, v: Math.random() * 0.00012 + 0.00003, a: Math.random() * 0.5 + 0.1 });

  function resize() {
    var rect = host.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width; H = rect.height;
    host.width = Math.round(W * DPR); host.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    mobile = W < 992;
    cx = mobile ? W * 0.8 : W * 0.73;
    cy = mobile ? H * 0.24 : H * 0.54;
    R = mobile ? Math.min(W * 0.4, H * 0.2) : Math.min(W * 0.19, H * 0.3);
  }

  var mx = 0, my = 0, tmx = 0, tmy = 0;
  window.addEventListener("pointermove", function (e) {
    tmx = (e.clientX / window.innerWidth - 0.5); tmy = (e.clientY / window.innerHeight - 0.5);
  }, { passive: true });

  var proj = new Array(N);
  function frame(time) {
    var t = time * 0.001;
    mx += (tmx - mx) * 0.04; my += (tmy - my) * 0.04;
    ctx.clearRect(0, 0, W, H);

    // Brilho atrás da esfera
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.9);
    g.addColorStop(0, rgba(TEAL_D, 0.45)); g.addColorStop(0.45, rgba(TEAL_D, 0.12)); g.addColorStop(1, rgba(TEAL_D, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Poeira de dados subindo
    for (var i = 0; i < dust.length; i++) {
      var q = dust[i];
      if (!reduce) { q.y -= q.v * 16; if (q.y < -0.02) { q.y = 1.02; q.x = Math.random(); } }
      ctx.fillStyle = rgba(TEAL, q.a * (0.6 + 0.4 * Math.sin(t * 2 + i)));
      ctx.beginPath(); ctx.arc(q.x * W + mx * 20, q.y * H + my * 12, q.r, 0, 6.283); ctx.fill();
    }

    // Anéis orbitais
    ctx.save(); ctx.translate(cx + mx * 18, cy + my * 18);
    for (var o = 0; o < 2; o++) {
      ctx.save(); ctx.rotate(-0.35 + o * 0.7 + mx * 0.2);
      ctx.strokeStyle = rgba(TEAL, o ? 0.16 : 0.24); ctx.lineWidth = 1;
      ctx.setLineDash(o ? [2, 7] : []);
      ctx.beginPath(); ctx.ellipse(0, 0, R * (1.32 + o * 0.16), R * (0.36 + o * 0.08), 0, 0, 6.283); ctx.stroke();
      var ang = t * (o ? -0.35 : 0.5) + o * 2;
      var ox = Math.cos(ang) * R * (1.32 + o * 0.16), oy = Math.sin(ang) * R * (0.36 + o * 0.08);
      ctx.setLineDash([]);
      ctx.fillStyle = rgba(o ? YEL : WHITE, 0.95); ctx.shadowColor = rgba(o ? YEL : TEAL, 1); ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(ox, oy, o ? 2.6 : 3.2, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.restore();

    // Rotação da esfera
    var ry = t * 0.16 + mx * 0.9, rx = -0.32 + my * 0.6;
    var sy = Math.sin(ry), cyy = Math.cos(ry), sx = Math.sin(rx), cxx = Math.cos(rx);
    var breathe = 1 + Math.sin(t * 0.8) * 0.015;
    for (var n = 0; n < N; n++) {
      var P = pts[n];
      var x1 = P.x * cyy + P.z * sy, z1 = -P.x * sy + P.z * cyy;
      var y1 = P.y * cxx - z1 * sx, z2 = P.y * sx + z1 * cxx;
      var persp = 3.4 / (3.4 - z2);
      proj[n] = { x: cx + mx * 18 + x1 * R * persp * breathe, y: cy + my * 18 + y1 * R * persp * breathe, z: z2 };
    }

    // Conexões
    ctx.lineWidth = 1;
    for (var e = 0; e < edges.length; e++) {
      var A = proj[edges[e][0]], B = proj[edges[e][1]];
      var depth = ((A.z + B.z) / 2 + 1) / 2;
      ctx.strokeStyle = rgba(TEAL, 0.05 + depth * 0.32);
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
    }

    // Nós
    for (var m = 0; m < N; m++) {
      var Q = proj[m], dz = (Q.z + 1) / 2, hub = pts[m].hub;
      var rad = (hub ? 2.8 : 1.4) + dz * (hub ? 2.2 : 1.4);
      if (hub && dz > 0.45) {
        ctx.fillStyle = rgba(TEAL, 0.18 * dz);
        ctx.beginPath(); ctx.arc(Q.x, Q.y, rad * (3 + Math.sin(t * 2.2 + m)), 0, 6.283); ctx.fill();
      }
      ctx.fillStyle = rgba(hub ? WHITE : TEAL, 0.25 + dz * 0.75);
      ctx.beginPath(); ctx.arc(Q.x, Q.y, rad, 0, 6.283); ctx.fill();
    }

    // Pulsos de dados viajando pela rede
    for (var u = 0; u < pulses.length; u++) {
      var pu = pulses[u];
      if (!reduce) pu.t += pu.v;
      if (pu.t >= 1) { pulses[u] = newPulse(); continue; }
      var PA = proj[pu.e[0]], PB = proj[pu.e[1]];
      var px = PA.x + (PB.x - PA.x) * pu.t, py = PA.y + (PB.y - PA.y) * pu.t;
      var dd = ((PA.z + PB.z) / 2 + 1) / 2;
      if (dd < 0.35) continue;
      var col = pu.gold ? YEL : WHITE;
      ctx.shadowColor = rgba(pu.gold ? YEL : TEAL, 1); ctx.shadowBlur = 12;
      ctx.fillStyle = rgba(col, 0.5 + dd * 0.5);
      ctx.beginPath(); ctx.arc(px, py, 1.6 + dd * 1.4, 0, 6.283); ctx.fill();
      ctx.shadowBlur = 0;
    }

    if (running && !reduce) raf = requestAnimationFrame(frame);
  }

  var raf = 0, running = false;
  function start() { if (running) return; running = true; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  resize();
  if (reduce) { frame(0); }
  else {
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { en[0].isIntersecting ? start() : stop(); }).observe(host);
    } else start();
    document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
  }
  var rt = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rt); rt = setTimeout(function () { resize(); if (reduce) frame(0); }, 120);
  });
})();
