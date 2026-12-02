/* ─────────────────────────────────────────────────────────────
   잔 광장
   - 화면보다 넓은 광장(가로·세로 2배)을 물 배경으로 그리고, 지금 보고 있는 부분만 화면에 보입니다.
   - 잔 만들기에서 태어난 담인의 잔이 위에서 풍덩 빠지듯 들어옵니다.
   - 잔을 끌면 물색이 번지고, 많이 움직일수록 잔 속 물이 조금씩 줄어듭니다.
   - 마우스 휠 / 방향키 / 오른쪽 아래 지도로 광장을 둘러볼 수 있습니다.
   ───────────────────────────────────────────────────────────── */

import { loadAll, watchAll, addDamin, markDead, setDrained, revive } from "./src/damins.js";
import { waveOf, waveY } from "./src/wave.js";

const motion = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = document.getElementById("plaza-water");
const cupLayer = document.getElementById("plaza-cups");
const mapBox = document.getElementById("plaza-map");
const mapCanvas = document.getElementById("plaza-map-canvas");
const mapCtx = mapCanvas.getContext("2d");
const revealCover = document.getElementById("plaza-reveal");

// 잔 위에 겹쳐 보이는 것들(정보 카드 등)이 올라가는 층
const fxLayer = document.createElement("div");
fxLayer.className = "plaza-fx";
fxLayer.setAttribute("aria-hidden", "true");
cupLayer.after(fxLayer);

// 담인 생성 직후에 넘어왔는지 (파란 물이 걷히는 연출)
let revealing = false;
try {
    revealing = document.documentElement.classList.contains("plaza-revealing") &&
        Boolean(sessionStorage.getItem("ondam-plaza-reveal"));
    sessionStorage.removeItem("ondam-plaza-reveal");
} catch { revealing = false; }
const REVEAL_HOLD = 320;      // 첫 화면이 그려질 때까지 잠깐
const REVEAL_LIFT = 1350;     // 물이 걷히는 시간 (gallery.css와 같게)
const startSeconds = performance.now() / 1000;

const NEW_KEY = "ondam-new-damin";       // 방금 태어난 담인 (이번에 풍덩 들어올 잔)
const WORLD = 2;                         // 광장 크기: 화면의 몇 배인지

/* ───────────────────────── 광장 크기와 화면(카메라) ───────────────────────── */
const world = { w: 0, h: 0 };
const view = { w: 0, h: 0 };
const cam = { x: 0, y: 0, tx: 0, ty: 0 };

function measure() {
    view.w = innerWidth;
    view.h = innerHeight;
    world.w = Math.round(view.w * WORLD);
    world.h = Math.round(view.h * WORLD);
}

function clampCamera() {
    cam.tx = Math.min(Math.max(cam.tx, 0), world.w - view.w);
    cam.ty = Math.min(Math.max(cam.ty, 0), world.h - view.h);
}

function lookAt(x, y, instant = false) {
    cam.tx = x - view.w / 2;
    cam.ty = y - view.h / 2;
    clampCamera();
    if (instant) { cam.x = cam.tx; cam.y = cam.ty; }
}

measure();
lookAt(world.w / 2, world.h / 2, true);

/* ───────────────────────── 물 시뮬레이션 (광장 전체를 작은 격자로) ───────────────────────── */
const gridW = 128 * WORLD;               // 화면 한 폭에 128칸 (예전 데모와 같은 물결 크기)
let gridH = 128;
let height, previous, velocityX, velocityY, offsetX, offsetY, pixels;

function makeGrid() {
    gridH = Math.max(48, Math.min(512, Math.round(gridW * world.h / world.w)));
    const size = gridW * gridH;
    height = new Float32Array(size);
    previous = new Float32Array(size);
    velocityX = new Float32Array(size);
    velocityY = new Float32Array(size);
    offsetX = new Float32Array(size);
    offsetY = new Float32Array(size);
    pixels = new Uint8Array(size * 4).fill(128);
}

// 광장 좌표(px) → 격자 좌표(0~1, 아래가 0)
const toGridX = (x) => x / world.w;
const toGridY = (y) => 1 - y / world.h;

// 물을 누르고(물결) 미는(흐름) 동작
function stir(x, y, dx, dy, strength, radius = 7) {
    const cx = x * gridW;
    const cy = y * gridH;

    for (let j = Math.max(1, Math.floor(cy - radius)); j < Math.min(gridH - 1, cy + radius); j += 1) {
        for (let i = Math.max(1, Math.floor(cx - radius)); i < Math.min(gridW - 1, cx + radius); i += 1) {
            const d = Math.hypot(i - cx, j - cy) / radius;
            if (d >= 1) continue;
            const fall = (1 - d * d) ** 2;
            const k = j * gridW + i;
            height[k] -= fall * strength;
            velocityX[k] += dx * fall * 1.1;
            velocityY[k] += dy * fall * 1.1;
        }
    }
}

function simulate() {
    const w = gridW;
    const next = previous;

    for (let j = 1; j < gridH - 1; j += 1) {
        for (let i = 1; i < w - 1; i += 1) {
            const k = j * w + i;
            next[k] = ((height[k - 1] + height[k + 1] + height[k - w] + height[k + w]) * .5 - next[k]) * .976;
            const vx = (velocityX[k] * 4 + velocityX[k - 1] + velocityX[k + 1] + velocityX[k - w] + velocityX[k + w]) / 8;
            const vy = (velocityY[k] * 4 + velocityY[k - 1] + velocityY[k + 1] + velocityY[k - w] + velocityY[k + w]) / 8;
            velocityX[k] = vx * .94;
            velocityY[k] = vy * .94;
            offsetX[k] = (offsetX[k] + vx * .85) * .958;
            offsetY[k] = (offsetY[k] + vy * .85) * .958;
        }
    }

    previous = height;
    height = next;

    for (let k = 0; k < w * gridH; k += 1) {
        const i = k % w;
        const left = height[i > 0 ? k - 1 : k];
        const right = height[i < w - 1 ? k + 1 : k];
        const up = height[k >= w ? k - w : k];
        const down = height[k < w * (gridH - 1) ? k + w : k];
        const p = k * 4;
        pixels[p] = clampByte(128 + (right - left) * 68 - offsetX[k] * 1.75);
        pixels[p + 1] = clampByte(128 + (down - up) * 68 - offsetY[k] * 1.75);
        pixels[p + 2] = clampByte(128 + height[k] * 60);
        pixels[p + 3] = 255;
    }
}

const clampByte = (value) => value < 0 ? 0 : value > 255 ? 255 : value;

// 가만히 있어도 가끔 작은 물방울이 떨어져 동그란 파장이 퍼집니다.
let nextDrop = 0;
const pendingDrops = [];

function ambient(seconds) {
    if (seconds > nextDrop) {
        const x = .04 + Math.random() * .92, y = .04 + Math.random() * .92;
        stir(x, y, 0, 0, 1.8 + Math.random() * 1.2, 2.6);
        if (Math.random() < .3) {
            pendingDrops.push({
                at: seconds + .12 + Math.random() * .25,
                x: x + (Math.random() - .5) * .03,
                y: y + (Math.random() - .5) * .04,
                size: .9 + Math.random() * .6
            });
        }
        // 광장이 넓어서(화면 4개 크기) 광장 전체로는 조금 자주, 한 화면에서는 예전과 비슷하게
        nextDrop = seconds + 1 + Math.random() * 1.2;
    }

    for (let i = pendingDrops.length - 1; i >= 0; i -= 1) {
        if (seconds >= pendingDrops[i].at) {
            const d = pendingDrops.splice(i, 1)[0];
            stir(d.x, d.y, 0, 0, d.size, 2.6);
        }
    }
}

/* ───────────────────────── WebGL 그리기 ───────────────────────── */
const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });

const vertexSource = `
attribute vec2 position;
varying vec2 vUv;
void main() {
    vUv = position * .5 + .5;
    gl_Position = vec4(position, 0., 1.);
}`;

const fragmentSource = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform sampler2D uFlow;
uniform vec2 uDyeSize;
uniform vec4 uView;        // 카메라: x, y(위가 0), 화면 너비, 화면 높이 (광장 대비 비율)
uniform float uAspect;     // 광장 가로/세로
uniform float uTime;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float blob(vec2 p, vec2 center, vec2 size) {
    vec2 d = (p - center) / size;
    return exp(-dot(d, d));
}

