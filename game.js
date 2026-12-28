
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const message = document.getElementById("message");
const startButton = document.getElementById("startButton");

const islandText = document.getElementById("islandText");
const bucketText = document.getElementById("bucketText");
const distanceText = document.getElementById("distanceText");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const keys = {};

let player;
let platforms;
let trees;
let buckets;
let waterDrops;
let particles;

let camera = 0;
let fireX = 20;
let fireSlowUntil = 0;
let gameRunning = false;
let distance = 0;
let islandNumber = 1;
let hasWater = false;
let lastTime = 0;
let nextIslandId = 0;

const gravity = 0.65;

// 250 % af den tidligere starthastighed.
const FIRE_START_SPEED = 0.7 * 2.5;

// Fire øer beholdes bag brandfronten.
const ISLANDS_TO_KEEP_BEHIND = 4;


// ==========================================
// OPBYGNING AF VERDEN
// ==========================================


function createIsland(x, y, w, id) {
  const platform = {
    id,
    x,
    y,
    w,
    h: 180 + Math.random() * 100,
    charred: false,
    palette: Math.floor(Math.random() * 3),
    rocks: Array.from(
      { length: Math.max(5, Math.floor(w / 35)) },
      (_, i) => ({
        x: 12 + i * (w - 24) / Math.max(1, Math.floor(w / 35) - 1),
        y: 24 + Math.random() * 100,
        size: 5 + Math.random() * 13
      })
    )
  };

  platforms.push(platform);

  // Tæt skov med mange almindelige træer.
  const treeCount = Math.max(5, Math.floor(w / 48));

  for (let i = 0; i < treeCount; i++) {
    const tx = x + 22 +
      (i / Math.max(1, treeCount - 1)) * (w - 82) +
      (Math.random() * 18 - 9);

    trees.push({
      x: Math.max(x + 12, Math.min(x + w - 60, tx)),
      y,
      islandId: id,
      state: "alive",
      burnTime: 0,
      fallProgress: 0,
      height: 82 + Math.random() * 48,
      role: "forest",
      fallChance: Math.random() < 0.09,
      direction: Math.random() < 0.5 ? -1 : 1,
      boost: true
    });
  }

  // Et særligt langt træ ved kanten, som kan danne en bro.
  trees.push({
    x: x + w - 14,
    y,
    islandId: id,
    state: "alive",
    burnTime: 0,
    fallProgress: 0,
    height: 245 + Math.random() * 35,
    role: "bridge",
    fallChance: true,
    direction: 1,
    boost: false
  });

  // Vandspande.
  if (Math.random() < 0.72) {
    buckets.push({
      x: x + 70 + Math.random() * Math.max(30, w - 140),
      y: y - 35,
      taken: false
    });
  }

  return platform;
}



function makeWorld() {
  platforms = [];
  trees = [];
  buckets = [];
  waterDrops = [];
  particles = [];

  nextIslandId = 0;

  createIsland(0, 435, 430, nextIslandId++);

  let x = 500;
  let y = 390;

  for (let i = 0; i < 18; i++) {
    const w = 210 + Math.random() * 300;
    const gap = 65 + Math.random() * 115;

    y = Math.max(
      265,
      Math.min(455, y + (Math.random() * 130 - 65))
    );

    createIsland(x, y, w, nextIslandId++);

    x += w + gap;
  }
}


// Genererer nye øer, når spilleren nærmer sig slutningen.
function ensureWorldAhead() {
  const last = platforms[platforms.length - 1];

  if (!last || last.x + last.w - player.x < 1500) {
    let x = last
      ? last.x + last.w + 65 + Math.random() * 115
      : 500;

    let y = last
      ? Math.max(255, Math.min(455, last.y + Math.random() * 130 - 65))
      : 390;

    for (let i = 0; i < 5; i++) {
      const w = 210 + Math.random() * 300;

      y = Math.max(
        255,
        Math.min(455, y + Math.random() * 130 - 65)
      );

      createIsland(x, y, w, nextIslandId++);

      x += w + 65 + Math.random() * 115;
    }
  }
}


// ==========================================
// START OG SLUT PÅ SPILLET
// ==========================================

