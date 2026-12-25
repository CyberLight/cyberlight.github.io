// ===== Основная игра: «Спаси Новый Год 2027» =====
//
// Механика:
//  - Сугробы и бомбы — перепрыгивать. Ветки с сосульками — подскользнуться.
//  - Подарки — подбирать: дают ускорение на время (буст). Пока буст активен,
//    лошадь отстаёт и исчезает за левым краем. Буст закончился — конь снова рядом!
//  - ЛЮБОЕ столкновение с препятствием/бомбой/камнем = коза улетает. Адьос, амигос.

var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');

var STATE_MENU = 0, STATE_PLAY = 1, STATE_OVER = 2, STATE_INTRO = 3, STATE_WIN = 4;

var FINISH_DIST = 26000;     // дистанция до спасения НГ (на скорости 7 — те же ~2 минуты)

var BASE_SPEED = 7;          // ОЧЕНЬ бодрая базовая скорость (хардкор!)
var BOOST_TIME = 300;        // длительность эффекта подарка (кадры, ~5 сек)

var game = {
  state: STATE_MENU,
  speed: BASE_SPEED,
  score: 0,
  high: 0,
  frame: 0,
  scroll: 0,
  shake: 0,
  boost: 0,                  // остаток эффекта подарка (кадры)
  danger: 10,                // шкала опасности пинка лошади (0..100)
  kickT: 0,                  // сцена пинка: 0 — нет, >0 — идёт
  gifts: 0,                  // сколько подарков собрано за забег
  shieldN: 0,                // заряды брони: 0–2 (два подбора = «2x»)
  sackPulse: 0,               // пульс мешка Санты при подборе
  messages: [],              // всплывающие сообщения
  distance: 0,               // пробег до финиша
  introT: 0,                 // кадр интро-анимации
  winT: 0,                   // кадр сцены победы
  goatLerp: false            // плавный возврат козы на старт после интро
};

var goat = new Goat();
var horse = new Horse();
var obstacles = [];
var bombs = [];
var gifts = [];
var shields = [];
var particles = [];
var rings = [];              // золотые кольца-вспышки от подбора подарков

var keys = {};
var jumpBuffer = 0;          // буфер прыжка: нажал в воздухе — прыжок при приземлении
var slideHold = false;       // клавиша «вниз» зажата — подкат при приземлении
var spawnDist = 0;
var nextGap = 420;
var dangerGrads = null;     // кэш градиентов шкалы опасности
var MAX_PARTICLES = 220;    // потолок частиц — чтобы фейверки не жгли кадр

// ---------- ВВОД ----------
document.addEventListener('keydown', function (e) {
  if (['ArrowUp', 'ArrowDown', 'Space'].indexOf(e.code) !== -1) e.preventDefault();
  keys[e.code] = true;
  SFX.unlock();                                   // аудио-контекст по первому жесту
  if (e.code === 'KeyM') SFX.toggle();           // M — звук вкл/выкл

  if (game.state === STATE_MENU) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') startIntro();
    return;
  }
  // На экранах победы/поражения — только Enter:
  // чтобы случайный пробел от последнего прыжка не перезапускал игру
  if (game.state === STATE_OVER || game.state === STATE_WIN) {
    if (e.code === 'Enter') startIntro();
    return;
  }
  if (game.state === STATE_INTRO) {
    // интро можно пропустить
    if ((e.code === 'Space' || e.code === 'Enter') && game.introT > 40) beginPlay();
    return;
  }
  if (game.state === STATE_PLAY) {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      if (goat.onGround) { goat.jump(); SFX.jump(); }
      else jumpBuffer = 8;             // в воздухе — буферизуем до приземления
    }
    if (e.code === 'ArrowDown') { if (!goat.sliding) SFX.slide(); goat.slide(true); slideHold = true; }
  }
});

document.addEventListener('keyup', function (e) {
  keys[e.code] = false;
  if (e.code === 'ArrowDown') { slideHold = false; tryStandUp(); }
  // Отпустил прыжок раньше времени — коза режет подъём (высота по удержанию)
  if (e.code === 'Space' || e.code === 'ArrowUp') goat.cutJump();
});

// ---------- СЕНСОРНОЕ УПРАВЛЕНИЕ (мобилка) ----------
// Тап/удержание ЛЕВОЙ половины экрана = прыжок (отпустил рано = ниже)
// Тап/удержание ПРАВОЙ половины = подскользнуться
// На экранах меню/победы/поражения любой тап = старт/рестарт
var touchJumpId = null;    // идентификатор touche, которая прыгнула
var touchSlideId = null;   // идентификатор touche, которая подкатилась

canvas.addEventListener('touchstart', function (e) {
  e.preventDefault();
  SFX.unlock();
  var t = e.changedTouches[0];
  var rect = canvas.getBoundingClientRect();
  var x = (t.clientX - rect.left) / rect.width;   // 0..1 по ширине канваса

  if (game.state === STATE_MENU) { startIntro(); return; }
  if (game.state === STATE_OVER || game.state === STATE_WIN) { startIntro(); return; }
  if (game.state === STATE_INTRO) {
    if (game.introT > 40) beginPlay();
    return;
  }
  if (game.state !== STATE_PLAY) return;

  if (x < 0.5) {
    // левая половина — прыжок
    if (touchSlideId !== null) { touchSlideId = null; slideHold = false; tryStandUp(); }
    if (goat.onGround) { goat.jump(); SFX.jump(); }
    else jumpBuffer = 8;               // буфер прыжка и для тача
    touchJumpId = t.identifier;
  } else {
    // правая половина — подкат (держать)
    if (touchJumpId !== null) { touchJumpId = null; }
    if (!goat.sliding) SFX.slide();
    goat.slide(true);
    slideHold = true;
    touchSlideId = t.identifier;
  }
}, { passive: false });