// 흐릿한 빛 그라디언트 (광장 전체 기준)
vec3 background(vec2 uv) {
    float aspect = uAspect;
    vec2 p = vec2(uv.x * aspect, uv.y);
    float t = uTime * .05;
    float gy = 1. - uv.y;

    vec3 col = mix(vec3(.82, .94, .97), vec3(.56, .86, .94), smoothstep(.0, .55, gy));
    col = mix(col, vec3(.26, .70, .87), smoothstep(.5, 1.1, gy));

    col = mix(col, vec3(.70, .94, .96), blob(p, vec2((.36 + .05 * sin(t)) * aspect, .45 + .05 * cos(t * 1.3)), vec2(.28 * aspect, .24)) * .6);
    col = mix(col, vec3(.78, .90, .97), blob(p, vec2((.86 + .04 * cos(t * .8)) * aspect, .64 + .05 * sin(t * .9)), vec2(.26 * aspect, .30)) * .65);
    col = mix(col, vec3(.16, .62, .82), blob(p, vec2((.18 + .04 * sin(t * .7)) * aspect, .02), vec2(.55 * aspect, .26)) * .45);
    col = mix(col, vec3(.30, .74, .90), blob(p, vec2(.95 * aspect, .08), vec2(.35 * aspect, .22)) * .4);
    col = mix(col, vec3(.74, .93, .97), blob(p, vec2((.62 + .04 * sin(t * .6)) * aspect, .22), vec2(.22 * aspect, .16)) * .4);

    // 오른쪽 위에서 비스듬히 내려오는 휘어진 빛줄기
    float sway = .05 * sin(uTime * .07);
    vec2 a = vec2((.80 + sway) * aspect, 1.08);
    vec2 dir = normalize(vec2(-.62 - sway, -.80));
    vec2 q = p - a;
    float along = dot(q, dir);
    float side = q.x * dir.y - q.y * dir.x;
    side += .22 * along * along;
    float w = .07 + .24 * max(along, 0.);
    float fade = smoothstep(-.05, .12, along) * exp(-max(along, 0.) * 1.05);
    float edge = side < 0. ? side / (w * .7) : side / (w * 1.6);
    float beam = exp(-edge * edge) * fade;
    float haze = exp(-pow(side / (w * 3.2), 2.)) * fade * .35;
    col = mix(col, vec3(.97, 1., 1.), clamp(beam * .85 + haze, 0., .92));
    return col;
}

void main() {
    // 화면 위치 → 광장 위치
    vec2 wuv = vec2(uView.x + vUv.x * uView.z, 1. - (uView.y + (1. - vUv.y) * uView.w));

    // 물 찰랑임
    vec4 flow = texture2D(uFlow, wuv);
    vec2 raw = (flow.rg - .5) * .16;
    float wave = flow.b - .5;
    vec2 uv = wuv + raw * uView.zw;
    vec3 color = background(uv);

    // 잔에서 퍼지는 물색 (물결 따라 같이 일렁임)
    vec2 tx = 1.5 / uDyeSize;
    vec4 dye = texture2D(uDye, uv) * .4
        + (texture2D(uDye, uv + vec2(tx.x, 0.)) + texture2D(uDye, uv - vec2(tx.x, 0.))
        +  texture2D(uDye, uv + vec2(0., tx.y)) + texture2D(uDye, uv - vec2(0., tx.y))) * .15;
    float a = clamp(dye.a * 1.3, 0., .95);
    vec3 tint = dye.rgb / max(dye.a, .03);
    float peak = max(max(tint.r, tint.g), tint.b);
    tint = mix(tint, tint / max(peak, .001), .85);
    color = mix(color, vec3(1.), a * .45);
    color = color * (1. - a) + tint * a;

    // 물결 마루에 맺히는 은은한 빛
    float light = clamp(dot(normalize(vec3(-raw * 18., 1.)), normalize(vec3(-.4, .6, .7))) - .78, 0., 1.);
    color += light * .55 + wave * .08;

    // 고운 입자감
    color += (hash(floor(gl_FragCoord.xy)) - .5) * .022;

    gl_FragColor = vec4(clamp(color, 0., 1.), 1.);
}`;

function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
}

const program = gl.createProgram();
gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
gl.linkProgram(program);
gl.useProgram(program);

const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
const position = gl.getAttribLocation(program, "position");
gl.enableVertexAttribArray(position);
gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

function makeTexture() {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
}

const dyeTexture = makeTexture();
const flowTexture = makeTexture();

const uniform = (name) => gl.getUniformLocation(program, name);
const u = {
    view: uniform("uView"),
    aspect: uniform("uAspect"),
    time: uniform("uTime"),
    dye: uniform("uDye"),
    flow: uniform("uFlow"),
    dyeSize: uniform("uDyeSize")
};
gl.uniform1i(u.dye, 0);
gl.uniform1i(u.flow, 1);

function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
}

/* ───────────────────────── 물색 번짐 ─────────────────────────
   잔이 지나간 길을 촘촘하게 아주 옅은 색으로 이어 칠하고,
   각 색이 조금씩 커지며 퍼지다가 옅어집니다. 퍼진 색은 물살을 따라 흘러갑니다. */
const DYE_SCALE = 1 / 3;
const dye = document.createElement("canvas");
const dyeCtx = dye.getContext("2d");
// 브라우저가 그라디언트에 넣는 격자 모양 점무늬를 없애려고 살짝 흐린 사본을 따로 둡니다.
const dyeSmooth = document.createElement("canvas");
const dyeSmoothCtx = dyeSmooth.getContext("2d");
const dyeBlobs = [];
let dyeHadBlobs = true;

function sizeDye() {
    dye.width = dyeSmooth.width = Math.max(64, Math.round(world.w * DYE_SCALE));
    dye.height = dyeSmooth.height = Math.max(64, Math.round(world.h * DYE_SCALE));
    dyeBlobs.length = 0;
    dyeHadBlobs = true;
}

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixColor = (a, b, t) => "#" + hexToRgb(a)
    .map((v, i) => Math.round(v + (hexToRgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");

function sampleStops(sorted, at) {
    if (at <= sorted[0].offset) return sorted[0].color;
    for (let i = 1; i < sorted.length; i += 1) {
        const a = sorted[i - 1], b = sorted[i];
        if (at <= b.offset) return mixColor(a.color, b.color, (at - a.offset) / (b.offset - a.offset || 1));
    }
    return sorted.at(-1).color;
}

function addDyeBlob(c, { x = c.x, y = c.y, big = false, alpha = .8, size = 1 } = {}) {
    // 지나온 길이에 따라 물색이 차례로 부드럽게 바뀌게 (왔다 갔다)
    const phase = (c.trail / 220) % 2;
    const color = hexToRgb(sampleStops(c.stops, (phase < 1 ? phase : 2 - phase) * 100));
    dyeBlobs.push({
        x: x * DYE_SCALE,
        y: (y + c.h * .2) * DYE_SCALE,
        r: c.w * .32 * size * DYE_SCALE,
        max: c.w * (big ? 1.2 : .75) * size * DYE_SCALE,
        c: color,
        a: alpha,
        life: 0
    });
}

function injectDye(c, speed) {
    if (!c.lastStamp) { c.lastStamp = { x: c.x, y: c.y }; return; }

    const from = c.lastStamp;
    const dist = Math.hypot(c.x - from.x, c.y - from.y);
    const steps = Math.floor(dist / 4);

    for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        c.trail += dist / steps;
        addDyeBlob(c, { x: from.x + (c.x - from.x) * t, y: from.y + (c.y - from.y) * t, alpha: .34 });
    }
    if (steps) c.lastStamp = { x: c.x, y: c.y };

    // 작은 파장은 가끔씩만
    c.acc += speed;
    if (c.acc > 24) {
        stir(toGridX(c.x), toGridY(c.y + c.h * .2), 0, 0, Math.min(.6, speed * .06),
            Math.max(3, c.w / world.w * gridW * .45));
        c.acc = 0;
    }
}

function updateDye() {
    if (!dyeBlobs.length && !dyeHadBlobs) return false;     // 번진 색이 없으면 다시 그리지 않음

    dyeCtx.clearRect(0, 0, dye.width, dye.height);

    for (let i = dyeBlobs.length - 1; i >= 0; i -= 1) {
        const b = dyeBlobs[i];
        b.life += 1;
        b.r += (b.max - b.r) * .06;                          // 점점 커지며 퍼짐

        // 물살(저은 물 + 광장의 순환 흐름)을 따라 같이 흘러감
        const wx = b.x / DYE_SCALE, wy = b.y / DYE_SCALE;
        const f = flowAt(wx, wy);
        const cur = currentAt(wx, wy, .6);
        const cell = world.w / gridW;
        b.x += (f.x * cell * .35 + cur.x * .5) * DYE_SCALE;
        b.y += (f.y * cell * .35 + cur.y * .5) * DYE_SCALE;

        if (b.life > 20) b.a *= .955;                        // 잠깐 뒤 옅어짐
        if (b.a < .006) { dyeBlobs.splice(i, 1); continue; }

        const [r, g, bl] = b.c;
        const grad = dyeCtx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        grad.addColorStop(0, `rgba(${r},${g},${bl},${b.a * .55})`);
        grad.addColorStop(.45, `rgba(${r},${g},${bl},${b.a * .3})`);
        grad.addColorStop(1, `rgba(${r},${g},${bl},0)`);
        dyeCtx.fillStyle = grad;
        dyeCtx.beginPath();
        dyeCtx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        dyeCtx.fill();
    }

    dyeSmoothCtx.clearRect(0, 0, dyeSmooth.width, dyeSmooth.height);
    dyeSmoothCtx.filter = "blur(1.5px)";
    dyeSmoothCtx.drawImage(dye, 0, 0);
    dyeSmoothCtx.filter = "none";

    dyeHadBlobs = dyeBlobs.length > 0;
    return true;
}

/* ───────────────────────── 광장의 흐름 ───────────────────────── */
// 광장 전체를 시계 방향으로 아주 천천히 크게 도는 순환 흐름
const FLOW_SPEED = .42;

function currentAt(x, y, lane) {
    const cx = world.w / 2, cy = world.h / 2;
    const rx = world.w * .44, ry = world.h * .44;
    const nx = (x - cx) / rx, ny = (y - cy) / ry;
    const r = Math.hypot(nx, ny) || .001;
    let tx = -ny / r * rx, ty = nx / r * ry;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const speed = FLOW_SPEED * Math.min(1, .35 + r * .8);
    const back = (lane - r) * .35;                          // 자기 길로 천천히 돌아가려는 힘
    return { x: tx * speed + nx / r * back, y: ty * speed + ny / r * back };
}

// 저은 물의 흐름 (광장 좌표, 아래가 +)
function flowAt(x, y) {
    const i = Math.min(gridW - 2, Math.max(1, Math.round(x / world.w * gridW)));
    const j = Math.min(gridH - 2, Math.max(1, Math.round((1 - y / world.h) * gridH)));
    const k = j * gridW + i;
    return { x: velocityX[k], y: -velocityY[k] };
}

/* ───────────────────────── 수명 ─────────────────────────
   아무것도 건드리지 않고 둥둥 떠다닐 때 기준으로, 물이 꽉 찬 담인은 30분,
   중간(물높이 50)은 15분을 삽니다. 태어난 시각부터 계산하므로 창을 닫아 두어도 시간이 흐릅니다.
   잔을 끌고 다니면 그만큼(drained) 물이 더 빨리 줄어듭니다. */
const LIFE_FULL_MS = 30 * 60 * 1000;
const LIFE_MIN_MS = 60 * 1000;

function lifeSpan(data) {
    const level = Number(data.record?.lifeLevel);
    return Math.max(LIFE_MIN_MS, LIFE_FULL_MS * (Number.isFinite(level) ? level : 50) / 100);
}

// 남은 생(물의 양): 1 = 처음 그대로, 0 = 물이 모두 세계로 돌아감
function lifeLeft(data, now = Date.now()) {
    if (data.dead) return 0;
    const born = Date.parse(data.createdAt) || now;
    return Math.max(0, 1 - (now - born) / lifeSpan(data) - (data.cup.drained ?? 0));
}

// 태어날 때의 물 높이: 잔 만들기와 같은 계산 (잔 모양 + 기록지의 물높이)
// 예전에 광장에서 줄어든 물높이가 저장돼 있어도 처음 높이로 되돌릴 수 있습니다.
function birthSurface(d) {
    const { top, bottom } = d.cup;
    const level = Number(d.record?.lifeLevel);
    if (!Number.isFinite(top) || !Number.isFinite(bottom) || !Number.isFinite(level)) {
        return d.cup.startSurface ?? d.cup.surface;
    }
    const height = bottom - top;
    const edge = Math.min(height * .24, Math.max(height * .04, Math.min(16, height * .12) + 6));
    return bottom - (edge + level / 100 * (height - edge * 2));
}

/* 얼음이 녹는 시간: 녹는 속도 0(느림·무거움) = 20분, 100(빠름·가벼움) = 1분 */
const iceLife = (speed) => 20 * 60 * 1000 * Math.pow(1 / 20, (Number.isFinite(speed) ? speed : 50) / 100);

/* ───────────────────────── 담인 불러오기 ─────────────────────────
   모두가 함께 보는 저장소(Firestore)에서 담인들을 불러옵니다.
   방금 태어난(또는 다시 담긴) 담인은 잔 만들기·기록 공간에서 넘겨받아 바로 풍덩 들어옵니다. */
const quiet = () => { };     // 저장이 실패해도(인터넷 끊김 등) 광장은 그대로 움직입니다.

async function loadDamins() {
    let fresh = null;
    try {
        fresh = JSON.parse(sessionStorage.getItem(NEW_KEY) ?? "null");
        sessionStorage.removeItem(NEW_KEY);
    } catch { fresh = null; }

    let list = [];
    try { list = await loadAll(); } catch { list = []; }

    if (fresh?.cup?.silhouette) {
        const index = list.findIndex((d) => d.id === fresh.id);
        const saved = index >= 0 ? list[index] : null;
        if (!saved) {
            // 잔 만들기에서 저장이 늦어졌으면 여기서 한 번 더 저장
            addDamin(structuredClone(fresh)).catch(quiet);
        } else if (saved.dead || saved.createdAt !== fresh.createdAt) {
            // 기록 공간에서 다시 담은 담인인데 아직 저장소에 반영이 안 됐으면
            revive(fresh.id, fresh.createdAt).catch(quiet);
        }
        const merged = { ...saved, ...fresh, dead: false, diedAt: null, cup: { ...fresh.cup, drained: 0 } };
        if (index >= 0) list[index] = merged;
        else list.push(merged);
    }

    const now = Date.now();
    for (const d of list) {
        d.createdAt ??= new Date(now).toISOString();
        d.cup.startSurface = birthSurface(d);          // 태어날 때의 물 높이 (수명 계산 기준)
        // 아무도 광장을 보지 않는 사이 생을 마친 담인
        if (!d.dead && lifeLeft(d, now) <= 0) {
            d.dead = true;
            d.diedAt = new Date(Date.parse(d.createdAt) + lifeSpan(d)).toISOString();
            markDead(d.id, d.diedAt).catch(quiet);
        }
    }

    return { list, freshId: fresh?.id ?? null };
}

/* ───────────────────────── 잔 만들기 ───────────────────────── */
const svgNS = "http://www.w3.org/2000/svg";
let uid = 0;

function makeCup(data) {
    const id = (name) => `plaza-${uid}-${name}`;
    uid += 1;

    const cup = data.cup;
    const stops = [...cup.waterStops].sort((a, b) => a.offset - b.offset);
    const stopTags = (list) => list.map((s) => `<stop offset="${s.offset}%" stop-color="${s.color}" />`).join("");

    const el = document.createElement("div");
    el.className = "plaza-cup";
    el.innerHTML = `
