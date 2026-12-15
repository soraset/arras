# arras
My browser tank game

# Arena.io: Stages 1 and 2

Open `index.html` in a modern desktop browser. No build step or server needed.

Controls: WASD (or arrows) move, mouse aims, hold left click or Space to shoot, E auto-fire,
C auto-spin, P or Esc pause.

## Files
- js/utils.js: math, object pool, spatial grid
- js/input.js: keyboard and mouse
- js/arena.js: layout, obstacle collision, line of sight, rendering
- js/effects.js: pooled particles
- js/projectiles.js: pooled bullets, wall and target hits
- js/tank.js: movement, barrels, firing, health, regeneration
- js/upgrades.js: XP, levels, banked upgrade points
- js/player.js: input to tank intent, respawn
- js/shapes.js: neutral squares, triangles, pentagons
- js/enemies.js: enemy types, AI, spawner, boss
- js/combat.js: body contact, health bars, death rewards
- js/game.js: loop, world update, camera, pause, HUD

ui.js arrives in Stage 4.

## Done
Stage 1: engine, movement, aiming, shooting (click or Space), camera, arena, walls,
pooling, pause, auto-fire, auto-spin.

Stage 2: shapes, Raider / Charger / Marksman enemies, Warden boss (from level 10),
health, regeneration, bullet and body damage, XP, levels to 45, difficulty scaling,
death and respawn with half XP.

## Remaining
- Stage 3: the other 9 tank classes, upgrade tree, 8 stats, number keys
- Stage 4: start menu, game over, full HUD, leaderboard, minimap (M), timer, effects
- Stage 5: FFA, Team Deathmatch, Survival, Sandbox, touch controls, optimisation