function endTouch(e) {
  e.preventDefault();
  for (var i = 0; i < e.changedTouches.length; i++) {
    var id = e.changedTouches[i].identifier;
    if (id === touchJumpId) {
      touchJumpId = null;
      goat.cutJump();          // отпустил рано — режем высоту прыжка
    }
    if (id === touchSlideId) {
      touchSlideId = null;
      slideHold = false;
      tryStandUp();
    }
  }
}
canvas.addEventListener('touchend', endTouch, { passive: false });
canvas.addEventListener('touchcancel', endTouch, { passive: false });

// Вставать можно только если сверху свободно
function tryStandUp() {
  var standBox = { x: goat.x + 6, y: GROUND_Y - 40 + 4, w: goat.w - 12, h: 36 };
  var blocked = false;
  var i;
  for (i = 0; i < obstacles.length; i++) {
    if (!obstacles[i].offscreen() && rectsOverlap(standBox, obstacles[i].hitbox())) blocked = true;
  }
  for (i = 0; i < bombs.length; i++) {
    if (!bombs[i].offscreen() && rectsOverlap(standBox, bombs[i].hitbox())) blocked = true;
  }
  if (!blocked) goat.slide(false);
}

// Старт с интро-анимации: конь в преследовании, коза срывается и убегает
function startIntro() {
  game.state = STATE_INTRO;
  game.speed = BASE_SPEED;
  game.score = 0;
  game.frame = 0;
  game.scroll = 0;
  game.shake = 0;
  game.boost = 0;
  game.danger = 10;
  game.kickT = 0;
  game.gifts = 0;
  game.messages = [];
  game.distance = 0;
  game.introT = 0;
  game.winT = 0;
  lastSpawnWasGift = false;
  goat.reset();
  horse.reset();
  obstacles = [];
  bombs = [];
  gifts = [];
  shields = [];
  particles = [];
  rings = [];
  game.shieldN = 0;
  spawnDist = 0;
  nextGap = 420;
}

// Интро закончилось — начинается игра.
// НИКАКИХ телепортов: коза мягко вбегает на стартовую позицию,
// а конь и так плавно уезжает по шкале опасности
function beginPlay() {
  game.state = STATE_PLAY;
  goat.dashX = 0;
  game.goatLerp = true;
  SFX.startMusic();          // бодрый чиптюн-loop на время забега
}

function updateIntro() {
  game.introT++;
  var t = game.introT;

  // Замедленный кинематографичный мир
  var slow = 0.8;
  game.scroll += BASE_SPEED * slow;
  goat.update();
  horse.update();
  updateParticles(BASE_SPEED * slow);
  updateMessages();

  if (t <= 200) {
    // Фаза 1 (медленная): конь плавно подъезжает к козе и прижимается
    // к самым пяткам — Ease-out: сначала быстро, потом мягко
    var p1 = Math.min(1, t / 150);
    var ease = 1 - (1 - p1) * (1 - p1);
    var targetHorse = goat.x - 66 + (1 - ease) * 120;  // стартует впереди-сбоку
    horse.x += (targetHorse - horse.x) * 0.08;
    // лёгкое «дыхание» погони — конь чуть выплясывает
    horse.x += Math.sin(t * 0.15) * 0.6;
    // (надпись уже на экране — всплывающее сообщение не дублируем)
  } else if (t <= 340) {
    // Фаза 2: коза срывается — разбег Ease-in (нарастает плавно),
    // конь плавно теряет скорость и отстаёт. Без рывков и склеек!
    var p2 = Math.min(1, (t - 200) / 140);
    var easeIn = p2 * p2;                      // разгон нарастает
    goat.x += 0.5 + easeIn * 3.2;
    horse.x -= 3.4 * (1 - p2 * 0.85);          // конь замедляется
    if (game.frame % 5 === 0) spawnBoostTrail();
    // (крупная надпись «КОЗА УБЕГАЕТ!» уже всё объясняет — без дублей)
  }

  if (t > 360) beginPlay();
}

function updateWin() {
  game.winT++;
  var t = game.winT;
  game.scroll += 2.2;
  goat.legPhase += 0.35;
  if (goat.x < 520) goat.x += 3;          // коза вбегает к ёлке
  // Конь сдаётся: тормозит и отстаёт
  if (horse.x < goat.x - 110) horse.x += 2;
  horse.legPhase += 0.12;
  updateParticles(2.2);
  updateMessages();
  // Фейерверки!
  if (t % 16 === 0) {
    spawnBurst(80 + Math.random() * 800, 40 + Math.random() * 150,
      ['#ff5252', '#ffd54a', '#69f0ae', '#40c4ff', '#ff8ae2']);
    if (t % 32 === 0) SFX.crackle();   // треск салюта
  }
  if (t === 25) addMessage('🎉 НОВЫЙ ГОД СПАСЁН!', '#ffd54a');
}

// Общие обновлялки (используются в игре, интро и победе)
function updateParticles(ms) {
  for (var pi = particles.length - 1; pi >= 0; pi--) {
    var p = particles[pi];
    p.x += p.vx - ms;
    p.y += p.vy;
    p.vy += 0.3;
    p.life--;
    if (p.life <= 0) particles.splice(pi, 1);
  }
}