<svg viewBox="0 0 300 520" xmlns="${svgNS}">
  <defs>
    <path id="${id("shape")}" d="${cup.silhouette}" />
    <clipPath id="${id("clip")}" clipPathUnits="userSpaceOnUse"><use href="#${id("shape")}" /></clipPath>
    <linearGradient id="${id("body")}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#fff" stop-opacity=".04" />
      <stop offset=".60" stop-color="#fff" stop-opacity=".25" />
      <stop offset="1" stop-color="#fff" stop-opacity=".76" />
    </linearGradient>
    <linearGradient id="${id("rim")}">${stopTags(cup.rimStops)}</linearGradient>
    <linearGradient id="${id("water")}" class="plaza-water-fill" gradientUnits="userSpaceOnUse"
      x1="0" x2="0" y1="${cup.surface}" y2="${cup.bottom}">${stopTags(stops)}</linearGradient>
    <clipPath id="${id("wet")}" clipPathUnits="userSpaceOnUse"><path class="plaza-wet-shape" /></clipPath>
    <mask id="${id("dry")}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"
      x="0" y="0" width="300" height="520" mask-type="luminance">
      <rect x="0" y="0" width="300" height="520" fill="#fff" />
      <path class="plaza-dry-cut" fill="#000" />
    </mask>
  </defs>
  <use href="#${id("shape")}" fill="url(#${id("body")})" />
  <g clip-path="url(#${id("clip")})">
    <path class="plaza-cup-water" fill="url(#${id("water")})" opacity=".88" />
    <g class="plaza-cup-ice"></g>
    <g class="plaza-cup-foam"></g>
    <path d="${cup.rim}" fill="url(#${id("rim")})" />
  </g>
  <use href="#${id("shape")}" fill="none" stroke="#376473" stroke-width="1" vector-effect="non-scaling-stroke" />