function startGame() {
  makeWorld();

  player = {
    x: 80,
    y: 300,
    w: 32,
    h: 44,
    vx: 0,
    vy: 0,
    grounded: false,
    onTree: false
  };

  camera = 0;
  fireX = 20;
  fireSlowUntil = 0;

  distance = 0;
  islandNumber = 1;
  hasWater = false;

  gameRunning = true;

  lastTime = performance.now();

  message.style.display = "none";

  requestAnimationFrame(loop);
}


function endGame(won) {
  gameRunning = false;

  message.style.display = "flex";

  if (won) {
    message.innerHTML = `
      <h2>YOU SURVIVED!</h2>
      <p>Du slap væk fra skovbranden.</p>
      <button id="restartButton">SPIL IGEN</button>
    `;
  } else {
    message.innerHTML = `
      <h2>GAME OVER</h2>
      <p>Branden indhentede dig. Prøv igen!</p>
      <button id="restartButton">PRØV IGEN</button>
    `;
  }

  document
    .getElementById("restartButton")
    .addEventListener("click", startGame);
}


// ==========================================
// SPILLERENS KONTROLLER
// ==========================================

function jump() {
  if (!player.grounded) return;

  player.vy = player.onTree ? -17 : -13;

  player.grounded = false;
  player.onTree = false;
}


function throwWater() {
  if (!hasWater || !gameRunning) return;

  waterDrops.push({
    x: player.x + player.w,
    y: player.y + 15,
    vx: 8,
    vy: -2
  });

  hasWater = false;
}


window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();

  keys[key] = true;

  if (
    [" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)
  ) {
    event.preventDefault();
  }

  if (
    [" ", "w", "arrowup"].includes(key) &&
    !event.repeat &&
    gameRunning
  ) {
    jump();
  }

  if (key === "x" && !event.repeat) {
    throwWater();
  }
});


window.addEventListener("keyup", (event) => {
  keys[event.key.toLowerCase()] = false;
});


startButton.addEventListener("click", startGame);


// ==========================================
// ILDSYSTEM
// ==========================================

function igniteTree(tree) {
  if (tree.state !== "alive") return;

  tree.state = "burning";
  tree.burnTime = 0;
}



function updateFire(dt) {
  const now = performance.now();
  const speedLevel = Math.floor(distance / 1000);
  const fireSpeed = FIRE_START_SPEED + speedLevel * 0.08;
  const slowed = now < fireSlowUntil;

  const previousFireX = fireX;
  let nextFireX = fireX + (slowed ? fireSpeed * 0.35 : fireSpeed) * dt;

  // Ilden kan kun krydse et mellemrum, når kanttræet er væltet helt.
  const currentIsland = platforms.find(
    p => fireX >= p.x - 1 && fireX <= p.x + p.w
  );

  if (currentIsland) {
    const nextIsland = platforms.find(p => p.x > currentIsland.x);
    const edgeX = currentIsland.x + currentIsland.w;

    if (nextIsland && nextFireX > edgeX) {
      const bridgeTree = trees.find(t =>
        t.islandId === currentIsland.id && t.role === "bridge"
      );

      const bridgeReady = bridgeTree && bridgeTree.state === "fallen";

      if (!bridgeReady) {
        nextFireX = Math.min(nextFireX, edgeX - 1);
      }
    }
  } else {
    // Hvis brandfronten står i et mellemrum, skal den stadig vente på broen.
    const previousIsland = [...platforms]
      .reverse()
      .find(p => p.x + p.w <= fireX + 1);

    const nextIsland = previousIsland
      ? platforms.find(p => p.x > previousIsland.x)
      : null;

    if (previousIsland && nextIsland) {
      const bridgeTree = trees.find(t =>
        t.islandId === previousIsland.id && t.role === "bridge"
      );

      if (!bridgeTree || bridgeTree.state !== "fallen") {
        nextFireX = Math.min(
          nextFireX,
          previousIsland.x + previousIsland.w - 1
        );
      }
    }
  }

  fireX = Math.max(previousFireX, nextFireX);

  // Antænd træer, som brandfronten når.
  for (const tree of trees) {
    if (tree.state === "alive" && tree.x <= fireX + 2) {
      igniteTree(tree);
    }

    if (tree.state === "burning") {
      tree.burnTime += dt;

      if (tree.burnTime > 95) {
        if (tree.role === "bridge" || tree.fallChance) {
          tree.state = "falling";
          tree.fallProgress = 0;
        } else {
          tree.state = "charred";
        }
      }
    }

    if (tree.state === "falling") {
      tree.fallProgress = Math.min(
        1,
        tree.fallProgress + 0.018 * dt
      );

      if (tree.fallProgress >= 1) {
        tree.state = "fallen";
      }
    }
  }

  // Øer bliver først forkullede, når ilden har passeret hele øen.
  for (const island of platforms) {
    if (fireX >= island.x + island.w) {
      island.charred = true;
    }
  }

  // Fjern gamle øer bag brandfronten, men behold fire øer.
  const burnedIslands = platforms.filter(
    p => p.x + p.w < fireX
  ).length;

  if (burnedIslands > ISLANDS_TO_KEEP_BEHIND) {
    const removeCount = burnedIslands - ISLANDS_TO_KEEP_BEHIND;

    const removedIds = new Set(
      platforms.slice(0, removeCount).map(p => p.id)
    );

    platforms = platforms.slice(removeCount);

    trees = trees.filter(
      t => !removedIds.has(t.islandId)
    );

    buckets = buckets.filter(
      b => b.x > fireX - 2200
    );
  }
}



