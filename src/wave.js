/* 물결 — 잔 만들기 화면과 똑같은 공식
   파동 0(잔잔함)이면 완전히 평평하고, 일렁임·출렁임은 만들 때 본 세기 그대로 */
const RIM = 3;
export const STILL = Math.PI / 2; // 멈춘 그림(사진·SVG)에서 쓰는 순간

export function waveOf(cup = {}) {
    const strength = Math.max(0, Math.min(1, Number(cup.wave) || 0));
    const height = (cup.bottom - cup.top) || 300;
    const maxAmplitude = Math.min(16, height * .12);
    const edgeSpace = Math.min(height * .24, Math.max(height * .04, maxAmplitude + RIM + 3));
    return {
        amp: Math.max(0, strength * Math.min(maxAmplitude, edgeSpace - RIM - 2)),
        length: Math.max(34, (cup.width || 180) / 1.65),
        period: 3600 - 1400 * strength
    };
}

/* x 위치의 수면 높이 변화. ms = 흐른 시간(밀리초), offset = 잔마다 다른 시작점 */
export function waveY(w, x, ms = 0, offset = 0) {
    if (!w.amp) return 0;
    const phase = ms / w.period * Math.PI * 2 + offset;
    const lift = Math.sin(phase + .65) * w.amp * .2;
    const rocking = w.amp * (.22 + .58 * Math.sin(phase));
    return lift + Math.sin((x - 150) / w.length * Math.PI * 2) * rocking;
}