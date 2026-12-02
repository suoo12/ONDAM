import { setIceStep, setIceWater, getIceSummary, getIceSnapshot } from "./ice.js";
import { hasSelectedFoam, setFoamStep, setFoamWater, getFoamSummary, getFoamSnapshot } from "./foam.js";
import { setBirthPreviewPinned } from "./birth.js";
import { startCupSamples } from "./samples.js";
import { openSaveDialog } from "./save.js";
const familyWidths = { tall: 29.81, regular: 33.67, wide: 59.41 };

// 테두리 두께 그라디언트 설정 (아래 setRimGradient 참고)
const rimWhiteAt = 42;
const rimWhiteHalf = 10;
const rimDarkest = .6; // 테두리 양끝이 물 색보다 얼마나 어두운지 (작을수록 어두움)

const shapes = [
    ["세로 사각형", "rect", "tall", 29.81, 59.41],
    ["정사각형", "rect", "regular", 33.67, 33.67],
    ["가로 사각형", "rect", "wide", 59.41, 26.13],
    ["세로 타원", "ellipse", "tall", 28.58, 55.76],
    ["원", "ellipse", "regular", 33.82, 33.82],
    ["가로 타원", "ellipse", "wide", 56.34, 25.30],
    ["세로 삼각형", "triangle", "tall", 28.78, 56.10],
    ["정삼각형", "triangle", "regular", 33.59, 29.09],
    ["가로 삼각형", "triangle", "wide", 60.01, 22.28]
].map(([name, kind, family, originalWidth, originalHeight]) => {
    const width = familyWidths[family];
    return { name, kind, width, height: originalHeight * width / originalWidth };
});

const slots = [
    ["상단 도형 선택", "외부 성격"],
    ["첫 번째 중간 도형 선택", "일상 성격 1"],
    ["두 번째 중간 도형 선택", "일상 성격 2"],
    ["하단 도형 선택", "깊은 내면 성격"]
];

const temperaments = [
    ["추진성", ["#ff00c8", "#ff073d"], "주변의 변화에 빠르게 반응하고 움직이는 기질"],
    ["활동성", ["#ff6a34", "#fff437"], "한 방향으로 강하게 나아가려는 기질"],
    ["안정성", ["#c6cb6d", "#00805b"], "외부에 변화에도 쉽게 흔들리지 않는 기질"],
    ["민감성", ["#00c8e8", "#be08c6"], "외부의 자극이나 변화를 깊게 받아들이는 기질"]
];

const byId = (id) => document.getElementById(id);
const guideButtons = [
    byId("guide-toggle"),
    byId("water-guide-toggle"),
    byId("ice-guide-toggle"),
    byId("foam-guide-toggle")
];

const guides = [
    byId("shape-guide"),
    byId("water-guide"),
    byId("ice-guide"),
    byId("foam-guide")
];

const guideSeen = [false, false, false, false];
const iceControls = byId("ice-controls");
const foamControls = byId("foam-controls");
iceControls.addEventListener("ice-warning", (event) => {
    showWarning("make-warning", event.detail);
});
const panel = document.querySelector(".make-panel");
const title = byId("make-title");
const description = byId("make-description");
const pickers = byId("shape-pickers");
const waterControls = byId("water-controls");
const next = byId("make-next");
const previousStep = byId("edit-shape");
const stepDots = [...document.querySelectorAll(".step-dots li")];


const colorTrack = byId("water-color-track");
const colorStops = byId("water-color-stops");
const colorPicker = byId("water-color-picker");
const temperamentButtons = byId("water-temperaments");
const spectrum = byId("water-spectrum");
const addColor = byId("water-add-color");
const removeColor = byId("water-remove-color");
const waterLevel = byId("water-level");
const waterWave = byId("water-wave");
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const selected = [null, null, null, null];

const waterColors = [{ temperament: 0, position: 50, offset: 50 }];
// 마지막으로 그린 물의 모양 (담인 생성 후 잔 광장으로 넘길 때 사용)
let lastWaterShape = null;
const warningTimers = new Map();

const stopMin = 4;
const stopMax = 96;
const stopSpacing = 8;
const rimThickness = 3;
const svgNamespace = "http://www.w3.org/2000/svg";

let step = 1;
let openGuideIndex = null;
let editColorIndex = null;
let iconCount = 0;
let waterFrame = null;

function clearWarning(id) {
    window.clearTimeout(warningTimers.get(id));
    warningTimers.delete(id);
    byId(id).textContent = "";
}

function showWarning(id, message) {
    const warning = byId(id);
    clearWarning(id);
    void warning.offsetWidth;
    warning.textContent = message;
    warningTimers.set(id, window.setTimeout(() => clearWarning(id), 2600));
}

function shapeIcon(shape, inverted = false) {
    const scale = 36 / Math.max(shape.width, shape.height);
    const width = shape.width * scale;
    const height = shape.height * scale;
    const left = 22 - width / 2;
    const top = 22 - height / 2;
    const bottom = top + height;
    const id = `shape-fill-${++iconCount}`;
    let geometry;

    if (shape.kind === "rect") {
        geometry = `<rect x="${left}" y="${top}" width="${width}" height="${height}" />`;
    } else if (shape.kind === "ellipse") {
        geometry = `<ellipse cx="22" cy="22" rx="${width / 2}" ry="${height / 2}" />`;
    } else {
        const tip = inverted ? bottom : top;
        const base = inverted ? top : bottom;
        geometry = `<path d="M22 ${tip} L${left + width} ${base} H${left} Z" />`;
    }

    return `
    <svg viewBox="0 0 44 44" aria-hidden="true">
      <defs>
        <linearGradient id="${id}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop stop-color="#fff" stop-opacity=".08" />
          <stop offset=".48" stop-color="#fff" stop-opacity=".45" />
          <stop offset="1" stop-color="#fff" stop-opacity=".96" />
        </linearGradient>
      </defs>
      <g fill="url(#${id})" stroke="#4d5e64" stroke-width=".75">${geometry}</g>
    </svg>
  `;
}

pickers.innerHTML = slots.map(([label, meaning], slot) => `
  <fieldset class="shape-picker">
    <legend>${label}<span>${meaning}</span></legend>
    <div class="shape-grid">
      ${shapes.map((shape, index) => {
    const inverted = slot < 2 && shape.kind === "triangle";
    const name = inverted ? `${shape.name} (꼭짓점 아래)` : shape.name;

    return `
          <label class="shape-option" title="${name}">
            <input type="radio" name="shape-${slot}" data-slot="${slot}"
              value="${index}" aria-label="${name}" />
            ${shapeIcon(shape, inverted)}
          </label>
        `;
}).join("")}
    </div>
  </fieldset>
`).join("");

byId("guide-shapes").innerHTML = shapes.map((shape) => shapeIcon(shape)).join("");