// ==========================================
// OPDATER SPILLET
// ==========================================

function update(delta) {
  if (!gameRunning) return;

  const dt = Math.min(delta / 16.67, 2);

  const movingLeft = keys["a"] || keys["arrowleft"];
  const movingRight = keys["d"] || keys["arrowright"];

  player.vx = 0;

  if (movingLeft) player.vx = -4;
  if (movingRight) player.vx = 5;

  if (!movingLeft && !movingRight) {
    player.vx = 2.1;
  }

  player.x += player.vx * dt;

  
  // Gem spillerens tidligere position.
  const previousBottom = player.y + player.h;

  player.vy += gravity * dt;
  player.y += player.vy * dt;

  player.grounded = false;
  player.onTree = false;

  // Kollision med øerne.
  for (const platform of platforms) {
    const currentBottom = player.y + player.h;

    const overlapsHorizontally =
      player.x + player.w > platform.x &&
      player.x < platform.x + platform.w;

    const crossedSurface =
      previousBottom <= platform.y + 4 &&
      currentBottom >= platform.y &&
      player.vy >= 0;

    if (overlapsHorizontally && crossedSurface) {
      player.y = platform.y - player.h;
      player.vy = 0;
      player.grounded = true;
    }
  }


  // Træer giver ekstra hop.
  for (const tree of trees) {

    if (tree.state !== "alive") continue;

    const treeTop = tree.y - 65;

    if (
      player.x + player.w > tree.x - 12 &&
      player.x < tree.x + 12 &&
      Math.abs(player.y + player.h - treeTop) < 12 &&
      player.vy >= 0
    ) {
      player.y = treeTop - player.h;
      player.vy = 0;
      player.grounded = true;
      player.onTree = true;
    }
  }


  // Saml vandspande op.
  for (const bucket of buckets) {

    if (
      !bucket.taken &&
      player.x + player.w > bucket.x - 12 &&
      player.x < bucket.x + 12 &&
      player.y + player.h > bucket.y - 15 &&
      player.y < bucket.y + 15
    ) {
      bucket.taken = true;
      hasWater = true;
    }
  }


  // Vandprojektiler.
  for (let i = waterDrops.length - 1; i >= 0; i--) {

    const drop = waterDrops[i];

    drop.x += drop.vx * dt;
    drop.y += drop.vy * dt;

    drop.vy += 0.2 * dt;

    if (
      drop.x > fireX - 35 &&
      drop.x < fireX + 100
    ) {
      fireSlowUntil = performance.now() + 2000;

      fireX = Math.max(0, fireX - 35);

      waterDrops.splice(i, 1);

    } else if (
      drop.x > camera + WIDTH ||
      drop.y > HEIGHT
    ) {
      waterDrops.splice(i, 1);
    }
  }


  distance = Math.max(0, Math.floor(player.x / 10));

  islandNumber = Math.max(
    1,
    Math.floor(player.x / 500) + 1
  );


  updateFire(dt);
  ensureWorldAhead();

  camera = Math.max(0, player.x - 250);


  // Fald i tomrummet eller indhentet af branden.
  if (
    player.y > HEIGHT + 100 ||
    fireX > player.x - 10
  ) {
    endGame(false);
    return;
  }


  islandText.textContent = `Ø ${islandNumber}`;
  bucketText.textContent = `Vand: ${hasWater ? 1 : 0}`;
  distanceText.textContent = `Distance: ${distance} m`;


  // Gnister omkring ilden.
  if (Math.random() < 0.5) {

    const surface = platforms.find(
      p => fireX >= p.x && fireX <= p.x + p.w
    );

    if (surface) {
      particles.push({
        x: fireX + Math.random() * 18,
        y: surface.y - 10 - Math.random() * 25,
        size: 3 + Math.random() * 5,
        life: 20 + Math.random() * 30
      });
    }
  }


  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].life -= dt;

    if (particles[i].life <= 0) {
      particles.splice(i, 1);
    }
  }
}


