// ===== Звук: полностью синтезирован через Web Audio API =====
// Никаких файлов — все эффекты генерируются осцилляторами и белым шумом.
// Стилистика: ретро-чиптюн. Вкл/выкл — клавиша M.

var SFX = (function () {
  var actx = null;        // AudioContext (создаётся по первому жесту — требование браузеров)
  var master = null;      // общая громкость
  var musicBus = null;    // отдельная шина музыки
  var enabled = true;     // вкл/выкл звука (клавиша M)
  var noiseBuf = null;    // буфер белого шума (1 сек) — для взрывов и свистов

  // --- Мелодия «Jingle Bells» (припев), сетка — восьмые ноты ---
  var NOTE = {
    C3: 130.81, G3: 196.00,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00,
    A4: 440.00, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99
  };
  var MELODY = [
    ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1], ['E4', 4],
    ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
    ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4]
  ];
  var STEP_DUR = 0.2;         // секунда на восьмую (~150 BPM)
  var musicOn = false;
  var musicTimer = null;
  var nextTime = 0;
  var mStep = 0;

  // Контекст создаётся только по-user-жесту (keydown/touch) — иначе браузер заблокирует
  function ensure() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
      master = actx.createGain();
      master.gain.value = enabled ? 0.5 : 0;
      master.connect(actx.destination);
      musicBus = actx.createGain();
      musicBus.gain.value = 0.55;
      musicBus.connect(master);
      // белый шум одним буфером — дёшево переиспользовать
      noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  // Осциллятор с огибающей: type, f0 -> f1 (частотный свип), длительность, громкость
  function tone(type, f0, f1, t0, dur, vol, bus) {
    if (!actx) return;
    var o = actx.createOscillator();
    var g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(bus || master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // Шум через фильтр с частотным свипом (взрывы, свист, треск)
  function noise(t0, dur, vol, fFrom, fTo, fType) {
    if (!actx) return;
    var src = actx.createBufferSource();
    src.buffer = noiseBuf;
    var f = actx.createBiquadFilter();
    f.type = fType || 'lowpass';
    f.frequency.setValueAtTime(fFrom, t0);
    if (fTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, fTo), t0 + dur);
    var g = actx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0, Math.random() * 0.4, dur + 0.1);
    src.stop(t0 + dur + 0.05);
  }

  // ---------- Мелодия-sequencer ----------
  function playMelodyNote(freq, t0, dur) {
    tone('square', freq, freq, t0, Math.min(dur * 0.95, 0.55), 0.085, musicBus);
    tone('triangle', freq * 2, freq * 2, t0, dur * 0.5, 0.028, musicBus);  // искорка-октава
  }

  function scheduleMusic() {
    if (!musicOn || !actx) return;
    // Планируем на 0.35 сек вперёд — не зависит от таймингов кадра
    while (nextTime < actx.currentTime + 0.35) {
      var n = MELODY[mStep % MELODY.length];
      var dur = n[1] * STEP_DUR;
      playMelodyNote(NOTE[n[0]], nextTime, dur);
      // бас: каждой «долей такта» — C3 или G3 чередом
      if (mStep % 4 === 0) {
        var bass = (Math.floor(mStep / 4) % 2 === 0) ? NOTE.C3 : NOTE.G3;
        tone('triangle', bass, bass, nextTime, STEP_DUR * 3, 0.11, musicBus);
      }
      nextTime += dur;
      mStep++;
    }
    musicTimer = setTimeout(scheduleMusic, 120);
  }

  // ---------- Публичный API ----------
  return {
    unlock: function () { ensure(); },

    toggle: function () {
      enabled = !enabled;
      if (master) master.gain.value = enabled ? 0.5 : 0;
      return enabled;
    },

    // Прыжок — короткий восходящий «вжух»
    jump: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      tone('square', 240, 540, t, 0.13, 0.16);
      tone('triangle', 480, 950, t, 0.1, 0.07);
    },

    // Подкат — свист по снегу
    slide: function () {
      if (!ensure()) return;
      noise(actx.currentTime, 0.2, 0.1, 2600, 600);
    },

    // Подарок — весёлое арпеджио «дзынь!»
    gift: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      var arp = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < arp.length; i++) {
        tone('triangle', arp[i], arp[i], t + i * 0.055, 0.13, 0.14);
      }
    },

    // Подбор брони — честный «дзынь-ding»
    shieldUp: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      tone('sine', 700, 1400, t, 0.18, 0.14);
      tone('triangle', 1050, 2100, t + 0.05, 0.15, 0.09);
    },

    // Броня лопнула — «хрусть-поп»
    pop: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      noise(t, 0.12, 0.18, 3000, 800);
      tone('sine', 520, 180, t, 0.15, 0.14);
    },

    // Упустил подарок — грустное «у-у»
    miss: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      tone('square', 330, 170, t, 0.16, 0.11);
      tone('square', 250, 120, t + 0.14, 0.2, 0.11);
    },

    // Взрыв бомбы / столкновение — бас + шум
    explosion: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      noise(t, 0.5, 0.35, 1200, 90);
      tone('sine', 120, 35, t, 0.4, 0.3);
      tone('square', 60, 30, t, 0.3, 0.12);
    },

    // Пинк коня — глухой удар + ржание
    kick: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      tone('sine', 100, 45, t, 0.25, 0.35);            // удар
      noise(t, 0.08, 0.18, 2000, 500);                // щелчок копыта
      tone('sawtooth', 700, 260, t + 0.06, 0.32, 0.1); // ржание
      tone('sawtooth', 950, 320, t + 0.1, 0.26, 0.06);
    },

    // Фейверок-треск для салютов
    crackle: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      for (var i = 0; i < 5; i++) {
        noise(t + i * 0.06 + Math.random() * 0.03, 0.05, 0.09, 2400, 1200, 'highpass');
      }
    },

    // Фанфары победы
    fanfare: function () {
      if (!ensure()) return;
      var t = actx.currentTime;
      var seq = [
        [523.25, 0, 0.14], [659.25, 0.13, 0.14], [783.99, 0.26, 0.14],
        [1046.5, 0.4, 0.5], [783.99, 0.72, 0.14], [1046.5, 0.86, 0.7]
      ];
      for (var i = 0; i < seq.length; i++) {
        tone('square', seq[i][0], seq[i][0], t + seq[i][1], seq[i][2], 0.12);
        tone('triangle', seq[i][0] / 2, seq[i][0] / 2, t + seq[i][1], seq[i][2], 0.1);
      }
    },

    startMusic: function () {
      if (!ensure() || musicOn) return;
      musicOn = true;
      mStep = 0;
      nextTime = actx.currentTime + 0.1;
      scheduleMusic();
    },

    stopMusic: function () {
      musicOn = false;
      if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
    }
  };
})();