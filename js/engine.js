/**
 * Mario Game - Core Gameplay Loop, Physics, Typing Matcher & Save State
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  const STORAGE_PREFIX = 'mario_game_typing_save_v1';

  const DEFAULT_SAVE = {
    unlockedIndex: 0,
    unlockAll: false,
    stars: {},
    bestWpm: {},
    bestScore: {},
    totalCoins: 0,
    masteredWords: [],
    prefs: {
      sfx: true,
      voice: true,
      voiceMode: 'native',
      showMeaning: true,
      showKeyboard: true
    }
  };

  function cloneDefaultSave() {
    return JSON.parse(JSON.stringify(DEFAULT_SAVE));
  }

  function mergeSaveObjects(a, b) {
    const first = a || cloneDefaultSave();
    const second = b || cloneDefaultSave();
    const stars = { ...(first.stars || {}) };
    Object.entries(second.stars || {}).forEach(([k, v]) => {
      stars[k] = Math.max(stars[k] || 0, Number(v) || 0);
    });
    const bestWpm = { ...(first.bestWpm || {}) };
    Object.entries(second.bestWpm || {}).forEach(([k, v]) => {
      bestWpm[k] = Math.max(bestWpm[k] || 0, Number(v) || 0);
    });
    const bestScore = { ...(first.bestScore || {}) };
    Object.entries(second.bestScore || {}).forEach(([k, v]) => {
      bestScore[k] = Math.max(bestScore[k] || 0, Number(v) || 0);
    });
    const wordSet = new Set([...(first.masteredWords || []), ...(second.masteredWords || [])]);
    return {
      unlockedIndex: Math.max(first.unlockedIndex || 0, second.unlockedIndex || 0),
      unlockAll: Boolean(second.unlockAll || first.unlockAll),
      stars,
      bestWpm,
      bestScore,
      totalCoins: Math.max(first.totalCoins || 0, second.totalCoins || 0),
      masteredWords: Array.from(wordSet),
      prefs: {
        ...DEFAULT_SAVE.prefs,
        ...(first.prefs || {}),
        ...(second.prefs || {})
      }
    };
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  class GameEngine {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cb = callbacks || {};
      this.accountKey = 'guest';

      this.save = this.loadSave('guest');
      MarioGame.Audio.sfxEnabled = this.save.prefs.sfx;
      MarioGame.Audio.voiceEnabled = this.save.prefs.voice;
      MarioGame.Audio.voiceMode = this.save.prefs.voiceMode || 'native';

      this.stages = MarioGame.getFlatStages();
      this.currentStageIdx = 0;

      // Runtime state
      this.running = false;
      this.paused = false;
      this.rafId = null;
      this.lastTime = 0;
      this.tick = 0;

      // Stage objects
      this.scrollX = 0;
      this.encounters = [];
      this.encIndex = 0;
      this.particles = [];
      this.castle = null;

      // Mario physics
      this.mario = {
        x: 150,
        y: 0,
        vy: 0,
        onGround: true,
        runFrame: 0,
        hurtTimer: 0,
        victory: false
      };

      // Typing & Metrics
      this.typedLen = 0;
      this.hearts = 3;
      this.coins = 0;
      this.stageScore = 0;
      this.wordMistakes = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.correctKeystrokes = 0;
      this.totalKeystrokes = 0;
      this.startTimeMs = 0;
      this.wordStartTimeMs = 0;
      this.pauseStartMs = 0;
      this.wordsLearned = [];
      this.toastTimer = 0;
      this.stageCompleteTimer = 0;
      this.state = 'idle'; // idle | playing | victory | gameover

      this.groundY = 290;
    }

    getStorageKey(accountKey) {
      return `${STORAGE_PREFIX}_${accountKey || this.accountKey || 'guest'}`;
    }

    loadSave(accountKey) {
      try {
        const raw = global.localStorage.getItem(this.getStorageKey(accountKey));
        if (!raw) return cloneDefaultSave();
        const parsed = JSON.parse(raw);
        return {
          ...cloneDefaultSave(),
          ...parsed,
          prefs: { ...DEFAULT_SAVE.prefs, ...(parsed.prefs || {}) }
        };
      } catch (_e) {
        return cloneDefaultSave();
      }
    }

    persistSave(syncMode = 'debounced') {
      try {
        global.localStorage.setItem(this.getStorageKey(), JSON.stringify(this.save));
      } catch (_e) {
        // Ignore storage quota issues
      }
      if (this.cb.onSaveChanged) {
        this.cb.onSaveChanged(this.save, syncMode);
      }
    }

    setAccount(accountKey, remoteSave) {
      this.accountKey = accountKey || 'guest';
      const localSave = this.loadSave(this.accountKey);
      this.save = remoteSave ? mergeSaveObjects(localSave, remoteSave) : localSave;
      MarioGame.Audio.sfxEnabled = this.save.prefs.sfx;
      MarioGame.Audio.voiceEnabled = this.save.prefs.voice;
      MarioGame.Audio.voiceMode = this.save.prefs.voiceMode || 'native';
      try {
        global.localStorage.setItem(this.getStorageKey(), JSON.stringify(this.save));
      } catch (_e) {
        // Ignore storage quota issues
      }
    }

    startStage(stageIdx, silent = false) {
      const safeIdx = Math.max(0, Math.min(stageIdx || 0, this.stages.length - 1));
      this.currentStageIdx = safeIdx;
      const stage = this.stages[safeIdx];
      const fullPool = MarioGame.VOCABULARY[stage.world.vocabKey] || MarioGame.VOCABULARY.tier1;
      const hasRange = typeof stage.vocabStart === 'number' && typeof stage.vocabEnd === 'number';
      const stagePool = hasRange ? fullPool.slice(stage.vocabStart, stage.vocabEnd) : fullPool;

      // Cover 100% of this stage's dedicated dictionary slice (unmastered first on replays)
      const masteredSet = new Set(this.save.masteredWords || []);
      const unmastered = shuffleArray(stagePool.filter((w) => !masteredSet.has(w.word)));
      const mastered = shuffleArray(stagePool.filter((w) => masteredSet.has(w.word)));
      const orderedPool = unmastered.concat(mastered);

      const needed = stage.wordCount + stage.bossHits;
      const picked = orderedPool.slice(0, needed);
      while (picked.length < needed) {
        picked.push(...shuffleArray(fullPool).slice(0, needed - picked.length));
      }

      this.encounters = [];
      const normalCount = stage.wordCount;
      const actionTypes = ['coin', 'leap', 'stomp'];

      for (let i = 0; i < normalCount; i++) {
        const item = picked[i];
        const type = item.action || actionTypes[i % actionTypes.length];
        this.encounters.push({
          x: 520,
          type,
          vocab: item,
          hp: 1,
          maxHp: 1,
          defeated: false,
          fade: 1
        });
      }

      if (stage.bossHits > 0) {
        const bossWords = picked.slice(normalCount, normalCount + stage.bossHits);
        this.encounters.push({
          x: 640,
          type: 'boss',
          vocab: bossWords[0],
          bossQueue: bossWords,
          hp: stage.bossHits,
          maxHp: stage.bossHits,
          defeated: false,
          fade: 1
        });
      }

      this.encIndex = 0;
      this.typedLen = 0;
      this.hearts = 3;
      this.coins = 0;
      this.stageScore = 0;
      this.wordMistakes = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.correctKeystrokes = 0;
      this.totalKeystrokes = 0;
      this.wordsLearned = [];
      this.particles = [];
      this.scrollX = 0;
      this.stageCompleteTimer = 0;
      this.paused = false;
      this.pauseStartMs = 0;
      this.state = 'playing';

      this.groundY = this.canvas.height - 54;
      this.mario = {
        x: 165,
        y: this.groundY,
        vy: 0,
        onGround: true,
        runFrame: 0,
        hurtTimer: 0,
        victory: false
      };

      this.castle = {
        active: false,
        x: 780,
        rescued: false,
        hasPrincess: stage.hasPrincess
      };

      const now = performance.now();
      this.startTimeMs = now;
      this.wordStartTimeMs = now;
      this.announceCurrentWord(silent);
      // Preload first 2 words in background for zero-lag native US audio
      if (this.encounters[0] && this.encounters[0].vocab) {
        MarioGame.Audio.preloadWord(this.encounters[0].vocab.word);
      }
      if (this.encounters[1] && this.encounters[1].vocab) {
        MarioGame.Audio.preloadWord(this.encounters[1].vocab.word);
      }
      this.notifyHUD();

      if (!this.running) {
        this.running = true;
        this.lastTime = performance.now();
        this.loop(this.lastTime);
      }
    }

    getCurrentEncounter() {
      if (this.encIndex >= this.encounters.length) return null;
      return this.encounters[this.encIndex];
    }

    announceCurrentWord(silent = false) {
      const enc = this.getCurrentEncounter();
      this.wordMistakes = 0;
      this.wordStartTimeMs = performance.now();
      if (!silent && enc && enc.vocab) {
        MarioGame.Audio.speakWord(enc.vocab.word);
      }
      const nextEnc = this.encounters[this.encIndex + 1];
      if (nextEnc && nextEnc.vocab) {
        MarioGame.Audio.preloadWord(nextEnc.vocab.word);
      }
      if (this.cb.onWordUpdate) {
        this.cb.onWordUpdate(enc ? enc.vocab : null, this.typedLen, enc ? enc.type : null);
      }
    }

    setPaused(val) {
      const now = performance.now();
      if (val && !this.paused) {
        this.pauseStartMs = now;
      } else if (!val && this.paused) {
        if (this.totalKeystrokes === 0) {
          this.startTimeMs = now;
          this.wordStartTimeMs = now;
        } else if (this.pauseStartMs > 0) {
          const pausedDuration = Math.max(0, now - this.pauseStartMs);
          this.startTimeMs += pausedDuration;
          this.wordStartTimeMs += pausedDuration;
        }
        this.pauseStartMs = 0;
      }
      this.paused = val;
    }

    handleCharInput(char) {
      if (this.state !== 'playing' || this.paused) return;
      const enc = this.getCurrentEncounter();
      if (!enc || enc.defeated) return;

      const target = enc.vocab.word.toUpperCase();
      const expected = target[this.typedLen];
      const upper = char.toUpperCase();

      // Accept only A-Z or Space
      if (!/^[A-Z ]$/.test(upper)) return;

      this.totalKeystrokes += 1;

      if (upper === expected) {
        this.correctKeystrokes += 1;
        this.typedLen += 1;
        MarioGame.Audio.playType();

        if (this.cb.onKeyFeedback) {
          this.cb.onKeyFeedback(upper, true);
        }

        if (this.typedLen >= target.length) {
          this.completeCurrentWord(enc);
        } else if (this.cb.onWordUpdate) {
          this.cb.onWordUpdate(enc.vocab, this.typedLen, enc.type);
        }
      } else {
        this.combo = 0;
        this.wordMistakes += 1;
        this.stageScore = Math.max(0, this.stageScore - 15);
        this.spawnFloatingText(this.mario.x + 20, this.groundY - 78, '-15 điểm', '#fda4af');
        MarioGame.Audio.playWrong();
        if (this.cb.onKeyFeedback) {
          this.cb.onKeyFeedback(upper, false);
        }
        if (this.cb.onWordShake) {
          this.cb.onWordShake();
        }
        this.notifyHUD();
      }
    }

    completeCurrentWord(enc) {
      const now = performance.now();
      const charLen = Math.max(1, (enc.vocab.word || '').length);
      const wordSec = Math.max(0.25, (now - (this.wordStartTimeMs || now)) / 1000);
      const cps = charLen / wordSec;

      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      // Speed + accuracy + streak scoring to differentiate fast, accurate players
      const basePts = 40 + charLen * 10;
      const speedPts = Math.round(Math.max(0, Math.min(110, cps * 28)));
      const cleanPts = this.wordMistakes === 0 ? 25 : 0;
      const streakPts = this.wordMistakes === 0 ? Math.min(10, this.combo - 1) * 10 : 0;
      const wordPoints = basePts + speedPts + cleanPts + streakPts;
      this.stageScore += wordPoints;

      const speedTag = cps >= 3.0 ? '⚡ Siêu nhanh!' : cps >= 1.9 ? '🔥 Nhanh!' : cps < 1.1 ? '🐢 Chậm' : '';

      const fever = this.combo >= 5;
      const coinBonus = fever ? 20 : 10;
      this.coins += coinBonus;
      this.save.totalCoins += coinBonus;

      // Record word mastery
      const wordText = enc.vocab.word;
      if (!this.wordsLearned.some((w) => w.word === wordText)) {
        this.wordsLearned.push(enc.vocab);
      }
      if (!this.save.masteredWords.includes(wordText)) {
        this.save.masteredWords.push(wordText);
      }
      this.persistSave('word');

      // Trigger Mario action animation & SFX
      this.mario.vy = -440;
      this.mario.onGround = false;

      if (enc.type === 'boss') {
        enc.hp -= 1;
        MarioGame.Audio.playBossHit();
        this.spawnBurst(enc.x, this.groundY - 40, '🔥', 6);
        this.spawnFloatingText(enc.x, this.groundY - 95, `-${1} HP! +${coinBonus}🪙`, '#fde047');

        if (enc.hp > 0) {
          // Advance boss to next word
          const nextIdx = enc.maxHp - enc.hp;
          enc.vocab = enc.bossQueue[nextIdx];
          enc.x = Math.max(enc.x + 70, 560);
          this.typedLen = 0;
          this.announceCurrentWord();
          this.notifyHUD();
          return;
        }
        // Boss defeated!
        enc.defeated = true;
        this.stageScore += 80;
        this.spawnBurst(enc.x, this.groundY - 45, '💥', 12);
        this.showToast(`⚡ Hạ gục Boss! +${wordPoints + 80} điểm!`);
      } else {
        enc.defeated = true;
        const label = speedTag ? `+${wordPoints}đ ${speedTag}` : `+${wordPoints}đ • +${coinBonus}🪙`;
        if (enc.type === 'coin' || enc.type === 'jump') {
          MarioGame.Audio.playCoin();
          this.spawnBurst(enc.x, this.groundY - 100, '🪙', 6);
          this.spawnFloatingText(enc.x, this.groundY - 125, label, '#fde047');
        } else if (enc.type === 'leap') {
          MarioGame.Audio.playJump();
          this.spawnBurst(enc.x, this.groundY - 60, '✨', 6);
          this.spawnFloatingText(enc.x, this.groundY - 95, label, '#86efac');
        } else {
          MarioGame.Audio.playStomp();
          this.spawnBurst(enc.x, this.groundY - 30, '⭐', 7);
          this.spawnFloatingText(enc.x, this.groundY - 75, label, '#fde047');
        }
      }

      if (this.combo === 5) {
        this.showToast('🌟 SIÊU SAO FEVER! Nhân đôi xu x2!');
      } else if (this.combo > 5 && this.combo % 5 === 0) {
        this.showToast(`🔥 Combo ${this.combo} từ liên tiếp!`);
      }

      this.typedLen = 0;
      this.encIndex += 1;

      if (this.encIndex >= this.encounters.length) {
        // Trigger castle arrival sequence
        this.castle.active = true;
        this.castle.x = 760;
        if (this.cb.onWordUpdate) {
          this.cb.onWordUpdate(null, 0, null);
        }
      } else {
        // Position next encounter comfortably ahead
        const nextEnc = this.encounters[this.encIndex];
        nextEnc.x = 680;
        this.announceCurrentWord();
      }

      this.notifyHUD();
    }

    spawnBurst(x, y, emoji, count) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 70 + Math.random() * 130;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 90,
          emoji,
          life: 0.9 + Math.random() * 0.4,
          maxLife: 1.2
        });
      }
    }

    spawnFloatingText(x, y, text, color) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: -55,
        text,
        color,
        life: 1.0,
        maxLife: 1.0
      });
    }

    showToast(msg) {
      if (this.cb.onToast) {
        this.cb.onToast(msg);
      }
    }

    getWpm() {
      const elapsedMin = Math.max((performance.now() - this.startTimeMs) / 60000, 0.08);
      return Math.round(this.correctKeystrokes / 5 / elapsedMin);
    }

    getAccuracy() {
      if (this.totalKeystrokes === 0) return 100;
      return Math.round((this.correctKeystrokes / this.totalKeystrokes) * 100);
    }

    notifyHUD() {
      if (!this.cb.onHudUpdate) return;
      const stage = this.stages[this.currentStageIdx];
      const totalTasks = this.encounters.length;
      const progressPct = Math.min(100, Math.round((this.encIndex / Math.max(1, totalTasks)) * 100));

      this.cb.onHudUpdate({
        hearts: this.hearts,
        coins: this.coins,
        score: this.stageScore,
        combo: this.combo,
        fever: this.combo >= 5,
        wpm: this.getWpm(),
        accuracy: this.getAccuracy(),
        progressPct,
        stageTitle: stage.title,
        tierLabel: stage.world.tierLabel
      });
    }

    loop(now) {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      if (!this.paused) {
        this.update(dt);
      }
      this.render();

      if (this.running) {
        this.rafId = global.requestAnimationFrame((t) => this.loop(t));
      }
    }

    update(dt) {
      this.tick += dt;
      const stage = this.stages[this.currentStageIdx];

      // Mario Jump Gravity
      if (!this.mario.onGround) {
        this.mario.vy += 1250 * dt;
        this.mario.y += this.mario.vy * dt;
        if (this.mario.y >= this.groundY) {
          this.mario.y = this.groundY;
          this.mario.vy = 0;
          this.mario.onGround = true;
        }
      }

      if (this.mario.hurtTimer > 0) {
        this.mario.hurtTimer = Math.max(0, this.mario.hurtTimer - dt);
      }

      // Scroll world while playing or approaching castle
      if (this.state === 'playing') {
        const enc = this.getCurrentEncounter();

        if (enc && !enc.defeated) {
          // Move obstacle from spawn x=680 toward ready position x=440
          if (enc.type === 'stomp' || enc.type === 'boss') {
            // Enemies creep slowly toward Mario!
            const creepSpeed = enc.x > 460 ? 150 : stage.enemySpeed;
            enc.x -= creepSpeed * dt;
            this.scrollX += (enc.x > 460 ? 130 : 35) * dt;
            this.mario.runFrame += dt * 11;

            if (enc.x <= this.mario.x + 28 && this.mario.hurtTimer <= 0) {
              // Gentle bump: lose 1 heart, deduct 40 score points, and push enemy back
              this.hearts -= 1;
              this.combo = 0;
              this.stageScore = Math.max(0, this.stageScore - 40);
              this.mario.hurtTimer = 1.4;
              enc.x = 430;
              MarioGame.Audio.playHurt();
              this.spawnFloatingText(this.mario.x, this.groundY - 70, 'Á! -40 điểm!', '#fda4af');
              this.notifyHUD();

              if (this.hearts <= 0) {
                this.finishGameOver();
                return;
              }
            }
          } else {
            // Mystery ? blocks & Pipes wait patiently at x=430
            if (enc.x > 430) {
              enc.x = Math.max(430, enc.x - 190 * dt);
              this.scrollX += 160 * dt;
              this.mario.runFrame += dt * 12;
            } else {
              // Mario jogs excitedly waiting for the English word!
              this.mario.runFrame += dt * 7;
            }
          }
        } else if (this.castle.active) {
          // Approach castle at end of stage
          if (this.castle.x > 540) {
            this.castle.x -= 175 * dt;
            this.scrollX += 175 * dt;
            this.mario.runFrame += dt * 13;
          } else if (this.mario.x < this.castle.x - 115) {
            this.mario.x += 155 * dt;
            this.mario.runFrame += dt * 13;
          } else {
            // Reached the Castle!
            this.finishVictory();
          }
        }
      } else if (this.state === 'victory') {
        this.stageCompleteTimer += dt;
        this.mario.victory = true;
      }

      // Fade defeated encounters away
      for (const enc of this.encounters) {
        if (enc.defeated && enc.fade > 0) {
          enc.fade = Math.max(0, enc.fade - dt * 2.5);
          enc.x -= 60 * dt;
        }
      }

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (!p.text) {
          p.vy += 320 * dt;
        }
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }
    }

    finishVictory() {
      if (this.state !== 'playing') return;
      this.state = 'victory';
      this.castle.rescued = true;
      this.mario.victory = true;

      const stage = this.stages[this.currentStageIdx];
      const acc = this.getAccuracy();
      const wpm = this.getWpm();

      let stars = 1;
      if (acc >= 75) stars = 2;
      if (acc >= 90 && this.hearts >= 2) stars = 3;

      const prevStars = this.save.stars[stage.id] || 0;
      if (stars > prevStars) this.save.stars[stage.id] = stars;

      const prevWpm = this.save.bestWpm[stage.id] || 0;
      if (wpm > prevWpm) this.save.bestWpm[stage.id] = wpm;

      // Speed + accuracy + remaining hearts end-of-stage bonus
      const accBonus = Math.round(acc * 2);
      const heartBonus = Math.max(0, this.hearts) * 60;
      const wpmBonus = Math.min(350, wpm * 6);
      const finalScore = Math.max(0, this.stageScore + accBonus + heartBonus + wpmBonus);
      this.stageScore = finalScore;

      this.save.bestScore = this.save.bestScore || {};
      const prevBestScore = this.save.bestScore[stage.id] || 0;
      const isNewBestScore = finalScore > prevBestScore;
      if (isNewBestScore) this.save.bestScore[stage.id] = finalScore;

      if (this.currentStageIdx + 1 > this.save.unlockedIndex) {
        this.save.unlockedIndex = Math.min(this.stages.length - 1, this.currentStageIdx + 1);
      }
      this.notifyHUD();
      this.persistSave('immediate');

      if (stage.hasPrincess) {
        MarioGame.Audio.playRescue();
        this.spawnBurst(this.castle.x - 75, this.groundY - 70, '💖', 12);
        this.spawnBurst(this.mario.x, this.groundY - 60, '🎉', 12);
      } else {
        MarioGame.Audio.playVictory();
        this.spawnBurst(this.mario.x, this.groundY - 60, '⭐', 10);
      }

      const totalScore = Object.values(this.save.bestScore).reduce((sum, v) => sum + (v || 0), 0);

      if (this.cb.onStageComplete) {
        setTimeout(() => {
          this.cb.onStageComplete({
            won: true,
            stage,
            stars,
            wpm,
            accuracy: acc,
            score: finalScore,
            bestStageScore: this.save.bestScore[stage.id] || finalScore,
            isNewBestScore,
            totalScore,
            coins: this.coins,
            maxCombo: this.maxCombo,
            wordsLearned: this.wordsLearned,
            hasNext: this.currentStageIdx < this.stages.length - 1
          });
        }, 1100);
      }
    }

    finishGameOver() {
      this.state = 'gameover';
      this.persistSave('immediate');
      const stage = this.stages[this.currentStageIdx];
      if (this.cb.onStageComplete) {
        this.cb.onStageComplete({
          won: false,
          stage,
          stars: 0,
          wpm: this.getWpm(),
          accuracy: this.getAccuracy(),
          score: this.stageScore,
          bestStageScore: (this.save.bestScore && this.save.bestScore[stage.id]) || 0,
          isNewBestScore: false,
          coins: this.coins,
          maxCombo: this.maxCombo,
          wordsLearned: this.wordsLearned,
          hasNext: false
        });
      }
    }

    render() {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const stage = this.stages[this.currentStageIdx];

      ctx.clearRect(0, 0, w, h);

      // 1. Background & Ground
      MarioGame.Sprites.drawBackdrop(ctx, w, h, this.groundY, this.scrollX, stage.world.theme);

      // 2. Castle at end of stage
      if (this.castle && this.castle.active) {
        MarioGame.Sprites.drawCastle(
          ctx,
          this.castle.x,
          this.groundY,
          this.castle.hasPrincess,
          this.tick,
          this.castle.rescued
        );
      }

      // 3. Active Encounter
      const enc = this.getCurrentEncounter();
      if (enc) {
        MarioGame.Sprites.drawEncounter(ctx, enc, this.groundY, this.tick);
      }
      // Also render recently defeated encounter fading out
      if (this.encIndex > 0) {
        const prev = this.encounters[this.encIndex - 1];
        if (prev && prev.defeated && prev.fade > 0) {
          MarioGame.Sprites.drawEncounter(ctx, prev, this.groundY, this.tick);
        }
      }

      // 4. Mario
      MarioGame.Sprites.drawMario(ctx, this.mario.x, this.mario.y, {
        vy: this.mario.vy,
        onGround: this.mario.onGround,
        runFrame: this.mario.runFrame,
        fever: this.combo >= 5,
        hurtTimer: this.mario.hurtTimer,
        victory: this.mario.victory
      });

      // 5. Floating Speech Bubble over Encounter when active
      if (enc && !enc.defeated && this.state === 'playing') {
        const labelY = enc.type === 'boss' ? this.groundY - 122 : this.groundY - 135;
        this.drawWordBubble(ctx, enc.x, Math.max(64, labelY), enc.vocab, this.typedLen);
      }

      // 6. Particles & Floating Scores
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        if (p.text) {
          ctx.font = 'bold 18px Nunito, sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#1b2238';
          ctx.lineWidth = 4;
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = p.color || '#fde047';
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.font = '22px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.emoji, p.x, p.y);
        }
        ctx.restore();
      }
    }

    drawWordBubble(ctx, x, y, vocab, typedLen) {
      const text = vocab.word.toUpperCase();
      ctx.save();
      ctx.font = '800 18px "JetBrains Mono", monospace';
      const padX = 14;
      const textW = ctx.measureText(text).width;
      const boxW = Math.max(88, textW + padX * 2 + 28);
      const boxH = 38;
      const bx = Math.min(Math.max(boxW / 2 + 12, x), this.canvas.width - boxW / 2 - 12);

      // Pill box
      const rx = bx - boxW / 2;
      const ry = y - boxH / 2;
      const rr = 12;
      ctx.fillStyle = 'rgba(255, 253, 245, 0.96)';
      ctx.strokeStyle = '#1b2238';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rx + rr, ry);
      ctx.lineTo(rx + boxW - rr, ry);
      ctx.quadraticCurveTo(rx + boxW, ry, rx + boxW, ry + rr);
      ctx.lineTo(rx + boxW, ry + boxH - rr);
      ctx.quadraticCurveTo(rx + boxW, ry + boxH, rx + boxW - rr, ry + boxH);
      ctx.lineTo(rx + rr, ry + boxH);
      ctx.quadraticCurveTo(rx, ry + boxH, rx, ry + boxH - rr);
      ctx.lineTo(rx, ry + rr);
      ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Icon + Typed / Remaining chars
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '18px sans-serif';
      const startX = bx - boxW / 2 + 10;
      ctx.fillText(vocab.icon, startX, y + 1);

      let charX = startX + 26;
      ctx.font = '800 18px "JetBrains Mono", monospace';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (i < typedLen) {
          ctx.fillStyle = '#16a34a';
        } else if (i === typedLen) {
          ctx.fillStyle = '#d97706';
        } else {
          ctx.fillStyle = '#1b2238';
        }
        ctx.fillText(ch, charX, y + 1);
        charX += ctx.measureText(ch).width;
      }

      ctx.restore();
    }
  }

  MarioGame.GameEngine = GameEngine;
})(window);