// ==========================================
// BAGGRUND
// ==========================================

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);

  sky.addColorStop(0, "#4b9fb8");
  sky.addColorStop(0.55, "#a8d4d4");
  sky.addColorStop(1, "#e4d8b5");

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);


  // Sol.
  ctx.fillStyle = "#fff0b0";

  ctx.beginPath();
  ctx.arc(790, 95, 42, 0, Math.PI * 2);
  ctx.fill();


  // Fjerne bjerge.
  ctx.fillStyle = "#739a91";

  for (let i = 0; i < 7; i++) {

    const x = i * 210 - (camera * 0.2) % 210;

    ctx.beginPath();

    ctx.moveTo(x - 80, 340);
    ctx.lineTo(x + 90, 120 + (i % 3) * 35);
    ctx.lineTo(x + 250, 340);

    ctx.closePath();
    ctx.fill();
  }


  // Skyer.
  ctx.fillStyle = "#ffffffaa";

  for (let i = 0; i < 6; i++) {

    const x =
      (i * 230 - (camera * 0.35) % 1380 + 1380) % 1100;

    ctx.beginPath();

    ctx.arc(x, 110 + (i % 2) * 35, 20, 0, Math.PI * 2);
    ctx.arc(x + 25, 100 + (i % 2) * 35, 27, 0, Math.PI * 2);
    ctx.arc(x + 50, 112 + (i % 2) * 35, 18, 0, Math.PI * 2);

    ctx.fill();
  }
}


// ==========================================
// ØERNES DESIGN
// ==========================================

function drawPlatforms() {

  for (const p of platforms) {

    const x = p.x - camera;

    if (x > WIDTH || x + p.w < 0) continue;

    const top = p.y;
    const bottom = HEIGHT + 220;

    const base = p.charred
      ? "#373735"
      : ["#5d5148", "#66594d", "#4e514b"][p.palette];

    const shadow = p.charred
      ? "#202321"
      : "#343a39";

    const light = p.charred
      ? "#51443a"
      : "#8b7964";


    // Grundform.
    ctx.fillStyle = base;

    ctx.beginPath();

    ctx.moveTo(x, top);
    ctx.lineTo(x + p.w, top);
    ctx.lineTo(x + p.w - 20, top + 55);
    ctx.lineTo(x + p.w - 48, top + 125);
    ctx.lineTo(x + p.w - 12, top + 205);
    ctx.lineTo(x + p.w - 65, bottom);
    ctx.lineTo(x + 55, bottom);
    ctx.lineTo(x + 15, top + 195);
    ctx.lineTo(x + 38, top + 115);
    ctx.lineTo(x + 7, top + 55);

    ctx.closePath();
    ctx.fill();


    // Skyggeside.
    ctx.fillStyle = shadow;

    ctx.beginPath();

    ctx.moveTo(x + p.w * 0.52, top + 5);
    ctx.lineTo(x + p.w, top);
    ctx.lineTo(x + p.w - 20, top + 55);
    ctx.lineTo(x + p.w - 48, top + 125);
    ctx.lineTo(x + p.w - 12, top + 205);
    ctx.lineTo(x + p.w - 65, bottom);
    ctx.lineTo(x + p.w * 0.58, bottom);

    ctx.closePath();
    ctx.fill();


    // Lysere klippeflader.
    ctx.fillStyle = light;

    ctx.beginPath();

    ctx.moveTo(x + 20, top + 55);
    ctx.lineTo(x + p.w * 0.28, top + 88);
    ctx.lineTo(x + p.w * 0.2, top + 150);
    ctx.lineTo(x + 45, top + 205);

    ctx.closePath();
    ctx.fill();


    // Sten og klippestrata.
    for (const rock of p.rocks) {

      ctx.fillStyle = p.charred
        ? "#292c2b"
        : (rock.size > 12 ? "#756b60" : "#928271");

      ctx.beginPath();

      ctx.moveTo(x + rock.x, top + rock.y);
      ctx.lineTo(x + rock.x + rock.size, top + rock.y - 4);
      ctx.lineTo(
        x + rock.x + rock.size * 1.4,
        top + rock.y + rock.size * 0.6
      );
      ctx.lineTo(x + rock.x + 3, top + rock.y + rock.size);

      ctx.closePath();
      ctx.fill();
    }


    // Græs på toppen.
    ctx.fillStyle = p.charred ? "#302b27" : "#4d914c";
    ctx.fillRect(x, top, p.w, 13);

    ctx.fillStyle = p.charred ? "#514037" : "#83bd65";
    ctx.fillRect(x, top, p.w, 4);


    if (!p.charred) {

      ctx.fillStyle = "#3d7941";

      for (let i = 0; i < p.w; i += 31) {
        ctx.fillRect(x + i, top + 9, 12, 4);
      }

    } else {

      // Gløder i forkullet jord.
      ctx.fillStyle = "#d45a24";

      for (let i = 15; i < p.w; i += 75) {
        ctx.fillRect(x + i, top + 5, 7, 3);
      }
    }
  }
}