</svg>
<span class="plaza-cup-name"></span>`;
    el.querySelector(".plaza-cup-name").textContent = data.name ?? "";
    cupLayer.append(el);

    const svg = el.querySelector("svg");
    const box = el.querySelector(`#${CSS.escape(id("shape"))}`).getBBox();
    const height = cup.bottom - cup.top;

    const c = {
        data, el, svg, box, stops,
        shape: el.querySelector(`#${CSS.escape(id("shape"))}`),
        waterPath: el.querySelector(".plaza-cup-water"),
        wetShape: el.querySelector(".plaza-wet-shape"),
        dryCut: el.querySelector(".plaza-dry-cut"),
        iceLayer: el.querySelector(".plaza-cup-ice"),
        foamLayer: el.querySelector(".plaza-cup-foam"),
        ice: [],
        foam: {
            files: (cup.foam?.files ?? []).filter((n) => Number.isFinite(n)),
            amount: Math.min(2, Math.max(0, Number(cup.foam?.amount ?? 1))),
            live: 0, next: 0
        },
        waterFill: el.querySelector(".plaza-water-fill"),
        startDepth: Math.max(1, cup.bottom - cup.startSurface),   // 태어날 때의 물 깊이
        depth: cup.bottom - cup.surface,                  // 지금 물 깊이 (시간이 지나고 움직일수록 줄어듦)
        left: 1,
        wave: waveOf(cup),
        x: 0, y: 0, vx: 0, vy: 0, w: 0, h: 0,
        heading: Math.random() * Math.PI * 2,
        wander: .6 + Math.random() * .8,
        phase: Math.random() * 10,
        lane: .25 + Math.random() * .7,
        tilt: 0, slosh: 0, sloshV: 0,
        trail: 0, acc: 0, lastStamp: null,
        drop: null,                                       // 풍덩 들어오는 중일 때의 상태
        visible: true
    };

    makeIce(c, id);
    return c;
}

/* ───────────────────────── 잔 속 얼음 ─────────────────────────
   잔 만들기에서 자리 잡은 얼음을 그대로 가져와, 물속 부분은 굴절로 조금 크게,
   물 밖 부분은 원래 크기로 그립니다. 뜬 얼음은 줄어드는 수면을 따라 내려갑니다. */
const REFRACTION = 1.22;
const iceAssets = new Map();

function iceAsset(asset) {
    if (!iceAssets.has(asset)) {
        iceAssets.set(asset, fetch(`./ice/${asset}.svg`)
            .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
            .catch(() => { iceAssets.delete(asset); return null; }));
    }
    return iceAssets.get(asset);
}

