// ===== Фон: ночное небо, луна, звёзды, сугробы, снежинки, гирлянда =====

var BG_W = 960, BG_H = 340, GROUND_Y = 282;

var snowflakes = [];
(function initSnow() {
  for (var i = 0; i < 90; i++) {
    snowflakes.push({
      x: Math.random() * BG_W,
      y: Math.random() * BG_H,
      r: 1 + Math.random() * 2.2,
      vy: 0.3 + Math.random() * 0.6,   // медленно кружатся вниз
      vx: -0.2 - Math.random() * 0.4,
      tw: Math.random() * Math.PI * 2
    });
  }
})();

function updateSnow(speed) {
  // Снег падает медленно; ускоряется только когда растёт скорость игры
  var fall = 0.3 + speed * 0.3;   // 1.5 → ~0.75 (очень медленно), 2.6 → ~1.1
  for (var i = 0; i < snowflakes.length; i++) {
    var s = snowflakes[i];
    s.y += s.vy * fall;
    s.x += s.vx - speed * 0.25;
    s.tw += 0.05;
    if (s.y > BG_H) { s.y = -4; s.x = Math.random() * BG_W; }
    if (s.x < -5) { s.x = BG_W + 5; s.y = Math.random() * BG_H; }
  }
}

// ---------- КЭШИ ФОНА (оптимизация: статика рисуется один раз) ----------
var skyCanvas = null;      // небо + луна
var hill1Canvas = null;    // тайл дальних холмов (период = BG_W)
var hill2Canvas = null;    // тайл ближних холмов
var flakeSprite = null;    // спрайт снежинки

function makeCanvas(w, h) {
  var c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Тайл холма: частоты — целые числа периодов на BG_W,
// поэтому узор стыкуется сам с собой при прокрутке
function makeHillTile(color, baseY, amp, k1, k2) {
  var c = makeCanvas(BG_W, BG_H);
  var x = c.getContext('2d');
  x.fillStyle = color;
  x.beginPath();
  x.moveTo(0, BG_H);
  for (var px = 0; px <= BG_W; px += 4) {
    var y = baseY +
      Math.sin(px * 2 * Math.PI * k1 / BG_W) * amp +
      Math.sin(px * 2 * Math.PI * k2 / BG_W) * amp * 0.4;
    x.lineTo(px, y);
  }
  x.lineTo(BG_W, BG_H);
  x.closePath();
  x.fill();
  return c;
}

function initBackgroundCache() {
  // Небо + луна — статика, один раз в кэш
  skyCanvas = makeCanvas(BG_W, BG_H);
  var c = skyCanvas.getContext('2d');
  var g = c.createLinearGradient(0, 0, 0, BG_H);
  g.addColorStop(0, '#070b26');
  g.addColorStop(0.6, '#182452');
  g.addColorStop(1, '#2a3a72');
  c.fillStyle = g;
  c.fillRect(0, 0, BG_W, BG_H);
  c.fillStyle = '#f5f0d8';
  c.beginPath();
  c.arc(BG_W - 110, 62, 30, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#182452';
  c.beginPath();
  c.arc(BG_W - 122, 54, 26, 0, Math.PI * 2);
  c.fill();

  // Холмы-тайлы (частоты кратны 2π/BG_W — бесшовная стыковка)
  hill1Canvas = makeHillTile('#233164', 210, 60, 2, 5);
  hill2Canvas = makeHillTile('#31437f', 245, 45, 3, 7);

  // Спрайт снежинки (один раз — дальше только drawImage)
  flakeSprite = makeCanvas(12, 12);
  var f = flakeSprite.getContext('2d');
  f.fillStyle = 'rgba(255,255,255,0.85)';
  f.beginPath();
  f.arc(6, 6, 5, 0, Math.PI * 2);
  f.fill();
}

// Рисуем тайл с бесшовной прокруткой (два drawImage вместо сотен lineTo)
function drawTile(ctx, tile, off) {
  var w = tile.width;
  var x = -(((off % w) + w) % w);
  ctx.drawImage(tile, x, 0);
  ctx.drawImage(tile, x + w, 0);
}

function drawBackground(ctx, scroll, t) {
  if (!skyCanvas) initBackgroundCache();

  // Небо с луной — один drawImage вместо градиента + двух дуг
  ctx.drawImage(skyCanvas, 0, 0);

  // Звёзды (мерцают — остаются динамическими, но это дешёвые fillRect)
  ctx.fillStyle = '#ffffff';
  for (var i = 0; i < 60; i++) {
    var sx = (i * 163 + 41) % BG_W;
    var sy = (i * 89 + 17) % 170;
    var a = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.02 + i));
    ctx.globalAlpha = a;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Дальние холмы (параллакс) — кэшированные тайлы
  drawTile(ctx, hill1Canvas, scroll * 0.15);
  drawTile(ctx, hill2Canvas, scroll * 0.35);

  //Ёлки на среднем плане
  drawTrees(ctx, scroll * 0.55);

  // Снежная земля
  ctx.fillStyle = '#e8eef8';
  ctx.fillRect(0, GROUND_Y, BG_W, BG_H - GROUND_Y);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, GROUND_Y, BG_W, 5);

  // Быстрые чёрточки на снегу — ощущение скорости
  ctx.strokeStyle = 'rgba(160,175,210,0.6)';
  ctx.lineWidth = 2;
  for (var d = 0; d < 12; d++) {
    var dx = ((d * 97 - scroll * 1.0) % (BG_W + 60) + BG_W + 60) % (BG_W + 60) - 30;
    ctx.beginPath();
    ctx.moveTo(dx, GROUND_Y + 18 + (d % 3) * 12);
    ctx.lineTo(dx + 26, GROUND_Y + 18 + (d % 3) * 12);
    ctx.stroke();
  }

  // Праздничная гирлянда сверху
  drawGarlandString(ctx, t);
}

function drawTrees(ctx, off) {
  ctx.fillStyle = '#1b2a55';
  for (var i = 0; i < 9; i++) {
    var tx = ((i * 140 - off) % (BG_W + 140) + BG_W + 140) % (BG_W + 140) - 70;
    var th = 40 + (i % 3) * 14;
    var ty = GROUND_Y - th + 6;
    // простая ёлка из двух треугольников
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - 16, GROUND_Y);
    ctx.lineTo(tx + 16, GROUND_Y);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tx, ty - 14);
    ctx.lineTo(tx - 11, ty + 12);
    ctx.lineTo(tx + 11, ty + 12);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGarlandString(ctx, t) {
  var colors = ['#ff5252', '#ffd54a', '#69f0ae', '#40c4ff', '#ff8ae2'];
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.quadraticCurveTo(BG_W / 2, 42, BG_W, 12);
  ctx.stroke();

  for (var i = 0; i <= 24; i++) {
    var p = i / 24;
    var x = p * BG_W;
    // квадратичная кривая
    var y = (1 - p) * (1 - p) * 12 + 2 * (1 - p) * p * 42 + p * p * 12;
    var c = colors[i % colors.length];
    var glow = 0.55 + 0.45 * Math.sin(t * 0.1 + i * 1.3);
    ctx.globalAlpha = glow;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y + 6, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSnow(ctx) {
  if (!flakeSprite) initBackgroundCache();
  // Спрайт вместо 90 дуг+заливок в кадр — заметно быстрее
  for (var i = 0; i < snowflakes.length; i++) {
    var s = snowflakes[i];
    var d = s.r * 2.4;
    ctx.drawImage(flakeSprite, s.x - d / 2, s.y - d / 2, d, d);
  }
}