// ==========================================
// TRÆER
// ==========================================


function drawTrees() {
  for (const tree of trees) {
    const x = tree.x - camera;
    if (x < -320 || x > WIDTH + 320) continue;

    const height = tree.height || 100;
    const isFalling =
      tree.state === "falling" || tree.state === "fallen";
    const charred = tree.state === "charred";
    const burning = tree.state === "burning";

    if (isFalling) {
      const eased = tree.fallProgress * tree.fallProgress *
        (3 - 2 * tree.fallProgress);

      const angle =
        (tree.direction || 1) * Math.PI * 0.5 * eased;

      ctx.save();
      ctx.translate(x, tree.y);
      ctx.rotate(angle);

      // Træet falder gradvist fra roden.
      ctx.fillStyle = "#493126";
      ctx.fillRect(-7, -height, 14, height);

      ctx.fillStyle = "#795039";
      ctx.fillRect(-4, -height + 8, 5, height - 12);

      // Grene følger stammen.
      ctx.strokeStyle = "#493126";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";

      for (let b = 0; b < 4; b++) {
        const by = -height * (0.28 + b * 0.15);

        ctx.beginPath();
        ctx.moveTo(0, by);
        ctx.lineTo(
          b % 2 === 0 ? -22 : 22,
          by - 15
        );
        ctx.stroke();
      }

      ctx.restore();
      continue;
    }

    // Stamme.
    ctx.fillStyle = burning || charred
      ? "#493126"
      : "#79502e";

    ctx.fillRect(x - 7, tree.y - height, 14, height);

    if (charred) {
      // Forkullet træ med bare grene.
      ctx.strokeStyle = "#302a26";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";

      const crownY = tree.y - height;
      const branchSpread = height * 0.24;

      ctx.beginPath();

      ctx.moveTo(x, crownY + 18);
      ctx.lineTo(x - branchSpread, crownY - 10);

      ctx.moveTo(x, crownY + 8);
      ctx.lineTo(x + branchSpread, crownY - 22);

      ctx.moveTo(x, crownY + 35);
      ctx.lineTo(x - branchSpread * 0.7, crownY + 5);

      ctx.moveTo(x, crownY + 30);
      ctx.lineTo(x + branchSpread * 0.8, crownY + 2);

      ctx.stroke();

    } else if (!burning) {
      // Grøn trækrone.
      ctx.fillStyle = "#247b42";

      ctx.beginPath();
      ctx.arc(x, tree.y - height - 10, 24, 0, Math.PI * 2);
      ctx.arc(x - 15, tree.y - height - 1, 19, 0, Math.PI * 2);
      ctx.arc(x + 15, tree.y - height - 1, 19, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#3b9c51";

      ctx.beginPath();
      ctx.arc(x - 8, tree.y - height - 18, 15, 0, Math.PI * 2);
      ctx.arc(x + 12, tree.y - height - 15, 14, 0, Math.PI * 2);
      ctx.fill();

    } else {
      // Flammer langs stammen og kronen.
      for (let i = 0; i < 5; i++) {
        const flicker =
          Math.sin(performance.now() / 90 + i * 1.7) * 9;

        const flameX = x - 18 + i * 9;

        ctx.fillStyle = i % 2 ? "#ff8b1f" : "#ffd044";

        ctx.beginPath();
        ctx.moveTo(flameX - 7, tree.y - height * 0.55);

        ctx.quadraticCurveTo(
          flameX - 13,
          tree.y - height * 0.8 + flicker,
          flameX,
          tree.y - height - 28 + flicker
        );

        ctx.quadraticCurveTo(
          flameX + 13,
          tree.y - height * 0.8,
          flameX + 7,
          tree.y - height * 0.55
        );

        ctx.fill();
      }
    }
  }
}



// ==========================================
// VANDSPAND
// ==========================================

function drawBuckets() {

  for (const bucket of buckets) {

    if (bucket.taken) continue;

    const x = bucket.x - camera;

    if (x < -30 || x > WIDTH + 30) continue;

    ctx.fillStyle = "#d4e7ee";
    ctx.fillRect(x - 9, bucket.y - 10, 18, 18);

    ctx.strokeStyle = "#5b8293";
    ctx.lineWidth = 3;

    ctx.strokeRect(x - 9, bucket.y - 10, 18, 18);

    ctx.fillStyle = "#56b9e8";
    ctx.fillRect(x - 7, bucket.y, 14, 6);
  }
}


// ==========================================
// SPILLER
// ==========================================

function drawPlayer() {

  const x = player.x - camera;
  const y = player.y;

  // Ben.
  ctx.fillStyle = "#263d50";
  ctx.fillRect(x + 5, y + 29, 8, 15);
  ctx.fillRect(x + 20, y + 29, 8, 15);

  // Krop.
  ctx.fillStyle = "#e9a15e";
  ctx.fillRect(x + 4, y + 12, 25, 21);

  // Hoved.
  ctx.fillStyle = "#f2bd87";

  ctx.beginPath();
  ctx.arc(x + 17, y + 9, 11, 0, Math.PI * 2);
  ctx.fill();

  // Hår.
  ctx.fillStyle = "#49372a";

  ctx.beginPath();
  ctx.arc(x + 17, y + 4, 10, Math.PI, Math.PI * 2);
  ctx.fill();

  // Øje.
  ctx.fillStyle = "#18252b";
  ctx.fillRect(x + 22, y + 8, 3, 3);

  // Rygsæk.
  ctx.fillStyle = "#bd6536";
  ctx.fillRect(x - 2, y + 16, 8, 14);
}


// ==========================================
// ILDENS VISUELLE UDSEENDE
// ==========================================


function drawFire() {
  const time = performance.now();

  // Flammerne bliver liggende langs hele den strækning, ilden har nået.
  for (const island of platforms) {
    const startX = Math.max(island.x, 20);
    const endX = Math.min(island.x + island.w, fireX);

    if (endX <= startX) continue;

    const screenStart = startX - camera;
    const screenEnd = endX - camera;
    const surfaceY = island.y;

    // Sammenhængende glødende base.
    const glow = ctx.createLinearGradient(
      0,
      surfaceY - 12,
      0,
      surfaceY + 8
    );

    glow.addColorStop(0, "rgba(255, 95, 15, 0.08)");
    glow.addColorStop(0.55, "rgba(255, 105, 12, 0.82)");
    glow.addColorStop(1, "rgba(255, 35, 0, 0.9)");

    ctx.fillStyle = glow;
    ctx.fillRect(
      screenStart,
      surfaceY - 5,
      screenEnd - screenStart,
      13
    );

    // Flammer fordelt langs hele det brændte område.
    for (let worldX = startX; worldX <= endX; worldX += 13) {
      const fx = worldX - camera;

      const flicker =
        Math.sin(time / 95 + worldX * 0.17) * 8;

      const flameHeight =
        24 + (Math.sin(worldX * 0.31 + time / 130) + 1) * 12;

      ctx.fillStyle = "rgba(255, 95, 15, 0.95)";
      ctx.beginPath();

      ctx.moveTo(fx - 9, surfaceY + 7);

      ctx.quadraticCurveTo(
        fx - 14,
        surfaceY - flameHeight * 0.55 + flicker,
        fx,
        surfaceY - flameHeight - flicker
      );

      ctx.quadraticCurveTo(
        fx + 14,
        surfaceY - flameHeight * 0.55,
        fx + 9,
        surfaceY + 7
      );

      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 205, 65, 0.95)";
      ctx.beginPath();

      ctx.moveTo(fx - 4, surfaceY + 5);

      ctx.quadraticCurveTo(
        fx - 7,
        surfaceY - flameHeight * 0.35,
        fx + 1,
        surfaceY - flameHeight * 0.68
      );

      ctx.quadraticCurveTo(
        fx + 8,
        surfaceY - flameHeight * 0.3,
        fx + 5,
        surfaceY + 5
      );

      ctx.closePath();
      ctx.fill();
    }
  }

  // Ilden fortsætter hen over væltede brotræer.
  for (const tree of trees) {
    if (tree.role !== "bridge" || tree.state !== "fallen") continue;
    if (fireX <= tree.x) continue;

    const island = platforms.find(p => p.id === tree.islandId);
    if (!island) continue;

    const bridgeEnd = tree.x + tree.height;
    const burnEnd = Math.min(fireX, bridgeEnd);

    const x1 = tree.x - camera;
    const x2 = burnEnd - camera;

    if (x2 <= x1) continue;

    ctx.fillStyle = "rgba(255, 100, 15, 0.9)";
    ctx.fillRect(x1, tree.y - 9, x2 - x1, 8);

    for (let x = x1; x <= x2; x += 14) {
      const flicker = Math.sin(time / 80 + x * 0.2) * 6;

      ctx.fillStyle = "#ff9a22";
      ctx.beginPath();

      ctx.moveTo(x - 6, tree.y - 5);

      ctx.quadraticCurveTo(
        x - 8,
        tree.y - 24 + flicker,
        x,
        tree.y - 35 + flicker
      );

      ctx.quadraticCurveTo(
        x + 8,
        tree.y - 20,
        x + 6,
        tree.y - 5
      );

      ctx.fill();
    }
  }

  // Gnister.
  for (const particle of particles) {
    ctx.globalAlpha = Math.max(0, particle.life / 30);
    ctx.fillStyle = "#ffd45a";

    ctx.beginPath();
    ctx.arc(
      particle.x - camera,
      particle.y,
      particle.size,
      0,
      Math.PI * 2
    );

    ctx.fill();
    ctx.globalAlpha = 1;
  }
}



