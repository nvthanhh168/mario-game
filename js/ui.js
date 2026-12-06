/**
 * Mario Game - UI Controller (World Map, Typing Deck, On-Screen Keyboard, Wordbook, Rescue Modal)
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  const KB_ROWS = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
    [' ']
  ];

  const ACTION_LABELS = {
    coin: '🪙 Gõ để lấy xu & mở khối ?',
    jump: '⬆️ Gõ để nhảy đập khối ?',
    leap: '🍄 Gõ để nhảy vượt ống cống',
    stomp: '⚡ Gõ để hạ quái vật!',
    boss: '🔥 Gõ để tấn công Boss Lâu Đài!'
  };

  function initApp() {
    const canvas = document.getElementById('game-canvas');
    const elHearts = document.getElementById('hud-hearts');
    const elCoins = document.getElementById('hud-coins');
    const elStage = document.getElementById('hud-stage');
    const elCombo = document.getElementById('hud-combo');
    const elWpm = document.getElementById('hud-wpm');
    const elAcc = document.getElementById('hud-acc');
    const elProgressFill = document.getElementById('stage-progress-fill');
    const elProgressText = document.getElementById('stage-progress-text');
    const elToast = document.getElementById('canvas-toast');

    const elClueEmoji = document.getElementById('clue-emoji');
    const elMissionTag = document.getElementById('mission-tag');
    const elWordPos = document.getElementById('word-pos');
    const elWordIpa = document.getElementById('word-ipa');
    const elViMeaning = document.getElementById('vi-meaning');
    const elExampleBar = document.getElementById('example-bar');
    const elExampleText = document.getElementById('example-text');
    const elExampleVi = document.getElementById('example-vi-text');
    const btnSpeakExample = document.getElementById('btn-speak-example');
    const elTiles = document.getElementById('letter-tiles');

    const kbWrapper = document.getElementById('keyboard-wrapper');
    const btnSfx = document.getElementById('btn-sfx');
    const btnVoice = document.getElementById('btn-voice');
    const btnKbToggle = document.getElementById('btn-kb-toggle');
    const btnMeaningToggle = document.getElementById('btn-meaning-toggle');
    const btnSpeakWord = document.getElementById('btn-speak-word');
    const btnOpenMap = document.getElementById('btn-open-map');
    const btnOpenWordbook = document.getElementById('btn-open-wordbook');

    // Modals
    const mapModal = document.getElementById('map-modal');
    const mapSummaryText = document.getElementById('map-summary-text');
    const worldsList = document.getElementById('worlds-list');
    const chkUnlockAll = document.getElementById('chk-unlock-all');
    const voiceSelect = document.getElementById('voice-select');
    const btnTestVoice = document.getElementById('btn-test-voice');
    const btnCloseMap = document.getElementById('btn-close-map');
    const btnQuickPlay = document.getElementById('btn-quick-play');

    let expandedWorldId = null;

    const resultModal = document.getElementById('result-modal');
    const wordbookModal = document.getElementById('wordbook-modal');
    const btnCloseWordbook = document.getElementById('btn-close-wordbook');
    const wordbookSearch = document.getElementById('wordbook-search');
    const wordbookFilter = document.getElementById('wordbook-filter');

    const wbState = {
      tier: 'tier1',
      query: '',
      filter: 'all',
      page: 1,
      pageSize: 48
    };

    let toastTimeout = null;
    let currentVocab = null;
    let keyButtons = {};

    const engine = new MarioGame.GameEngine(canvas, {
      onHudUpdate(hud) {
        elHearts.textContent = '❤️'.repeat(Math.max(0, hud.hearts)) + '🤍'.repeat(Math.max(0, 3 - hud.hearts));
        elCoins.textContent = hud.coins;
        elStage.textContent = hud.stageTitle.split(':')[0];
        elCombo.textContent = hud.fever ? `🔥 x2 (${hud.combo})` : `⚡ ${hud.combo}`;
        elCombo.classList.toggle('fever', hud.fever);
        elWpm.textContent = `${hud.wpm} WPM`;
        elAcc.textContent = `${hud.accuracy}%`;
        elProgressFill.style.width = `${hud.progressPct}%`;
        elProgressText.textContent = `${hud.progressPct}%`;
      },

      onWordUpdate(vocab, typedLen, encType) {
        currentVocab = vocab;
        renderWordDeck(vocab, typedLen, encType);
      },

      onWordShake() {
        elTiles.classList.remove('shake');
        void elTiles.offsetWidth;
        elTiles.classList.add('shake');
      },

      onKeyFeedback(char, ok) {
        const btn = keyButtons[char];
        if (!btn) return;
        const cls = ok ? 'pressed' : 'wrong-press';
        btn.classList.add(cls);
        setTimeout(() => btn.classList.remove(cls), 140);
      },

      onToast(msg) {
        elToast.textContent = msg;
        elToast.classList.add('show');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
          elToast.classList.remove('show');
        }, 2100);
      },

      onStageComplete(summary) {
        showResultModal(summary);
      }
    });

    function renderKeyboard() {
      kbWrapper.innerHTML = '';
      keyButtons = {};
      KB_ROWS.forEach((row) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'kb-row';
        row.forEach((keyChar) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'kb-key';
          if (keyChar === ' ') {
            btn.classList.add('space-key');
            btn.textContent = 'SPACE (Dấu cách)';
          } else {
            btn.textContent = keyChar;
            if (keyChar === 'F' || keyChar === 'J') {
              btn.classList.add('home-key');
            }
          }
          btn.addEventListener('click', () => {
            btn.blur();
            engine.handleCharInput(keyChar);
          });
          keyButtons[keyChar] = btn;
          rowEl.appendChild(btn);
        });
        kbWrapper.appendChild(rowEl);
      });
    }

    function highlightNextKey(nextChar) {
      Object.values(keyButtons).forEach((b) => b.classList.remove('next-target'));
      if (nextChar && keyButtons[nextChar]) {
        keyButtons[nextChar].classList.add('next-target');
      }
    }

    /**
     * Render example sentence safely with the target English word highlighted
     */
    function renderHighlightedSentence(container, sentence, targetWord) {
      container.innerHTML = '';
      if (!sentence) return;
      const cleanTarget = (targetWord || '').trim();
      if (!cleanTarget) {
        container.textContent = sentence;
        return;
      }
      const escaped = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b(${escaped})\\b`, 'gi');
      const parts = sentence.split(regex);
      parts.forEach((part) => {
        if (!part) return;
        if (part.toLowerCase() === cleanTarget.toLowerCase()) {
          const span = document.createElement('span');
          span.className = 'example-highlight';
          span.textContent = part;
          container.appendChild(span);
        } else {
          container.appendChild(document.createTextNode(part));
        }
      });
    }

    /**
     * Build rich bilingual learning card with POS, IPA, Word audio, and Example Sentence audio
     */
    function buildVocabCard(v, isMastered) {
      const card = document.createElement('div');
      card.className = `vocab-card ${isMastered ? 'mastered' : ''}`;

      const top = document.createElement('div');
      top.className = 'vocab-card-top';

      const info = document.createElement('div');
      const wordRow = document.createElement('div');
      wordRow.className = 'vocab-word-row';

      const wordEl = document.createElement('span');
      wordEl.className = 'vocab-word';
      wordEl.textContent = `${v.icon} ${v.word}`;
      wordRow.appendChild(wordEl);

      if (v.type) {
        const posEl = document.createElement('span');
        posEl.className = 'pos-badge';
        posEl.textContent = v.type;
        wordRow.appendChild(posEl);
      }
      if (v.ipa) {
        const ipaEl = document.createElement('span');
        ipaEl.className = 'ipa-text';
        ipaEl.textContent = v.ipa;
        wordRow.appendChild(ipaEl);
      }

      const viEl = document.createElement('div');
      viEl.className = 'vocab-vi';
      viEl.textContent = `${isMastered ? '✅ ' : ''}${v.vi}`;

      info.appendChild(wordRow);
      info.appendChild(viEl);

      const btnWordSpk = document.createElement('button');
      btnWordSpk.type = 'button';
      btnWordSpk.className = 'btn-mini-spk';
      btnWordSpk.title = `Nghe phát âm từ ${v.word}`;
      btnWordSpk.textContent = '🔊';
      btnWordSpk.addEventListener('click', () => {
        btnWordSpk.blur();
        MarioGame.Audio.speakWord(v.word, true);
      });

      top.appendChild(info);
      top.appendChild(btnWordSpk);
      card.appendChild(top);

      if (v.example) {
        const exRow = document.createElement('div');
        exRow.className = 'vocab-ex-row';

        const exCol = document.createElement('div');
        exCol.className = 'vocab-ex-col';

        const exText = document.createElement('div');
        exText.className = 'vocab-ex-text';
        renderHighlightedSentence(exText, v.example, v.word);
        exCol.appendChild(exText);

        if (v.exampleVi) {
          const exVi = document.createElement('div');
          exVi.className = 'vocab-ex-vi';
          exVi.textContent = v.exampleVi;
          exCol.appendChild(exVi);
        }

        const btnExSpk = document.createElement('button');
        btnExSpk.type = 'button';
        btnExSpk.className = 'btn-mini-spk';
        btnExSpk.title = 'Nghe đọc câu ví dụ tiếng Anh';
        btnExSpk.textContent = '🔊 Câu';
        btnExSpk.addEventListener('click', () => {
          btnExSpk.blur();
          MarioGame.Audio.speakSentence(v.example, (playing) => {
            btnExSpk.classList.toggle('speaking', playing);
          });
        });

        exRow.appendChild(exCol);
        exRow.appendChild(btnExSpk);
        card.appendChild(exRow);
      }

      return card;
    }

    function renderWordDeck(vocab, typedLen, encType) {
      if (!vocab) {
        elClueEmoji.textContent = '🏰';
        elMissionTag.textContent = '🎉 Đang tiến vào Lâu Đài!';
        if (elWordPos) elWordPos.style.display = 'none';
        if (elWordIpa) elWordIpa.textContent = '';
        elViMeaning.textContent = 'Hoàn thành nhiệm vụ!';
        if (elExampleBar) elExampleBar.style.visibility = 'hidden';
        elTiles.innerHTML = '<div class="letter-tile typed">G</div><div class="letter-tile typed">O</div><div class="letter-tile typed">!</div>';
        highlightNextKey(null);
        return;
      }

      elClueEmoji.textContent = vocab.icon;
      elMissionTag.textContent = ACTION_LABELS[encType] || '⭐ Gõ từ tiếng Anh';
      if (elWordPos) {
        elWordPos.textContent = vocab.type || '';
        elWordPos.style.display = vocab.type ? 'inline-block' : 'none';
      }
      if (elWordIpa) {
        elWordIpa.textContent = vocab.ipa || '';
      }
      elViMeaning.textContent = vocab.vi;
      elViMeaning.classList.toggle('hidden-meaning', !engine.save.prefs.showMeaning);

      if (elExampleBar && elExampleText) {
        elExampleBar.style.visibility = vocab.example ? 'visible' : 'hidden';
        renderHighlightedSentence(elExampleText, vocab.example || '', vocab.word);
      }
      if (elExampleVi) {
        elExampleVi.textContent = vocab.exampleVi || '';
        elExampleVi.classList.toggle('hidden-meaning', !engine.save.prefs.showMeaning);
      }

      const word = vocab.word.toUpperCase();
      elTiles.innerHTML = '';
      for (let i = 0; i < word.length; i++) {
        const tile = document.createElement('div');
        const ch = word[i];
        tile.className = 'letter-tile';
        if (ch === ' ') {
          tile.classList.add('space-tile');
          tile.textContent = '␣';
        } else {
          tile.textContent = ch;
        }
        if (i < typedLen) {
          tile.classList.add('typed');
        } else if (i === typedLen) {
          tile.classList.add('active');
        }
        elTiles.appendChild(tile);
      }

      highlightNextKey(word[typedLen] || null);
    }

    function syncPrefButtons() {
      const { sfx, voice, voiceMode, showMeaning, showKeyboard } = engine.save.prefs;
      MarioGame.Audio.sfxEnabled = sfx;
      MarioGame.Audio.voiceEnabled = voice;
      MarioGame.Audio.voiceMode = voiceMode || 'native';

      btnSfx.textContent = sfx ? '🔊 SFX' : '🔇 SFX';
      btnSfx.classList.toggle('muted', !sfx);

      btnVoice.textContent = voice ? '🗣️ Giọng Mỹ' : '🔇 Tắt Đọc';
      btnVoice.classList.toggle('muted', !voice);

      btnMeaningToggle.textContent = showMeaning ? '👁️ Hiện Nghĩa' : '🙈 Ẩn Nghĩa';
      btnKbToggle.textContent = showKeyboard ? '⌨️ Ẩn Phím' : '⌨️ Hiện Phím';
      kbWrapper.classList.toggle('collapsed', !showKeyboard);

      elViMeaning.classList.toggle('hidden-meaning', !showMeaning);
      if (elExampleVi) elExampleVi.classList.toggle('hidden-meaning', !showMeaning);
    }

    function populateVoiceSelect() {
      if (!voiceSelect) return;
      const current = engine.save.prefs.voiceMode || 'native';
      voiceSelect.innerHTML = '';

      const nativeOpt = document.createElement('option');
      nativeOpt.value = 'native';
      nativeOpt.textContent = '🇺🇸 Giọng Bản Xứ Mỹ (Người thật + Tự nhiên)';
      voiceSelect.appendChild(nativeOpt);

      const usVoices = MarioGame.Audio.getUsVoices().filter((v) =>
        (v.lang || '').toLowerCase().startsWith('en-us') || (v.name || '').toLowerCase().includes('us')
      );
      usVoices.forEach((v) => {
        const opt = document.createElement('option');
        opt.value = v.voiceURI;
        opt.textContent = `🎙️ ${v.name}`;
        voiceSelect.appendChild(opt);
      });

      voiceSelect.value = current;
      if (voiceSelect.value !== current) {
        voiceSelect.value = 'native';
      }
    }

    function isAnyModalOpen() {
      return (
        !mapModal.classList.contains('hidden') ||
        !resultModal.classList.contains('hidden') ||
        !wordbookModal.classList.contains('hidden')
      );
    }

    function openMapModal() {
      engine.setPaused(true);
      const currentStage = engine.stages[engine.currentStageIdx];
      expandedWorldId = (currentStage && currentStage.world && currentStage.world.id) || 1;
      populateVoiceSelect();
      renderWorldsMap();
      mapModal.classList.remove('hidden');
    }

    function closeMapModal() {
      mapModal.classList.add('hidden');
      engine.setPaused(false);
      if (engine.totalKeystrokes === 0 && currentVocab) {
        MarioGame.Audio.speakWord(currentVocab.word);
      }
    }

    function renderWorldsMap() {
      worldsList.innerHTML = '';
      chkUnlockAll.checked = !!engine.save.unlockAll;

      const masteredSet = new Set(engine.save.masteredWords || []);
      const totalStages = engine.stages.length;
      const totalWords = MarioGame.TOTAL_WORDS || 3414;
      if (mapSummaryText) {
        mapSummaryText.innerHTML = `🌟 Tổng <strong>${totalStages} màn chơi</strong> phủ trọn <strong>100% (${totalWords} từ)</strong> — đã thuộc <strong>${masteredSet.size}/${totalWords}</strong> từ:`;
      }

      let flatIdx = 0;
      MarioGame.WORLDS.forEach((world) => {
        const pool = MarioGame.VOCABULARY[world.vocabKey] || [];
        let worldMastered = 0;
        pool.forEach((v) => {
          if (masteredSet.has(v.word)) worldMastered++;
        });
        let worldCleared = 0;
        world.stages.forEach((st) => {
          if ((engine.save.stars[st.id] || 0) > 0) worldCleared++;
        });

        const isExpanded = expandedWorldId === world.id;
        const wCard = document.createElement('div');
        wCard.className = 'world-card';

        const top = document.createElement('div');
        top.className = 'world-card-top is-clickable';
        top.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:3px;">
            <div class="world-name">
              <span>🌍 Thế giới ${world.id}: ${world.name}</span>
              <span class="tier-badge ${world.tierClass}">${world.tierLabel}</span>
            </div>
            <span style="font-size:12.5px;font-weight:700;color:#475470;">${world.desc}</span>
          </div>
          <div class="world-card-right">
            <span class="world-progress-pill">${worldCleared}/${world.stages.length} màn • ${worldMastered}/${pool.length} từ ✅</span>
            <button type="button" class="btn-arcade btn-sm ${isExpanded ? 'gold' : ''}">${isExpanded ? '▲ Thu gọn' : `▼ Xem ${world.stages.length} màn`}</button>
          </div>
        `;
        top.addEventListener('click', () => {
          expandedWorldId = isExpanded ? null : world.id;
          renderWorldsMap();
        });
        wCard.appendChild(top);

        if (isExpanded) {
          const row = document.createElement('div');
          row.className = 'stages-row';

          world.stages.forEach((stage, sOffset) => {
            const idx = flatIdx + sOffset;
            const unlocked = engine.save.unlockAll || idx <= engine.save.unlockedIndex;
            const stars = engine.save.stars[stage.id] || 0;
            const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);

            const slice = pool.slice(stage.vocabStart, stage.vocabEnd);
            let sliceMastered = 0;
            slice.forEach((v) => {
              if (masteredSet.has(v.word)) sliceMastered++;
            });
            const allStageDone = slice.length > 0 && sliceMastered === slice.length;

            const icon = !unlocked
              ? '🔒'
              : stage.hasPrincess
                ? '👸'
                : stage.isMiniBoss
                  ? '👹'
                  : '🍄';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'stage-btn';
            if (idx === engine.currentStageIdx) btn.classList.add('is-current');
            if (allStageDone) btn.classList.add('stage-mastered');
            btn.disabled = !unlocked;
            btn.title = stage.subtitle;
            btn.innerHTML = `
              <div class="stage-top-line">
                <h4>${icon} Màn ${stage.id}</h4>
                <span class="stage-stars">${starStr}</span>
              </div>
              <div class="stage-info">
                <p>${stage.rangeNum} (${stage.wordRangeText})</p>
                <p>${stage.bossHits > 0 ? `Boss ${stage.bossHits} đòn • ` : ''}${sliceMastered}/${slice.length} từ ${allStageDone ? '✅' : ''}</p>
              </div>
            `;
            btn.addEventListener('click', () => {
              btn.blur();
              mapModal.classList.add('hidden');
              engine.startStage(idx);
            });
            row.appendChild(btn);
          });

          wCard.appendChild(row);
        }

        flatIdx += world.stages.length;
        worldsList.appendChild(wCard);
      });
    }

    function showResultModal(summary) {
      const heroTitle = document.getElementById('result-title');
      const heroDesc = document.getElementById('result-desc');
      const heroStars = document.getElementById('result-stars');
      const resWpm = document.getElementById('res-wpm');
      const resAcc = document.getElementById('res-acc');
      const resCoins = document.getElementById('res-coins');
      const resCombo = document.getElementById('res-combo');
      const resWords = document.getElementById('res-words');
      const btnNext = document.getElementById('btn-next-stage');
      const btnRetry = document.getElementById('btn-retry-stage');
      const btnResMap = document.getElementById('btn-result-map');

      if (summary.won) {
        if (summary.stage.isGrandFinale) {
          heroTitle.textContent = '👑 ĐẠI CHIẾN THẮNG! GIẢI CỨU CÔNG CHÚA!';
          heroDesc.textContent = 'Chúc mừng anh hùng Mario nhí đã vượt qua toàn bộ 5 cấp bậc và giải cứu Công Chúa!';
        } else if (summary.stage.hasPrincess) {
          heroTitle.textContent = '💖 GIẢI CỨU CÔNG CHÚA THÀNH CÔNG!';
          heroDesc.textContent = `Mario đã đánh bại Boss và giải cứu Công Chúa tại ${summary.stage.world.name}!`;
        } else {
          heroTitle.textContent = '🚩 HOÀN THÀNH MÀN CHƠI!';
          heroDesc.textContent = `Tuyệt lắm! Bạn đã vượt qua ${summary.stage.title}!`;
        }
        heroStars.textContent = '⭐'.repeat(summary.stars) + '☆'.repeat(3 - summary.stars);
      } else {
        heroTitle.textContent = '💪 CỐ LÊN MARIO ƠI!';
        heroDesc.textContent = 'Mario hết tim rồi, nhưng bạn đã làm rất tốt! Thử lại ngay nhé!';
        heroStars.textContent = '🍄🍄🍄';
      }

      resWpm.textContent = summary.wpm;
      resAcc.textContent = `${summary.accuracy}%`;
      resCoins.textContent = summary.coins;
      resCombo.textContent = summary.maxCombo;

      resWords.innerHTML = '';
      summary.wordsLearned.forEach((v) => {
        resWords.appendChild(buildVocabCard(v, true));
      });

      btnNext.style.display = summary.won && summary.hasNext ? 'inline-flex' : 'none';
      btnNext.onclick = () => {
        resultModal.classList.add('hidden');
        engine.startStage(engine.currentStageIdx + 1);
      };
      btnRetry.onclick = () => {
        resultModal.classList.add('hidden');
        engine.startStage(engine.currentStageIdx);
      };
      btnResMap.onclick = () => {
        resultModal.classList.add('hidden');
        openMapModal();
      };

      resultModal.classList.remove('hidden');
    }

    function renderWordbook() {
      const tabs = document.getElementById('wordbook-tabs');
      const grid = document.getElementById('wordbook-grid');
      const pager = document.getElementById('wordbook-pager');
      const totalMastered = document.getElementById('wordbook-progress');

      const totalCount = MarioGame.TOTAL_WORDS || 0;
      totalMastered.textContent = `Bé đã chinh phục ${engine.save.masteredWords.length} / ${totalCount} từ vựng tiếng Anh thông dụng! (Bấm vào thẻ để nghe phát âm)`;

      const masteredSet = new Set(engine.save.masteredWords);

      tabs.innerHTML = '';
      const tabDefs = [{ key: 'all', label: `Tất cả (${totalCount})` }];
      MarioGame.WORLDS.forEach((w) => {
        const len = (MarioGame.VOCABULARY[w.vocabKey] || []).length;
        tabDefs.push({ key: w.vocabKey, label: `Cấp ${w.id} (${len})` });
      });

      tabDefs.forEach((t) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn-arcade ${wbState.tier === t.key ? 'gold' : ''}`;
        btn.textContent = t.label;
        btn.addEventListener('click', () => {
          wbState.tier = t.key;
          wbState.page = 1;
          renderWordbook();
        });
        tabs.appendChild(btn);
      });

      let sourceList = [];
      if (wbState.tier === 'all') {
        MarioGame.WORLDS.forEach((w) => {
          sourceList = sourceList.concat(MarioGame.VOCABULARY[w.vocabKey] || []);
        });
      } else {
        sourceList = MarioGame.VOCABULARY[wbState.tier] || [];
      }

      const q = wbState.query.trim().toLowerCase();
      const filtered = sourceList.filter((v) => {
        const isMastered = masteredSet.has(v.word);
        if (wbState.filter === 'mastered' && !isMastered) return false;
        if (wbState.filter === 'unmastered' && isMastered) return false;
        if (q) {
          return v.word.toLowerCase().includes(q) || v.vi.toLowerCase().includes(q);
        }
        return true;
      });

      const totalPages = Math.max(1, Math.ceil(filtered.length / wbState.pageSize));
      if (wbState.page > totalPages) wbState.page = totalPages;
      const start = (wbState.page - 1) * wbState.pageSize;
      const pageItems = filtered.slice(start, start + wbState.pageSize);

      grid.innerHTML = '';
      if (pageItems.length === 0) {
        grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:24px;font-weight:800;color:#64748b;">Không tìm thấy từ phù hợp. Thử từ khóa khác nhé!</div>';
      } else {
        pageItems.forEach((v) => {
          const isMastered = masteredSet.has(v.word);
          grid.appendChild(buildVocabCard(v, isMastered));
        });
      }

      pager.innerHTML = '';
      if (filtered.length > wbState.pageSize) {
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'btn-arcade';
        prevBtn.textContent = '◀ Trang trước';
        prevBtn.disabled = wbState.page <= 1;
        prevBtn.addEventListener('click', () => {
          wbState.page -= 1;
          renderWordbook();
        });

        const info = document.createElement('span');
        info.textContent = `Trang ${wbState.page} / ${totalPages} (${filtered.length} từ)`;

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'btn-arcade';
        nextBtn.textContent = 'Trang sau ▶';
        nextBtn.disabled = wbState.page >= totalPages;
        nextBtn.addEventListener('click', () => {
          wbState.page += 1;
          renderWordbook();
        });

        pager.appendChild(prevBtn);
        pager.appendChild(info);
        pager.appendChild(nextBtn);
      } else {
        pager.textContent = `Hiển thị ${filtered.length} từ`;
      }
    }

    function openWordbook(activeTier = 'tier1') {
      engine.setPaused(true);
      wbState.tier = activeTier;
      wbState.page = 1;
      renderWordbook();
      wordbookModal.classList.remove('hidden');
    }

    // Bind Controls
    btnSfx.addEventListener('click', () => {
      btnSfx.blur();
      engine.save.prefs.sfx = !engine.save.prefs.sfx;
      engine.persistSave();
      syncPrefButtons();
    });

    btnVoice.addEventListener('click', () => {
      btnVoice.blur();
      engine.save.prefs.voice = !engine.save.prefs.voice;
      engine.persistSave();
      syncPrefButtons();
      if (engine.save.prefs.voice && currentVocab) {
        MarioGame.Audio.speakWord(currentVocab.word);
      }
    });

    btnKbToggle.addEventListener('click', () => {
      btnKbToggle.blur();
      engine.save.prefs.showKeyboard = !engine.save.prefs.showKeyboard;
      engine.persistSave();
      syncPrefButtons();
    });

    btnMeaningToggle.addEventListener('click', () => {
      btnMeaningToggle.blur();
      engine.save.prefs.showMeaning = !engine.save.prefs.showMeaning;
      engine.persistSave();
      syncPrefButtons();
    });

    btnSpeakWord.addEventListener('click', () => {
      btnSpeakWord.blur();
      if (currentVocab) MarioGame.Audio.speakWord(currentVocab.word, true);
    });

    if (btnSpeakExample) {
      btnSpeakExample.addEventListener('click', () => {
        btnSpeakExample.blur();
        if (currentVocab && currentVocab.example) {
          MarioGame.Audio.speakSentence(currentVocab.example, (playing) => {
            btnSpeakExample.classList.toggle('speaking', playing);
          });
        }
      });
    }

    btnOpenMap.addEventListener('click', () => {
      btnOpenMap.blur();
      openMapModal();
    });

    btnCloseMap.addEventListener('click', () => {
      btnCloseMap.blur();
      closeMapModal();
    });

    btnQuickPlay.addEventListener('click', () => {
      btnQuickPlay.blur();
      mapModal.classList.add('hidden');
      engine.startStage(engine.save.unlockedIndex || 0);
    });

    chkUnlockAll.addEventListener('change', (e) => {
      engine.save.unlockAll = e.target.checked;
      engine.persistSave();
      renderWorldsMap();
    });

    if (voiceSelect) {
      voiceSelect.addEventListener('change', (e) => {
        engine.save.prefs.voiceMode = e.target.value;
        engine.persistSave();
        syncPrefButtons();
      });
    }

    if (btnTestVoice) {
      btnTestVoice.addEventListener('click', () => {
        btnTestVoice.blur();
        MarioGame.Audio.speakWord('apple');
      });
    }

    if ('speechSynthesis' in global && typeof global.speechSynthesis.addEventListener === 'function') {
      global.speechSynthesis.addEventListener('voiceschanged', populateVoiceSelect);
    }

    btnOpenWordbook.addEventListener('click', () => {
      btnOpenWordbook.blur();
      openWordbook('tier1');
    });

    btnCloseWordbook.addEventListener('click', () => {
      btnCloseWordbook.blur();
      wordbookModal.classList.add('hidden');
      engine.setPaused(false);
    });

    wordbookSearch.addEventListener('input', (e) => {
      wbState.query = e.target.value;
      wbState.page = 1;
      renderWordbook();
    });

    wordbookFilter.addEventListener('change', (e) => {
      wbState.filter = e.target.value;
      wbState.page = 1;
      renderWordbook();
    });

    // Global Physical Keyboard Handler
    global.addEventListener('keydown', (e) => {
      if (isAnyModalOpen()) {
        if (e.key === 'Escape' && resultModal.classList.contains('hidden')) {
          mapModal.classList.add('hidden');
          wordbookModal.classList.add('hidden');
          engine.setPaused(false);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === ' ') {
        e.preventDefault();
        engine.handleCharInput(' ');
        return;
      }

      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        engine.handleCharInput(e.key);
      }
    });

    // Mobile virtual keyboard fallback when clicking tiles
    const mobileInput = document.getElementById('mobile-type-input');
    elTiles.addEventListener('click', () => {
      mobileInput.focus();
    });
    mobileInput.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val) {
        const lastChar = val[val.length - 1];
        engine.handleCharInput(lastChar);
        e.target.value = '';
      }
    });

    // Initialize UI
    renderKeyboard();
    syncPrefButtons();

    // Start stage silently in background and show World Map welcome screen
    engine.startStage(engine.save.unlockedIndex || 0, true);
    openMapModal();
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(window);