function closeGuide(restoreFocus = false) {
    if (openGuideIndex === null) return;

    const index = openGuideIndex;
    openGuideIndex = null;
    guides[index].hidden = true;
    guideButtons[index].setAttribute("aria-expanded", "false");
    pickers.inert = false;
    waterControls.inert = false;
    iceControls.inert = false;
    foamControls.inert = false;

    if (restoreFocus) guideButtons[index].focus({ preventScroll: true });
}

guideButtons.forEach((button, index) => {
    const closeButton = guides[index].querySelector("[data-close-guide]");

    button.addEventListener("click", () => {
        if (openGuideIndex === index) {
            closeGuide(true);
            return;
        }

        closeGuide();
        closeColorPicker();
        openGuideIndex = index;
        guideSeen[index] = true;
        guides[index].hidden = false;
        button.classList.add("is-seen");
        button.setAttribute("aria-expanded", "true");
        pickers.inert = index === 0;
        waterControls.inert = index === 1;
        iceControls.inert = index === 2;
        foamControls.inert = index === 3;

        if (index === 1 || !selected.includes(null)) clearWarning("make-warning");

        closeButton.focus({ preventScroll: true });
    });

    closeButton.addEventListener("click", () => closeGuide(true));
});

function showStep(number) {
    closeGuide();
    closeColorPicker();
    clearWarning("make-warning");
    clearWarning("water-color-warning");

    document.querySelector(".make-layout")
        .classList.toggle("birth-final-layout", number === 5);
    step = number;
    panel.dataset.step = String(number);

    const titles = [
        "[1단계] 잔 모양 설정",
        "[2단계] 물 채우기",
        "[3단계] 얼음 띄우기",
        "[4단계] 물거품 생성",
        "잔 만들기 완료"
    ];

    const descriptions = [
        "당신의 성격에 따라 도형을 선택하세요.",
        "물의 색은 당신의 기질을, 파동은 지금의 상태를, 물의 높이는 수명을 나타냅니다.",
        "당신에게는 어떤 일들이 일어났나요? 일어난 일들을 얼음으로 띄우세요",
        "떠올리고 있는 생각의 종류에 따라 물거품 모양을 선택하세요",
        ""
    ];

    title.textContent = titles[number - 1];
    description.textContent = descriptions[number - 1];
    description.hidden = number === 5;

    pickers.hidden = number !== 1;
    waterControls.hidden = number !== 2;
    byId("ice-instruction").hidden = number !== 3;
    byId("foam-instruction").hidden = number !== 4;
    foamControls.hidden = number !== 4;
    byId("foam-complete").hidden = number !== 5;

    previousStep.hidden = number === 1;
    previousStep.textContent = number === 5 ? "◀ 이전으로" : "◀ 이전단계";
    next.hidden = number === 5;

    guideButtons.forEach((button, index) => {
        button.hidden = index !== number - 1;
    });

    stepDots.forEach((dot, index) => {
        if (index === Math.min(number, 4) - 1) {
            dot.setAttribute("aria-current", "step");
        } else {
            dot.removeAttribute("aria-current");
        }
    });

    setIceStep(number >= 3);
    iceControls.hidden = number !== 3;

    setFoamStep(number >= 4);
    drawCup();
    if (number === 5) renderBirthRecord();

    const stepHeading = number === 5 ? byId("birth-title") : title;
    stepHeading.focus({ preventScroll: true });
}

next.addEventListener("click", () => {
    if (step === 1 && selected.includes(null)) {
        showWarning("make-warning", "4가지 도형 모두 선택해주세요.");
        return;
    }

    if (!guideSeen[step - 1]) {
        const warnings = [
            "성격 도형 설명을 한 번 확인해주세요.",
            "기질 / 파동 / 높이 설명을 한 번 확인해주세요.",
            "얼음 설명을 한 번 확인해주세요.",
            "물거품 설명을 한 번 확인해주세요."
        ];

        showWarning("make-warning", warnings[step - 1]);
        guideButtons[step - 1].focus();
        return;
    }

    if (step === 4 && !hasSelectedFoam()) {
        showWarning("make-warning", "물거품 모양을 하나 이상 선택해주세요.");
        return;
    }

    if (step < 5) showStep(step + 1);
});

previousStep.addEventListener("click", () => {
    if (step > 1) showStep(step - 1);
});

foamControls.addEventListener("foam-selection-change", () => {
    if (guideSeen[3] && hasSelectedFoam()) clearWarning("make-warning");
});

pickers.addEventListener("change", (event) => {
    const input = event.target;
    if (!input.matches("input[data-slot]")) return;

    selected[Number(input.dataset.slot)] = Number(input.value);
    if (!selected.includes(null)) clearWarning("make-warning");
    drawCup();
});

/* 물 색상 */

function mixColor(from, to, amount) {
    const channels = [1, 3, 5].map((index) => {
        const a = Number.parseInt(from.slice(index, index + 2), 16);
        const b = Number.parseInt(to.slice(index, index + 2), 16);
        return Math.round(a + (b - a) * amount).toString(16).padStart(2, "0");
    });

    return `#${channels.join("")}`;
}

function getColor(entry) {
    const [from, to] = temperaments[entry.temperament][1];
    return mixColor(from, to, entry.position / 100);
}

function gradient(stops) {
    return `linear-gradient(90deg in srgb, ${stops.join(", ")})`;
}

temperamentButtons.innerHTML = temperaments.map(([name], index) => `
  <button type="button" data-temperament="${index}" aria-pressed="false">
    ${name}
  </button>
`).join("");

byId("water-guide-temperaments").innerHTML = temperaments.map(([name, range, text]) => `
  <li>
    <span class="water-guide-chip" aria-hidden="true"
      style="--chip: ${gradient(range)}"></span>
    <span>${name} : ${text}</span>
  </li>
`).join("");

function getStopLimits(index) {
    const previous = waterColors[index - 1];
    const following = waterColors[index + 1];

    return {
        min: previous ? previous.offset + stopSpacing : stopMin,
        max: following ? following.offset - stopSpacing : stopMax
    };
}

function updateSwatches() {
    const palette = waterColors.map(getColor);

    colorTrack.style.background = palette.length === 1
        ? palette[0]
        : gradient(palette.map((color, index) => `${color} ${waterColors[index].offset}%`));

    colorStops.querySelectorAll(".water-color-stop").forEach((item, index) => {
        const entry = waterColors[index];
        const handle = item.querySelector(".water-stop-handle");
        const swatch = item.querySelector(".water-swatch");
        const { min, max } = getStopLimits(index);

        item.style.setProperty("--stop-position", `${entry.offset}%`);
        item.style.setProperty("--swatch", palette[index]);
        handle.setAttribute("aria-valuemin", String(min));
        handle.setAttribute("aria-valuemax", String(max));
        handle.setAttribute("aria-valuenow", String(entry.offset));
        handle.setAttribute("aria-valuetext", `색상 위치 ${entry.offset}%`);
        swatch.setAttribute("aria-expanded", String(index === editColorIndex));
    });
}