// ==========================================
// VANDPROJEKTILER
// ==========================================

function drawWaterDrops() {

  for (const drop of waterDrops) {

    ctx.fillStyle = "#70d8ff";

    ctx.beginPath();

    ctx.arc(
      drop.x - camera,
      drop.y,
      7,
      0,
      Math.PI * 2
    );

    ctx.fill();
  }
}


// ==========================================
// TEGN HELE SPILLET
// ==========================================

function draw() {

  drawBackground();
  drawPlatforms();
  drawTrees();
  drawBuckets();
  drawFire();
  drawWaterDrops();
  drawPlayer();


  ctx.fillStyle = "#17343d";
  ctx.font = "bold 15px Arial";

  ctx.fillText("EMBERFALL", 20, 28);


  if (hasWater) {

    ctx.fillStyle = "#e8faff";

    ctx.fillText(
      "VANDSPAND KLAR: TRYK X",
      20,
      50
    );
  }
}


// ==========================================
// SPILLETS HOVEDLOOP
// ==========================================

function loop(timestamp) {

  if (!gameRunning) return;

  const delta = timestamp - lastTime;

  lastTime = timestamp;

  update(delta);
  draw();

  if (gameRunning) {
    requestAnimationFrame(loop);
  }
}


// ==========================================
// KLARGØR SPILLET
// ==========================================

makeWorld();

player = {
  x: 80,
  y: 300,
  w: 32,
  h: 44,
  vx: 0,
  vy: 0,
  grounded: false,
  onTree: false
};

draw();