function updateMessages() {
  for (var i = game.messages.length - 1; i >= 0; i--) {
    game.messages[i].life--;
    if (game.messages[i].life <= 0) game.messages.splice(i, 1);
  }
}

// Ёлка с баннером 2027 — цель забега
function drawTree2027(c, x, gy) {
  c.save();
  // ствол
  c.fillStyle = '#5d4037';
  c.fillRect(x - 7, gy - 20, 14, 20);
  // ярусы
  c.fillStyle = '#1b5e20';
  var tiers = [[gy - 16, 64, 52], [gy - 56, 50, 42], [gy - 90, 36, 34]];
  for (var i = 0; i < tiers.length; i++) {
    var ty = tiers[i][0], tw = tiers[i][1], th = tiers[i][2];
    c.beginPath();
    c.moveTo(x, ty - th);
    c.lineTo(x - tw / 2, ty);
    c.lineTo(x + tw / 2, ty);
    c.closePath();
    c.fill();
  }
  // звезда
  c.fillStyle = '#ffd54a';
  c.beginPath();
  c.arc(x, gy - 128, 6, 0, Math.PI * 2);
  c.fill();
  // игрушки
  var cols = ['#e53935', '#40c4ff', '#ff8ae2', '#ffd54a'];
  for (var j = 0; j < 8; j++) {
    c.fillStyle = cols[j % cols.length];
    c.beginPath();
    c.arc(x - 20 + (j % 4) * 13, gy - 30 - Math.floor(j / 4) * 34 - (j % 3) * 6, 3.5, 0, Math.PI * 2);
    c.fill();
  }
  // баннер 2027
  c.fillStyle = '#e53935';
  c.fillRect(x - 30, gy - 152, 60, 20);
  c.fillStyle = '#ffffff';
  c.font = 'bold 14px "Trebuchet MS", sans-serif';
  c.textAlign = 'center';
  c.fillText('2027', x, gy - 137);
  c.textAlign = 'left';
  c.restore();
}

// ---------- СПАВН ----------
var lastSpawnWasGift = false;

function spawnStuff() {
  var x = canvas.width + 40;

  // Шанс подарка привязан к шкале опасности:
  // спокойно (danger<30) — редко; конь наступается — подарков больше
  var giftChance = game.danger < 30 ? 0.12 : (game.danger < 60 ? 0.3 : 0.55);
  if (lastSpawnWasGift) giftChance *= 0.4;        // не дарим два подарка подряд

  if (Math.random() < giftChance) {
    gifts.push(new Gift(x, Math.random() < 0.5));
    lastSpawnWasGift = true;
    return;
  }
  lastSpawnWasGift = false;

  // Броня-пузырь: иногда (15%), и только если ещё нет на поле и не надета
  if (game.shieldN < 2 && shields.length === 0 && Math.random() < 0.15) {
    shields.push(new Shield(x, Math.random() < 0.5));
    return;
  }

  var r = Math.random();
  if (r < 0.4) {
    // Одиночный сугроб ИЛИ группа из 2–3 — её короткий прыжок не возьмёт,
    // только длинный (полный) прыжок через всю цепочку!
    if (Math.random() < 0.3) {
      var count = 2 + Math.floor(Math.random() * 3);   // 2, 3 или 4 кучки — разнообразие!
      var step = 34 + 95 + Math.random() * 30;         // шаг цепочки: зазор 95–125px
      for (var ci = 0; ci < count; ci++) {
        obstacles.push(new Obstacle('jump', x + ci * step));
      }
      return (count - 1) * step + 34;                 // ширина группы — для зазора
    }
    obstacles.push(new Obstacle('jump', x));       // сугроб — перепрыгнуть
    return 0;
  } else if (r < 0.7) {
    bombs.push(new Bomb(x));                       // бомба — перепрыгнуть!
    return 0;
  } else {
    obstacles.push(new Obstacle('duck', x));       // ветка — подскользнуться
    return 0;
  }
}

// Всплывающее сообщение («подарок упущен» и т.п.)
function addMessage(text, color) {
  game.messages.push({ text: text, color: color, life: 90 });
}

// ---------- ЭФФЕКТЫ ----------
function spawnBurst(x, y, colors) {
  colors = colors || ['#e8eef8', '#ffd54a', '#e53935', '#aaddff'];
  if (particles.length > MAX_PARTICLES) return;   // не раздуваем частицы
  for (var i = 0; i < 14; i++) {
    particles.push({
      x: x, y: y,
      vx: -2 + Math.random() * 5,
      vy: -5 + Math.random() * 4,
      r: 2 + Math.random() * 3,
      life: 30 + Math.random() * 20,
      c: colors[i % colors.length]
    });
  }
}

function spawnBoostTrail() {
  if (particles.length > MAX_PARTICLES) return;
  particles.push({
    x: goat.x - 4, y: goat.y + 8 + Math.random() * 24,
    vx: -2.5 - Math.random() * 2, vy: (Math.random() - 0.5) * 1.5,
    r: 2 + Math.random() * 2.5,
    life: 20 + Math.random() * 10,
    c: ['#ffd54a', '#ff8a65', '#69f0ae', '#40c4ff'][Math.floor(Math.random() * 4)]
  });
}