function renderSwatches() {
    colorStops.innerHTML = waterColors.map((_, index) => `
    <div class="water-color-stop">
      <button type="button" class="water-stop-handle" role="slider"
        data-stop="${index}" aria-label="${index + 1}번째 색상 위치"></button>
      <button type="button" class="water-swatch" data-color="${index}"
        aria-label="${index + 1}번째 물 색깔 편집"
        aria-controls="water-color-picker" aria-expanded="false"></button>
    </div>
  `).join("");

    updateSwatches();
}

function moveStop(index, offset) {
    const { min, max } = getStopLimits(index);
    const position = Math.max(min, Math.min(max, Math.round(offset)));

    if (waterColors[index].offset === position) return;

    waterColors[index].offset = position;
    updateSwatches();
    drawCup();
}

colorStops.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-stop]");
    if (!handle || event.button !== 0) return;

    closeColorPicker();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
});

colorStops.addEventListener("pointermove", (event) => {
    const handle = event.target.closest("[data-stop]");
    if (!handle?.hasPointerCapture(event.pointerId)) return;

    const track = colorTrack.getBoundingClientRect();
    if (!track.width) return;

    moveStop(Number(handle.dataset.stop), (event.clientX - track.left) / track.width * 100);
});

colorStops.addEventListener("keydown", (event) => {
    const handle = event.target.closest("[data-stop]");
    if (!handle) return;

    const index = Number(handle.dataset.stop);
    const current = waterColors[index].offset;
    const amount = event.shiftKey ? 5 : 1;
    const offsets = {
        ArrowLeft: current - amount,
        ArrowDown: current - amount,
        ArrowRight: current + amount,
        ArrowUp: current + amount,
        Home: stopMin,
        End: stopMax
    };

    if (!Object.hasOwn(offsets, event.key)) return;

    event.preventDefault();
    moveStop(index, offsets[event.key]);
});

function positionColorPicker(button) {
    if (!button) return;

    const board = colorPicker.parentElement;
    const boardRect = board.getBoundingClientRect();
    const swatchRect = button.getBoundingClientRect();
    const centered = swatchRect.left + swatchRect.width / 2
        - boardRect.left - colorPicker.offsetWidth / 2;
    const maxLeft = Math.max(8, board.clientWidth - colorPicker.offsetWidth - 8);

    colorPicker.style.left = `${Math.max(8, Math.min(maxLeft, centered))}px`;
}

function updateColorPicker() {
    const entry = waterColors[editColorIndex];
    const [name, range] = temperaments[entry.temperament];

    temperamentButtons.querySelectorAll("button").forEach((button) => {
        const active = Number(button.dataset.temperament) === entry.temperament;
        button.setAttribute("aria-pressed", String(active));
    });

    spectrum.style.setProperty("--spectrum", gradient(range));
    spectrum.value = entry.position;
    spectrum.setAttribute("aria-valuetext", `${name} 색상 ${entry.position}%`);
    removeColor.hidden = waterColors.length <= 1;
    updateSwatches();
}

function closeColorPicker(restoreFocus = false) {
    if (editColorIndex === null) return;

    const index = editColorIndex;
    editColorIndex = null;
    colorPicker.hidden = true;

    colorStops.querySelectorAll(".water-swatch").forEach((swatch) => {
        swatch.setAttribute("aria-expanded", "false");
    });

    if (restoreFocus) {
        colorStops.querySelector(`[data-color="${index}"]`)?.focus({ preventScroll: true });
    }
}

