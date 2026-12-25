// ===== Сущности: коза, конь-погоня, препятствия, птицы, камни =====

// ---------- КОЗА ----------
function Goat() {
  this.reset();
}

Goat.prototype.reset = function () {
  this.x = 120;
  this.w = 52;
  this.h = 40;            // высота стоя
  this.y = GROUND_Y - this.h;
  this.vy = 0;
  this.onGround = true;
  this.sliding = false;
  this.dead = false;
  this.deadVX = 0;
  this.deadVY = 0;
  this.deadRot = 0;
  this.legPhase = 0;
  this.invuln = 0;        // кадры неуязвимости после удара
  this.stumbleT = 0;      // кадры анимации спотыкания
  this.takeoffT = 0;      // кадры анимации отталкивания задними ногами
  this.dashX = 0;         // рывок вперёд во время прыжка (ускорение)
  this.dashT = 0;
  this.cut = false;       // прыжок «порезан» коротким нажатием — без висения
};

Goat.prototype.jump = function () {
  if (this.onGround && !this.dead) {
    this.vy = -9;                  // полный прыжок — высокий, с висением
    this.cut = false;
    this.takeoffT = 12;            // показать отталкивание
    this.dashT = 16;               // лёгкий рывок вперёд
    this.onGround = false;
    this.sliding = false;
    this.h = 40;
  }
};

// Отпустил клавишу прыжка рано — коза «срезает» подъём:
// короткое нажатие = низкий прыжок БЕЗ висения, зажатое = высокий
Goat.prototype.cutJump = function () {
  if (!this.onGround && !this.dead && this.vy < -3.5) {
    this.vy = -3.5;
    this.cut = true;               // гравитация станет обычной, без лунной зоны
  }
};

Goat.prototype.slide = function (active) {
  if (this.dead) return;
  if (active && this.onGround) {
    if (!this.sliding) { this.sliding = true; this.h = 20; this.y = GROUND_Y - this.h; }
  } else if (!active && this.sliding) {
    // встать можно только если сверху свободно
    this.sliding = false;
    this.h = 40;
    this.y = GROUND_Y - this.h;
  }
};

// Пинок: коза летит вверх и по кривой за экран
Goat.prototype.kicked = function () {
  this.dead = true;
  this.deadVX = 9;
  this.deadVY = -13;
};

Goat.prototype.stumble = function () {
  this.stumbleT = 45;
};

Goat.prototype.update = function () {
  if (this.stumbleT > 0) this.stumbleT--;
  if (this.takeoffT > 0) this.takeoffT--;
  if (this.dead) {
    // кривая полёт: гравитация + лёгкий снос ветром
    this.deadVY += 0.28;
    this.deadVX *= 1.005;
    this.x += this.deadVX;
    this.y += this.deadVY;
    this.deadRot += 0.18;
    return;
  }

  this.legPhase += this.onGround ? 0.35 : 0.1;
  if (this.invuln > 0) this.invuln--;

  if (!this.onGround) {
    // Полный прыжок — «парение» с лунной гравитацией у вершины.
    // Порезанный короткий прыжок — обычная плотная гравитация, приземляется быстро
    var g;
    if (this.cut) {
      g = 0.38;
    } else {
      g = Math.abs(this.vy) < 4 ? 0.12 : 0.25;
    }
    this.vy += g;
    this.y += this.vy;
    // Страховка: не даём вылететь за верхний край canvas
    if (this.y < 30) { this.y = 30; if (this.vy < 0) this.vy = 0; }
    if (this.y >= GROUND_Y - this.h) {
      this.y = GROUND_Y - this.h;
      this.vy = 0;
      this.onGround = true;
      this.cut = false;
    }
  }

  // Ускорение вперёд во время прыжка: рывок и плавный возврат
  if (this.dashT > 0) {
    this.dashT--;
    this.dashX = 18 * (this.dashT / 16);
  } else if (this.dashX > 0) {
    this.dashX *= 0.8;
    if (this.dashX < 0.5) this.dashX = 0;
  }
};

