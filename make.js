import { setIceStep, setIceWater, getIceSummary, getIceSnapshot } from "./ice.js";
import { hasSelectedFoam, setFoamStep, setFoamWater, getFoamSummary, getFoamSnapshot } from "./foam.js";
import { setBirthPreviewPinned } from "./birth.js";
import { startCupSamples } from "./samples.js";
import { openSaveDialog } from "./save.js";
import { shapes, temperaments, rimThickness, mixColor, computeCup, darkenKeepSaturation, rimStopsFor, sampleStops } from "./cup-geometry.js";



const slots = [
    ["상단 도형 선택", "외부 성격"],
    ["첫 번째 중간 도형 선택", "일상 성격 1"],
    ["두 번째 중간 도형 선택", "일상 성격 2"],
    ["하단 도형 선택", "깊은 내면 성격"]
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
   생성 연출이 끝나면 완성한 잔을 모두가 함께 보는 저장소(Firestore)에 저장하고 잔 광장(gallery.html)으로 넘어갑니다.
   잔 광장에서는 이 잔이 위에서 풍덩 빠지듯 들어옵니다. */
const newDaminKey = "ondam-new-damin";    // 방금 태어난 담인 (잔 광장에서 풍덩 들어올 잔)

// 경로 숫자를 소수 첫째 자리까지만 남겨 저장 용량을 줄입니다.
const trimPath = (d) => d.replace(/(\d+\.\d)\d+/g, "$1");

function snapshotDamin(name) {
    const shape = computeCup(selected);
    if (!shape || !lastWaterShape) return null;

    const text = (id) => byId(id)?.textContent.trim() ?? "";
    const now = new Date().toISOString();

    return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        bornAt: now,          // 처음 태어난 시각 (기록 공간의 순서)
        createdAt: now,       // 이번 생이 시작된 시각 (수명 계산)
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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

birthEditor.addEventListener("ondam-creation-finished", async (event) => {
    const damin = snapshotDamin(event.detail?.name ?? "");

    if (damin) {
        // 잔 광장에서 바로 풍덩 들어오도록 넘겨 두고 (저장이 늦어져도 잔 광장이 한 번 더 저장합니다)
        try {
            sessionStorage.setItem(newDaminKey, JSON.stringify(damin));
        } catch {
            // 저장할 수 없으면 잔 광장에 새 잔이 바로 나타나지 않습니다.
        }

        // 모두가 함께 보는 저장소에 저장 (인터넷이 느려도 오래 기다리지 않고 넘어갑니다)
        // 저장소 연결은 이때만 불러와서, 연결에 문제가 있어도 잔 만들기 화면은 그대로 동작합니다.
        const save = import("./src/damins.js").then(({ addDamin }) => addDamin(damin));
        await Promise.race([save.catch(() => { }), wait(2500)]);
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