// Удар поглощён бронёй: лопается один заряд, коза цела
function onShieldHit(x, y) {
  game.shieldN--;
  game.shake = 12;
  spawnBurst(x, y, ['#40c4ff', '#b3e5fc', '#ffffff', '#81d4fa']);
  addMessage('💥 Броня лопнула! Коза цела!', '#40c4ff');
  SFX.pop();
}

// Любое столкновение — коза улетает
function onFatal(x, y, colors, silent) {
  if (goat.dead) return;
  spawnBurst(x, y, colors);
  if (!silent) SFX.explosion();   // при пинке удар уже даёт SFX.kick()
  goat.kicked();          // та же анимация улёта, что и от пинка
  game.shake = 14;
}

function onGift(gift) {
  gift.taken = true;
  game.gifts++;
  game.boost = BOOST_TIME;           // эффект обновляется
  game.score += 25;
  game.danger = Math.max(0, game.danger - 40);  // подарок отгоняет коня и сбивает опасность
  spawnBurst(gift.x + gift.w / 2, gift.y + gift.h / 2, ['#ffd54a', '#e53935', '#69f0ae', '#ffffff']);
  // вспышка-кольцо от подбора
  rings.push({ x: gift.x + gift.w / 2, y: gift.y + gift.h / 2, r: 8, life: 25 });
  game.sackPulse = 20;               // мешок в HUD радостно подпрыгивает
  SFX.gift();
}

