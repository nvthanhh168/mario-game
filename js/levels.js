/**
 * Mario Game - 5 Progressive Worlds (15 Stages, Easy -> Hard)
 * Powered by 3,400+ common Oxford English words; each world ends with a Princess Rescue Boss!
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  MarioGame.WORLDS = [
    {
      id: 1,
      tierLabel: 'Cấp 1 • Rất Dễ',
      tierClass: 'tier-1',
      name: 'Thung Lũng Nấm',
      desc: 'Từ tiếng Anh thông dụng 1–4 chữ cái (CAT, DOG, SUN, BOOK...)',
      vocabKey: 'tier1',
      theme: {
        skyTop: '#38bdf8',
        skyBottom: '#bae6fd',
        hillColor: '#4ade80',
        grassColor: '#22c55e',
        dirtColor: '#b45309',
        cloudColor: 'rgba(255,255,255,0.92)',
        stars: false
      },
      stages: [
        {
          id: '1-1',
          worldId: 1,
          title: 'Màn 1-1: Khởi Hành',
          subtitle: '8 từ ngắn • Nhịp độ chậm cho bé',
          wordCount: 8,
          bossHits: 0,
          enemySpeed: 18,
          hasPrincess: false
        },
        {
          id: '1-2',
          worldId: 1,
          title: 'Màn 1-2: Vườn Nấm Xanh',
          subtitle: '10 từ ngắn • Luyện gõ chính xác',
          wordCount: 10,
          bossHits: 0,
          enemySpeed: 20,
          hasPrincess: false
        },
        {
          id: '1-3',
          worldId: 1,
          title: 'Màn 1-3: Lâu Đài Nấm',
          subtitle: '8 từ + Boss (2 đòn) • Giải cứu Công Chúa!',
          wordCount: 8,
          bossHits: 2,
          enemySpeed: 22,
          hasPrincess: true
        }
      ]
    },
    {
      id: 2,
      tierLabel: 'Cấp 2 • Dễ',
      tierClass: 'tier-2',
      name: 'Đồi Xanh Nắng Ấm',
      desc: 'Từ vựng tiếng Anh thông dụng 5 chữ cái (APPLE, WATER, SMILE...)',
      vocabKey: 'tier2',
      theme: {
        skyTop: '#0ea5e9',
        skyBottom: '#fef08a',
        hillColor: '#34d399',
        grassColor: '#16a34a',
        dirtColor: '#92400e',
        cloudColor: 'rgba(255,255,255,0.95)',
        stars: false
      },
      stages: [
        {
          id: '2-1',
          worldId: 2,
          title: 'Màn 2-1: Dạo Chơi Đồi Nắng',
          subtitle: '9 từ 5 chữ cái • Tốc độ vừa phải',
          wordCount: 9,
          bossHits: 0,
          enemySpeed: 25,
          hasPrincess: false
        },
        {
          id: '2-2',
          worldId: 2,
          title: 'Màn 2-2: Đường Đua Đồi Xanh',
          subtitle: '12 từ 5 chữ cái • Mở rộng vốn từ',
          wordCount: 12,
          bossHits: 0,
          enemySpeed: 28,
          hasPrincess: false
        },
        {
          id: '2-3',
          worldId: 2,
          title: 'Màn 2-3: Tháp Canh Đồi Xanh',
          subtitle: '9 từ + Boss (2 đòn) • Giải cứu Công Chúa!',
          wordCount: 9,
          bossHits: 2,
          enemySpeed: 30,
          hasPrincess: true
        }
      ]
    },
    {
      id: 3,
      tierLabel: 'Cấp 3 • Trung Bình',
      tierClass: 'tier-3',
      name: 'Hang Động Pha Lê',
      desc: 'Từ vựng tiếng Anh thông dụng 6 chữ cái (FRIEND, PLANET, SCHOOL...)',
      vocabKey: 'tier3',
      theme: {
        skyTop: '#1e1b4b',
        skyBottom: '#4338ca',
        hillColor: '#312e81',
        grassColor: '#818cf8',
        dirtColor: '#3730a3',
        cloudColor: 'rgba(199, 210, 254, 0.35)',
        stars: true
      },
      stages: [
        {
          id: '3-1',
          worldId: 3,
          title: 'Màn 3-1: Hang Ánh Sáng',
          subtitle: '10 từ 6 chữ cái • Phản xạ nhanh hơn',
          wordCount: 10,
          bossHits: 0,
          enemySpeed: 33,
          hasPrincess: false
        },
        {
          id: '3-2',
          worldId: 3,
          title: 'Màn 3-2: Mê Cung Pha Lê',
          subtitle: '12 từ 6 chữ cái • Luyện tốc độ tay',
          wordCount: 12,
          bossHits: 0,
          enemySpeed: 36,
          hasPrincess: false
        },
        {
          id: '3-3',
          worldId: 3,
          title: 'Màn 3-3: Pháo Đài Pha Lê',
          subtitle: '9 từ + Boss (3 đòn) • Giải cứu Công Chúa!',
          wordCount: 9,
          bossHits: 3,
          enemySpeed: 38,
          hasPrincess: true
        }
      ]
    },
    {
      id: 4,
      tierLabel: 'Cấp 4 • Khá Khó',
      tierClass: 'tier-4',
      name: 'Vương Quốc Trên Mây',
      desc: 'Từ vựng tiếng Anh thông dụng 7–8 chữ cái (RAINBOW, DIAMOND, SCIENCE...)',
      vocabKey: 'tier4',
      theme: {
        skyTop: '#7c3aed',
        skyBottom: '#f472b6',
        hillColor: '#c084fc',
        grassColor: '#f9a8d4',
        dirtColor: '#6d28d9',
        cloudColor: 'rgba(255,255,255,0.9)',
        stars: false
      },
      stages: [
        {
          id: '4-1',
          worldId: 4,
          title: 'Màn 4-1: Vượt Tầng Mây Hồng',
          subtitle: '10 từ 7–8 chữ cái • Tăng tốc gõ phím',
          wordCount: 10,
          bossHits: 0,
          enemySpeed: 40,
          hasPrincess: false
        },
        {
          id: '4-2',
          worldId: 4,
          title: 'Màn 4-2: Đảo Cầu Vồng',
          subtitle: '13 từ 7–8 chữ cái • Chinh phục từ dài',
          wordCount: 13,
          bossHits: 0,
          enemySpeed: 43,
          hasPrincess: false
        },
        {
          id: '4-3',
          worldId: 4,
          title: 'Màn 4-3: Cổng Trời Cầu Vồng',
          subtitle: '10 từ + Boss (3 đòn) • Giải cứu Công Chúa!',
          wordCount: 10,
          bossHits: 3,
          enemySpeed: 45,
          hasPrincess: true
        }
      ]
    },
    {
      id: 5,
      tierLabel: 'Cấp 5 • Thử Thách',
      tierClass: 'tier-5',
      name: 'Lâu Đài Rồng Lửa',
      desc: 'Từ vựng 9+ chữ cái & cụm từ thông dụng (kết hợp phím Space)',
      vocabKey: 'tier5',
      theme: {
        skyTop: '#450a0a',
        skyBottom: '#dc2626',
        hillColor: '#7f1d1d',
        grassColor: '#f97316',
        dirtColor: '#292524',
        cloudColor: 'rgba(254, 202, 202, 0.3)',
        stars: true
      },
      stages: [
        {
          id: '5-1',
          worldId: 5,
          title: 'Màn 5-1: Hành Lang Núi Lửa',
          subtitle: '10 từ dài & cụm từ • Dùng phím Space',
          wordCount: 10,
          bossHits: 0,
          enemySpeed: 47,
          hasPrincess: false
        },
        {
          id: '5-2',
          worldId: 5,
          title: 'Màn 5-2: Đỉnh Tháp Rồng Lửa',
          subtitle: '13 từ dài & cụm từ • Tốc độ cao',
          wordCount: 13,
          bossHits: 0,
          enemySpeed: 50,
          hasPrincess: false
        },
        {
          id: '5-3',
          worldId: 5,
          title: 'Màn 5-3: Đại Chiến Giải Cứu Công Chúa',
          subtitle: '10 từ + Đại Boss (4 đòn) • Chiến thắng cuối!',
          wordCount: 10,
          bossHits: 4,
          enemySpeed: 52,
          hasPrincess: true,
          isGrandFinale: true
        }
      ]
    }
  ];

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
