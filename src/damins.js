/* ───────────────────────── 담인 저장소 (Firestore) ─────────────────────────
   모든 페이지(잔 만들기 · 잔 광장 · 잔 둘러보기 · 담인 기록 공간)가 같은 담인 목록을 씁니다.
   Firestore의 "damins" 모음에 담인 하나가 문서 하나로 저장됩니다.

   문서 모양
     name, bornAt(처음 태어난 시각, 순서용), createdAt(이번 생이 시작된 시각),
     owner(만든 브라우저의 익명 번호 — 화면에는 보이지 않고 삭제할 때만 씀),
     dead, diedAt, drained(광장에서 끌려 다녀 줄어든 물), cup, record

   페이지에서는 예전과 같은 모양(d.cup.drained 등)으로 쓸 수 있게 바꿔서 돌려줍니다. */

import {
    collection, doc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot
} from "firebase/firestore";
import { db, ready } from "./firebase.js";

const damins = collection(db, "damins");

export { ready };

// Firestore 문서 → 페이지에서 쓰는 담인
export function fromDoc(snap) {
    const data = snap.data();
    if (!data?.cup?.silhouette || !Array.isArray(data.cup.waterStops)) return null;
    return {
        ...data,
        id: snap.id,
        dead: Boolean(data.dead),
        cup: { ...data.cup, drained: Number(data.drained) || 0 }
    };
}

const byBirth = (a, b) =>
    (Date.parse(a.bornAt ?? a.createdAt) || 0) - (Date.parse(b.bornAt ?? b.createdAt) || 0);

// 태어난 차례대로 모든 담인
export async function loadAll() {
    const snap = await getDocs(damins);
    return snap.docs.map(fromDoc).filter(Boolean).sort(byBirth);
}

// 실시간으로 바뀌는 것 지켜보기: onChange({ type: "added" | "modified" | "removed", damin, id })
export function watchAll(onChange) {
    let first = true;
    return onSnapshot(damins, (snap) => {
        // 처음 한 번은 이미 불러온 목록이라 건너뜀
        if (first) { first = false; return; }
        snap.docChanges().forEach((change) => {
            // 이 기기에서 방금 바꾼 것(아직 저장 중)은 이미 화면에 반영돼 있어서 건너뜀
            if (change.doc.metadata.hasPendingWrites) return;
            onChange({ type: change.type, id: change.doc.id, damin: fromDoc(change.doc) });
        });
    }, () => { /* 연결이 끊기면 조용히 기다립니다. */ });
}

// 새 담인 저장 (만든 브라우저의 익명 번호를 함께)
export async function addDamin(d) {
    const user = await ready;
    const { drained = 0, ...cup } = d.cup ?? {};
    await setDoc(doc(damins, d.id), {
        name: String(d.name ?? "").slice(0, 24),
        bornAt: d.bornAt ?? d.createdAt,
        createdAt: d.createdAt,
        owner: user.uid,
        dead: false,
        diedAt: null,
        drained,
        cup,
        record: d.record ?? {}
    });
}

// 생을 마침
export async function markDead(id, diedAt = new Date().toISOString()) {
    await ready;
    await updateDoc(doc(damins, id), { dead: true, diedAt });
}

// 광장에서 끌려 다녀 줄어든 물
export async function setDrained(id, drained) {
    await ready;
    await updateDoc(doc(damins, id), { drained });
}

// 다시 담기(되살리기): 같은 정보 그대로, 물이 가득 찬 새 생
export async function revive(id, createdAt) {
    await ready;
    const ref = doc(damins, id);
    // 규칙상 '생을 마친 담인'만 되살릴 수 있어서, 생을 마쳤다는 표시를 먼저 보내고 바로 이어서 되살립니다.
    // (두 저장을 기다리지 않고 차례로 보내야 중간 상태가 화면에 끼어들지 않습니다.)
    const first = updateDoc(ref, { dead: true });
    const second = updateDoc(ref, { dead: false, diedAt: null, drained: 0, createdAt });
    await Promise.all([first, second]);
}

// 삭제 (만든 사람만 — Firestore 규칙이 확인합니다)
export async function removeDamin(id) {
    await ready;
    await deleteDoc(doc(damins, id));
}

// 이 담인을 지금 브라우저가 만들었는지
export async function isMine(d) {
    try {
        const user = await ready;
        return Boolean(d?.owner) && d.owner === user.uid;
    } catch {
        return false;
    }
}