// ---------- ОБНОВЛЕНИЕ ----------
function update() {
  game.frame++;

  var boosting = game.boost > 0;
  if (boosting) game.boost--;

  if (game.shake > 0) game.shake *= 0.85;

  if (game.state === STATE_INTRO) { updateSnow(BASE_SPEED); updateIntro(); return; }
  if (game.state === STATE_WIN) { updateSnow(BASE_SPEED); updateWin(); return; }
  if (game.state !== STATE_PLAY) { updateSnow(BASE_SPEED); return; }

  // Прогресс до финиша: чем ближе Новый Год — тем бодрее темп и опаснее конь
  var progress = Math.min(1, game.distance / FINISH_DIST);
  var moveSpeed = BASE_SPEED + progress * 1.1;
  updateSnow(moveSpeed);   // снег ускоряется вместе со скоростью игры
  game.scroll += moveSpeed;
  game.score += moveSpeed * 0.03;
  game.distance += moveSpeed;

  goat.update();
  if (boosting && !goat.dead && game.frame % 3 === 0) spawnBoostTrail();

  // Буфер ввода: нажатия в воздухе срабатывают сразу при приземлении
  if (jumpBuffer > 0) {
    jumpBuffer--;
    if (goat.onGround && !goat.dead) { goat.jump(); SFX.jump(); jumpBuffer = 0; }
  }
  if (slideHold && goat.onGround && !goat.sliding && !goat.dead) goat.slide(true);

  updateParticles(moveSpeed);

  // Кольца-вспышки растут и тают, уезжая вместе с миром
  for (var ri = rings.length - 1; ri >= 0; ri--) {
    rings[ri].x -= moveSpeed;
    rings[ri].r += 3;
    rings[ri].life--;
    if (rings[ri].life <= 0) rings.splice(ri, 1);
  }
  if (game.sackPulse > 0) game.sackPulse--;

  // Плавный возврат козы на стартовую позицию после интро (без телепорта)
  if (game.goatLerp) {
    goat.x += (120 - goat.x) * 0.04;
    if (Math.abs(goat.x - 120) < 1) { goat.x = 120; game.goatLerp = false; }
  }

  // Коза улетела за экран — Game Over
  if (goat.dead) {
    if (goat.x > canvas.width + 80 || goat.y > canvas.height + 120) {
      game.state = STATE_OVER;
      game.high = Math.max(game.high, Math.floor(game.score));
      SFX.stopMusic();
    }
    // мир замирает, летит только коза
    return;
  }

  // ФИНИШ! Коза спасла Новый Год!
  // Победа — когда коза пробежала ЗА аркой (флаг позади неё), а не просто добежала
  if (game.distance >= FINISH_DIST + 100 && !goat.dead && game.kickT === 0) {
    game.state = STATE_WIN;
    game.winT = 0;
    game.high = Math.max(game.high, Math.floor(game.score));
    SFX.stopMusic();
    SFX.fanfare();               // фанфары — Новый Год спасён!
    // Прибираем с экрана всё опасное: никаких бомб на хвосте коня
    // и застывших сугробов на праздничной беготне
    obstacles = [];
    bombs = [];
    gifts = [];
    shields = [];
    rings = [];
    // Коза мягко приземляется, если запрыгнула/подкатилась в момент финиша.
    // slide(false) восстановит нормальную высоту тела (h=40) —
    // раньше коза оставалась «полосочкой» из подката!
    goat.slide(false);
    goat.y = GROUND_Y - goat.h;
    goat.vy = 0;
    goat.onGround = true;
    return;
  }

  // Шкала опасности пинка:
  //  - медленно растёт (конь наступается)
  //  - подарок сбивает её на 40 и отгоняет коня
  //  - позиция коня ЖЁСТКО следует шкале — никаких бесконтактных пиноков
  if (!goat.dead && game.kickT === 0) {
    if (boosting) {
      game.danger = Math.max(0, game.danger - 0.1);
    } else {
      // к финишу конь всё нервнее — опасность растёт быстрее
      game.danger = Math.min(100, game.danger + 0.02 + progress * 0.02);
    }
  }

  // Конь виден почти сразу: при 0% — только nose с краёв экрана,
  // при 30% — голова и шея позади козы, при 100% — вплотную у пятками
  var horseTarget = -70 + (game.danger / 100) * 128;   // 100% = 58 = у самой козы
  // Чем выше опасность — тем резче конь вылетает вперёд (наезд dramатичнее)
  var chaseSpeed = 0.15 + (game.danger / 100) * 0.25;
  horse.x += (horseTarget - horse.x) * chaseSpeed;

  // Сцена пинка: конь встаёт на дыбы и достает козу!
  if (game.danger >= 100 && game.kickT === 0 && !goat.dead) {
    game.kickT = 1;
  }
  if (game.kickT > 0 && !goat.dead) {
    game.kickT++;
    horse.rear = Math.min(1, game.kickT / 14);
    horse.x += ((goat.x - 62) - horse.x) * 0.3;   // догоняет вплотную
    if (game.kickT === 16) {
      if (game.shieldN > 0) {
        // Броня спасла от пинка: пузырь лопается, конь отскакивает назад
        onShieldHit(goat.x + 20, goat.y + 15);
        game.danger = 55;
        game.kickT = 0;
        horse.rear = 0;
      } else {
        game.shake = 16;
        SFX.kick();   // ржание + удар копыта
        onFatal(goat.x + 20, goat.y + 15, ['#7a4a26', '#5c3419', '#ffd54a', '#e8eef8'], true);
      }
    }
  }
  horse.update();

  // Спавн по дистанции
  spawnDist += moveSpeed;
  if (spawnDist >= nextGap) {
    var extra = spawnStuff() || 0;   // ширина группы сугробов — чтобы след. спавн не налез
    spawnDist = 0;
    // к финишу препятствия чуть плотнее, но оставание честным
    nextGap = Math.max(220, 300 - progress * 70) + Math.random() * 170 + extra;
  }

  // Препятствия (сугробы / ветки)
  var i;
  for (i = obstacles.length - 1; i >= 0; i--) {
    var o = obstacles[i];
    o.update(moveSpeed);
    if (o.offscreen()) { obstacles.splice(i, 1); continue; }
    if (rectsOverlap(goat.hitbox(), o.hitbox())) {
      obstacles.splice(i, 1);
      if (game.shieldN > 0) onShieldHit(o.x + o.w / 2, o.y + o.h / 2);
      else onFatal(o.x + o.w / 2, o.y + o.h / 2);
      continue;
    }
  }

  // Бомбы
  for (i = bombs.length - 1; i >= 0; i--) {
    var b = bombs[i];
    b.update(moveSpeed);
    if (b.offscreen()) { bombs.splice(i, 1); continue; }
    if (rectsOverlap(goat.hitbox(), b.hitbox())) {
      bombs.splice(i, 1);
      if (game.shieldN > 0) {
        // взрыв поглощён пузырём
        onShieldHit(b.x + b.w / 2, b.y + b.h / 2);
      } else {
        onFatal(b.x + b.w / 2, b.y + b.h / 2, ['#ff7043', '#ffd54a', '#212121', '#e53935']);
      }
      // (звук взрыва уже внутри onFatal/onShieldHit)
      continue;
    }
  }

  // Подарки
  for (i = gifts.length - 1; i >= 0; i--) {
    var g = gifts[i];
    g.update(moveSpeed);
    if (g.offscreen()) {
      gifts.splice(i, 1);
      // Упустил подарок — заметно: сообщение + опасность растёт
      if (!g.taken && !goat.dead) {
        addMessage('🎁 Подарок упущен! Конь уже рядом! +25', '#ff5252');
        game.danger = Math.min(100, game.danger + 25);
        SFX.miss();
      }
      continue;
    }
    if (!g.taken && rectsOverlap(goat.hitbox(), g.hitbox())) {
      gifts.splice(i, 1);
      onGift(g);
    }
  }

  // Броня-пузыри (подбор)
  for (i = shields.length - 1; i >= 0; i--) {
    var sh = shields[i];
    sh.update(moveSpeed);
    if (sh.offscreen()) { shields.splice(i, 1); continue; }
    if (rectsOverlap(goat.hitbox(), sh.hitbox())) {
      shields.splice(i, 1);
      game.shieldN = Math.min(2, game.shieldN + 1);
      game.score += 15;
      spawnBurst(sh.x + sh.w / 2, sh.y + sh.h / 2, ['#40c4ff', '#b3e5fc', '#ffd54a', '#ffffff']);
      if (game.shieldN === 2) {
        addMessage('🛡🛡 Двойная броня! Два промаха простятся', '#40c4ff');
      } else {
        addMessage('🛡 Броня надета! Один промах простится', '#40c4ff');
      }
      SFX.shieldUp();
    }
  }

  updateMessages();
}

// ---------- ОТРИСОВКА ----------
// HUD кэшируется в offscreen-канвас: текст с эмодзи — дорогая операция,
// а меняется он редко (очки/подарки/шкалы). Перерисовываем только
// когда отображаемые целые числа изменились; мешок и сообщения — динамические,
// рисуются поверх каждый кадр
var hudCanvas = null;
var hudSig = '';

