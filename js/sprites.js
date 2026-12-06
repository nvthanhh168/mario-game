/**
 * Mario Game - Custom 2D Canvas World & Character Renderer
 * Zero external image dependencies; crisp procedural pixel-arcade art!
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  const Sprites = {
    /**
     * Draw layered sky, clouds, hills, and themed ground
     */
    drawBackdrop(ctx, width, height, groundY, scrollX, theme) {
      // Sky Gradient
      const grad = ctx.createLinearGradient(0, 0, 0, groundY);
      grad.addColorStop(0, theme.skyTop);
      grad.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, groundY);

      // Stars or sun/moon
      if (theme.stars) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        for (let i = 0; i < 24; i++) {
          const sx = ((i * 173 - scrollX * 0.05) % width + width) % width;
          const sy = 25 + ((i * 67) % (groundY - 120));
          const sz = (i % 3) + 1.5;
          ctx.fillRect(sx, sy, sz, sz);
        }
      } else {
        // Warm cheerful sun
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(width - 95, 62, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
        ctx.beginPath();
        ctx.arc(width - 95, 62, 40, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant parallax hills
      const hillPeriod = 340;
      const hillOffset = -(scrollX * 0.2) % hillPeriod;
      ctx.fillStyle = theme.hillColor;
      for (let x = hillOffset - hillPeriod; x < width + hillPeriod; x += hillPeriod) {
        ctx.beginPath();
        ctx.moveTo(x, groundY);
        ctx.quadraticCurveTo(x + 110, groundY - 115, x + 220, groundY);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(x + 150, groundY);
        ctx.quadraticCurveTo(x + 250, groundY - 82, x + 350, groundY);
        ctx.closePath();
        ctx.fill();
      }

      // Fluffy clouds
      const cloudPeriod = 290;
      const cloudOffset = -(scrollX * 0.32) % cloudPeriod;
      for (let x = cloudOffset - cloudPeriod; x < width + cloudPeriod; x += cloudPeriod) {
        const cy = 54 + (Math.abs(Math.round(x / cloudPeriod)) % 2) * 32;
        this.drawCloud(ctx, x + 40, cy, theme.cloudColor);
      }

      // Ground tiles
      const groundH = height - groundY;
      ctx.fillStyle = theme.dirtColor;
      ctx.fillRect(0, groundY, width, groundH);

      // Top grass / stone lip
      ctx.fillStyle = theme.grassColor;
      ctx.fillRect(0, groundY, width, 16);
      ctx.fillStyle = '#1b2238';
      ctx.fillRect(0, groundY, width, 3);

      // Brick pattern in ground
      const tileW = 40;
      const gOffset = -(scrollX % tileW);
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      for (let gx = gOffset - tileW; gx < width + tileW; gx += tileW) {
        ctx.strokeRect(gx, groundY + 16, tileW, 24);
        ctx.strokeRect(gx + 20, groundY + 40, tileW, 24);
      }
    },

    drawCloud(ctx, x, y, color) {
      ctx.fillStyle = color || 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.arc(x + 18, y - 8, 22, 0, Math.PI * 2);
      ctx.arc(x + 38, y, 17, 0, Math.PI * 2);
      ctx.arc(x + 19, y + 6, 18, 0, Math.PI * 2);
      ctx.fill();
    },

    /**
     * Draw Mario character with run, jump, star fever, and celebration animations
     */
    drawMario(ctx, x, y, state) {
      const {
        vy = 0,
        onGround = true,
        runFrame = 0,
        fever = false,
        hurtTimer = 0,
        victory = false
      } = state;

      if (hurtTimer > 0 && Math.floor(hurtTimer * 15) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }

      ctx.save();
      ctx.translate(x, y);

      // Star Fever golden aura
      if (fever) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.38)';
        ctx.beginPath();
        ctx.arc(0, -28, 34 + Math.sin(runFrame * 2) * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground shadow
      if (onGround) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const legSwing = onGround ? Math.sin(runFrame) * 7 : 6;
      const bounce = onGround ? Math.abs(Math.cos(runFrame)) * 2.5 : 0;
      ctx.translate(0, -bounce);

      // Shoes
      ctx.fillStyle = '#78350f';
      drawRoundedRect(ctx, -14 + legSwing, -10, 12, 9, 4);
      ctx.fill();
      drawRoundedRect(ctx, 2 - legSwing, -10, 12, 9, 4);
      ctx.fill();

      // Blue overalls torso
      ctx.fillStyle = fever ? '#f59e0b' : '#2563eb';
      ctx.strokeStyle = '#1b2238';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, -13, -32, 26, 24, 6);
      ctx.fill();
      ctx.stroke();

      // Red shirt sleeves / arms
      const armRaise = !onGround || victory ? -14 : Math.cos(runFrame) * 5;
      ctx.fillStyle = '#e63946';
      drawRoundedRect(ctx, -19, -30 + Math.min(0, armRaise), 8, 13, 4);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 11, -30 + Math.min(0, -armRaise), 8, 13, 4);
      ctx.fill();
      ctx.stroke();

      // White gloves
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-15, -17 + Math.min(0, armRaise), 4.5, 0, Math.PI * 2);
      ctx.arc(15, -17 + Math.min(0, -armRaise), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Overall buttons
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-6, -24, 2.5, 0, Math.PI * 2);
      ctx.arc(6, -24, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(0, -44, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Ear & Nose
      ctx.fillStyle = '#fdba74';
      ctx.beginPath();
      ctx.arc(13, -43, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Eyes
      ctx.fillStyle = '#1b2238';
      ctx.beginPath();
      ctx.ellipse(5, -47, 2.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Mustache
      ctx.fillStyle = '#451a03';
      drawRoundedRect(ctx, 1, -40, 12, 4.5, 2);
      ctx.fill();

      // Classic Red Cap with 'M'
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, -48, 14.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cap Brim
      ctx.fillStyle = '#b91c2b';
      drawRoundedRect(ctx, -2, -51, 19, 5, 2.5);
      ctx.fill();
      ctx.stroke();

      // White 'M' badge
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -56, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e63946';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('M', 0, -55.5);

      ctx.restore();
      ctx.globalAlpha = 1;
    },

    /**
     * Draw Princess waiting at the Castle
     */
    drawPrincess(ctx, x, y, tick, rescued) {
      ctx.save();
      ctx.translate(x, y);

      const wave = Math.sin(tick * 5) * 4;
      const bounce = rescued ? Math.abs(Math.sin(tick * 6)) * 8 : 0;
      ctx.translate(0, -bounce);

      // Pink Royal Gown
      ctx.fillStyle = '#f472b6';
      ctx.strokeStyle = '#1b2238';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-8, -28);
      ctx.lineTo(8, -28);
      ctx.lineTo(18, 0);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dress trim
      ctx.fillStyle = '#fbcfe8';
      drawRoundedRect(ctx, -14, -7, 28, 7, 3);
      ctx.fill();
      ctx.stroke();

      // Golden hair back
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, -41, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Face
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(0, -42, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Happy Eyes
      ctx.fillStyle = '#1b2238';
      ctx.beginPath();
      ctx.arc(-4, -43, 1.8, 0, Math.PI * 2);
      ctx.arc(4, -43, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Smile
      ctx.beginPath();
      ctx.arc(0, -39, 3.5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      // Waving Arm
      ctx.strokeStyle = '#fed7aa';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, -24);
      ctx.lineTo(-18, -32 + wave);
      ctx.stroke();

      // Crown
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#1b2238';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -51);
      ctx.lineTo(-9, -60);
      ctx.lineTo(-3, -55);
      ctx.lineTo(0, -62);
      ctx.lineTo(3, -55);
      ctx.lineTo(9, -60);
      ctx.lineTo(8, -51);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (rescued) {
        // Floating Heart
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💖', 0, -72 - Math.abs(Math.sin(tick * 4)) * 8);
      }

      ctx.restore();
    },

    /**
     * Draw Encounter Obstacle / Mission Target
     */
    drawEncounter(ctx, enc, groundY, tick) {
      const { x, type, defeated, hp, maxHp } = enc;
      if (defeated && enc.fade <= 0) return;

      ctx.save();
      if (defeated) {
        ctx.globalAlpha = Math.max(0, enc.fade);
      }

      if (type === 'coin' || type === 'jump') {
        // Mystery ? Block floating above
        const blockY = groundY - 115 + Math.sin(tick * 4) * 4;
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#1b2238';
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, x - 24, blockY, 48, 48, 8);
        ctx.fill();
        ctx.stroke();

        // Corner rivets
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x - 19, blockY + 5, 4, 4);
        ctx.fillRect(x + 15, blockY + 5, 4, 4);
        ctx.fillRect(x - 19, blockY + 39, 4, 4);
        ctx.fillRect(x + 15, blockY + 39, 4, 4);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 28px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x, blockY + 25);
      } else if (type === 'leap') {
        // Classic Green Warp Pipe
        const pipeH = 74;
        const pipeY = groundY - pipeH;
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#1b2238';
        ctx.lineWidth = 3;
        ctx.fillRect(x - 24, pipeY + 18, 48, pipeH - 18);
        ctx.strokeRect(x - 24, pipeY + 18, 48, pipeH - 18);

        // Pipe highlight
        ctx.fillStyle = '#86efac';
        ctx.fillRect(x - 16, pipeY + 20, 8, pipeH - 22);

        // Pipe lip
        ctx.fillStyle = '#22c55e';
        drawRoundedRect(ctx, x - 29, pipeY, 58, 20, 4);
        ctx.fill();
        ctx.stroke();
      } else if (type === 'stomp') {
        // Cute Goomba-style Mushroom Monster
        const walk = Math.sin(tick * 8) * 3;
        ctx.translate(x, groundY);

        // Feet
        ctx.fillStyle = '#1b2238';
        drawRoundedRect(ctx, -16 + walk, -10, 12, 10, 4);
        ctx.fill();
        drawRoundedRect(ctx, 4 - walk, -10, 12, 10, 4);
        ctx.fill();

        // Stem
        ctx.fillStyle = '#fde68a';
        ctx.strokeStyle = '#1b2238';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -12, -24, 24, 16, 6);
        ctx.fill();
        ctx.stroke();

        // Cap
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(0, -26, 22, Math.PI, 0);
        ctx.quadraticCurveTo(22, -18, 0, -18);
        ctx.quadraticCurveTo(-22, -18, -22, -26);
        ctx.fill();
        ctx.stroke();

        // Angry cute eyes
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-7, -27, 4.5, 0, Math.PI * 2);
        ctx.arc(7, -27, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b2238';
        ctx.beginPath();
        ctx.arc(-6, -27, 2.2, 0, Math.PI * 2);
        ctx.arc(6, -27, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'boss') {
        // Dragon King Boss guarding the Princess!
        const bob = Math.sin(tick * 4) * 4;
        ctx.translate(x, groundY + bob);

        // Spiky Shell
        ctx.fillStyle = '#15803d';
        ctx.strokeStyle = '#1b2238';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(10, -42, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Boss Body
        ctx.fillStyle = '#eab308';
        drawRoundedRect(ctx, -28, -56, 48, 52, 14);
        ctx.fill();
        ctx.stroke();

        // Horns & Crown
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-22, -56);
        ctx.lineTo(-28, -74);
        ctx.lineTo(-12, -60);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(4, -56);
        ctx.lineTo(10, -74);
        ctx.lineTo(18, -58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Boss Eyes
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(-14, -40, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b2238';
        ctx.beginPath();
        ctx.arc(-15, -40, 2, 0, Math.PI * 2);
        ctx.fill();

        // Boss HP Bar above head
        if (maxHp > 1 && hp > 0) {
          const barW = 76;
          ctx.fillStyle = '#1b2238';
          drawRoundedRect(ctx, -barW / 2 - 2, -92, barW + 4, 14, 6);
          ctx.fill();
          ctx.fillStyle = '#ef4444';
          drawRoundedRect(ctx, -barW / 2, -90, (barW * hp) / maxHp, 10, 4);
          ctx.fill();
        }
      }

      ctx.restore();
    },

    /**
     * Draw Castle & Flag at the end of stage
     */
    drawCastle(ctx, x, groundY, hasPrincess, tick, rescued) {
      ctx.save();
      ctx.translate(x, groundY);

      // Castle base
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1b2238';
      ctx.lineWidth = 3;
      ctx.fillRect(-55, -105, 110, 105);
      ctx.strokeRect(-55, -105, 110, 105);

      // Upper tower
      ctx.fillRect(-32, -150, 64, 45);
      ctx.strokeRect(-32, -150, 64, 45);

      // Battlements
      for (let bx = -55; bx <= 35; bx += 22) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(bx, -117, 16, 12);
        ctx.strokeRect(bx, -117, 16, 12);
      }

      // Red Flag on top
      ctx.fillStyle = '#1b2238';
      ctx.fillRect(-2, -185, 4, 35);
      ctx.fillStyle = rescued ? '#f472b6' : '#e63946';
      ctx.beginPath();
      ctx.moveTo(2, -185);
      ctx.lineTo(30, -175 + Math.sin(tick * 6) * 2);
      ctx.lineTo(2, -165);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Arch Door
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, -32, 22, Math.PI, 0);
      ctx.lineTo(22, 0);
      ctx.lineTo(-22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      if (hasPrincess) {
        this.drawPrincess(ctx, x - 78, groundY, tick, rescued);
      }
    }
  };

  MarioGame.Sprites = Sprites;
})(window);