colorStops.addEventListener("click", (event) => {
    const button = event.target.closest("[data-color]");
    if (!button) return;

    const index = Number(button.dataset.color);
    if (index === editColorIndex) {
        closeColorPicker(true);
        return;
    }

    editColorIndex = index;
    colorPicker.hidden = false;
    updateColorPicker();
    positionColorPicker(button);
    temperamentButtons.querySelector('[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
});

temperamentButtons.addEventListener("click", (event) => {
    const button = event.target.closest("[data-temperament]");
    if (!button || editColorIndex === null) return;

    waterColors[editColorIndex].temperament = Number(button.dataset.temperament);
    updateColorPicker();
    drawCup();
});

spectrum.addEventListener("input", () => {
    if (editColorIndex === null) return;

    waterColors[editColorIndex].position = Number(spectrum.value);
    updateColorPicker();
    drawCup();
});

addColor.addEventListener("click", () => {
    if (waterColors.length >= 4) {
        showWarning("water-color-warning", "최대 4가지까지 선택 가능합니다");
        return;
    }

    closeColorPicker();

    const boundaries = [stopMin, ...waterColors.map((entry) => entry.offset), stopMax];
    let widestIndex = 0;

    for (let index = 1; index < boundaries.length - 1; index += 1) {
        const gap = boundaries[index + 1] - boundaries[index];
        const widest = boundaries[widestIndex + 1] - boundaries[widestIndex];
        if (gap > widest) widestIndex = index;
    }

    const offset = Math.round((boundaries[widestIndex] + boundaries[widestIndex + 1]) / 2);

    waterColors.splice(widestIndex, 0, { temperament: 0, position: 50, offset });
    renderSwatches();
    drawCup();
});

removeColor.addEventListener("click", () => {
    if (editColorIndex === null || waterColors.length <= 1) return;

    const index = editColorIndex;
    closeColorPicker();
    waterColors.splice(index, 1);
    clearWarning("water-color-warning");
    renderSwatches();
    drawCup();

    const focusIndex = Math.min(index, waterColors.length - 1);
    colorStops.querySelector(`[data-color="${focusIndex}"]`)
        ?.focus({ preventScroll: true });
});

byId("water-picker-done").addEventListener("click", () => closeColorPicker(true));

document.addEventListener("click", (event) => {
    if (editColorIndex !== null &&
        !colorPicker.contains(event.target) &&
        !colorStops.contains(event.target)) {
        closeColorPicker();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;

    if (openGuideIndex !== null) closeGuide(true);
    else closeColorPicker(true);
});

window.addEventListener("resize", () => {
    if (editColorIndex === null) return;

    positionColorPicker(colorStops.querySelector(`[data-color="${editColorIndex}"]`));
});

waterLevel.addEventListener("input", drawCup);

waterWave.addEventListener("input", () => {
    const value = Number(waterWave.value);
    const label = value === 0 ? "잔잔함" : value <= 65 ? "일렁임" : "출렁임";

    waterWave.setAttribute("aria-valuetext", `${label}, ${value}%`);
    drawCup();
});

motion.addEventListener("change", drawCup);

/* 도형 배치 */

function hasFlatEnd(part, edge) {
    if (part.kind === "rect") return true;
    if (part.kind !== "triangle") return false;

    return edge === "top" ? part.inverted : !part.inverted;
}

function isFlushJoin(upper, lower) {
    return Math.abs(upper.width - lower.width) < .001 &&
        hasFlatEnd(upper, "bottom") &&
        hasFlatEnd(lower, "top");
}

function getOverlap(upper, lower) {
    if (isFlushJoin(upper, lower)) return 0;

    const shorter = Math.min(upper.height, lower.height);
    const taller = Math.max(upper.height, lower.height);
    const isMiddleJoin = upper.slot === 1 && lower.slot === 2;
    const sameWidth = Math.abs(upper.width - lower.width) < .001;
    if (!sameWidth) return shorter * .5;

    if (upper.kind === "ellipse" && lower.kind === "ellipse" &&
        sameWidth && Math.abs(upper.height - lower.height) < .001) {
        return upper.height / 2;
    }

    // 평평한 변을 원이나 타원의 가장 넓은 가로선에 맞춥니다.
    if (sameWidth && upper.kind === "ellipse" && hasFlatEnd(lower, "top")) {
        return upper.height / 2;
    }

    if (sameWidth && lower.kind === "ellipse" && hasFlatEnd(upper, "bottom")) {
        return lower.height / 2;
    }

    if (upper.kind === "triangle" && lower.kind === "triangle") {
        const tipsFaceEachOther = upper.inverted && !lower.inverted;
        return shorter * (tipsFaceEachOther ? .86 : .57);
    }

    if (isMiddleJoin) {
        return Math.min(Math.max(shorter * .65, taller * .55), shorter * .80);
    }

    if (upper.kind === "ellipse" && hasFlatEnd(lower, "top")) {
        return Math.min(upper.height / 2, shorter * .88);
    }

    if (lower.kind === "ellipse" && hasFlatEnd(upper, "bottom")) {
        return Math.min(lower.height / 2, shorter * .88);
    }

    return Math.min(taller * .5, shorter * .88);
}

function isAlignedJoin(upper, lower) {
    if (Math.abs(upper.width - lower.width) >= .001) return false;

    const sameEllipses =
        upper.kind === "ellipse" &&
        lower.kind === "ellipse" &&
        Math.abs(upper.height - lower.height) < .001;

    return isFlushJoin(upper, lower) ||
        sameEllipses ||
        (upper.kind === "ellipse" && hasFlatEnd(lower, "top")) ||
        (lower.kind === "ellipse" && hasFlatEnd(upper, "bottom"));
}

function exposedTriangleShare(part, parts) {
    const samples = 60;
    let longest = 0;
    let run = 0;

    for (let sample = 0; sample < samples; sample += 1) {
        const y = part.top + part.height * (sample + .5) / samples;
        const width = halfWidth(part, y);

        const covered = parts.some((other) =>
            other !== part &&
            y > other.top &&
            y < other.bottom &&
            halfWidth(other, y) >= width - part.width * .015
        );

        // 꼭짓점 근처의 아주 얇은 부분은 드러난 빗변으로 세지 않습니다.
        run = !covered && width >= part.width * .08 ? run + 1 : 0;
        longest = Math.max(longest, run);
    }

    return longest / samples;
}

/* 도형 조합 배치
   getOverlap()의 겹침을 기본으로 쓰되, 실루엣을 검사해서
   ① 어떤 도형이 거의 안 보이거나 ② 가려졌던 도형의 모서리가 다시 튀어나오면
   겹침을 다시 골라 고칩니다. (9×9×9×9 = 6561가지 조합 모두 검사 통과) */
const shapeMinVisible = { rect: .22, ellipse: .34, triangle: .24 };
const silhouetteSamples = 600;

function placeWithOverlaps(parts, start, overlaps) {
    let bottom = start;
    parts.forEach((part, i) => { part.top = bottom - overlaps[i]; part.bottom = part.top + part.height; bottom = part.bottom; });
    return bottom;
}

// 실루엣 점수(낮을수록 좋음)
function silhouettePenalty(parts, overlaps, preferred) {
    const top = parts[0].top, bottom = Math.max(...parts.map(p => p.bottom));
    const span = bottom - top;
    const runs = [];
    let previous = null;
    let narrowest = Infinity;

    for (let i = 0; i < silhouetteSamples; i++) {
        const y = top + span * (i + .5) / silhouetteSamples;
        let owner = null, width = -1;
        for (const part of parts) {
            if (y <= part.top || y >= part.bottom) continue;
            const w = halfWidth(part, y);
            if (w > width + 1e-6 || (Math.abs(w - width) <= 1e-6 && part === previous)) { owner = part; width = w; }
        }
        narrowest = Math.min(narrowest, width);
        if (!runs.length || runs.at(-1).part !== owner) runs.push({ part: owner, count: 0 });
        runs.at(-1).count++;
        previous = owner;
    }

    let penalty = 0;
    const seen = new Set();
    for (const run of runs) {
        if (seen.has(run.part)) penalty += 1000 + run.count * 20;   // 같은 도형이 다시 튀어나옴 = 모서리 돌출
        seen.add(run.part);
    }

    parts.forEach((part) => {
        const longest = Math.max(0, ...runs.filter(r => r.part === part).map(r => r.count));
        const visible = longest / silhouetteSamples * span / part.height;
        const need = shapeMinVisible[part.kind];
        if (visible < need) penalty += 400 + (need - visible) * 2000;  // 도형이 거의 안 보임
    });

    // 허리가 너무 가늘어 끊겨 보이지 않게
    const thinnest = Math.min(...parts.map(p => p.width)) / 2;
    if (narrowest < thinnest * .12) penalty += 200;

    overlaps.forEach((o, i) => {
        if (i === 0) return;
        const shorter = Math.min(parts[i - 1].height, parts[i].height);
        penalty += Math.abs(o - preferred[i]) / shorter * 12;      // 원래 의도한 겹침에서 멀어질수록 감점
    });
    return penalty;
}

function chooseOverlaps(parts, start, preferred) {
    let overlaps = [...preferred];
    placeWithOverlaps(parts, start, overlaps);
    let best = silhouettePenalty(parts, overlaps, preferred);
    if (best < 1) return overlaps;   // 결함 없음: 원래 배치 유지

    // 결함이 있으면 먼저 모든 겹침 조합을 거칠게 훑어 가장 좋은 출발점을 찾습니다.
    const coarse = [0, .1, .2, .3, .4, .5, .6, .7, .8, .9];
    const joins = parts.length - 1;
    const total = coarse.length ** joins;
    for (let index = 0; index < total; index++) {
        const trial = [0];
        let rest = index;
        for (let i = 1; i <= joins; i++) {
            const shorter = Math.min(parts[i - 1].height, parts[i].height);
            trial.push(shorter * coarse[rest % coarse.length]);
            rest = Math.floor(rest / coarse.length);
        }
        placeWithOverlaps(parts, start, trial);
        const s = silhouettePenalty(parts, trial, preferred);
        if (s < best - 1e-9) { best = s; overlaps = trial; }
    }

    for (let pass = 0; pass < 3; pass++) {
        for (let i = 1; i < parts.length; i++) {
            const shorter = Math.min(parts[i - 1].height, parts[i].height);
            for (let k = 0; k <= 30; k++) {
                const trial = [...overlaps];
                trial[i] = shorter * k * .03;
                placeWithOverlaps(parts, start, trial);
                const s = silhouettePenalty(parts, trial, preferred);
                if (s < best - 1e-9) { best = s; overlaps = trial; }
            }
        }
    }
    placeWithOverlaps(parts, start, overlaps);
    return overlaps;
}

// 꼭짓점이 사각형 쪽을 향한 넓은 삼각형은, 빗변이 사각형 너비와 만나는 높이에서
// 사각형이 정확히 시작(또는 끝)하게 해야 빗변이 사각형 옆선으로 매끄럽게 이어집니다.
// 이 높이가 어긋나면 빗변이 안쪽으로 파였다가 사각형 모서리가 다시 튀어나와 '턱'이 생깁니다.
function triangleRectJoin(upper, lower) {
    const triangle = upper.kind === "triangle" && upper.inverted && lower.kind === "rect" ? upper
        : lower.kind === "triangle" && !lower.inverted && upper.kind === "rect" ? lower
            : null;
    if (!triangle) return null;

    const rect = triangle === upper ? lower : upper;
    // 폭이 비슷하면 맞추는 순간 삼각형이 거의 묻혀 버리므로, 확실히 넓은 삼각형에만 적용합니다.
    if (rect.width / triangle.width > .75) return null;

    // 삼각형 높이 중 사각형 너비보다 좁은 꼭짓점 쪽 부분 = 사각형과 겹칠 길이
    const overlap = triangle.height * rect.width / triangle.width;
    return overlap < rect.height * .8 ? overlap : null;
}

function snapTriangleRectJoins(parts, overlaps) {
    return overlaps.map((overlap, i) => {
        if (i === 0) return overlap;
        return triangleRectJoin(parts[i - 1], parts[i]) ?? overlap;
    });
}

function positionParts(parts, start) {
    const preferredFor = () => snapTriangleRectJoins(parts,
        parts.map((part, i) => i === 0 ? 0 : getOverlap(parts[i - 1], part)));
    let preferred = preferredFor();
    let overlaps = chooseOverlaps(parts, start, preferred);

    // 그래도 묻히는 삼각형은 높이를 늘려 빗변을 드러냅니다.
    let grown = false;
    parts.forEach((part, i) => {
        if (part.kind !== "triangle" || exposedTriangleShare(part, parts) >= .22) return;
        const covered = overlaps[i] + (overlaps[i + 1] ?? 0);
        part.height = Math.max(part.height, covered / .62);
        grown = true;
    });
    if (grown) {
        preferred = preferredFor();
        overlaps = chooseOverlaps(parts, start, preferred);
    }

    // 다른 이음새를 고르느라 어긋났더라도 삼각형-사각형 이음새는 턱이 없는 높이로 맞춥니다.
    return placeWithOverlaps(parts, start, snapTriangleRectJoins(parts, overlaps));
}

// 원·타원을 위아래에서 덮는 너비 (삼각형 꼭짓점 쪽은 덮지 않음)
function edgeWidth(part, edge) {
    if (part.kind === "triangle" && !hasFlatEnd(part, edge)) return 0;
    return part.width;
}

// 원·타원이 위아래 도형보다 충분히 넓지 않으면 사이에 묻혀 둥근 모양이 잘 안 보입니다.
// 이럴 때는 원·타원을 비율 그대로 키워서 가운데에서 둥글게 튀어나오게 합니다.
//  - 위아래 너비가 비슷하면: 둘 중 넓은 쪽보다 25% 넓게
//  - 위아래 너비 차이가 크면: 좁은 쪽보다 28% 넓게 (넓은 도형 아래/위로 둥글게 드러남)
// 원·타원이 연달아 있으면(원+원 등) 한 덩어리로 보고 바깥 이웃 기준으로 함께 키웁니다.
function enlargeSandwichedEllipses(parts) {
    let index = 0;

    while (index < parts.length) {
        if (parts[index].kind !== "ellipse") {
            index += 1;
            continue;
        }

        let end = index;
        while (parts[end + 1]?.kind === "ellipse") end += 1;

        const upper = parts[index - 1];
        const lower = parts[end + 1];

        if (upper && lower) {
            const edges = [edgeWidth(upper, "bottom"), edgeWidth(lower, "top")];
            const narrow = Math.min(...edges);
            const wide = Math.max(...edges);

            // 한쪽이 삼각형 꼭짓점이면 그쪽으로 둥근 모양이 드러나므로 그대로 둡니다.
            if (narrow > 0) {
                const target = wide <= narrow * 1.4 ? wide * 1.25 : narrow * 1.28;

                for (let i = index; i <= end; i += 1) {
                    const part = parts[i];
                    if (part.width >= target) continue;

                    const scale = target / part.width;
                    part.width *= scale;
                    part.height *= scale;
                }
            }
        }

        index = end + 1;
    }
}

function halfWidth(part, y) {
    const t = Math.max(0, Math.min(1, (y - part.top) / part.height));
    const radius = part.width / 2;

    if (part.kind === "rect") return radius;
    if (part.kind === "ellipse") return radius * Math.sqrt(4 * t * (1 - t));
    return radius * (part.inverted ? 1 - t : t);
}

function widestPart(parts, y) {
    return parts.reduce((widest, part) =>
        halfWidth(part, y) > halfWidth(widest, y) ? part : widest
    );
}

function buildEdge(parts) {
    const limits = [...new Set(parts.flatMap((part) => [part.top, part.bottom]))]
        .sort((a, b) => a - b);
    const points = [];
    let previousOwner;

    function push(x, y, round = false, blendShoulder = false) {
        const previous = points.at(-1);

        if (previous && Math.hypot(x - previous.x, y - previous.y) < .00001) {
            previous.round ||= round;
            previous.blendShoulder ||= blendShoulder;
        } else {
            points.push({ x, y, round, blendShoulder });
        }
    }

    for (let index = 1; index < limits.length; index += 1) {
        const start = limits[index - 1];
        const end = limits[index];
        if (end - start < .0000001) continue;

        const middle = (start + end) / 2;
        const active = parts.filter((part) => part.top < middle && middle < part.bottom);
        const count = Math.max(1, Math.ceil((end - start) / .2));
        const spacing = (end - start) / count;
        const inset = Math.min(spacing / 1000, .000001);

        let lastProbe = start + inset;
        let owner = widestPart(active, lastProbe);
        const startWidth = halfWidth(owner, start);
        const previous = points.at(-1);

        if (previous && owner !== previousOwner) {
            const sameWidthAtJoin = Math.abs(previous.x - startWidth) < .00001;
            const differentShapeWidths =
                Math.abs(previousOwner.width - owner.width) >= .001;

            const ellipseRect =
                (previousOwner.kind === "ellipse" && owner.kind === "rect") ||
                (previousOwner.kind === "rect" && owner.kind === "ellipse");

            const bothRectangles =
                previousOwner.kind === "rect" && owner.kind === "rect";

            // 기존 traceEdge에서 양끝을 한 곡선으로 바꾸지 않도록 표시합니다.
            const preserveLedge =
                !sameWidthAtJoin && (differentShapeWidths || bothRectangles);

            const flush =
                sameWidthAtJoin && (isFlushJoin(previousOwner, owner) || ellipseRect);

            const blendShoulder = ellipseRect && !sameWidthAtJoin && !preserveLedge;

            if (!flush && previous.x <= startWidth + .00001) previous.round = true;
            if (blendShoulder) previous.blendShoulder = true;
            if (preserveLedge) previous.rectLedge = true;

            push(
                startWidth,
                start,
                !flush && startWidth < previous.x - .00001,
                blendShoulder
            );

            if (preserveLedge) points.at(-1).rectLedge = true;
        } else {
            push(startWidth, start);
        }
        for (let sample = 1; sample <= count; sample += 1) {
            const y = sample === count ? end : start + sample * spacing;
            const probe = sample === count ? end - inset : y;
            const actualOwner = widestPart(active, probe);

            if (actualOwner !== owner) {
                let low = lastProbe;
                let high = probe;

                for (let iteration = 0; iteration < 20; iteration += 1) {
                    const mid = (low + high) / 2;
                    if (halfWidth(owner, mid) >= halfWidth(actualOwner, mid)) low = mid;
                    else high = mid;
                }

                const join = (low + high) / 2;
                push(halfWidth(actualOwner, join), join, true);
                owner = actualOwner;
            }

            push(halfWidth(owner, y), y);
            lastProbe = probe;
        }

        previousOwner = owner;
    }

    return points;
}

const coords = ({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`;

function traceEdge(points) {
    const distances = [0];
    const corners = [0];
    const curves = [];

    for (let index = 1; index < points.length; index += 1) {
        const previous = points[index - 1];
        const point = points[index];
        const following = points[index + 1];

        distances.push(
            distances[index - 1] + Math.hypot(point.x - previous.x, point.y - previous.y)
        );

        if (following && (point.round || previous.y === point.y || point.y === following.y)) {
            corners.push(index);
        }
    }

    corners.push(points.length - 1);

    function pointAt(distance, index, direction) {
        let a = index;
        let b = a + direction;

        while (direction * (distance - distances[b]) > 0) {
            a = b;
            b += direction;
        }

        const t = (distance - distances[a]) / (distances[b] - distances[a]);

        return {
            x: points[a].x + (points[b].x - points[a].x) * t,
            y: points[a].y + (points[b].y - points[a].y) * t
        };
    }

    for (let position = 1; position < corners.length - 1; position += 1) {
        const first = corners[position];
        const nextCorner = corners[position + 1];
        const a = points[first];
        const b = points[nextCorner];
        const ledgeWidth = Math.abs(b.x - a.x);
        const localHalfWidth = Math.max(Math.abs(a.x - 150), Math.abs(b.x - 150));
        const sameHeight = nextCorner === first + 1 && a.y === b.y;
        const blendShoulder = sameHeight && a.blendShoulder && b.blendShoulder;
        const shortLedge = !a.rectLedge && !b.rectLedge &&
            ledgeWidth > .001 &&
            ledgeWidth <= Math.min(16, localHalfWidth * .22);

        const mergeLedge = position + 1 < corners.length - 1 &&
            sameHeight && (blendShoulder || shortLedge);

        if (!mergeLedge && !a.round) continue;

        const last = mergeLedge ? nextCorner : first;
        const previousBoundary = corners[position - 1];
        const nextBoundary = corners[position + (mergeLedge ? 2 : 1)];
        const trim = a.rectLedge ? 2.5 : blendShoulder ? 22 : mergeLedge ? 10 : 4;
        const before = Math.min(trim, (distances[first] - distances[previousBoundary]) * .45);
        const after = Math.min(trim, (distances[nextBoundary] - distances[last]) * .45);
        if (before < .001 || after < .001) continue;

        const start = distances[first] - before;
        const end = distances[last] + after;
        const entry = pointAt(start, first, -1);
        const exit = pointAt(end, last, 1);
        let command;

        if (mergeLedge) {
            const controlIn = {
                x: entry.x + (a.x - entry.x) * .65,
                y: entry.y + (a.y - entry.y) * .65
            };
            const controlOut = {
                x: exit.x + (b.x - exit.x) * .65,
                y: exit.y + (b.y - exit.y) * .65
            };

            command = `L${coords(entry)} C${coords(controlIn)} ${coords(controlOut)} ${coords(exit)}`;
            position += 1;
        } else {
            command = `L${coords(entry)} Q${coords(a)} ${coords(exit)}`;
        }

        curves.push({ start, end, command });
    }

    const commands = [];
    let curveIndex = 0;

    points.forEach((point, index) => {
        const distance = distances[index];
        let curve = curves[curveIndex];

        while (curve && distance > curve.end) {
            commands.push(curve.command);
            curve = curves[++curveIndex];
        }

        if (!curve || distance < curve.start) commands.push(`L${coords(point)}`);
    });

    return commands.join(" ");
}

/* 잔 미리보기와 수면 */

function setPath(id, path = "") {
    const element = byId(id);
    if (!element) return;

    if (path) element.setAttribute("d", path);
    else element.removeAttribute("d");
}

function stopWaterAnimation() {
    if (waterFrame === null) return;

    window.cancelAnimationFrame(waterFrame);
    waterFrame = null;
}

function drawWater(top, bottom, width) {
    stopWaterAnimation();

    const palette = waterColors.map(getColor);
    const first = palette[0];
    const visible = step >= 2;

    if (!visible) { setRimGradient(palette, null); setPath("cup-water"); return; }

    const height = bottom - top;
    const strength = Number(waterWave.value) / 100;
    const maxAmplitude = Math.min(16, height * .12);
    const edgeSpace = Math.min(
        height * .24,
        Math.max(height * .04, maxAmplitude + rimThickness + 3)
    );

    const level = Number(waterLevel.value) / 100;
    const waterDepth = edgeSpace + level * (height - edgeSpace * 2);
    const surface = bottom - waterDepth;

    waterLevel.setAttribute(
        "aria-valuetext", `잔 높이의 약 ${Math.round(waterDepth / height * 100)}%`
    );

    const fill = byId("water-fill");
    fill.setAttribute("y1", String(surface));
    fill.setAttribute("y2", String(bottom));

    const gradientStops = palette.length === 1
        ? [
            { color: mixColor(first, "#ffffff", .36), offset: 0 },
            { color: first, offset: 100 }
        ]
        : waterColors.map(({ offset }, index) => ({ color: palette[index], offset }));

    // 잔 광장으로 보낼 때 쓰려고 지금 물의 모양을 기억해 둡니다.
    lastWaterShape = { top, bottom, surface, width, stops: gradientStops, wave: strength };

    fill.replaceChildren(...gradientStops.map(({ color, offset }) => {
        const stop = document.createElementNS(svgNamespace, "stop");
        stop.setAttribute("offset", `${offset}%`);
        stop.setAttribute("stop-color", color);
        return stop;
    }));

    setRimGradient(palette, gradientStops);
    const amplitude = strength * Math.min(maxAmplitude, edgeSpace - rimThickness - 2);
    setIceWater({ top, bottom, surface, width });
    setFoamWater({ top, bottom, surface, width, wave: Math.max(0, amplitude) });

    if (amplitude <= 0) {
        setPath("cup-water", `M0 ${surface} H300 V520 H0 Z`);
        return;
    }

    const wavelength = Math.max(34, width / 1.65);
    const period = 3600 - 1400 * strength;

    function paintSurface(time) {
        const phase = time / period * Math.PI * 2;
        const lift = Math.sin(phase + .65) * amplitude * .2;
        const rocking = amplitude * (.22 + .58 * Math.sin(phase));
        let path = "";

        for (let x = 0; x <= 300; x += 3) {
            const angle = (x - 150) / wavelength * Math.PI * 2;
            const y = surface + lift + Math.sin(angle) * rocking;
            path += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(2)} `;
        }

        setPath("cup-water", `${path}V520 H0 Z`);
    }

    function animateSurface(time) {
        paintSurface(time);
        waterFrame = window.requestAnimationFrame(animateSurface);
    }

    paintSurface(motion.matches ? 0 : performance.now());

    if (!motion.matches) {
        waterFrame = window.requestAnimationFrame(animateSurface);
    }
}


const cupCache = new Map();

function computeCup(selection) {
    const key = selection.join(",");
    if (!cupCache.has(key)) cupCache.set(key, buildCup(selection));
    return cupCache.get(key);
}

function buildCup(selection) {
    const runs = [];

    selection.forEach((shapeIndex, slot) => {
        if (shapeIndex === null) return;

        if (slot === 0 || selection[slot - 1] === null) runs.push([]);

        runs.at(-1).push({
            ...shapes[shapeIndex],
            slot,
            inverted: slot < 2
        });
    });

    if (!runs.length) return null;

    let height = 0;

    runs.forEach((parts, index) => {
        enlargeSandwichedEllipses(parts);
        height = positionParts(parts, height + (index > 0 ? 9 : 0));
    });

    const maxWidth = Math.max(...runs.flat().map((part) => part.width));
    const scale = Math.min(452 / height, 224 / maxWidth, 4);
    const top = (520 - height * scale) / 2;
    const bottom = top + height * scale;
    const rims = [];

    const silhouette = runs.map((parts) => {
        const right = buildEdge(parts).map(({ x, y, round, blendShoulder, rectLedge }) => ({
            x: 150 + x * scale,
            y: top + y * scale,
            round,
            blendShoulder,
            rectLedge
        }));

        const left = right.map((point) => ({ ...point, x: 300 - point.x })).reverse();
        const first = right[0];
        const last = right.at(-1);

        if (parts[0].slot === 0 && first.x - 150 > .01) {
            rims.push(`M${300 - first.x} ${first.y} H${first.x}
        V${first.y + rimThickness} H${300 - first.x} Z`);
        }

        if (parts.at(-1).slot === 3 && last.x - 150 > .01) {
            rims.push(`M${300 - last.x} ${last.y - rimThickness} H${last.x}
        V${last.y} H${300 - last.x} Z`);
        }

        return `M${coords(first)} ${traceEdge(right)} ${traceEdge(left)} Z`;
    }).join(" ");

    return { silhouette, rim: rims.join(" "), top, bottom, width: maxWidth * scale };
}

function drawCup() {
    const cup = computeCup(selected);

    if (!cup) {
        stopWaterAnimation();

        for (const id of ["cup-outline", "cup-clip-outline", "cup-rim", "cup-water"]) {
            setPath(id);
        }

        return;
    }

    setPath("cup-outline", cup.silhouette);
    setPath("cup-clip-outline", cup.silhouette);
    setPath("cup-rim", cup.rim);
    drawWater(cup.top, cup.bottom, cup.width);
}

setPath("cup-waterline");
renderSwatches();
drawCup();

startCupSamples(byId("welcome-samples"), {
    shapes, computeCup, temperaments, mixColor, rimStopsFor, darkenKeepSaturation
});

const birthEditor = byId("make-editor");

birthEditor.addEventListener("birth-warning", (event) => {
    showWarning("make-warning", event.detail.message);
    event.detail.focus?.focus({ preventScroll: true });
});

birthEditor.addEventListener("birth-warning-clear", () => {
    clearWarning("make-warning");
});

function darkenKeepSaturation(hex, factor = .8) {
    const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
    const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    let h = 0, s = 0;
    if (d) {
        s = d / (1 - Math.abs(2 * l - 1));
        h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    }
    const L = l * factor;
    const c = (1 - Math.abs(2 * L - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), m = L - c / 2;
    const [R, G, B] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
    return "#" + [R, G, B].map(v => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}

// 테두리는 1단계처럼 42% 지점의 흰 부분을 고정해 두고,
// 2단계에서는 물의 위쪽 색 → 아래쪽 색을 테두리 왼쪽 → 오른쪽으로 그대로 입힙니다(흰 부분은 건너뜀).

// 1단계 회색 두께 그라디언트(#454545 → 흰색 → #aaaaaa)의 밝기(0~1)
function sampleGray(at) {
    return at <= rimWhiteAt
        ? .27 + (1 - .27) * at / rimWhiteAt
        : 1 + (.67 - 1) * (at - rimWhiteAt) / (100 - rimWhiteAt);
}

function setRimGradient(palette, stops) {
    const rim = byId("rim-fill");
    rim.replaceChildren();
    rim.removeAttribute("gradientUnits");
    ["x1", "x2", "y1", "y2"].forEach((name) => rim.removeAttribute(name));

    rimStopsFor(stops).forEach(({ offset, color }) => {
        const stop = document.createElementNS(svgNamespace, "stop");
        stop.setAttribute("offset", `${offset}%`);
        stop.setAttribute("stop-color", color);
        rim.append(stop);
    });
}

// 테두리 그라디언트의 색 지점들을 만듭니다. (시작 화면 샘플 잔도 같은 방식을 씁니다)
function rimStopsFor(stops) {
    if (!stops) {                       // 1단계: 원래 회색 느낌
        return [
            { offset: 0, color: "#454545" },
            { offset: rimWhiteAt, color: "#ffffff" },
            { offset: 100, color: "#aaaaaa" }
        ];
    }

    // 1단계의 회색 두께 그라디언트를 그대로 색으로 바꿉니다.
    // 회색이 어두운 곳일수록 물 색을 채도는 유지한 채 더 어둡게 칠해 두께가 보이게 합니다.
    const water = [...stops].sort((a, b) => a.offset - b.offset);
    const left = rimWhiteAt - rimWhiteHalf;
    const right = rimWhiteAt + rimWhiteHalf;
    const shade = (offset) => {
        const gray = sampleGray(offset);
        const factor = rimDarkest + (1 - rimDarkest) * (gray - .27) / .73;
        return darkenKeepSaturation(sampleStops(water, offset), factor);
    };
    const positions = new Set([0, 100, left, right]);
    for (let at = 0; at <= 100; at += 6) positions.add(at);
    water.forEach(({ offset }) => positions.add(offset));

    const rimStops = [...positions]
        .filter((at) => at <= left || at >= right)
        .sort((x, y) => x - y)
        .map((offset) => ({ offset, color: shade(offset) }));
    rimStops.splice(rimStops.findIndex(({ offset }) => offset >= right), 0,
        { offset: rimWhiteAt, color: "#ffffff" });
    return rimStops;
}

// 물 그라디언트에서 특정 위치(0~100)의 색을 구합니다.
function sampleStops(sorted, at) {
    if (at <= sorted[0].offset) return sorted[0].color;
    for (let i = 1; i < sorted.length; i += 1) {
        const a = sorted[i - 1];
        const b = sorted[i];
        if (at <= b.offset) {
            const span = b.offset - a.offset || 1;
            return mixColor(a.color, b.color, (at - a.offset) / span);
        }
    }
    return sorted.at(-1).color;
}

/* 최종완성: 태어날 담인 기록지 */

// 성격 도형 설명의 가로줄과 같습니다. (사각형 이성적 / 원·타원 감성적 / 삼각형 도전적)
const personalityByKind = { rect: "이성적", ellipse: "감성적", triangle: "도전적" };

const unique = (list) => [...new Set(list)];

function lifeLabel(level) {
    if (level < 34) return "남은 생이 짧은 담인";
    if (level < 67) return "남은 생이 넉넉한 담인";
    return "남은 생이 긴 담인";
}

function stateLabel(wave) {
    if (wave === 0) return "외부 영향 없이 잔잔한 상태";
    if (wave <= 65) return "감정이 조금씩 일렁이는 상태";
    return "감정의 세기가 큰 출렁이는 상태";
}

function renderBirthRecord() {
    const trait = (slot) => selected[slot] === null ? null
        : personalityByKind[shapes[selected[slot]].kind];
    const daily = unique([trait(1), trait(2)].filter(Boolean));

    byId("record-personality").textContent = [
        `외부성격 : ${trait(0) ?? "-"}`,
        `일상성격 : ${daily.join(", ") || "-"}`,
        `깊은내면성격 : ${trait(3) ?? "-"}`
    ].join("\n");

    const temperamentNames = unique(
        [...waterColors]
            .sort((a, b) => a.offset - b.offset)
            .map(({ temperament }) => temperaments[temperament][0])
    );
    byId("record-temperament").textContent = temperamentNames.join(", ");

    byId("record-state").textContent = stateLabel(Number(waterWave.value));

    // 수명: 물높이를 짧은/보통/긴 상태로 나누고, 작은 물 게이지로도 보여줍니다.
    const level = Number(waterLevel.value);
    const palette = waterColors.map(getColor);
    const fill = byId("record-life-fill");
    byId("record-life").textContent = lifeLabel(level);
    fill.style.width = "0%";
    void fill.offsetWidth;
    requestAnimationFrame(() => { fill.style.width = `${Math.max(4, level)}%`; });
    fill.style.background = palette.length === 1
        ? palette[0]
        : `linear-gradient(90deg, ${palette.join(", ")})`;

    const events = getIceSummary();
    byId("record-events").textContent = events.length
        ? events.map(({ name, count }) => `${name}사건 ${count}건`).join("\n")
        : "아직 일어난 사건이 없어요";

    const thoughts = getFoamSummary();
    byId("record-thoughts").textContent = thoughts.length ? thoughts.join(", ") : "-";
}


/* 담인 생성 → 잔 광장
   생성 연출이 끝나면 완성한 잔을 저장하고 잔 광장(gallery.html)으로 넘어갑니다.
   잔 광장에서는 이 잔이 위에서 풍덩 빠지듯 들어옵니다. */
const daminStoreKey = "ondam-damins";     // 지금까지 태어난 담인 목록
const newDaminKey = "ondam-new-damin";    // 방금 태어난 담인 (잔 광장에서 풍덩 들어올 잔)

// 경로 숫자를 소수 첫째 자리까지만 남겨 저장 용량을 줄입니다.
const trimPath = (d) => d.replace(/(\d+\.\d)\d+/g, "$1");

function snapshotDamin(name) {
    const shape = computeCup(selected);
    if (!shape || !lastWaterShape) return null;

    const text = (id) => byId(id)?.textContent.trim() ?? "";

    return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        createdAt: new Date().toISOString(),
        cup: {
            silhouette: trimPath(shape.silhouette),
            rim: trimPath(shape.rim),
            top: shape.top,
            bottom: shape.bottom,
            surface: lastWaterShape.surface,
            startSurface: lastWaterShape.surface,
            waterStops: lastWaterShape.stops,
            rimStops: rimStopsFor(lastWaterShape.stops),
            wave: lastWaterShape.wave,
            width: lastWaterShape.width,
            ice: getIceSnapshot(),
            foam: getFoamSnapshot()
        },
        record: {
            personality: text("record-personality"),
            temperament: text("record-temperament"),
            state: text("record-state"),
            life: text("record-life"),
            lifeLevel: Number(waterLevel.value),
            events: text("record-events"),
            thoughts: text("record-thoughts")
        }
    };
}

birthEditor.addEventListener("ondam-creation-finished", (event) => {
    const damin = snapshotDamin(event.detail?.name ?? "");

    if (damin) {
        try {
            sessionStorage.setItem(newDaminKey, JSON.stringify(damin));
        } catch {
            // 저장할 수 없으면 잔 광장에 새 잔이 나타나지 않습니다.
        }

        try {
            const list = JSON.parse(localStorage.getItem(daminStoreKey) ?? "[]");
            const saved = Array.isArray(list) ? list : [];
            saved.push(damin);
            localStorage.setItem(daminStoreKey, JSON.stringify(saved.slice(-80)));
        } catch {
            // 저장 공간이 부족해도 방금 태어난 담인은 잔 광장에 나타납니다.
        }
    }

    try {
        sessionStorage.setItem("ondam-plaza-reveal", "1");   // 잔 광장에서 파란 물이 걷히는 연출
    } catch {
        // 연출 없이 넘어갑니다.
    }

    window.location.assign("./gallery.html");
});
/* 잔 이미지 저장: 잔 카드 창을 띄우고 그림을 저장합니다. (save.js) */
birthEditor.addEventListener("ondam-image-save-request", (event) => {
    const damin = snapshotDamin(event.detail?.name ?? "");
    if (damin) openSaveDialog(damin);
});