// текущий хитбокс (с учётом подскольжения и рывка вперёд)
Goat.prototype.hitbox = function () {
  var pad = 6;
  return { x: this.x + this.dashX + pad, y: this.y + 4, w: this.w - pad * 2, h: this.h - 4 };
};

Goat.prototype.draw = function (ctx) {
  ctx.save();
  ctx.translate(this.dashX, 0);   // коза вылетает вперёд при прыжке
  var cx = this.x + this.w / 2;
  var cy = this.y + this.h / 2;
  if (this.dead) {
    ctx.translate(cx, cy);
    ctx.rotate(this.deadRot);
    ctx.translate(-cx, -cy);
  } else if (this.stumbleT > 0) {
    // спотыкание: козу покачивает
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(this.stumbleT * 0.5) * 0.18);
    ctx.translate(-cx, -cy);
  }
  if (this.invuln > 0 && Math.floor(this.invuln / 4) % 2 === 0) ctx.globalAlpha = 0.4;

  var x = this.x, y = this.y, w = this.w, h = this.h;
  var white = '#f4f1ea', dark = '#cfc9bd';

  // Тело
  ctx.fillStyle = white;
  roundRect(ctx, x + 6, y + (this.sliding ? 2 : 6), w - 16, h - (this.sliding ? 4 : 14), 8);
  ctx.fill();

  // Ноги (анимация бега)
  ctx.strokeStyle = dark;
  ctx.lineWidth = 4;
  if (!this.sliding) {
    if (this.takeoffT > 0 && !this.onGround && !this.dead) {
      // отталкивание задними ногами: задние вытянуты назад, передние поджаты
      ctx.beginPath();
      ctx.moveTo(x + 12, y + h - 14);
      ctx.lineTo(x - 8, y + h + 2);
      ctx.moveTo(x + 20, y + h - 14);
      ctx.lineTo(x - 2, y + h + 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 34, y + h - 14);
      ctx.lineTo(x + 30, y + h - 2);
      ctx.moveTo(x + 42, y + h - 14);
      ctx.lineTo(x + 40, y + h - 2);
      ctx.stroke();
    } else {
      // в воздухе (прыжок/улёт) ноги поджаты, на земле — бегут по снегу
      var airborne = !this.onGround || this.dead;
      var footY = airborne ? y + h - 6 : GROUND_Y;
      var bend = airborne ? -7 : 0;
      var swing = airborne ? 2 : 6;
      for (var i = 0; i < 4; i++) {
        var lx = x + 12 + i * 10;
        var sw = Math.sin(this.legPhase + i * Math.PI / 2) * swing;
        ctx.beginPath();
        ctx.moveTo(lx, y + h - 14);
        ctx.lineTo(lx + sw + bend, footY);
        ctx.stroke();
      }
    }
  } else {
    // при подскольжении ноги вытянуты вперёд
    ctx.beginPath();
    ctx.moveTo(x + 10, y + h - 4);
    ctx.lineTo(x - 6, y + h - 2);
    ctx.moveTo(x + 14, y + h - 4);
    ctx.lineTo(x, y + h);
    ctx.stroke();
  }

  // Голова (справа, бежит вправо)
  var hx = x + w - 16, hy = y + (this.sliding ? 0 : 2);
  ctx.fillStyle = white;
  roundRect(ctx, hx, hy, 16, 14, 4);
  ctx.fill();
  // рога
  ctx.strokeStyle = '#a8895a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx + 6, hy + 2);
  ctx.quadraticCurveTo(hx + 2, hy - 8, hx + 10, hy - 9);
  ctx.stroke();
  // глаз
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(hx + 11, hy + 5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // борода
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(hx + 14, hy + 12);
  ctx.lineTo(hx + 12, hy + 18);
  ctx.lineTo(hx + 16, hy + 13);
  ctx.fill();

  // Хвост
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.arc(x + 6, y + (this.sliding ? 8 : 12), 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
};

// ---------- КОНЬ (погоня) ----------
function Horse() {
  this.reset();
}

Horse.prototype.reset = function () {
  this.x = -60;             // стартует позади экрана, подъезжает
  this.baseX = 30;          // «нормальная» дистанция преследования
  this.legPhase = 0;
  this.rear = 0;            // 0..1 — встаёт на дыбы перед пинком
};

Horse.prototype.update = function () {
  // Позицией коня управляет game.js: убегает на бусте, возвращается после
  this.legPhase += 0.35;
};

Horse.prototype.draw = function (ctx) {
  ctx.save();
  var x = this.x, w = 64, h = 52;
  var y = GROUND_Y - h;

  // Поза на дыбах: вращение вокруг задних ног
  if (this.rear > 0) {
    ctx.translate(x + 14, GROUND_Y);
    ctx.rotate(-this.rear * 0.55);
    ctx.translate(-(x + 14), -GROUND_Y);
  }

  var brown = '#7a4a26', dark = '#5c3419';

  // Тело
  ctx.fillStyle = brown;
  roundRect(ctx, x + 4, y + 8, w - 8, h - 26, 10);
  ctx.fill();

  // Ноги
  ctx.strokeStyle = dark;
  ctx.lineWidth = 5;
  for (var i = 0; i < 4; i++) {
    var lx = x + 12 + i * 12;
    var sw = Math.sin(this.legPhase + i * Math.PI / 2) * 7;
    ctx.beginPath();
    ctx.moveTo(lx, y + h - 20);
    ctx.lineTo(lx + sw, GROUND_Y);
    ctx.stroke();
  }

  // Шея и голова (смотрит вправо, в сторону козы)
  ctx.fillStyle = brown;
  ctx.save();
  ctx.translate(x + w - 10, y + 12);
  ctx.rotate(-0.5);
  roundRect(ctx, -5, -22, 12, 30, 5);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = brown;
  roundRect(ctx, x + w - 6, y - 8, 20, 12, 4);
  ctx.fill();

  // Уши, глаз, взъерошенная грива
  ctx.beginPath();
  ctx.moveTo(x + w - 2, y - 8);
  ctx.lineTo(x + w, y - 16);
  ctx.lineTo(x + w + 4, y - 8);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(x + w + 8, y - 4, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  for (var m = 0; m < 5; m++) {
    ctx.beginPath();
    ctx.moveTo(x + w - 14 + m * 3, y + 4 - m);
    ctx.lineTo(x + w - 22 + m * 3 - Math.sin(this.legPhase + m) * 3, y - 6 - m);
    ctx.stroke();
  }

  // Хвост
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 14);
  ctx.quadraticCurveTo(x - 10, y + 10 + Math.sin(this.legPhase) * 4, x - 14, y + 26);
  ctx.stroke();

  // Пинок: передняя нога вытянута в сторону козы
  if (this.rear > 0) {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x + w - 14, y + h - 20);
    ctx.lineTo(x + w + 26 * this.rear, y + h - 26 - 16 * this.rear);
    ctx.stroke();
    // копыто
    ctx.fillStyle = '#2b1a0d';
    ctx.beginPath();
    ctx.arc(x + w + 26 * this.rear, y + h - 26 - 16 * this.rear, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Восклицательный знак, когда конь рядом
  ctx.fillStyle = '#ffd54a';
  ctx.font = 'bold 16px sans-serif';
  if (this.x > -10) {
    ctx.fillText('!', x + w + 14, y - 10);
  }
  ctx.restore();
};

// ---------- БОМБА (перепрыгивать! приземлился — адьос амигос) ----------
function Bomb(x) {
  this.w = 30;
  this.h = 30;
  this.x = x;
  this.y = GROUND_Y - this.h;
  this.spark = Math.random() * 6;
}

Bomb.prototype.update = function (speed) {
  this.x -= speed;
  this.spark += 0.4;
};

Bomb.prototype.offscreen = function () {
  return this.x + this.w < -20;
};

Bomb.prototype.hitbox = function () {
  return { x: this.x + 5, y: this.y + 6, w: this.w - 10, h: this.h - 6 };
};

Bomb.prototype.draw = function (ctx) {
  ctx.save();
  var cx = this.x + this.w / 2;
  var cy = this.y + this.h / 2 + 4;
  // корпус
  ctx.fillStyle = '#212121';
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fill();
  // блик
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.arc(cx - 4, cy - 4, 4, 0, Math.PI * 2);
  ctx.fill();
  // горлышко и фитиль
  ctx.fillStyle = '#424242';
  ctx.fillRect(cx - 3, cy - 16, 6, 6);
  ctx.strokeStyle = '#8d6e63';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16);
  ctx.quadraticCurveTo(cx + 7, cy - 22, cx + 3, cy - 26);
  ctx.stroke();
  // искра на фитиле
  var s = 3 + Math.sin(this.spark) * 1.5;
  ctx.fillStyle = '#ffd54a';
  ctx.beginPath();
  ctx.arc(cx + 3, cy - 27, s + 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff7043';
  ctx.beginPath();
  ctx.arc(cx + 3, cy - 27, s * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// ---------- ПОДАРОК (подбирается, даёт ускорение) ----------
function Gift(x, high) {
  this.w = 26;
  this.h = 26;
  this.x = x;
  this.y = high ? GROUND_Y - 100 : GROUND_Y - 32;
  this.bob = Math.random() * Math.PI * 2;
  this.taken = false;
}

Gift.prototype.update = function (speed) {
  this.x -= speed;
  this.bob += 0.08;
};

Gift.prototype.offscreen = function () {
  return this.x + this.w < -20;
};

Gift.prototype.hitbox = function () {
  return { x: this.x + 2, y: this.y + 2 + Math.sin(this.bob) * 3, w: this.w - 4, h: this.h - 4 };
};

Gift.prototype.draw = function (ctx) {
  ctx.save();
  var by = this.y + Math.sin(this.bob) * 3;
  var x = this.x, w = this.w, h = this.h;
  // свечение
  ctx.globalAlpha = 0.25 + 0.15 * Math.sin(this.bob * 2);
  ctx.fillStyle = '#ffd54a';
  ctx.beginPath();
  ctx.arc(x + w / 2, by + h / 2, w, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // коробка
  ctx.fillStyle = '#e53935';
  roundRect(ctx, x, by + 4, w, h - 4, 3);
  ctx.fill();
  // лента
  ctx.fillStyle = '#ffd54a';
  ctx.fillRect(x + w / 2 - 3, by + 4, 6, h - 4);
  ctx.fillRect(x, by + h / 2, w, 5);
  // бантик
  ctx.beginPath();
  ctx.arc(x + w / 2 - 5, by + 3, 4, 0, Math.PI * 2);
  ctx.arc(x + w / 2 + 5, by + 3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// ---------- БРОНЯ-ПУЗЫРЬ ----------
// Подбор: даёт один «прощение ошибки» — при ударе пузырь лопается, коза цела
function Shield(x, high) {
  this.w = 26;
  this.h = 26;
  this.x = x;
  this.y = high ? GROUND_Y - 100 : GROUND_Y - 32;
  this.bob = Math.random() * Math.PI * 2;
}

Shield.prototype.update = function (speed) {
  this.x -= speed;
  this.bob += 0.08;
};

Shield.prototype.offscreen = function () {
  return this.x + this.w < -20;
};

Shield.prototype.hitbox = function () {
  return { x: this.x + 2, y: this.y + 2 + Math.sin(this.bob) * 3, w: this.w - 4, h: this.h - 4 };
};

Shield.prototype.draw = function (ctx) {
  ctx.save();
  var by = this.y + Math.sin(this.bob) * 3;
  var cx = this.x + this.w / 2, cy = by + this.h / 2;
  // свечение
  ctx.globalAlpha = 0.25 + 0.15 * Math.sin(this.bob * 2);
  ctx.fillStyle = '#40c4ff';
  ctx.beginPath();
  ctx.arc(cx, cy, this.w, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // круглый значок-пузырь до подбора
  ctx.fillStyle = 'rgba(64,196,255,0.35)';
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b3e5fc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();
  // блик
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(cx - 5, cy - 6, 3, 0, Math.PI * 2);
  ctx.fill();
  // эмблема щита — внутри круга
  ctx.fillStyle = '#ffd54a';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7);
  ctx.lineTo(cx + 6, cy - 4);
  ctx.lineTo(cx + 6, cy + 2);
  ctx.quadraticCurveTo(cx, cy + 9, cx - 6, cy + 2);
  ctx.lineTo(cx - 6, cy - 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

// ---------- ПРЕПЯТСТВИЯ ----------
// type: 'jump' — низкое, перепрыгнуть (сугроб/брусок)
//       'duck' — високое, проскользить (сосульки/ветка с подарками)
function Obstacle(type, x) {
  this.type = type;
  this.x = x;
  this.hit = false;
  if (type === 'jump') {
    this.w = 34;
    this.h = 30;
    this.y = GROUND_Y - this.h;
  } else {
    this.w = 46;
    this.h = 60;                    // висит сверху
    this.y = GROUND_Y - 86;         // зазор 26px — нужно скользить (коза h=20)
  }
}

Obstacle.prototype.update = function (speed) {
  this.x -= speed;
};

Obstacle.prototype.hitbox = function () {
  if (this.type === 'jump') {
    return { x: this.x + 4, y: this.y + 6, w: this.w - 8, h: this.h - 6 };
  }
  return { x: this.x + 4, y: this.y, w: this.w - 8, h: this.h };
};

Obstacle.prototype.offscreen = function () {
  return this.x + this.w < -20;
};

Obstacle.prototype.draw = function (ctx) {
  ctx.save();
  if (this.type === 'jump') {
    // Сосульковый сугроб с подарком — низкий, перепрыгиваем
    ctx.fillStyle = '#dfe8f5';
    ctx.beginPath();
    ctx.moveTo(this.x, GROUND_Y);
    ctx.quadraticCurveTo(this.x + this.w / 2, this.y - 8, this.x + this.w, GROUND_Y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e53935';
    ctx.fillRect(this.x + 10, this.y + 2, 14, 12);
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(this.x + 15, this.y + 2, 4, 12);
    ctx.fillRect(this.x + 10, this.y + 6, 14, 4);
  } else {
    // Висячая ветка с сосульками и шарами — проскальзить под ней
    ctx.strokeStyle = '#4e342e';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(this.x - 8, this.y);
    ctx.lineTo(this.x + this.w + 8, this.y + 4);
    ctx.stroke();
    // Сосульки тянутся до самой «опасной высоты» (низ хитбокса),
    // чтобы было видно: под этой веткой стоит только подскользнуться
    ctx.fillStyle = 'rgba(170,215,255,0.9)';
    var dangerBottom = this.y + this.h;   // низ хитбокса
    for (var i = 0; i < 4; i++) {
      var ix = this.x + 6 + i * 11;
      var ih = (dangerBottom - this.y - 3) - (i % 2) * 10;  // кончики чуть короче
      ctx.beginPath();
      ctx.moveTo(ix, this.y + 3);
      ctx.lineTo(ix + 6, this.y + 3);
      ctx.lineTo(ix + 3, this.y + ih);
      ctx.closePath();
      ctx.fill();
    }
    // Предупреждающая пунктирная линия — где «не смей стоять»
    ctx.strokeStyle = 'rgba(255,213,74,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(this.x - 14, dangerBottom);
    ctx.lineTo(this.x + this.w + 14, dangerBottom);
    ctx.stroke();
    ctx.setLineDash([]);
    // ёлочный шар
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.arc(this.x + this.w - 8, this.y + 14, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

// ---------- ПТИЦА (летит против движения, скидывает камни) ----------
function Bird(x) {
  this.x = x;
  this.y = 60 + Math.random() * 70;
  this.w = 30;
  this.h = 18;
  this.wing = 0;
  this.dropped = false;
  this.dropAt = 0;   // x-координата, на которой сбросит камень
}

Bird.prototype.update = function (speed) {
  this.x -= speed * 1.05 + 1.4;  // летит против движения — чуть быстрее мира
  this.wing += 0.3;
  if (!this.dropped && this.x <= this.dropAt) {
    this.dropped = true;
    return new Rock(this.x + this.w / 2, this.y + this.h);
  }
  return null;
};

Bird.prototype.offscreen = function () {
  return this.x < -40;
};

Bird.prototype.hitbox = function () {
  return { x: this.x + 3, y: this.y + 3, w: this.w - 6, h: this.h - 6 };
};

Bird.prototype.draw = function (ctx) {
  ctx.save();
  var cx = this.x + this.w / 2, cy = this.y + this.h / 2;
  ctx.fillStyle = '#546e7a';
  // тело
  ctx.beginPath();
  ctx.ellipse(cx, cy, 13, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // клюв (смотрит влево — летит против движения)
  ctx.fillStyle = '#ffb300';
  ctx.beginPath();
  ctx.moveTo(this.x, cy);
  ctx.lineTo(this.x + 7, cy - 3);
  ctx.lineTo(this.x + 7, cy + 3);
  ctx.closePath();
  ctx.fill();
  // крыло
  var wy = Math.sin(this.wing) * 8;
  ctx.strokeStyle = '#37474f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 2);
  ctx.quadraticCurveTo(cx + 4, cy - 12 - wy, cx + 14, cy - 8 - wy);
  ctx.stroke();
  // глаз
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(this.x + 8, cy - 2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// ---------- КАМЕНЬ ----------
function Rock(x, y) {
  this.x = x;
  this.y = y;
  this.r = 7;
  this.vy = 0;
  this.rot = 0;
  this.shattered = false;
}

Rock.prototype.update = function (speed) {
  this.vy += 0.4;
  this.y += this.vy;
  this.x -= speed * 0.4;
  this.rot += 0.15;
  if (this.y + this.r >= GROUND_Y) {
    this.shattered = true;
  }
};

Rock.prototype.offscreen = function () {
  return this.shattered || this.x < -20 || this.y > GROUND_Y + 40;
};

Rock.prototype.hitbox = function () {
  return { x: this.x - this.r, y: this.y - this.r, w: this.r * 2, h: this.r * 2 };
};

Rock.prototype.draw = function (ctx) {
  if (this.shattered) {
    // осколки
    ctx.fillStyle = '#78909c';
    for (var i = 0; i < 3; i++) {
      ctx.fillRect(this.x - 8 + i * 7, GROUND_Y - 4, 3, 3);
    }
    return;
  }
  ctx.save();
  ctx.translate(this.x, this.y);
  ctx.rotate(this.rot);
  ctx.fillStyle = '#607d8b';
  ctx.beginPath();
  ctx.moveTo(-this.r, 0);
  ctx.lineTo(-3, -this.r);
  ctx.lineTo(4, -this.r + 2);
  ctx.lineTo(this.r, 2);
  ctx.lineTo(2, this.r);
  ctx.lineTo(-4, this.r - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

// ---------- УТИЛИТА ----------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}