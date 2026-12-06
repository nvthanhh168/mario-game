/**
 * Mario Game - Native American English (en-US) Pronunciation & 8-bit SFX
 * Prioritizes real human native US recordings (dictionaryapi.dev -us.mp3)
 * with intelligent fallback to high-quality Natural/Neural en-US voices.
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  const DICT_API = 'https://api.dictionaryapi.dev/api/v2/entries/en/';

  // Rank en-US voices so natural/neural native voices beat legacy robotic SAPI voices
  function scoreUsVoice(v) {
    const name = (v.name || '').toLowerCase();
    const lang = (v.lang || '').toLowerCase();

    // Must be English; strongly prefer US English (en-us / en_us)
    if (!lang.startsWith('en')) return -1000;
    const isUs = lang === 'en-us' || lang === 'en_us' || name.includes('united states') || name.includes('us english');
    let score = isUs ? 100 : 10;

    // Top priority: Microsoft Edge Natural / Neural voices & Google US English
    if (name.includes('natural') || name.includes('neural')) score += 120;
    if (name.includes('ava') || name.includes('andrew') || name.includes('aria') || name.includes('jenny')) score += 45;
    if (name.includes('guy') || name.includes('emma') || name.includes('brian') || name.includes('ana')) score += 35;
    if (name.includes('google us english')) score += 110;
    if (name.includes('enhanced') || name.includes('premium')) score += 90;
    if (name.includes('samantha') || name.includes('alex') || name.includes('allison') || name.includes('nicky')) score += 75;
    if (v.localService === false && isUs) score += 25;

    // Penalize legacy robotic desktop voices
    if (
      name.includes('david') ||
      name.includes('zira') ||
      name.includes('mark') ||
      name.includes('hazel') ||
      name.includes('george') ||
      name.includes('espeak')
    ) {
      score -= 80;
    }

    return score;
  }

  const AudioEngine = {
    ctx: null,
    sfxEnabled: true,
    voiceEnabled: true,
    voiceMode: 'native', // 'native' (real human US audio + best neural voice) or specific voiceURI
    dictCache: new Map(), // word -> string url | null
    pendingFetches: new Map(), // word -> Promise<string | null>
    activeAudio: null,
    speakSeq: 0,
    cachedVoices: [],

    initVoices() {
      if (!('speechSynthesis' in global)) return;
      const refresh = () => {
        this.cachedVoices = global.speechSynthesis.getVoices() || [];
      };
      refresh();
      if (typeof global.speechSynthesis.addEventListener === 'function') {
        global.speechSynthesis.addEventListener('voiceschanged', refresh);
      } else {
        global.speechSynthesis.onvoiceschanged = refresh;
      }
    },

    getUsVoices() {
      if (!('speechSynthesis' in global)) return [];
      const list = global.speechSynthesis.getVoices() || this.cachedVoices || [];
      return list
        .filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'))
        .sort((a, b) => scoreUsVoice(b) - scoreUsVoice(a));
    },

    getBestUsVoice() {
      const voices = this.getUsVoices();
      if (!voices.length) return null;
      if (this.voiceMode && this.voiceMode !== 'native' && this.voiceMode !== 'neural-only') {
        const chosen = voices.find((v) => v.voiceURI === this.voiceMode || v.name === this.voiceMode);
        if (chosen) return chosen;
      }
      return voices[0];
    },

    ensureContext() {
      if (!this.sfxEnabled) return null;
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },

    playTone(freq, duration, type = 'square', gainVal = 0.08, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    },

    playType() {
      this.playTone(620, 0.045, 'triangle', 0.06);
    },

    playWrong() {
      this.playTone(190, 0.12, 'sawtooth', 0.07);
      this.playTone(140, 0.14, 'sawtooth', 0.06, 0.07);
    },

    playJump() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(260, start);
      osc.frequency.exponentialRampToValueAtTime(720, start + 0.18);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    },

    playCoin() {
      this.playTone(987.77, 0.08, 'square', 0.08, 0);
      this.playTone(1318.51, 0.24, 'square', 0.08, 0.08);
    },

    playStomp() {
      this.playTone(320, 0.06, 'square', 0.09, 0);
      this.playTone(540, 0.1, 'triangle', 0.08, 0.05);
    },

    playBossHit() {
      this.playTone(180, 0.09, 'sawtooth', 0.1, 0);
      this.playTone(440, 0.14, 'square', 0.09, 0.06);
    },

    playHurt() {
      this.playTone(360, 0.12, 'sawtooth', 0.09, 0);
      this.playTone(220, 0.22, 'sawtooth', 0.09, 0.11);
    },

    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.16, 'square', 0.08, idx * 0.11);
      });
    },

    playRescue() {
      const melody = [
        [523.25, 0.12, 0],
        [659.25, 0.12, 0.12],
        [783.99, 0.12, 0.24],
        [1046.5, 0.2, 0.36],
        [783.99, 0.12, 0.56],
        [1046.5, 0.4, 0.68]
      ];
      melody.forEach(([f, d, t]) => {
        this.playTone(f, d, 'square', 0.08, t);
      });
    },

    stopSpeech() {
      if (this.activeAudio) {
        try {
          this.activeAudio.pause();
          this.activeAudio.currentTime = 0;
        } catch (_e) {}
        this.activeAudio = null;
      }
      if ('speechSynthesis' in global) {
        try {
          global.speechSynthesis.cancel();
        } catch (_e) {}
      }
    },

    /**
     * Fetch authentic human US pronunciation MP3 from Free Dictionary API
     */
    fetchNativeUsAudioUrl(rawWord, timeoutMs = 1100) {
      const word = (rawWord || '').trim().toLowerCase();
      // Only lookup single alphabetical words (phrases fall back to natural en-US speech)
      if (!word || !/^[a-z]+$/.test(word)) {
        return Promise.resolve(null);
      }
      if (this.dictCache.has(word)) {
        return Promise.resolve(this.dictCache.get(word));
      }
      if (this.pendingFetches.has(word)) {
        return this.pendingFetches.get(word);
      }

      const promise = (async () => {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
          const res = await fetch(DICT_API + encodeURIComponent(word), {
            signal: controller ? controller.signal : undefined
          });
          if (!res.ok) {
            // Only cache explicit 404 misses; transient failures stay retryable
            if (res.status === 404) this.dictCache.set(word, null);
            return null;
          }
          const data = await res.json();
          let usUrl = null;
          if (Array.isArray(data)) {
            for (const entry of data) {
              if (!Array.isArray(entry.phonetics)) continue;
              for (const ph of entry.phonetics) {
                if (ph && typeof ph.audio === 'string' && /-us\.mp3$/i.test(ph.audio)) {
                  usUrl = ph.audio.startsWith('//') ? 'https:' + ph.audio : ph.audio;
                  break;
                }
              }
              if (usUrl) break;
            }
          }
          this.dictCache.set(word, usUrl);
          return usUrl;
        } catch (_err) {
          return null;
        } finally {
          if (timer) clearTimeout(timer);
          this.pendingFetches.delete(word);
        }
      })();

      this.pendingFetches.set(word, promise);
      return promise;
    },

    preloadWord(text) {
      if (!this.voiceEnabled || this.voiceMode !== 'native') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      this.fetchNativeUsAudioUrl(text, 2000).then((url) => {
        if (url) {
          try {
            const audio = new Audio();
            audio.preload = 'auto';
            audio.src = url;
          } catch (_e) {}
        }
      });
    },

    speakWithNaturalSpeech(text, reqId, options = {}) {
      if (reqId !== this.speakSeq || !('speechSynthesis' in global)) return;
      if (!options.force && !this.voiceEnabled) return;
      try {
        global.speechSynthesis.cancel();
        const raw = options.preserveCase ? (text || '') : (text || '').toLowerCase();
        const utter = new SpeechSynthesisUtterance(raw);
        utter.lang = 'en-US';
        utter.rate = options.rate || 0.96;
        utter.pitch = 1.0;
        const bestVoice = this.getBestUsVoice();
        if (bestVoice) {
          utter.voice = bestVoice;
          if (bestVoice.lang) utter.lang = bestVoice.lang;
        }
        if (typeof options.onStart === 'function') utter.onstart = options.onStart;
        if (typeof options.onEnd === 'function') {
          utter.onend = options.onEnd;
          utter.onerror = options.onEnd;
        }
        global.speechSynthesis.speak(utter);
      } catch (_e) {
        if (typeof options.onEnd === 'function') options.onEnd();
      }
    },

    async speakWord(text, force = false) {
      if ((!this.voiceEnabled && !force) || !text) return;
      const reqId = ++this.speakSeq;
      this.stopSpeech();

      // If user explicitly picked a specific browser voice (not 'native'), use it directly
      if (this.voiceMode && this.voiceMode !== 'native') {
        this.speakWithNaturalSpeech(text, reqId, { force });
        return;
      }

      // Priority 1: Real human native US recording (-us.mp3)
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (isOnline && /^[a-zA-Z]+$/.test(text.trim())) {
        const url = await this.fetchNativeUsAudioUrl(text, 1100);
        if (reqId !== this.speakSeq || (!this.voiceEnabled && !force)) return;
        if (url) {
          try {
            const audio = new Audio(url);
            audio.volume = 1.0;
            this.activeAudio = audio;
            audio.onerror = () => {
              if (reqId === this.speakSeq) {
                this.activeAudio = null;
                this.speakWithNaturalSpeech(text, reqId, { force });
              }
            };
            await audio.play();
            return;
          } catch (_e) {
            this.activeAudio = null;
            if (reqId !== this.speakSeq) return;
          }
        }
      }

      // Priority 2: Best available Natural/Neural US English voice
      this.speakWithNaturalSpeech(text, reqId, { force });
    },

    /**
     * Speak a full English example sentence naturally for listening practice
     */
    speakSentence(sentence, onStateChange) {
      if (!sentence) return;
      const reqId = ++this.speakSeq;
      this.stopSpeech();
      if (typeof onStateChange === 'function') onStateChange(true);
      this.speakWithNaturalSpeech(sentence, reqId, {
        force: true,
        preserveCase: true,
        rate: 0.93,
        onEnd: () => {
          if (reqId === this.speakSeq && typeof onStateChange === 'function') {
            onStateChange(false);
          }
        }
      });
    }
  };

  AudioEngine.initVoices();
  MarioGame.Audio = AudioEngine;
})(window);