function paintIce(markup, { primary, first, last }) {
    if (!first || !last) return markup.replace(/#096a8e\b/gi, primary);
    const tint = `<defs><linearGradient id="ondam-ice-tint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${first}"/><stop offset="28%" stop-color="${primary}"/>
      <stop offset="72%" stop-color="${primary}"/><stop offset="100%" stop-color="${last}"/>
    </linearGradient></defs>`;
    return markup.replace(/#096a8e\b/gi, "url(#ondam-ice-tint)").replace("</svg>", `${tint}</svg>`);
}

function makeIce(c, id) {
    const list = Array.isArray(c.data.cup.ice) ? c.data.cup.ice : [];

    list.forEach((info, index) => {
        if (!Number.isFinite(info?.x) || !Number.isFinite(info?.y) || !(info?.size > 0)) return;

        const artId = id(`ice-${index}`);
        const group = document.createElementNS(svgNS, "g");
        group.setAttribute("visibility", "hidden");
        group.innerHTML = `
          <image id="${artId}" x="-50" y="-50" width="100" height="100" preserveAspectRatio="xMidYMid meet" />
          <g clip-path="url(#${id("wet")})"><g class="wet"><use href="#${artId}" /></g></g>
          <g mask="url(#${id("dry")})"><g class="dry"><use href="#${artId}" /></g></g>`;
        c.iceLayer.append(group);

        const piece = {
            ...info,
            group,
            wet: group.querySelector(".wet"),
            dry: group.querySelector(".dry"),
            phase: index * 2.399 + Math.random(),
            y: info.y,
            life: iceLife(info.speed),
            gone: false
        };
        c.ice.push(piece);

        iceAsset(info.asset).then((markup) => {
            if (!markup) return;
            const painted = paintIce(markup, { primary: info.primary ?? "#096a8e", first: info.first, last: info.last });
            group.querySelector("image").setAttribute("href",
                `data:image/svg+xml;charset=utf-8,${encodeURIComponent(painted)}`);
            group.removeAttribute("visibility");
        });
    });
}

// 얼음은 태어난 뒤 녹는 속도에 맞춰 점점 작아지면서 수면 위로 떠오르다가 사라집니다.
function drawIce(c, surface, slope, seconds) {
    const bottom = c.data.cup.bottom;
    const born = Date.parse(c.data.createdAt) || Date.now();
    const age = Date.now() - born;

    for (const p of c.ice) {
        if (p.gone) continue;
        const left = Math.max(0, 1 - age / p.life);       // 1 = 그대로, 0 = 다 녹음
        if (left <= 0) {
            p.gone = true;
            p.group.remove();
            continue;
        }

        const melt = 1 - left;
        const size = p.size * (.18 + .82 * Math.pow(left, .8));
        const local = surface + (p.x - 150) * slope;
        const floatY = local + Math.max(1.4, size * .1);
        // 가라앉은 얼음도 녹을수록 가벼워져 수면으로 올라옴 (다 녹기 전에 수면에 닿음)
        const m = Math.min(1, melt * 1.7);
        const k = p.floating ? 1 : m * m * (3 - 2 * m);
        const deepY = Math.max(p.y, local + p.float);

        let y = deepY + (floatY - deepY) * k;
        y += Math.sin(seconds * (1.4 * k + .9 * (1 - k)) + p.phase) * (Math.min(1.6, size * .05) * k + .5 * (1 - k));
        let angle = p.angle + (Math.atan(slope) * .7 + Math.sin(seconds * 1.1 + p.phase) * .05) * k
            + Math.sin(seconds * .8 + p.phase) * .02 * (1 - k);
        y = Math.min(y, bottom - size * .42);

        const scale = size / 100;
        const t = `translate(${p.x} ${y.toFixed(1)}) rotate(${(angle * 180 / Math.PI).toFixed(1)})`;
        p.wet.setAttribute("transform", `${t} scale(${(scale * REFRACTION).toFixed(3)})`);
        p.dry.setAttribute("transform", `${t} scale(${scale.toFixed(3)})`);
        // 마지막에는 투명해지며 사라짐
        p.group.setAttribute("opacity", Math.min(1, left / .12).toFixed(3));
    }
}

/* ───────────────────────── 잔 속 물거품 ─────────────────────────
   잔 만들기에서 고른 생각(물거품)들이 잔 속에서 계속 피어올랐다 사라집니다. */
const FOAM_MAX = [3, 7, 12];
const FOAM_EVERY = [1100, 560, 300];

function foamSpot(c, surface) {
    const { bottom } = c.data.cup;
    const width = c.data.cup.width ?? c.box.width;
    const safeTop = surface + 3 + c.wave.amp;
    const depth = bottom - surface;
    const endY = bottom - depth * .08;
    if (depth <= 8) return null;

    const inside = (x, y, pad) => {
        for (let k = 0; k < 12; k += 1) {
            const a = k / 12 * Math.PI * 2;
            try {
                if (!c.shape.isPointInFill(new DOMPoint(x + Math.cos(a) * pad, y + Math.sin(a) * pad))) return false;
            } catch { return true; }
        }
        return true;
    };

    for (let attempt = 0; attempt < 16; attempt += 1) {
        const size = Math.min(16 + Math.random() * 28, (endY - safeTop) * .7, width * .48);
        if (size < 6) return null;
        const half = size * .52 + 2;
        const startY = safeTop + half;
        if (startY >= endY) continue;

        const x = 150 - width / 2 + Math.random() * width;
        const y = startY + Math.random() * (endY - startY);
        const drift = (Math.random() - .5) * 9;
        const rise = Math.min(13 + Math.random() * 24, y - half - safeTop);
        if (rise < 0) continue;

        const pad = size * .52 + 1.5;
        if (inside(x, y, pad) && inside(x + drift, y - rise, pad)) return { x, y, size, drift, rise };
    }
    return null;
}

function spawnFoam(c, surface) {
    const f = c.foam;
    const spot = foamSpot(c, surface);
    if (!spot) return;

    const { x, y, size, drift, rise } = spot;
    const file = f.files[Math.floor(Math.random() * f.files.length)];
    const node = document.createElementNS(svgNS, "g");
    const image = document.createElementNS(svgNS, "image");
    node.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    image.setAttribute("href", `./foam/${file}.svg`);
    image.setAttribute("x", -size / 2);
    image.setAttribute("y", -size / 2);
    image.setAttribute("width", size);
    image.setAttribute("height", size);
    node.append(image);
    c.foamLayer.append(node);
    f.live += 1;

    const done = () => { node.remove(); f.live -= 1; };

    if (motion.matches) {
        image.setAttribute("opacity", ".86");
        node.dataset.still = "1";
        return;
    }

    image.style.transformOrigin = "0px 0px";
    const animation = image.animate([
        { opacity: 0, transform: "translate(0px, 2px) scale(.55)" },
        { opacity: .94, transform: "translate(0px, -3px) scale(.93)", offset: .22 },
        { opacity: .82, transform: `translate(${drift * .6}px, ${-rise * .68}px) scale(1.04)`, offset: .72 },
        { opacity: 0, transform: `translate(${drift}px, ${-rise}px) scale(.8)` }
    ], { duration: 1450 + Math.random() * 1050, easing: "ease-in-out", fill: "both" });
    animation.onfinish = done;
}

function updateFoam(c, surface, now) {
    const f = c.foam;
    if (!f.files.length || !c.visible || c.drop?.stage === "wait" || c.drop?.stage === "fall") return;

    if (motion.matches) {
        if (!f.live) for (let i = 0; i < FOAM_MAX[f.amount]; i += 1) spawnFoam(c, surface);
        return;
    }
    if (now < f.next || f.live >= FOAM_MAX[f.amount]) return;
    f.next = now + FOAM_EVERY[f.amount] * (.7 + Math.random() * .6);
    spawnFoam(c, surface);
}

// 화면 크기에 맞춰 잔 크기를 정합니다. (잔 그림 높이 기준)
let unit = 1;

function sizeCups() {
    unit = Math.max(78, Math.min(128, view.h * .15)) / 300;
    for (const c of cups) sizeCup(c);
}

function sizeCup(c) {
    {
        const svgW = 300 * unit;
        c.svg.setAttribute("width", svgW);
        c.svg.setAttribute("height", 520 * unit);
        // svg 위아래·좌우 빈 공간을 빼고 잔 부분만 차지하게
        c.svg.style.margin = `${-c.box.y * unit}px ${-(300 - c.box.x - c.box.width) * unit}px ` +
            `${-(520 - c.box.y - c.box.height) * unit}px ${-c.box.x * unit}px`;
        c.w = c.box.width * unit;
        c.h = c.box.height * unit;
        c.el.style.width = `${c.w}px`;
        c.el.style.height = `${c.h}px`;
    }
}

const cups = [];          // 지금 광장에 떠 있는 잔들 (저장소에서 불러오면 채워짐)
let fresh = null;        // 방금 태어난 담인의 잔

// 이미 있던 잔들은 광장 곳곳에 흩어 놓습니다.
function scatter() {
    const others = cups.filter((c) => c !== fresh);
    const cols = Math.max(1, Math.ceil(Math.sqrt(others.length * world.w / world.h)));
    const rows = Math.max(1, Math.ceil(others.length / cols));

    others.forEach((c, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        c.x = (col + .5 + (Math.random() - .5) * .6) / cols * world.w;
        c.y = (row + .5 + (Math.random() - .5) * .5) / rows * world.h;
    });
}

/* ───────────────────────── 퐁당: 방금 태어난 담인 ─────────────────────────
   잔 광장은 물속입니다. 잔에 얼음을 떨어뜨렸을 때처럼, 새 잔이 위에서 쑥 들어와
   물의 저항에 점점 느려지며 가라앉고, 살짝 더 내려갔다가 둥실 떠올라 자리를 잡습니다.
   움직이는 동안 잔 뒤로 기포가 보글보글 올라옵니다. */
// follow: 화면을 광장 가운데로 옮겨서 보여 줄지 (다른 사람이 만든 잔은 지금 보는 곳에 그대로 떨어짐)
function startDrop(c, delay, { follow = true } = {}) {
    if (follow) lookAt(world.w / 2, world.h / 2, true);
    c.x = cam.x + view.w * (follow ? .5 : .25 + Math.random() * .5);
    c.y = cam.y - c.h * .7;                                // 화면 위에서 들어옴
    c.vx = 0;
    c.vy = 0;
    c.tilt = -12;
    c.drop = {
        stage: "wait",
        until: performance.now() + (motion.matches ? 0 : delay),
        landY: cam.y + view.h * .5,
        homeX: c.x,
        bubbleAt: 0
    };
    c.el.style.visibility = "hidden";
}

// 마우스 물거품과 같은 기포 (화면 좌표)
function bubble(x, y, size) {
    const node = document.createElement("span");
    const duration = 900 + Math.random() * 700;
    node.className = "ondam-cursor-bubble";
    node.setAttribute("aria-hidden", "true");
    node.style.setProperty("--bubble-x", `${x}px`);
    node.style.setProperty("--bubble-y", `${y}px`);
    node.style.setProperty("--bubble-size", `${size}px`);
    node.style.setProperty("--bubble-drift", `${Math.random() * 30 - 15}px`);
    node.style.setProperty("--bubble-duration", `${duration}ms`);
    node.style.zIndex = "2";
    document.body.append(node);
    setTimeout(() => node.remove(), duration + 100);
}

// 잔 둘레(주로 입구 쪽)에서 기포가 올라옴
function cupBubbles(c, count) {
    if (motion.matches) return;
    for (let i = 0; i < count; i += 1) {
        const x = c.x - cam.x + (Math.random() - .5) * c.w * 1.1;
        const y = c.y - cam.y - c.h * (.15 + Math.random() * .4);
        bubble(x, y, 3 + Math.random() * 7);
    }
}

function endDrop(c) {
    c.drop = null;
}

function updateDrop(c, now) {
    const d = c.drop;

    if (d.stage === "wait") {
        if (now < d.until) return;
        d.stage = "sink";
        d.start = now;
        d.until = now + 3200;
        c.vy = 10;                                         // 물속으로 쑥 들어온 빠르기
        c.el.style.visibility = "";
        cupBubbles(c, 10);                                 // 들어오며 딸려 온 공기
    }

    const t = (now - d.start) / 1000;

    // 물의 저항으로 점점 느려지고, 부력으로 자리 근처에서 둥실 멈춤
    c.vy += (d.landY - c.y) * .0032;
    c.vy *= .962;
    c.y += c.vy;

    // 가라앉는 얼음처럼 좌우로 살랑, 기울기도 흔들리다 잦아듦
    const settle = Math.exp(-t * 1.1);
    c.x = d.homeX + Math.sin(t * 3.2) * c.w * .12 * settle;
    c.tilt = Math.sin(t * 3.2 + .8) * 12 * settle;

    // 움직이는 빠르기만큼 기포
    const speed = Math.abs(c.vy);
    if (!motion.matches && speed > .6 && now > d.bubbleAt) {
        d.bubbleAt = now + Math.max(45, 260 - speed * 22);
        cupBubbles(c, speed > 4 ? 2 : 1);
    }

    // 지나가는 길의 물이 살짝 일렁이고 물색이 옅게 남음
    if (speed > 1) {
        c.acc += speed;
        if (c.acc > 26) {
            c.acc = 0;
            stir(toGridX(c.x), toGridY(c.y), 0, -c.vy * .05, .35, Math.max(3, c.w / world.w * gridW * .4));
            c.trail += 18;
            addDyeBlob(c, { alpha: .28 });
        }
    }

    if (now > d.until && speed < .12) endDrop(c);
}

/* ───────────────────────── 생을 마침 ─────────────────────────
   잔 만들기에서 담인이 생성될 때처럼, 아래에서부터 스르륵 지워지며 작은 빛 알갱이가 흩어지고
   잔에 남아 있던 물빛은 광장의 물로 풀려 돌아갑니다. */
// remote: 다른 기기에서 이미 생을 마쳤다고 알려 온 경우 (다시 저장하지 않음)
function die(c, { remote = false } = {}) {
    c.dying = true;
    c.left = 0;
    c.data.dead = true;
    c.data.diedAt ??= new Date().toISOString();
    if (picked === c) closeCard();
    if (held === c) held = null;
    if (!remote) markDead(c.data.id, c.data.diedAt).catch(quiet);

    // 세계의 물로 돌아감: 물빛이 광장에 퍼지고 잔잔한 파장
    for (let i = 0; i < 5; i += 1) {
        c.trail += 60;
        const angle = Math.random() * Math.PI * 2;
        addDyeBlob(c, { x: c.x + Math.cos(angle) * c.w * .3, y: c.y + Math.sin(angle) * c.w * .2, big: true, alpha: .3, size: .9 });
    }
    stir(toGridX(c.x), toGridY(c.y + c.h * .2), 0, 0, 1.2, Math.max(4, c.w / world.w * gridW * .6));

    const finish = () => {
        c.el.remove();
        cups.splice(cups.indexOf(c), 1);
    };
    if (motion.matches) { finish(); return; }

    const svg = c.svg;
    const box = c.box;
    const ns = svgNS;
    const make = (tag, attrs) => {
        const node = document.createElementNS(ns, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        return node;
    };
    const key = `fade-${Math.random().toString(36).slice(2, 8)}`;

    const gradient = make("linearGradient", { id: `${key}-g`, gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: box.y + box.height, y2: box.y + box.height + 48 });
    gradient.append(make("stop", { offset: "0%", "stop-color": "white" }), make("stop", { offset: "36%", "stop-color": "#ddd" }), make("stop", { offset: "100%", "stop-color": "black" }));
    const mask = make("mask", { id: `${key}-m`, maskUnits: "userSpaceOnUse", maskContentUnits: "userSpaceOnUse", "mask-type": "luminance", x: -4, y: -4, width: 308, height: 528 });
    mask.append(make("rect", { x: -4, y: -4, width: 308, height: 528, fill: `url(#${key}-g)` }));
    svg.querySelector("defs").append(gradient, mask);

    const art = make("g", { mask: `url(#${key}-m)` });
    art.append(...[...svg.children].filter((n) => n.localName !== "defs"));
    const sparkles = make("g", {});
    svg.append(art, sparkles);

    // 잔 안쪽에 작은 빛 알갱이
    const dots = [];
    for (let row = 0; row < 60; row += 1) {
        for (let col = 0; col < 18; col += 1) {
            const x = box.x + (col + Math.random()) / 18 * box.width;
            const y = box.y + (row + Math.random()) / 60 * box.height;
            if (!c.shape.isPointInFill(new DOMPoint(x, y))) continue;
            const dot = make("circle", { r: (.5 + Math.random() ** 2 * 1.4).toFixed(2), fill: col % 3 === 0 ? "#c5f0fb" : "#fff", opacity: 0 });
            sparkles.append(dot);
            dots.push({ dot, x, y, drift: (Math.random() - .5) * 28, lift: 8 + Math.random() * 23 });
        }
    }

    const duration = 1850, feather = 68, started = performance.now();
    c.el.querySelector(".plaza-cup-name")?.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 900, fill: "forwards" });

    function step(time) {
        const progress = Math.min(1, (time - started) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        const front = box.y + box.height + 8 - eased * (box.height + feather + 16);
        gradient.setAttribute("y1", front.toFixed(1));
        gradient.setAttribute("y2", (front + feather).toFixed(1));

        for (const d of dots) {
            const a = (d.y - front) / 92;
            if (a <= 0 || a >= 1) { d.dot.setAttribute("opacity", 0); continue; }
            d.dot.setAttribute("cx", (d.x + d.drift * a).toFixed(1));
            d.dot.setAttribute("cy", (d.y - d.lift * a).toFixed(1));
            d.dot.setAttribute("opacity", (Math.sin(a * Math.PI) * .6).toFixed(3));
        }

        if (progress < 1) requestAnimationFrame(step);
        else finish();
    }
    requestAnimationFrame(step);
}

/* ───────────────────────── 담인 정보 카드 ─────────────────────────
   담인을 누르면 머리 위에 이름, 성격·기질 한 문장, 남은 생 게이지가 뜹니다. */
const card = document.createElement("div");
card.className = "plaza-card";
card.hidden = true;
card.setAttribute("role", "status");
card.innerHTML = `
  <p class="plaza-card-name"></p>
  <p class="plaza-card-text"></p>
  <span class="plaza-card-gauge" aria-hidden="true"><i></i></span>`;
fxLayer.after(card);
const cardName = card.querySelector(".plaza-card-name");
const cardText = card.querySelector(".plaza-card-text");
const cardFill = card.querySelector(".plaza-card-gauge i");
let picked = null;

const traitForms = {
    이성적: ["이성적이고", "이성적인"],
    감성적: ["감성적이고", "감성적인"],
    도전적: ["도전적이고", "도전적인"]
};
const temperamentForms = {
    추진성: ["추진적이고", "추진적인"],
    활동성: ["활동적이고", "활동적인"],
    안정성: ["안정적이고", "안정적인"],
    민감성: ["민감하고", "민감한"]
};

// ["이성적","감성적"] → "이성적이고 감성적인"
function joinForms(words, forms) {
    return words.map((w, i) => forms[w][i === words.length - 1 ? 1 : 0]).join(" ");
}

function describe(data) {
    const traits = [...new Set((data.record?.personality ?? "").match(/이성적|감성적|도전적/g) ?? [])];
    const temps = [...new Set((data.record?.temperament ?? "").match(/추진성|활동성|안정성|민감성/g) ?? [])];
    const parts = [];
    if (traits.length) parts.push(`${joinForms(traits, traitForms)} 성격에`);
    if (temps.length) parts.push(`${joinForms(temps, temperamentForms)} 기질을 타고났다.`);
    return parts.join("\n");
}

function openCard(c) {
    picked = c;
    cardName.textContent = `이름: ${c.data.name ?? ""}`;
    cardText.textContent = describe(c.data);
    const stops = c.stops;
    cardFill.style.background = stops.length === 1
        ? stops[0].color
        : `linear-gradient(90deg, ${stops.map((s) => `${s.color} ${s.offset}%`).join(", ")})`;
    card.hidden = false;
    card.classList.remove("is-open");
    void card.offsetWidth;
    card.classList.add("is-open");
    placeCard();
}

function closeCard() {
    picked = null;
    card.hidden = true;
}

// 카드는 잔 머리 위를 따라다님
function placeCard() {
    if (!picked) return;
    if (!cups.includes(picked)) { closeCard(); return; }
    const cupX = picked.x - cam.x;
    const y = picked.y - cam.y - picked.h / 2 - 12;
    // 화면 가장자리에서는 카드가 잘리지 않게 안쪽으로 밀고, 꼬리만 잔을 가리키게
    const half = card.offsetWidth / 2;
    const x = Math.min(Math.max(cupX, half + 10), view.w - half - 10);
    card.style.setProperty("--tail", `${(cupX - x).toFixed(1)}px`);
    card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    cardFill.style.width = `${(picked.left * 100).toFixed(2)}%`;
}

/* ───────────────────────── 마우스 / 터치 ───────────────────────── */
let held = null;
let press = null;              // 누른 순간 (잔을 '눌렀는지' '끌었는지' 구분)
let holdOffset = { x: 0, y: 0 };
let pointer = null;            // 누르고 있는 동안 (광장 좌표)
let pointerScreen = null;      // 화면 좌표

const toWorld = (event) => ({ x: cam.x + event.clientX, y: cam.y + event.clientY });

function cupAt(x, y) {
    return [...cups].sort((a, b) => b.y - a.y).find((c) =>
        !c.drop && !c.dying && Math.abs(x - c.x) < c.w / 2 + 6 && Math.abs(y - c.y) < c.h / 2 + 6);
}

canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    const p = toWorld(event);
    pointer = p;
    pointerScreen = { x: event.clientX, y: event.clientY };

    const hit = cupAt(p.x, p.y);
    press = { x: event.clientX, y: event.clientY, at: performance.now(), cup: hit };
    if (!hit) closeCard();
    if (hit) {
        held = hit;
        holdOffset = { x: hit.x - p.x, y: hit.y - p.y };
        addDyeBlob(hit, { big: true });
        stir(toGridX(p.x), toGridY(p.y), 0, 0, 1.4, 4);
    } else {
        stir(toGridX(p.x), toGridY(p.y), 0, 0, 1.5);
    }
    canvas.classList.add("is-dragging");
});

