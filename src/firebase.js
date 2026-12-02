/* ───────────────────────── Firebase 연결 ─────────────────────────
   온담의 담인들을 모두가 함께 보는 저장소(Firestore)에 연결합니다.
   - 설정값(firebaseConfig)은 공개돼도 괜찮은 값입니다. 실제 보호는 Firestore 보안 규칙이 맡습니다.
   - 관람객은 회원가입 없이 '익명 로그인'으로 고유 번호를 받습니다.
     (내가 만든 담인인지 구분할 때만 씁니다. 이름·이메일 같은 개인정보는 받지 않습니다.) */

import { initializeApp } from "firebase/app";
import {
    initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager
} from "firebase/firestore";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";

const firebaseConfig = {
    apiKey: "AIzaSyBokLvhm1Yr4yJhhiVm16-LVnUg7mDfnAg",
    authDomain: "ondam-3f3bc.firebaseapp.com",
    projectId: "ondam-3f3bc",
    storageBucket: "ondam-3f3bc.firebasestorage.app",
    messagingSenderId: "510040687393",
    appId: "1:510040687393:web:ed0e8c818cf39e9739f460"
};

const app = initializeApp(firebaseConfig);

// 인터넷이 잠깐 끊겨도 이 기기에 저장해 두었다가, 다시 연결되면 알아서 올립니다.
// (값이 비어 있는 항목은 저장할 때 건너뜁니다.)
function makeDb() {
    try {
        return initializeFirestore(app, {
            ignoreUndefinedProperties: true,
            localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        });
    } catch {
        return getFirestore(app);
    }
}

export const db = makeDb();
export const auth = getAuth(app);

// 익명 로그인이 끝나면 사용자(고유 번호 user.uid)를 돌려줍니다.
// 같은 브라우저에서는 다시 열어도 같은 번호가 유지됩니다.
export const ready = new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
        if (user) {
            stop();
            resolve(user);
        } else {
            signInAnonymously(auth).catch(reject);
        }
    });
});