function drawHUD() {
  var prog = Math.min(1, game.distance / FINISH_DIST);
  // «подпись» кэша: всё, что видно цифрами/текстом
  var sig = Math.floor(game.score) + '|' + game.high + '|' + game.gifts + '|'
    + Math.floor(game.danger) + '|' + Math.floor(prog * 100) + '|'
    + game.shieldN + '|' + (game.danger > 70 ? Math.floor(game.frame / 15) % 2 : 0);

  if (!hudCanvas) hudCanvas = makeCanvas(canvas.width, canvas.height);
  if (sig !== hudSig) {
    hudSig = sig;
    var hc = hudCanvas.getContext('2d');
    hc.clearRect(0, 0, canvas.width, canvas.height);
    drawHUDStatic(hc, prog);
  }
  ctx.drawImage(hudCanvas, 0, 0);

  // Мешок Санты ПОД очками — набухает с каждым подарком (цифры не перекрывает)
  drawSack(ctx, canvas.width - 38, 108,
    Math.min(1, game.gifts / 8), game.sackPulse);

  // Всплывающие сообщения (по центру, всплывают и тают)
  for (var mi = 0; mi < game.messages.length; mi++) {
    var msg = game.messages[mi];
    var rise = (90 - msg.life) * 0.3;
    ctx.globalAlpha = Math.min(1, msg.life / 30);
    ctx.fillStyle = msg.color;
    ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(msg.text, canvas.width / 2, 125 - mi * 24 - rise);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
}

// Статическая часть HUD — рисуется в кэш только при изменении подписи
function drawHUDStatic(c, prog) {
  c.textAlign = 'right';
  c.fillStyle = '#ffffff';
  c.font = 'bold 18px "Trebuchet MS", sans-serif';
  c.fillText('Очки: ' + Math.floor(game.score), canvas.width - 16, 60);
  c.font = '12px "Trebuchet MS", sans-serif';
  c.fillStyle = '#9fb0e8';
  c.fillText('Рекорд: ' + game.high + '   Подарки: ' + game.gifts, canvas.width - 16, 78);

  // Индикатор брони (с количеством зарядов)
  if (game.shieldN > 0) {
    c.textAlign = 'left';
    c.fillStyle = '#40c4ff';
    c.font = 'bold 13px "Trebuchet MS", sans-serif';
    var label = game.shieldN === 2
      ? '🛡🛡 Двойная броня — два промаха простятся'
      : '🛡 Броня активна — один промах простится';
    c.fillText(label, 16, 104);
  }

  // Прогресс до спасения Нового Года (это финишная шкала!)
  c.textAlign = 'left';
  c.fillStyle = '#9fb0e8';
  c.font = '12px "Trebuchet MS", sans-serif';
  c.fillText('Спасение НГ: ' + Math.floor(prog * 100) + '%', 16, 60);
  c.fillStyle = 'rgba(255,255,255,0.2)';
  c.fillRect(120, 48, 140, 12);
  c.fillStyle = '#ffd54a';
  c.fillRect(120, 48, 140 * prog, 12);
  c.fillText('🎄', 264, 60);

  // Шкала опасности пинка — огненная, отдельно от золотой шкалы очков
  c.fillStyle = '#ff8a80';
  c.font = 'bold 12px "Trebuchet MS", sans-serif';
  c.fillText('🐴 Опасность пинка:', 16, 82);
  // тёмно-бордовая подложка с рамкой
  c.fillStyle = 'rgba(60,10,10,0.75)';
  c.fillRect(152, 70, 164, 14);
  c.strokeStyle = 'rgba(255,120,100,0.5)';
  c.lineWidth = 1;
  c.strokeRect(152.5, 70.5, 163, 13);
  // огненный градиент заполнения (кэшируется — не создаём каждый кадр)
  if (!dangerGrads) {
    dangerGrads = {};
    var names = ['hot', 'warm', 'cool'];
    var stops = [
      ['#ff1744', '#ff9100'],
      ['#ff6d00', '#ffc400'],
      ['#00e676', '#b2ff59']
    ];
    for (var gi = 0; gi < 3; gi++) {
      var gg = c.createLinearGradient(154, 0, 314, 0);
      gg.addColorStop(0, stops[gi][0]);
      gg.addColorStop(1, stops[gi][1]);
      dangerGrads[names[gi]] = gg;
    }
  }
  c.fillStyle = game.danger > 70 ? dangerGrads.hot
    : (game.danger > 40 ? dangerGrads.warm : dangerGrads.cool);
  c.fillRect(154, 72, 160 * (game.danger / 100), 10);
  if (game.danger > 70 && Math.floor(game.frame / 15) % 2 === 0) {
    c.fillStyle = '#ff1744';
    c.font = 'bold 12px "Trebuchet MS", sans-serif';
    c.fillText('⚠ КОНЬ ДОГОНЯЕТ — ГДЕ ПОДАРОК?!', 324, 82);
  }
  c.textAlign = 'left';
}

function drawOverlay(title, subtitle) {
  ctx.fillStyle = 'rgba(5,8,25,0.72)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd54a';
  ctx.font = 'bold 40px "Trebuchet MS", sans-serif';
  ctx.fillText(title, canvas.width / 2, 100);
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px "Trebuchet MS", sans-serif';
  for (var i = 0; i < subtitle.length; i++) {
    ctx.fillText(subtitle[i], canvas.width / 2, 145 + i * 26);
  }
  ctx.textAlign = 'left';
}

function render() {
  ctx.save();
  if (game.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }

  drawBackground(ctx, game.scroll * 0.35, game.frame);

  // Финишная арка с клетчатым флагом и «2027» — появляется заранее,
  // коза пробегает за неё — и сразу фейверки!
  if (game.state === STATE_PLAY) drawFinishLine(ctx);

  var i;
  for (i = 0; i < obstacles.length; i++) obstacles[i].draw(ctx);
  for (i = 0; i < bombs.length; i++) bombs[i].draw(ctx);
  for (i = 0; i < gifts.length; i++) gifts[i].draw(ctx);
  for (i = 0; i < shields.length; i++) shields[i].draw(ctx);
  horse.draw(ctx);
  goat.draw(ctx);

  // Золотые кольца-вспышки от подбора подарков
  for (var gi = rings.length - 1; gi >= 0; gi--) {
    var rg = rings[gi];
    ctx.globalAlpha = rg.life / 25;
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Пузырь брони вокруг козы (полупрозрачный, чуть пульсирует)
  if (game.shieldN > 0 && !goat.dead) {
    ctx.save();
    var bcx = goat.x + goat.w / 2;
    var bcy = goat.y + goat.h / 2;
    var pulse = 1 + Math.sin(game.frame * 0.12) * 0.04;
    ctx.globalAlpha = 0.18 + 0.05 * Math.sin(game.frame * 0.12);
    ctx.fillStyle = '#40c4ff';
    ctx.beginPath();
    ctx.arc(bcx, bcy, 40 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#81d4fa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bcx, bcy, 40 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    // блик — справа сверху, чтобы не путать с хвостом козы слева
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bcx + 15, bcy - 17, 4, 0, Math.PI * 2);
    ctx.fill();

    // «2x» над пузырём, если броня двойная
    if (game.shieldN === 2) {
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ffd54a';
      ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('2x', bcx, bcy - 48);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  // Частицы
  for (i = 0; i < particles.length; i++) {
    var p = particles[i];
    ctx.globalAlpha = Math.min(1, p.life / 20);
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x, p.y, p.r, p.r);
  }
  ctx.globalAlpha = 1;

  drawSnow(ctx);
  ctx.restore();

  drawHUD();

  if (game.state === STATE_MENU) {
    drawOverlay('СПАСИ НОВЫЙ ГОД 2027!', [
      'Коза бежит от коня! Растёт ШКАЛА ОПАСНОСТИ пинка —',
      'собирай ПОДАРКИ, чтобы отбросить коня и сбить шкалу!',
      '',
      'ДОБЕГИСЬ до 100% шкалы «Спасение НГ» — и Новый Год спасён!',
      'Чем ближе финиш — тем быстрее бег и нервнее конь.',
      '',
      'Сугробы и БОМБЫ перепрыгивай (Пробел / вверх, держи — выше).',
      'ГРУППА сугробов — только ДЛИННЫМ прыжком через всю цепочку!',
      'Под ветками с сосульками подскользайся (вниз).',
      '🛡 Синий пузырь-броня — одно «прощение ошибки»: налетел, пузырь лопнул, коза цела!',
      'Любое столкновение без брони — коза улетает. Амигос!',
      '',
      'Нажми ПРОБЕЛ, чтобы начать',
      'создано Qwen 4 35B Q4 XS + CyberLight'
    ]);
  } else if (game.state === STATE_OVER) {
    drawOverlay('КОЗА УЛЕТЕЛА!', [
      'Очки: ' + Math.floor(game.score) + '   Рекорд: ' + game.high + '   Подарки: ' + game.gifts,
      'Спасение НГ: ' + Math.floor(Math.min(1, game.distance / FINISH_DIST) * 100) + '%',
      '',
      'Новый Год 2027 всё ещё можно спасти.',
      'Нажми ENTER — и снова за New Year!'
    ]);
  } else if (game.state === STATE_INTRO) {
    // Подписи к интро-анимации
    ctx.textAlign = 'center';
    if (game.introT <= 200) {
      ctx.fillStyle = '#ff5252';
      ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
      ctx.fillText('⚠ КОНЬ ДОГОНЯЕТ КОЗУ! ⚠', canvas.width / 2, 110);
      ctx.fillStyle = '#ffffff';
      ctx.font = '15px "Trebuchet MS", sans-serif';
      ctx.fillText('Он лягает всех, кто попадётся. Помоги козе сбежать!', canvas.width / 2, 136);
    } else {
      ctx.fillStyle = '#69f0ae';
      ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
      ctx.fillText('КОЗА УБЕГАЕТ!', canvas.width / 2, 110);
      ctx.fillStyle = '#ffffff';
      ctx.font = '15px "Trebuchet MS", sans-serif';
      ctx.fillText('Конь отстал. Беги к ёлке — спаси Новый Год 2027! 🎄', canvas.width / 2, 136);
    }
    ctx.textAlign = 'left';
  } else if (game.state === STATE_WIN) {
    // Экран победы: ёлка, фейверки и слава!
    drawTree2027(ctx, 790, GROUND_Y);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd54a';
    ctx.font = 'bold 34px "Trebuchet MS", sans-serif';
    ctx.fillText('УРА!!! НОВЫЙ ГОД СПАСЁН!', canvas.width / 2 - 60, 95);
    ctx.fillStyle = '#ffffff';
    ctx.font = '18px "Trebuchet MS", sans-serif';
    ctx.fillText('Коза в безопасности! Конь сдался и уехал пасти овцу.', canvas.width / 2 - 60, 130);
    ctx.fillText('Очки: ' + Math.floor(game.score) + '   Рекорд: ' + game.high + '   Подарки: ' + game.gifts, canvas.width / 2 - 60, 160);
    ctx.fillStyle = '#69f0ae';
    ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
    ctx.fillText('С Новым 2027! 🎄 ENTER — сыграть ещё раз', canvas.width / 2 - 60, 195);
    ctx.textAlign = 'left';
  }
}

// Мешок Санты для HUD: красный, набухает от подарков, подарками торчит наверху
function drawSack(c, x, y, fullness, pulse) {
  c.save();
  c.translate(x, y);
  var s = (0.75 + fullness * 0.45) * (1 + Math.sin(pulse * 0.8) * 0.08);
  c.scale(s, s);
  // тело мешка
  c.fillStyle = '#c62828';
  c.beginPath();
  c.moveTo(-14, 16);
  c.quadraticCurveTo(-20, -2, -8, -10);
  c.lineTo(8, -10);
  c.quadraticCurveTo(20, -2, 14, 16);
  c.quadraticCurveTo(0, 22, -14, 16);
  c.closePath();
  c.fill();
  // блик
  c.fillStyle = 'rgba(255,255,255,0.25)';
  c.beginPath();
  c.ellipse(-6, 2, 4, 8, -0.3, 0, Math.PI * 2);
  c.fill();
  // горловина и золотая завязка
  c.fillStyle = '#e53935';
  c.fillRect(-8, -15, 16, 6);
  c.strokeStyle = '#ffd54a';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-9, -12);
  c.lineTo(9, -12);
  c.stroke();
  // подарки торчат, когда мешок набух
  if (fullness > 0.4) {
    c.fillStyle = '#ffd54a';
    c.fillRect(-7, -21, 6, 6);
  }
  if (fullness > 0.7) {
    c.fillStyle = '#40c4ff';
    c.fillRect(2, -20, 5, 5);
  }
  c.restore();
}

// ---------- ФИНИШНАЯ АРКА ----------
// Экранный x флага выводится из остатка дистанции:
// когда distance == FINISH_DIST, флаг ровно на козе — она «за флагом»
function drawFinishLine(c) {
  var fx = goat.x + (FINISH_DIST - game.distance);
  if (fx > canvas.width + 140 || fx < -140) return;   // ещё не видна / уже позади

  var topY = GROUND_Y - 160;      // верх арки
  var postW = 10;
  var gap = 90;                   // ширина пролёта между столбами

  // Столбы
  c.fillStyle = '#eceff1';
  c.fillRect(fx, topY, postW, GROUND_Y - topY);
  c.fillRect(fx + gap, topY, postW, GROUND_Y - topY);
  // тень у основания
  c.fillStyle = 'rgba(0,0,0,0.15)';
  c.fillRect(fx - 2, GROUND_Y - 4, postW + 4, 4);
  c.fillRect(fx + gap - 2, GROUND_Y - 4, postW + 4, 4);

  // Клетчатое полотно между столбами (шахматка в 2 ряда)
  var cell = 15;
  var rows = 2;
  for (var r = 0; r < rows; r++) {
    for (var q = 0; q * cell < gap; q++) {
      c.fillStyle = (q + r) % 2 === 0 ? '#212121' : '#ffffff';
      c.fillRect(fx + postW + q * cell, topY + r * cell, Math.min(cell, gap - q * cell), cell);
    }
  }
  // Рамка полотна
  c.strokeStyle = '#ffd54a';
  c.lineWidth = 2;
  c.strokeRect(fx + postW, topY, gap, cell * rows);

  // Числа года «2027» над аркой — крупно и празднично
  c.fillStyle = '#ffd54a';
  c.font = 'bold 30px "Trebuchet MS", sans-serif';
  c.textAlign = 'center';
  c.fillText('2027', fx + postW + gap / 2, topY - 12);
  // тень под цифрами для читаемости
  c.strokeStyle = 'rgba(0,0,0,0.5)';
  c.lineWidth = 1;
  c.strokeText('2027', fx + postW + gap / 2, topY - 12);
  c.textAlign = 'left';

  // Клетчатый финиш-пункир на снегу под аркой
  for (var d = 0; d < gap / 10; d++) {
    c.fillStyle = d % 2 === 0 ? 'rgba(33,33,33,0.5)' : 'rgba(255,255,255,0.6)';
    c.fillRect(fx + d * 10, GROUND_Y, 10, 6);
  }
}

// ---------- ЦИКЛ ----------
// Фиксированный шаг 60 Гц: на 120/144-герцовых мониторах и телефонах
// игра не летит вдвое быстрее, а на слабых — не замедляется
var STEP = 1000 / 60;
var lastTime = 0;
var acc = 0;
var lastRender = 0;          // троттлинг рендера (~60 FPS максимум)

function loop(ts) {
  requestAnimationFrame(loop);
  if (!lastTime) lastTime = ts;
  var dt = ts - lastTime;
  lastTime = ts;
  if (dt > 250) dt = 250;          // после сворачивания вкладки не копим
  acc += dt;
  var steps = 0;
  while (acc >= STEP && steps < 4) {
    update();
    acc -= STEP;
    steps++;
  }
  if (steps === 4) acc = 0;        // отсталли — не догоняем бесконечно
  // Троттлинг рендера до ~60 FPS: на 120/144-герцовых экранах GPU
  //гружает вдвое-втрое меньше, а картинка не дёргается (в отличие от
  // «рендер только после update» — там на 60 Гц был бы микро-степпинг)
  if (ts - lastRender >= 15) {
    lastRender = ts;
    render();
  }
}
requestAnimationFrame(loop);