canvas.addEventListener("pointermove", (event) => {
    const now = toWorld(event);
    pointerScreen = { x: event.clientX, y: event.clientY };

    if (!pointer) {
        canvas.classList.toggle("is-over-cup", Boolean(cupAt(now.x, now.y)));
        if (event.pointerType === "mouse") stir(toGridX(now.x), toGridY(now.y), 0, 0, .08);
        return;
    }

    const dx = (now.x - pointer.x) / world.w * gridW;
    const dy = -(now.y - pointer.y) / world.h * gridH;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
    const strength = held ? .14 : .38;
    const push = held ? .5 : 1;

    for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        stir(toGridX(pointer.x + (now.x - pointer.x) * t), toGridY(pointer.y + (now.y - pointer.y) * t),
            dx / steps * push, dy / steps * push, strength);
    }
    pointer = now;
});

function release(event) {
    // 잔을 끌지 않고 톡 눌렀으면 정보 카드를 열고 닫음
    if (press?.cup && event?.type === "pointerup" &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6 &&
        performance.now() - press.at < 450) {
        if (picked === press.cup) closeCard();
        else openCard(press.cup);
    }
    press = null;
    // 끌고 다녀서 줄어든 물 양을 저장
    if (held) setDrained(held.data.id, held.data.cup.drained ?? 0).catch(quiet);
    pointer = null;
    pointerScreen = null;
    held = null;
    canvas.classList.remove("is-dragging");
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

// 마우스 휠 / 트랙패드로 광장 둘러보기
window.addEventListener("wheel", (event) => {
    if (event.target.closest?.(".plaza-nav")) return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 32 : 1;
    let dx = event.deltaX * scale, dy = event.deltaY * scale;
    if (event.shiftKey && !dx) { dx = dy; dy = 0; }
    cam.tx += dx;
    cam.ty += dy;
    clampCamera();
}, { passive: false });

// 방향키로 둘러보기
window.addEventListener("keydown", (event) => {
    const step = 90;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move || event.target.closest?.("input, textarea")) return;
    event.preventDefault();
    cam.tx += move[0];
    cam.ty += move[1];
    clampCamera();
});

/* ───────────────────────── 지도 ─────────────────────────
   둥근 유리 카드 안에 광장 전체를 물빛으로 그리고,
   잔은 물색 점, 지금 보고 있는 곳은 부드러운 영역 + 가운데 동그란 표시로 보여 줍니다. */
let mapScale = 1;     // 캔버스 픽셀 / CSS 픽셀

function sizeMap() {
    mapCanvas.style.aspectRatio = `${world.w} / ${world.h}`;
    mapScale = Math.min(window.devicePixelRatio || 1, 2);
    const rect = mapCanvas.getBoundingClientRect();
    mapCanvas.width = Math.max(1, Math.round(rect.width * mapScale));
    mapCanvas.height = Math.max(1, Math.round(rect.height * mapScale));
}

