/**
 * Mario Game - 5 Progressive Worlds Partitioning 100% of 3,414 Oxford Vocabulary Words
 * Every tier is sliced sequentially into ~15-word stages so players cover the entire dictionary
 * without skipping words or replaying old stages.
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  const TARGET_WORDS_PER_STAGE = 15;

  const STAGE_NAMES = [
    ['Khởi Hành', 'Vườn Nấm Xanh', 'Cầu Gỗ Vàng', 'Rừng Nấm Nhỏ', 'Cổng Đá Cổ'],
    ['Đồi Hoa Nắng', 'Thung Lũng Gió', 'Đường Đua Xanh', 'Thác Nước Bạc', 'Tháp Canh Đá'],
    ['Hang Ánh Sáng', 'Dòng Suối Ngọc', 'Mê Cung Pha Lê', 'Cầu Vồng Đêm', 'Pháo Đài Tím'],
    ['Vượt Tầng Mây', 'Đảo Bầu Trời', 'Cánh Đồng Sao', 'Cầu Mây Hồng', 'Cổng Trời Cao'],
    ['Hành Lang Lửa', 'Cầu Dung Nham', 'Tháp Đá Đen', 'Đỉnh Rồng Lửa', 'Đại Điện Boss']
  ];

  function buildWorldStages(worldConfig) {
    const pool = (MarioGame.VOCABULARY && MarioGame.VOCABULARY[worldConfig.vocabKey]) || [];
    const totalWords = pool.length;
    if (totalWords === 0) return [];

    const stageCount = Math.max(1, Math.round(totalWords / TARGET_WORDS_PER_STAGE));
    const baseSize = Math.floor(totalWords / stageCount);
    const remainder = totalWords % stageCount;
    const names = STAGE_NAMES[worldConfig.id - 1] || STAGE_NAMES[0];
    const stages = [];

    let cursor = 0;
    for (let i = 0; i < stageCount; i++) {
      const giveExtra = baseSize < TARGET_WORDS_PER_STAGE ? (i < remainder) : (i >= stageCount - remainder);
      const sliceSize = baseSize + (giveExtra ? 1 : 0);
      const vocabStart = cursor;
      const vocabEnd = cursor + sliceSize;
      cursor = vocabEnd;

      const stageNum = i + 1;
      const isWorldFinale = stageNum === stageCount;
      const isMiniBoss = !isWorldFinale && stageNum % 5 === 0;
      const bossHits = isWorldFinale
        ? (worldConfig.id === 5 ? 4 : worldConfig.id >= 3 ? 3 : 2)
        : isMiniBoss
          ? (worldConfig.id >= 4 ? 3 : 2)
          : 0;
      const wordCount = Math.max(1, sliceSize - bossHits);

      const progress = stageCount > 1 ? i / (stageCount - 1) : 0;
      const enemySpeed = Math.round(worldConfig.speedRange[0] + progress * (worldConfig.speedRange[1] - worldConfig.speedRange[0]));

      const firstWord = pool[vocabStart] ? pool[vocabStart].word : '';
      const lastWord = pool[vocabEnd - 1] ? pool[vocabEnd - 1].word : '';
      const rangeNum = `Từ #${vocabStart + 1}–${vocabEnd}`;
      const wordRangeText = firstWord && lastWord ? `${firstWord} → ${lastWord}` : rangeNum;

      let stageTitle;
      let subtitle;
      if (isWorldFinale) {
        stageTitle = worldConfig.id === 5
          ? `Màn ${worldConfig.id}-${stageNum}: Đại Chiến Giải Cứu Công Chúa`
          : `Màn ${worldConfig.id}-${stageNum}: Lâu Đài ${worldConfig.name}`;
        subtitle = `${rangeNum} (${wordRangeText}) • Boss ${bossHits} đòn & Công Chúa!`;
      } else if (isMiniBoss) {
        const chapter = Math.floor(stageNum / 5);
        stageTitle = `Màn ${worldConfig.id}-${stageNum}: Tiểu Boss Cổng ${chapter}`;
        subtitle = `${rangeNum} (${wordRangeText}) • ${wordCount} từ + Boss ${bossHits} đòn`;
      } else {
        const placeName = names[i % names.length];
        stageTitle = `Màn ${worldConfig.id}-${stageNum}: ${placeName}`;
        subtitle = `${rangeNum} (${wordRangeText}) • ${sliceSize} từ`;
      }

      stages.push({
        id: `${worldConfig.id}-${stageNum}`,
        worldId: worldConfig.id,
        stageNum,
        title: stageTitle,
        subtitle,
        vocabStart,
        vocabEnd,
        sliceSize,
        rangeNum,
        wordRangeText,
        wordCount,
        bossHits,
        enemySpeed,
        hasPrincess: isWorldFinale,
        isGrandFinale: isWorldFinale && worldConfig.id === 5,
        isMiniBoss
      });
    }

    return stages;
  }

  const WORLD_DEFINITIONS = [
    {
      id: 1,
      tierLabel: 'Cấp 1 • Rất Dễ',
      tierClass: 'tier-1',
      name: 'Thung Lũng Nấm',
      desc: 'Từ tiếng Anh thông dụng 1–4 chữ cái (CAT, DOG, SUN, BOOK...)',
      vocabKey: 'tier1',
      speedRange: [17, 23],
      theme: {
        skyTop: '#38bdf8',
        skyBottom: '#bae6fd',
        hillColor: '#4ade80',
        grassColor: '#22c55e',
        dirtColor: '#b45309',
        cloudColor: 'rgba(255,255,255,0.92)',
        stars: false
      }
    },
    {
      id: 2,
      tierLabel: 'Cấp 2 • Dễ',
      tierClass: 'tier-2',
      name: 'Đồi Xanh Nắng Ấm',
      desc: 'Từ vựng tiếng Anh thông dụng 5 chữ cái (APPLE, WATER, SMILE...)',
      vocabKey: 'tier2',
      speedRange: [24, 30],
      theme: {
        skyTop: '#0ea5e9',
        skyBottom: '#fef08a',
        hillColor: '#34d399',
        grassColor: '#16a34a',
        dirtColor: '#92400e',
        cloudColor: 'rgba(255,255,255,0.95)',
        stars: false
      }
    },
    {
      id: 3,
      tierLabel: 'Cấp 3 • Trung Bình',
      tierClass: 'tier-3',
      name: 'Hang Động Pha Lê',
      desc: 'Từ vựng tiếng Anh thông dụng 6 chữ cái (FRIEND, PLANET, SCHOOL...)',
      vocabKey: 'tier3',
      speedRange: [31, 38],
      theme: {
        skyTop: '#1e1b4b',
        skyBottom: '#4338ca',
        hillColor: '#312e81',
        grassColor: '#818cf8',
        dirtColor: '#3730a3',
        cloudColor: 'rgba(199, 210, 254, 0.35)',
        stars: true
      }
    },
    {
      id: 4,
      tierLabel: 'Cấp 4 • Khá Khó',
      tierClass: 'tier-4',
      name: 'Vương Quốc Trên Mây',
      desc: 'Từ vựng tiếng Anh thông dụng 7–8 chữ cái (RAINBOW, DIAMOND, SCIENCE...)',
      vocabKey: 'tier4',
      speedRange: [39, 45],
      theme: {
        skyTop: '#7c3aed',
        skyBottom: '#f472b6',
        hillColor: '#c084fc',
        grassColor: '#f9a8d4',
        dirtColor: '#6d28d9',
        cloudColor: 'rgba(255,255,255,0.9)',
        stars: false
      }
    },
    {
      id: 5,
      tierLabel: 'Cấp 5 • Thử Thách',
      tierClass: 'tier-5',
      name: 'Lâu Đài Rồng Lửa',
      desc: 'Từ vựng 9+ chữ cái & cụm từ thông dụng (kết hợp phím Space)',
      vocabKey: 'tier5',
      speedRange: [46, 52],
      theme: {
        skyTop: '#450a0a',
        skyBottom: '#dc2626',
        hillColor: '#7f1d1d',
        grassColor: '#f97316',
        dirtColor: '#292524',
        cloudColor: 'rgba(254, 202, 202, 0.3)',
        stars: true
      }
    }
  ];

  MarioGame.WORLDS = WORLD_DEFINITIONS.map((w) => ({
    ...w,
    stages: buildWorldStages(w)
  }));

  MarioGame.getFlatStages = function () {
    const list = [];
    this.WORLDS.forEach((world) => {
      world.stages.forEach((stage) => {
        list.push({ ...stage, world });
      });
    });
    return list;
  };
})(window);