function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function drawMap(seconds) {
    const W = mapCanvas.width, H = mapCanvas.height;
    const px = mapScale;
    const sx = W / world.w, sy = H / world.h;
    const ctx = mapCtx;
    ctx.clearRect(0, 0, W, H);

    // 물빛 바탕 (광장 배경과 같은 결: 위는 밝고 아래로 갈수록 깊은 물색)
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, "rgba(214, 242, 247, .78)");
    sea.addColorStop(.55, "rgba(150, 218, 236, .72)");
    sea.addColorStop(1, "rgba(70, 178, 214, .74)");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * .7, H * .15, 0, W * .7, H * .15, W * .7);
    glow.addColorStop(0, "rgba(255, 255, 255, .45)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 광장을 천천히 도는 물길 (잔들이 흘러가는 길)
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, .55)";
    ctx.lineWidth = 1 * px;
    ctx.setLineDash([2 * px, 4 * px]);
    ctx.lineDashOffset = -seconds * 6 * px;
    for (const k of [.44, .27]) {
        ctx.beginPath();
        ctx.ellipse(W / 2, H / 2, W * k, H * k, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();

    // 지금 보고 있는 영역: 둥근 모서리의 옅은 빛
    const vx = cam.x * sx, vy = cam.y * sy, vw = view.w * sx, vh = view.h * sy;
    ctx.fillStyle = "rgba(255, 255, 255, .26)";
    roundRect(ctx, vx, vy, vw, vh, 8 * px);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, .85)";
    ctx.lineWidth = 1 * px;
    roundRect(ctx, vx + .5 * px, vy + .5 * px, vw - px, vh - px, 8 * px);
    ctx.stroke();

    // 잔: 물색 점 + 흰 테두리
    for (const c of cups) {
        if (c.drop?.stage === "wait") continue;
        const x = c.x * sx, y = c.y * sy;
        const r = Math.max(2.4 * px, Math.min(4.2 * px, c.w * sx * .4));

        const grad = ctx.createLinearGradient(0, y - r, 0, y + r);
        c.stops.forEach((st) => grad.addColorStop(Math.min(1, Math.max(0, st.offset / 100)), st.color));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, .95)";
        ctx.lineWidth = 1 * px;
        ctx.stroke();

        // 방금 태어난 담인: 잠깐 동안 퍼지는 물결 표시
        if (c === fresh && seconds - startSeconds < 14) {
            const pulse = (seconds * .7) % 1;
            ctx.strokeStyle = `rgba(255, 255, 255, ${((1 - pulse) * .9).toFixed(3)})`;
            ctx.lineWidth = 1.2 * px;
            ctx.beginPath();
            ctx.arc(x, y, r + (2 + pulse * 9) * px, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    // 현재 위치: 가운데 동그란 표시 (은은하게 숨쉬는 테두리)
    const cx = vx + vw / 2, cy = vy + vh / 2;
    const breathe = (Math.sin(seconds * 2.2) + 1) / 2;
    ctx.fillStyle = `rgba(255, 255, 255, ${(.22 + breathe * .18).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, (7 + breathe * 3) * px, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, 4.6 * px, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1b7c9c";
    ctx.beginPath();
    ctx.arc(cx, cy, 2.8 * px, 0, Math.PI * 2);
    ctx.fill();
}

let mapDragging = false;

function mapMove(event) {
    const rect = mapCanvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * world.w;
    const y = (event.clientY - rect.top) / rect.height * world.h;
    lookAt(x, y);
}

mapBox.addEventListener("pointerdown", (event) => {
    mapDragging = true;
    mapBox.setPointerCapture(event.pointerId);
    mapMove(event);
});
mapBox.addEventListener("pointermove", (event) => { if (mapDragging) mapMove(event); });
mapBox.addEventListener("pointerup", () => { mapDragging = false; });
mapBox.addEventListener("pointercancel", () => { mapDragging = false; });

/* ───────────────────────── 잔 움직임 ───────────────────────── */
function moveCups(seconds, now) {
    const cell = world.w / gridW;

    // 잔을 끌고 화면 가장자리로 가면 광장이 그쪽으로 따라 움직임
    if (held && pointerScreen) {
        const edge = 70, speed = 9;
        if (pointerScreen.x < edge) cam.tx -= speed * (1 - pointerScreen.x / edge);
        if (pointerScreen.x > view.w - edge) cam.tx += speed * (1 - (view.w - pointerScreen.x) / edge);
        if (pointerScreen.y < edge) cam.ty -= speed * (1 - pointerScreen.y / edge);
        if (pointerScreen.y > view.h - edge) cam.ty += speed * (1 - (view.h - pointerScreen.y) / edge);
        clampCamera();
    }

    for (const c of cups) {
        if (c.drop) { updateDrop(c, now); continue; }

        if (c === held && pointerScreen) {
            const tx = cam.x + pointerScreen.x + holdOffset.x;
            const ty = cam.y + pointerScreen.y + holdOffset.y;
            c.vx += ((tx - c.x) * .2 - c.vx) * .5;
            c.vy += ((ty - c.y) * .2 - c.vy) * .5;
        } else {
            const cur = currentAt(c.x, c.y, c.lane);
            c.vx += (cur.x - c.vx) * .012;
            c.vy += (cur.y - c.vy) * .012;

            c.heading += Math.sin(seconds * .3 + c.phase) * .01 + (Math.random() - .5) * .02;
            c.vx += Math.cos(c.heading) * .003 * c.wander;
            c.vy += Math.sin(c.heading) * .002 * c.wander;

            const f = flowAt(c.x, c.y);
            c.vx += f.x * cell * .018;
            c.vy += f.y * cell * .018;

            c.vx *= .99;
            c.vy *= .99;
        }

        // 광장 가장자리에서는 부드럽게 되돌아옴
        const mx = c.w / 2 + 16, my = c.h / 2 + 16;
        if (c.x < mx) c.vx += (mx - c.x) * .004;
        if (c.x > world.w - mx) c.vx -= (c.x - world.w + mx) * .004;
        if (c.y < my) c.vy += (my - c.y) * .004;
        if (c.y > world.h - my - 20) c.vy -= (c.y - world.h + my + 20) * .004;
    }

    // 서로 겹치지 않게 (잔 모양 상자 + 이름표 자리)
    for (let i = 0; i < cups.length; i += 1) {
        for (let j = i + 1; j < cups.length; j += 1) {
            const a = cups[i], b = cups[j];
            if (a.drop || b.drop) continue;
            const dx = b.x - a.x, dy = b.y - a.y;

            const far = Math.hypot(dx, dy) || 1;
            const spread = 240 * unit * 3.3;
            if (far < spread && a !== held && b !== held) {
                const f = (1 - far / spread) * .012;
                a.vx -= dx / far * f; a.vy -= dy / far * f;
                b.vx += dx / far * f; b.vy += dy / far * f;
            }

            const ox = (a.w + b.w) / 2 + 22 - Math.abs(dx);
            const oy = (a.h + b.h) / 2 + 26 - Math.abs(dy);
            if (ox <= 0 || oy <= 0) continue;
            const wa = a === held ? 0 : b === held ? 1 : .5;
            const wb = b === held ? 0 : a === held ? 1 : .5;
            if (ox < oy) {
                const sx = Math.sign(dx || 1), m = ox * .18;
                a.x -= m * wa * sx; b.x += m * wb * sx;
                a.vx -= .05 * sx * wa; b.vx += .05 * sx * wb;
            } else {
                const sy = Math.sign(dy || 1), m = oy * .18;
                a.y -= m * wa * sy; b.y += m * wb * sy;
                a.vy -= .05 * sy * wa; b.vy += .05 * sy * wb;
            }
        }
    }

    for (const c of cups) {
        if (!c.drop) {
            const speed = Math.hypot(c.vx, c.vy);
            const max = c === held ? 40 : 6;
            if (speed > max) { c.vx *= max / speed; c.vy *= max / speed; }
            c.x += c.vx;
            c.y += c.vy;
            c.x = Math.min(Math.max(c.x, c.w / 2 + 4), world.w - c.w / 2 - 4);
            c.y = Math.min(Math.max(c.y, c.h / 2 + 4), world.h - c.h / 2 - 24);

            if (c === held || speed > 1.5) injectDye(c, speed);
            else c.lastStamp = null;

            // 많이 움직일수록 잔 속 물이 조금씩 더 줄어듦 (끌고 다닐 때)
            // 세게 흔들어도 한 번에 많이 줄지 않게 빠르기에 상한을 둡니다.
            if (c === held && speed > .5) {
                const height = c.data.cup.bottom - c.data.cup.top;
                c.data.cup.drained = (c.data.cup.drained ?? 0) + Math.min(speed, 8) * height * .000005 / c.startDepth;
            }

            // 정보 카드를 보는 동안은 천천히
            if (c === picked && c !== held) { c.vx *= .94; c.vy *= .94; }
        }

        const bob = c.drop ? 0 : Math.sin(seconds * 1.1 + c.phase) * 2.2;
        const sway = Math.sin(seconds * .8 + c.phase * 1.7) * 1.6;
        const targetTilt = Math.max(-10, Math.min(10, c.vx * 2.2)) + sway;
        if (!c.drop) c.tilt += (targetTilt - c.tilt) * .08;   // 가라앉는 중에는 updateDrop이 기울기를 정함

        c.sloshV += (-c.tilt * .9 - c.slosh) * .05 - c.sloshV * .06;
        c.slosh += c.sloshV;

        // 화면에 보이는 잔만 그림
        const sx = c.x - cam.x, sy = c.y - cam.y;
        const visible = sx > -c.w * 2 && sx < view.w + c.w * 2 && sy > -c.h * 2 && sy < view.h + c.h * 2;
        if (visible !== c.visible) {
            c.visible = visible;
            c.el.style.display = visible ? "" : "none";
        }
        if (visible) {
            c.el.style.transform =
                `translate(${(sx - c.w / 2).toFixed(1)}px, ${(sy - c.h / 2 + bob).toFixed(1)}px) rotate(${c.tilt.toFixed(2)}deg)`;
        }
    }

    // 아래쪽 잔이 앞에 보이게
    [...cups].sort((a, b) => a.y - b.y).forEach((c, i) => { c.el.style.zIndex = i; });
}

function drawCupWater(seconds) {
    const now = Date.now();

    for (const c of [...cups]) {
        // 남은 생만큼 물이 남아 있고, 물이 다 사라지면 생을 마침
        if (!c.dying) {
            c.left = lifeLeft(c.data, now);
            c.depth = c.startDepth * c.left;
            if (c.left <= 0 && !c.drop) { die(c); continue; }
        }
        if (!c.visible) continue;
        const surface = c.data.cup.bottom - c.depth;
        // 잔이 기울어도 수면은 수평에 가깝게
        const slope = Math.tan((-c.tilt + c.slosh * .35) * Math.PI / 180) * .9;
        // 파동은 만들 때 고른 그대로, 끌거나 부딪힐 때만 잠깐 더 출렁임
        const slosh = Math.min(4, Math.abs(c.sloshV) * 6);
        let d = "";
        for (let x = 0; x <= 300; x += 6) {
            const y = surface + (x - 150) * slope + waveY(c.wave, x, seconds * 1000, c.phase)
                + Math.sin((x - 150) / 70 * Math.PI * 2 + seconds * 2.2 + c.phase) * slosh;
            d += `${x ? "L" : "M"}${x} ${y.toFixed(1)} `;
        }
        const water = `${d}V520 H0 Z`;
        c.waterPath.setAttribute("d", water);
        c.waterFill.setAttribute("y1", surface.toFixed(1));
        c.data.cup.surface = surface;

        if (c.ice.length) {
            c.wetShape.setAttribute("d", water);
            c.dryCut.setAttribute("d", water);
            drawIce(c, surface, slope, seconds);
        }
        updateFoam(c, surface, performance.now());
    }
}

/* ───────────────────────── 매 프레임 ───────────────────────── */
function frame(time) {
    const seconds = time / 1000;
    const calm = motion.matches;

    // 카메라는 목표 위치로 부드럽게
    cam.x += (cam.tx - cam.x) * (calm ? 1 : .18);
    cam.y += (cam.ty - cam.y) * (calm ? 1 : .18);

    if (!calm) {
        ambient(seconds);
        simulate();
    }
    moveCups(calm ? 0 : seconds, time);
    drawCupWater(calm ? 0 : seconds);

    if (updateDye()) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, dyeTexture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dyeSmooth);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, flowTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gridW, gridH, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

    gl.uniform4f(u.view, cam.x / world.w, cam.y / world.h, view.w / world.w, view.h / world.h);
    gl.uniform1f(u.aspect, world.w / world.h);
    gl.uniform2f(u.dyeSize, dye.width, dye.height);
    gl.uniform1f(u.time, calm ? 0 : seconds);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    drawMap(seconds);
    placeCard();
    requestAnimationFrame(frame);
}

/* ───────────────────────── 시작 / 화면 크기 바뀜 ───────────────────────── */
window.addEventListener("resize", () => {
    const oldW = world.w, oldH = world.h;
    const centerX = (cam.x + view.w / 2) / oldW, centerY = (cam.y + view.h / 2) / oldH;

    measure();
    resizeCanvas();
    makeGrid();
    sizeDye();
    sizeCups();
    sizeMap();

    for (const c of cups) {
        c.x *= world.w / oldW;
        c.y *= world.h / oldH;
        if (c.drop) { c.drop.landY *= world.h / oldH; c.drop.homeX *= world.w / oldW; }
    }
    lookAt(centerX * world.w, centerY * world.h, true);
});

resizeCanvas();
makeGrid();
sizeDye();
sizeCups();
sizeMap();
requestAnimationFrame(frame);       // 물은 바로 움직이고, 잔들은 불러오는 대로 나타남

// 방금 태어난 담인이 풍덩 들어올 시각 (파란 물이 걷히는 연출에 맞춰)
const dropAt = performance.now() + (revealing ? REVEAL_HOLD + REVEAL_LIFT * .62 : 750);

async function boot() {
    const { list, freshId } = await loadDamins();
    for (const d of list) {
        if (d.dead) continue;
        const c = makeCup(d);
        sizeCup(c);
        cups.push(c);
    }
    fresh = cups.find((c) => c.data.id === freshId) ?? null;
    scatter();
    if (fresh) startDrop(fresh, Math.max(0, dropAt - performance.now()));

    // 다른 사람이 만든 잔도 실시간으로 풍덩
    watchAll(onRemoteChange);
}

// 다른 기기에서 바뀐 것 반영
function onRemoteChange({ type, id, damin }) {
    const c = cups.find((x) => x.data.id === id);

    if (type === "removed") {
        if (c && !c.dying) vanish(c);
        return;
    }
    if (!damin) return;
    damin.cup.startSurface = birthSurface(damin);

    if (c) {
        if (c.dying) return;
        if (damin.dead) { c.data.diedAt = damin.diedAt ?? c.data.diedAt; die(c, { remote: true }); return; }
        // 다른 사람이 끌고 다녀 물이 더 줄었으면 반영
        if (c !== held && (damin.cup.drained ?? 0) > (c.data.cup.drained ?? 0)) c.data.cup.drained = damin.cup.drained;
        return;
    }

    // 새로 태어났거나 다시 담긴 담인: 지금 보고 있는 곳에 풍덩
    if (damin.dead || lifeLeft(damin) <= 0) return;
    const cup = makeCup(damin);
    sizeCup(cup);
    cups.push(cup);
    startDrop(cup, 200, { follow: false });
}

// 기록 공간에서 삭제된 담인: 물처럼 스르륵 사라짐
function vanish(c) {
    c.dying = true;
    if (picked === c) closeCard();
    if (held === c) held = null;
    const finish = () => {
        c.el.remove();
        const i = cups.indexOf(c);
        if (i >= 0) cups.splice(i, 1);
    };
    if (motion.matches) { finish(); return; }
    c.el.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(8px)" }],
        { duration: 700, easing: "ease-in", fill: "forwards" }).finished.then(finish, finish);
}

boot();

// 파란 물이 위로 걷히며 광장이 드러남
if (revealing && revealCover) {
    const lift = () => {
        revealCover.classList.add("is-lifting");
        setTimeout(() => revealCover.classList.add("is-gone"), motion.matches ? 0 : REVEAL_LIFT + 80);
    };
    // 광장 첫 화면이 그려진 뒤에 걷히기 시작
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(lift, motion.matches ? 0 : REVEAL_HOLD)));
} else {
    revealCover?.remove();
}

// 잔 둘러보기에서 넘어왔을 때: 로딩 화면이 화아악 흩어지며 스르륵 사라짐
const loadingCover = document.getElementById("plaza-loading");
if (document.documentElement.classList.contains("plaza-fading") && loadingCover) {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
        loadingCover.classList.add("is-fading");
        loadingCover.addEventListener("animationend", (event) => {
            if (event.target === loadingCover) loadingCover.classList.add("is-gone");
        });
    }, motion.matches ? 0 : 350)));
} else {
    loadingCover?.remove();
}

/* ───────────────────────── 담인 목록 → 담인 기록 공간 (로딩 없이 바로) ───────────────────────── */
const listButton = document.getElementById("plaza-list");
let toRecords = false;

listButton?.addEventListener("click", () => {
    if (toRecords) return;
    toRecords = true;
    // 담인 기록 공간의 돌아가기가 잔 광장으로 돌아오게
    try { sessionStorage.setItem("ondam-records-from", "plaza"); } catch { }
    window.location.assign("./records.html");
});

window.addEventListener("pageshow", () => {
    document.querySelectorAll(".plaza-page ~ .loading-screen.route-return").forEach((node) => node.remove());
    document.querySelector(".plaza-page").inert = false;
    toRecords = false;
});