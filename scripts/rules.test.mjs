/**
 * Firestore 安全規則測試（在 Firestore 模擬器上執行，不碰線上資料）。
 *
 * 前置需求：
 *   1. JDK 21 以上（firebase-tools 15 的模擬器要求）。
 *      這台電腦另裝有舊的 Java 8 且在 PATH 中排在前面，
 *      故由 scripts/run-rules-test.mjs 於執行時自動挑出夠新的 JDK，不需手動設環境變數。
 *   2. npm i --no-save @firebase/rules-unit-testing --legacy-peer-deps
 *      （刻意不列入 devDependencies，避免一般安裝時的 peer 版本衝突；缺少時啟動器會提示）。
 * 執行方式：npm run test:rules
 *
 * 驗證重點（對應 SPEC 2.7 權限模型）：
 * 1. 管理員（email 白名單）可讀寫全部資料，並可刪除業務/屬性/公版、核准帳號。
 * 2. 已核准的一般使用者可讀、可新增、可編輯，但**不可刪除業務、屬性、待辦公版**。
 * 3. 待審核 / 未通過的帳號完全不能存取業務資料。
 * 4. 一般使用者不可自行把自己改成 approved 或 admin（不可自我提權）。
 * 5. **解鎖專用帳號**（role == 'unlocker'）讀不到任何業務資料，
 *    解鎖工單只讀得到自己送的、不可回寫結果、不可冒用他人名義申請。
 * 6. **測試用傷票**：號碼只能接續往下領（計數器、領取紀錄、單位週用量必須一起寫、互相對得上），
 *    不能挑號碼、跳號或冒名；單位須為月報表上的分隊且同單位每週最多 30 張；
 *    解鎖專用帳號只讀得到自己的領取紀錄。
 * 7. **鎖定時段**（v1.32）：案件月份（TEMSIS 前 6 碼）在鎖定月份（含）以前的工單誰都送不出去
 *    （尚未設定時預設鎖到 2026-09）；只有管理員與救護科管理者能改鎖定時段，且不可刪除。
 *    v1.33 起管理員與救護科管理者帶 `lockBypass: true` 可不受鎖定限制，其他人不能帶、也不能事後改成 true。
 *    v1.46 起每月 1 日台灣時間 12 點自動鎖上個月（含）以前，與手動設定取較晚者；
 *    測試的月份一律依「現在」計算（`AUTO_LOCKED_MONTH`），哪一天跑都成立。
 * 8. **申請人姓名**（v1.46）：送單必填、最多 30 字，回寫結果時不可竄改。
 * 9. **數據紀錄**（v1.48）：業務人員可建表、改欄位、增改資料，不可冒名、不可刪除；
 *    解鎖專用與待審核帳號完全讀不到；一次批次寫入 400 筆不會撞到規則的讀取上限。
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const ADMIN_EMAIL = 'seansu1220@gmail.com';

/** `YYYY-MM` 往後（負數往前）推幾個月。 */
function shiftMonth(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/**
 * 現在每月自動鎖定到哪個月（含）：台灣時間往回推 12 小時所在月份的前一個月。
 * ⚠️ 須與規則的 autoLockedThroughMonth()、src/lib/unlockLockLogic.ts 同算法。
 */
const AUTO_LOCKED_MONTH = (() => {
  const shifted = new Date(Date.now() + (8 - 12) * 3_600_000);
  const month = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
  return shiftMonth(month, -1);
})();
/** 自動鎖定之後的第一個月（＝目前還開放申請的月份）。 */
const OPEN_MONTH = shiftMonth(AUTO_LOCKED_MONTH, 1);

/** 造一個落在某月份的 22 碼 TEMSIS（尾碼用來區分同月份的不同件）。 */
function temsisOf(monthKey, tail) {
  return `${monthKey.replace('-', '')}0110100310${String(tail).padStart(4, '0')}`;
}
const PROJECT_ID = 'ems-rules-test';

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    rules: readFileSync('firebase/firestore.rules', 'utf8'),
    host: '127.0.0.1',
    port: 8080,
  },
});

/** 取得指定身分的 Firestore 實例（token 內帶 email，規則以此判定管理員）。 */
function dbFor(uid, email) {
  return testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();
}

/** 以繞過規則的方式預先寫入測試資料。 */
async function seed(writer) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await writer(context.firestore());
  });
}

const results = [];
async function check(name, promise) {
  try {
    await promise;
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, message: error.message });
  }
}

await testEnv.clearFirestore();

// ── 預置資料：管理員、已核准成員、待審核者，以及一筆既有業務 ──
await seed(async (db) => {
  await setDoc(doc(db, 'users/admin-uid'), {
    uid: 'admin-uid',
    email: ADMIN_EMAIL,
    displayName: '股長',
    role: 'admin',
    status: 'approved',
  });
  await setDoc(doc(db, 'users/member-uid'), {
    uid: 'member-uid',
    email: 'member@example.com',
    displayName: '同事',
    role: 'member',
    status: 'approved',
  });
  await setDoc(doc(db, 'users/pending-uid'), {
    uid: 'pending-uid',
    email: 'pending@example.com',
    displayName: '待審核者',
    role: 'member',
    status: 'pending',
  });
  await setDoc(doc(db, 'tasks/task-1'), {
    title: '既有業務',
    categoryId: 'cat-1',
    ownerUid: 'admin-uid',
    completed: false,
  });
  await setDoc(doc(db, 'tasks/task-2'), {
    title: '待刪業務',
    categoryId: 'cat-1',
    ownerUid: 'admin-uid',
    completed: false,
  });
  await setDoc(doc(db, 'categories/cat-1'), { name: '採購', sortOrder: 0, ownerUid: 'admin-uid' });
  await setDoc(doc(db, 'categories/cat-2'), { name: '待刪屬性', sortOrder: 1, ownerUid: 'admin-uid' });
  await setDoc(doc(db, 'checklistTemplates/tpl-1'), {
    name: '標案標準流程',
    items: [{ id: 'i1', content: '簽陳核准', sortOrder: 0 }],
    ownerUid: 'admin-uid',
  });
  await setDoc(doc(db, 'users/unlocker-uid'), {
    uid: 'unlocker-uid',
    email: 'squad@example.com',
    displayName: '某分隊',
    role: 'unlocker',
    status: 'approved',
  });
  await setDoc(doc(db, 'users/ems-manager-uid'), {
    uid: 'ems-manager-uid',
    email: 'ems-manager@example.com',
    displayName: '救護科管理者',
    role: 'emsManager',
    status: 'approved',
  });
  await setDoc(doc(db, 'unlockRequests/req-mine'), {
    temsis: '2026071210100310384101',
    reason: '處置漏填',
    requestedBy: 'unlocker-uid',
    requestedByName: '某分隊',
    applicantName: '王小明',
    requestedAt: '2026-08-06T01:00:00.000Z',
    status: 'pending',
    result: null,
  });
  await setDoc(doc(db, 'unlockRequests/req-others'), {
    temsis: '2026071210100310384102',
    reason: '別隊送的',
    requestedBy: 'member-uid',
    requestedByName: '同事',
    applicantName: '同事',
    requestedAt: '2026-08-06T02:00:00.000Z',
    status: 'pending',
    result: null,
  });
  await setDoc(doc(db, 'holidays/2027'), {
    year: 2027,
    holidays: [{ date: '2027-01-01', name: '開國紀念日' }],
    workdays: [],
    offDayCount: 121,
    updatedBy: 'admin-uid',
  });
});

const admin = dbFor('admin-uid', ADMIN_EMAIL);
const member = dbFor('member-uid', 'member@example.com');
const pending = dbFor('pending-uid', 'pending@example.com');
const unlocker = dbFor('unlocker-uid', 'squad@example.com');
const emsManager = dbFor('ems-manager-uid', 'ems-manager@example.com');

// ── 1. 管理員 ──
await check('管理員可讀業務', assertSucceeds(getDoc(doc(admin, 'tasks/task-1'))));
await check('管理員可列出使用者', assertSucceeds(getDocs(collection(admin, 'users'))));
await check(
  '管理員可核准帳號',
  assertSucceeds(updateDoc(doc(admin, 'users/pending-uid'), { status: 'approved' })),
);
await check('管理員可刪除業務', assertSucceeds(deleteDoc(doc(admin, 'tasks/task-2'))));
await check('管理員可刪除屬性', assertSucceeds(deleteDoc(doc(admin, 'categories/cat-2'))));
await check(
  '管理員可匯入假日清單',
  assertSucceeds(
    setDoc(doc(admin, 'holidays/2028'), {
      year: 2028,
      holidays: [{ date: '2028-01-03', name: '補假' }],
      workdays: [],
      offDayCount: 120,
      updatedBy: 'admin-uid',
    }),
  ),
);
await check('管理員可刪除假日清單', assertSucceeds(deleteDoc(doc(admin, 'holidays/2028'))));

// 復原 pending 狀態供後續測試
await seed(async (db) => {
  await updateDoc(doc(db, 'users/pending-uid'), { status: 'pending' });
});

// ── 2. 已核准的一般使用者 ──
await check('成員可讀業務（共用資料）', assertSucceeds(getDoc(doc(member, 'tasks/task-1'))));
await check('成員可列出業務', assertSucceeds(getDocs(collection(member, 'tasks'))));
await check(
  '成員可編輯業務',
  assertSucceeds(updateDoc(doc(member, 'tasks/task-1'), { title: '同事改的標題' })),
);
await check(
  '成員可新增業務（ownerUid 為自己）',
  assertSucceeds(
    setDoc(doc(member, 'tasks/task-new'), {
      title: '同事新增',
      categoryId: 'cat-1',
      ownerUid: 'member-uid',
    }),
  ),
);
await check(
  '成員不可冒用他人 ownerUid 新增業務',
  assertFails(
    setDoc(doc(member, 'tasks/task-fake'), {
      title: '冒名',
      categoryId: 'cat-1',
      ownerUid: 'admin-uid',
    }),
  ),
);
await check('成員不可刪除業務', assertFails(deleteDoc(doc(member, 'tasks/task-1'))));
await check('成員不可列出使用者清單', assertFails(getDocs(collection(member, 'users'))));
await check(
  '成員不可自我提權為 admin',
  assertFails(updateDoc(doc(member, 'users/member-uid'), { role: 'admin' })),
);
await check(
  '成員可改自己的顯示名稱',
  assertSucceeds(updateDoc(doc(member, 'users/member-uid'), { displayName: '新名字' })),
);
await check(
  '成員可改屬性名稱',
  assertSucceeds(updateDoc(doc(member, 'categories/cat-1'), { name: '採購2' })),
);
await check('成員不可刪除屬性', assertFails(deleteDoc(doc(member, 'categories/cat-1'))));
await check(
  '成員可編輯待辦公版內容',
  assertSucceeds(updateDoc(doc(member, 'checklistTemplates/tpl-1'), { name: '標案流程 v2' })),
);
await check(
  '成員不可刪除待辦公版',
  assertFails(deleteDoc(doc(member, 'checklistTemplates/tpl-1'))),
);
await check('成員可讀假日清單（首頁天數要用）', assertSucceeds(getDoc(doc(member, 'holidays/2027'))));
await check(
  '成員不可匯入假日清單（會改變所有人看到的天數）',
  assertFails(updateDoc(doc(member, 'holidays/2027'), { offDayCount: 999 })),
);

// ── 3. 待審核帳號 ──
await check('待審核者不可讀業務', assertFails(getDoc(doc(pending, 'tasks/task-1'))));
await check('待審核者不可列出業務', assertFails(getDocs(collection(pending, 'tasks'))));
await check(
  '待審核者不可新增業務',
  assertFails(
    setDoc(doc(pending, 'tasks/task-x'), {
      title: '未核准',
      categoryId: 'cat-1',
      ownerUid: 'pending-uid',
    }),
  ),
);
await check('待審核者不可讀假日清單', assertFails(getDoc(doc(pending, 'holidays/2027'))));
await check('待審核者可讀自己的帳號文件', assertSucceeds(getDoc(doc(pending, 'users/pending-uid'))));
await check(
  '待審核者不可自我核准',
  assertFails(updateDoc(doc(pending, 'users/pending-uid'), { status: 'approved' })),
);

// ── 4. 註冊（建立 users 文件） ──
const newcomer = dbFor('new-uid', 'newcomer@example.com');
await check(
  '新使用者註冊只能建立 pending 帳號',
  assertSucceeds(
    setDoc(doc(newcomer, 'users/new-uid'), {
      uid: 'new-uid',
      email: 'newcomer@example.com',
      displayName: '新人',
      role: 'member',
      status: 'pending',
    }),
  ),
);
const cheater = dbFor('cheat-uid', 'cheater@example.com');
await check(
  '新使用者不可註冊成已核准帳號',
  assertFails(
    setDoc(doc(cheater, 'users/cheat-uid'), {
      uid: 'cheat-uid',
      email: 'cheater@example.com',
      displayName: '作弊',
      role: 'member',
      status: 'approved',
    }),
  ),
);
const adminSignup = dbFor('admin2-uid', ADMIN_EMAIL);
await check(
  '管理員 email 註冊即為 approved',
  assertSucceeds(
    setDoc(doc(adminSignup, 'users/admin2-uid'), {
      uid: 'admin2-uid',
      email: ADMIN_EMAIL,
      displayName: '股長備用',
      role: 'admin',
      status: 'approved',
    }),
  ),
);

// ── 5. 解鎖專用帳號（權限最低，只碰得到解鎖工單）──
await check('解鎖專用帳號讀不到業務', assertFails(getDoc(doc(unlocker, 'tasks/task-1'))));
await check('解鎖專用帳號讀不到屬性', assertFails(getDocs(collection(unlocker, 'categories'))));
await check('解鎖專用帳號讀不到待辦公版', assertFails(getDocs(collection(unlocker, 'checklistTemplates'))));
await check('解鎖專用帳號讀不到假日清單', assertFails(getDoc(doc(unlocker, 'holidays/2027'))));
await check(
  '解鎖專用帳號不可新增業務',
  assertFails(
    addDoc(collection(unlocker, 'tasks'), { title: '偷加的', ownerUid: 'unlocker-uid' }),
  ),
);
await check(
  '解鎖專用帳號可送出自己的解鎖工單',
  assertSucceeds(
    addDoc(collection(unlocker, 'unlockRequests'), {
      temsis: temsisOf(OPEN_MONTH, 1),
      reason: '補登處置',
      requestedBy: 'unlocker-uid',
      requestedByName: '某分隊',
      applicantName: '王小明',
      requestedAt: '2026-08-06T03:00:00.000Z',
      status: 'pending',
      result: null,
    }),
  ),
);
await check(
  '不可冒用他人名義送工單',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), {
      temsis: temsisOf(OPEN_MONTH, 2),
      reason: '冒名',
      requestedBy: 'member-uid',
      requestedByName: '同事',
      applicantName: '王小明',
      requestedAt: '2026-08-06T03:00:00.000Z',
      status: 'pending',
      result: null,
    }),
  ),
);
await check(
  '不可直接送一張「已解鎖」的假工單',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), {
      temsis: temsisOf(OPEN_MONTH, 3),
      reason: '假的',
      requestedBy: 'unlocker-uid',
      requestedByName: '某分隊',
      applicantName: '王小明',
      requestedAt: '2026-08-06T03:00:00.000Z',
      status: 'unlocked',
      result: null,
    }),
  ),
);
await check(
  '解鎖專用帳號讀得到自己送的工單',
  assertSucceeds(
    getDocs(query(collection(unlocker, 'unlockRequests'), where('requestedBy', '==', 'unlocker-uid'))),
  ),
);
await check(
  '解鎖專用帳號不可整包撈別人的工單',
  assertFails(getDocs(collection(unlocker, 'unlockRequests'))),
);
await check(
  '解鎖專用帳號讀不到別人送的那一筆',
  assertFails(getDoc(doc(unlocker, 'unlockRequests/req-others'))),
);
await check(
  '解鎖專用帳號不可自己回寫「已解鎖」',
  assertFails(updateDoc(doc(unlocker, 'unlockRequests/req-mine'), { status: 'unlocked' })),
);
await check(
  '一般使用者看得到所有工單（他才是去跑的人）',
  assertSucceeds(getDocs(collection(member, 'unlockRequests'))),
);
await check(
  '一般使用者可回寫解鎖結果',
  assertSucceeds(
    updateDoc(doc(member, 'unlockRequests/req-mine'), {
      status: 'unlocked',
      result: {
        caseDate: '2026/07/12 10:38:41',
        vehicle: '大湳93',
        squad: '大湳分隊',
        detail: '已解鎖',
        processedAt: '2026-08-06T04:00:00.000Z',
        processedBy: '股長',
      },
    }),
  ),
);
await check(
  '管理員可把工單退回待處理重跑（重新送單）',
  assertSucceeds(
    updateDoc(doc(admin, 'unlockRequests/req-mine'), { status: 'pending', result: null }),
  ),
);
await check(
  '回寫結果時不可竄改申請內容',
  assertFails(
    updateDoc(doc(member, 'unlockRequests/req-others'), {
      temsis: '改掉的編號',
      status: 'unlocked',
    }),
  ),
);
// 刪除會把文件變不見，因此這三項一定要排在其他用得到這兩張工單的檢查之後。
await check(
  '一般使用者不可刪除工單',
  assertFails(deleteDoc(doc(member, 'unlockRequests/req-mine'))),
);
await check(
  '解鎖專用帳號不可刪除自己送的工單',
  assertFails(deleteDoc(doc(unlocker, 'unlockRequests/req-mine'))),
);
await check(
  '管理員可刪除任何一張工單',
  assertSucceeds(deleteDoc(doc(admin, 'unlockRequests/req-others'))),
);
await check(
  '待審核帳號不可送出解鎖工單',
  assertFails(
    addDoc(collection(pending, 'unlockRequests'), {
      temsis: temsisOf(OPEN_MONTH, 4),
      reason: '還沒核准',
      requestedBy: 'pending-uid',
      requestedByName: '待審核者',
      applicantName: '王小明',
      requestedAt: '2026-08-06T03:00:00.000Z',
      status: 'pending',
      result: null,
    }),
  ),
);

// ── 5.1 解鎖工單的鎖定時段（v1.32）──

/** 造一張要送出的工單（申請人＝自己、狀態 pending）。 */
function lockTestRequest(uid, temsis, lockBypass = false) {
  return {
    temsis,
    reason: '鎖定時段測試',
    requestedBy: uid,
    requestedByName: '測試',
    applicantName: '測試人員',
    requestedAt: '2026-11-03T01:00:00.000Z',
    status: 'pending',
    result: null,
    lockBypass,
  };
}

/** 救護科管理者／管理員改鎖定時段時要寫的內容。 */
function lockPolicy(uid, lockedThroughMonth) {
  return { lockedThroughMonth, updatedAt: serverTimestamp(), updatedBy: uid, updatedByName: '測試' };
}

await check(
  '尚未設定時預設鎖到 115 年 9 月：9 月的案件不能送',
  assertFails(addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', '2026093010100310380001'))),
);
await check(
  '尚未設定時：更早的月份也不能送',
  assertFails(addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', '2025120110100310380001'))),
);
await check(
  '管理員沒帶 lockBypass 也不能送鎖定時段（旗標要明確帶上）',
  assertFails(addDoc(collection(admin, 'unlockRequests'), lockTestRequest('admin-uid', '2026090110100310380001'))),
);
await check(
  '管理員不受鎖定限制（帶 lockBypass 可送鎖定時段）',
  assertSucceeds(addDoc(collection(admin, 'unlockRequests'), lockTestRequest('admin-uid', '2026090110100310380001', true))),
);
await check(
  '救護科管理者不受鎖定限制（帶 lockBypass 可送鎖定時段）',
  assertSucceeds(
    addDoc(collection(emsManager, 'unlockRequests'), lockTestRequest('ems-manager-uid', '2025120110100310380003', true)),
  ),
);
await check(
  '一般使用者不可自己帶 lockBypass 繞過鎖定',
  assertFails(addDoc(collection(member, 'unlockRequests'), lockTestRequest('member-uid', '2026090110100310380002', true))),
);
await check(
  '解鎖專用帳號不可自己帶 lockBypass 繞過鎖定',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', '2026090110100310380003', true)),
  ),
);
await check(
  '一般使用者不可把既有工單的 lockBypass 改成 true',
  assertFails(updateDoc(doc(member, 'unlockRequests/req-mine'), { lockBypass: true })),
);
await check(
  '管理員重新送單可順便設 lockBypass',
  assertSucceeds(
    updateDoc(doc(admin, 'unlockRequests/req-mine'), { status: 'pending', result: null, lockBypass: true }),
  ),
);
await check(
  'TEMSIS 不到 6 碼（判不出月份）不能送',
  assertFails(addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', '20261'))),
);
await check('解鎖專用帳號讀得到鎖定時段', assertSucceeds(getDoc(doc(unlocker, 'unlockPolicy/main'))));
await check('待審核帳號讀不到鎖定時段', assertFails(getDoc(doc(pending, 'unlockPolicy/main'))));
await check(
  '一般使用者不可改鎖定時段',
  assertFails(setDoc(doc(member, 'unlockPolicy/main'), lockPolicy('member-uid', null))),
);
await check(
  '解鎖專用帳號不可改鎖定時段',
  assertFails(setDoc(doc(unlocker, 'unlockPolicy/main'), lockPolicy('unlocker-uid', null))),
);
await check(
  '救護科管理者可手動鎖到比自動更晚的月份',
  assertSucceeds(setDoc(doc(emsManager, 'unlockPolicy/main'), lockPolicy('ems-manager-uid', OPEN_MONTH))),
);
await check(
  '手動鎖到比自動更晚時：手動鎖定的那個月不能送',
  assertFails(addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', temsisOf(OPEN_MONTH, 11)))),
);
await check(
  '手動鎖到比自動更晚時：再下一個月可以送',
  assertSucceeds(
    addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', temsisOf(shiftMonth(OPEN_MONTH, 1), 12))),
  ),
);
await check(
  '救護科管理者不可寫不合法的月份',
  assertFails(setDoc(doc(emsManager, 'unlockPolicy/main'), lockPolicy('ems-manager-uid', '2026-13'))),
);
await check(
  '救護科管理者不可冒用別人當修改者',
  assertFails(setDoc(doc(emsManager, 'unlockPolicy/main'), lockPolicy('admin-uid', '2026-08'))),
);
await check(
  '鎖定時段不可夾帶其他欄位',
  assertFails(setDoc(doc(emsManager, 'unlockPolicy/main'), { ...lockPolicy('ems-manager-uid', '2026-08'), extra: 1 })),
);
await check(
  '管理員可改鎖定時段（全部解除）',
  assertSucceeds(setDoc(doc(admin, 'unlockPolicy/main'), lockPolicy('admin-uid', null))),
);
await check(
  '手動全部解除後：還開放的月份可以送',
  assertSucceeds(addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', temsisOf(OPEN_MONTH, 13)))),
);
await check(
  '手動全部解除後：每月自動鎖定的月份（上個月）仍不能送',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', temsisOf(AUTO_LOCKED_MONTH, 14))),
  ),
);
await check(
  '手動全部解除後：更早的月份也仍被自動鎖定',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), lockTestRequest('unlocker-uid', temsisOf(shiftMonth(AUTO_LOCKED_MONTH, -5), 15))),
  ),
);
await check(
  '自動鎖定的月份：管理員帶 lockBypass 仍可送',
  assertSucceeds(
    addDoc(collection(admin, 'unlockRequests'), lockTestRequest('admin-uid', temsisOf(AUTO_LOCKED_MONTH, 16), true)),
  ),
);

// ── 5.2 申請人姓名（v1.46）──
await check(
  '沒填申請人不能送',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), {
      ...lockTestRequest('unlocker-uid', temsisOf(OPEN_MONTH, 21)),
      applicantName: '',
    }),
  ),
);
await check(
  '沒帶申請人欄位不能送',
  assertFails(
    addDoc(
      collection(unlocker, 'unlockRequests'),
      (({ applicantName: _omitted, ...rest }) => rest)(lockTestRequest('unlocker-uid', temsisOf(OPEN_MONTH, 22))),
    ),
  ),
);
await check(
  '申請人超過 30 字不能送',
  assertFails(
    addDoc(collection(unlocker, 'unlockRequests'), {
      ...lockTestRequest('unlocker-uid', temsisOf(OPEN_MONTH, 23)),
      applicantName: '名'.repeat(31),
    }),
  ),
);
await check(
  '回寫結果時不可改申請人',
  assertFails(updateDoc(doc(member, 'unlockRequests/req-mine'), { applicantName: '別人' })),
);
await check(
  '回寫結果可帶分隊未結案名單',
  assertSucceeds(
    updateDoc(doc(member, 'unlockRequests/req-mine'), {
      status: 'unlocked',
      result: { squad: '大湳分隊', squadOpenCases: [temsisOf(OPEN_MONTH, 31)] },
    }),
  ),
);
await check('鎖定時段連管理員也不可刪除', assertFails(deleteDoc(doc(admin, 'unlockPolicy/main'))));
await check(
  '救護科管理者讀不到業務',
  assertFails(getDoc(doc(emsManager, 'tasks/task-1'))),
);
await check('救護科管理者讀不到屬性', assertFails(getDocs(collection(emsManager, 'categories'))));
await check('救護科管理者讀不到待辦公版', assertFails(getDocs(collection(emsManager, 'checklistTemplates'))));
await check('救護科管理者讀不到假日清單', assertFails(getDoc(doc(emsManager, 'holidays/2027'))));
await check(
  '救護科管理者不可新增業務',
  assertFails(addDoc(collection(emsManager, 'tasks'), { title: '偷加的', ownerUid: 'ems-manager-uid' })),
);
await check(
  '救護科管理者看得到所有人的解鎖工單',
  assertSucceeds(getDocs(collection(emsManager, 'unlockRequests'))),
);
await check(
  '救護科管理者不可回寫解鎖結果（那是救護科電腦的事）',
  assertFails(updateDoc(doc(emsManager, 'unlockRequests/req-mine'), { status: 'unlocked' })),
);
await check(
  '救護科管理者只看得到自己領的傷票紀錄（不帶條件查全部會被擋）',
  assertFails(getDocs(collection(emsManager, 'triageTagIssues'))),
);

// ── 5.2 「立即比對」請求（v1.37，只有管理員按得了）──

/** 管理員按「立即比對」時要寫的內容。 */
function revisionCheckRequest(uid) {
  return { requestedAt: serverTimestamp(), requestedBy: uid, requestedByName: '測試' };
}
const revisionCheckDoc = (db) => doc(db, 'unlockControl/revisionCheck');

await check(
  '一般使用者不可送出立即比對',
  assertFails(setDoc(revisionCheckDoc(member), revisionCheckRequest('member-uid'), { merge: true })),
);
await check(
  '救護科管理者不可送出立即比對',
  assertFails(setDoc(revisionCheckDoc(emsManager), revisionCheckRequest('ems-manager-uid'), { merge: true })),
);
await check(
  '立即比對不可冒用別人當送出者',
  assertFails(setDoc(revisionCheckDoc(admin), revisionCheckRequest('member-uid'), { merge: true })),
);
await check(
  '立即比對不可夾帶其他欄位',
  assertFails(setDoc(revisionCheckDoc(admin), { ...revisionCheckRequest('admin-uid'), status: 'done' }, { merge: true })),
);
await check(
  '管理員可送出立即比對',
  assertSucceeds(setDoc(revisionCheckDoc(admin), revisionCheckRequest('admin-uid'), { merge: true })),
);
await check('本機監看（一般使用者）讀得到立即比對請求', assertSucceeds(getDoc(revisionCheckDoc(member))));
await check('解鎖專用帳號讀不到立即比對請求', assertFails(getDoc(revisionCheckDoc(unlocker))));
await check('救護科管理者讀不到立即比對請求', assertFails(getDoc(revisionCheckDoc(emsManager))));

const firstRequestAt = (await getDoc(revisionCheckDoc(member))).data().requestedAt;
await check(
  '本機監看可認領請求（比對中）',
  assertSucceeds(updateDoc(revisionCheckDoc(member), {
    status: 'running',
    handledRequestAt: firstRequestAt,
    handledByName: '程式帳號',
    startedAt: serverTimestamp(),
    finishedAt: null,
    checkedCount: null,
    comparedCount: null,
  })),
);
await check(
  '本機監看不可自己改請求時間',
  assertFails(updateDoc(revisionCheckDoc(member), { requestedAt: serverTimestamp() })),
);
await check(
  '本機監看不可寫不認得的狀態',
  assertFails(updateDoc(revisionCheckDoc(member), { status: 'whatever' })),
);
await check(
  '本機監看可寫回比對完成與筆數',
  assertSucceeds(updateDoc(revisionCheckDoc(member), {
    status: 'done', finishedAt: serverTimestamp(), checkedCount: 3, comparedCount: 1,
  })),
);
await check(
  '解鎖專用帳號不可回寫立即比對狀態',
  assertFails(updateDoc(revisionCheckDoc(unlocker), { status: 'running' })),
);
await check(
  '管理員再按一次：只更新請求，監看寫的結果留著',
  assertSucceeds(setDoc(revisionCheckDoc(admin), revisionCheckRequest('admin-uid'), { merge: true })),
);
await check('立即比對請求連管理員也不可刪除', assertFails(deleteDoc(revisionCheckDoc(admin))));

// ── 5.3 「匯出解鎖修改紀錄」請求（v1.38，只有管理員按得了，多帶日期區間）──

/** 管理員按「匯出」時要寫的內容。 */
function revisionReportRequest(uid, rangeStart = '2026-10-01', rangeEnd = '2026-10-31') {
  return { requestedAt: serverTimestamp(), requestedBy: uid, requestedByName: '測試', rangeStart, rangeEnd };
}
const revisionReportDoc = (db) => doc(db, 'unlockControl/revisionReport');

await check(
  '一般使用者不可送出匯出請求',
  assertFails(setDoc(revisionReportDoc(member), revisionReportRequest('member-uid'), { merge: true })),
);
await check(
  '救護科管理者不可送出匯出請求',
  assertFails(setDoc(revisionReportDoc(emsManager), revisionReportRequest('ems-manager-uid'), { merge: true })),
);
await check(
  '匯出請求的日期格式不對不收',
  assertFails(setDoc(revisionReportDoc(admin), revisionReportRequest('admin-uid', '2026/10/01'), { merge: true })),
);
await check(
  '匯出請求的起日晚於迄日不收',
  assertFails(setDoc(revisionReportDoc(admin), revisionReportRequest('admin-uid', '2026-10-31', '2026-10-01'), { merge: true })),
);
await check(
  '匯出請求一定要帶日期區間',
  assertFails(setDoc(revisionReportDoc(admin), revisionCheckRequest('admin-uid'), { merge: true })),
);
await check(
  '管理員可送出匯出請求（區間可調到日）',
  assertSucceeds(setDoc(revisionReportDoc(admin), revisionReportRequest('admin-uid', '2026-10-05', '2026-10-20'), { merge: true })),
);
await check(
  '立即比對的文件不可夾帶日期區間',
  assertFails(setDoc(revisionCheckDoc(admin), revisionReportRequest('admin-uid'), { merge: true })),
);
await check(
  '不認得的控制文件不能建',
  assertFails(setDoc(doc(admin, 'unlockControl/somethingElse'), revisionCheckRequest('admin-uid'))),
);

const reportRequestAt = (await getDoc(revisionReportDoc(member))).data().requestedAt;
await check(
  '本機監看可認領匯出請求',
  assertSucceeds(updateDoc(revisionReportDoc(member), {
    status: 'running', handledRequestAt: reportRequestAt, handledByName: '程式帳號', startedAt: serverTimestamp(),
    finishedAt: null, fileName: null, openCount: null, closedCount: null, changedCount: null,
    addedCount: null, errorMessage: null,
  })),
);
await check(
  '本機監看可寫回匯出結果（檔名與件數）',
  assertSucceeds(updateDoc(revisionReportDoc(member), {
    status: 'done', finishedAt: serverTimestamp(), fileName: '解鎖修改紀錄_2026-10-05至2026-10-20.xlsx',
    openCount: 1, closedCount: 2, changedCount: 1, addedCount: 2, errorMessage: null,
  })),
);
await check(
  '本機監看可寫回匯出失敗',
  assertSucceeds(updateDoc(revisionReportDoc(member), { status: 'failed', errorMessage: '產出失敗' })),
);
await check(
  '本機監看不可改匯出的日期區間',
  assertFails(updateDoc(revisionReportDoc(member), { rangeStart: '2026-01-01' })),
);

// ── 6. 測試用傷票（計數器 + 領取紀錄 + 單位週用量必須一起寫、互相對得上）──

/** 與 src/lib/triageTagNumber.ts 的 triageTagWeekIndex() 同算法（台灣時間、週一起算）。 */
const THIS_WEEK = Math.floor((Math.floor((Date.now() + 8 * 3_600_000) / 86_400_000) + 3) / 7);

/**
 * 模擬前端的一次領取：計數器往後推、單位本週用量加上去，同時建立一筆領取紀錄。
 * 各欄位都可以單獨竄改，用來測試規則擋不擋得住。
 */
function allocateTags(db, options) {
  const {
    before,
    count,
    requestedBy,
    unit = '大湳分隊',
    unitUsedBefore = 0,
    startSerial = before,
    advanceTo = before + count,
    usedAfter = unitUsedBefore + count,
    weekIndex = THIS_WEEK,
    writeUsage = true,
  } = options;
  const batch = writeBatch(db);
  batch.set(doc(db, 'triageTagCounter/main'), { nextSerial: advanceTo });
  if (writeUsage) {
    batch.set(doc(db, `triageTagUnitWeeks/${weekIndex}_${unit}`), {
      unit,
      weekIndex,
      used: usedAfter,
      lastStartSerial: startSerial,
    });
  }
  batch.set(doc(db, `triageTagIssues/${startSerial}`), {
    startSerial,
    count,
    unit,
    weekIndex,
    requestedBy,
    requestedByName: requestedBy,
    requestedAt: '2026-09-21T01:00:00.000Z',
  });
  return batch.commit();
}

await check(
  '解鎖專用帳號可領第一批傷票（H00T000 起 10 張，大湳分隊）',
  assertSucceeds(allocateTags(unlocker, { before: 0, count: 10, requestedBy: 'unlocker-uid' })),
);
await check(
  '一般使用者可接續領（H00T010 起 2 張，同單位累計 12 張）',
  assertSucceeds(allocateTags(member, { before: 10, count: 2, unitUsedBefore: 10, requestedBy: 'member-uid' })),
);
await check(
  '同單位一週超過 30 張會被擋（已 12 張再領 19 張）',
  assertFails(allocateTags(member, { before: 12, count: 19, unitUsedBefore: 12, requestedBy: 'member-uid' })),
);
await check(
  '不可少記單位用量（用量沒加上這次的張數）',
  assertFails(allocateTags(member, { before: 12, count: 9, unitUsedBefore: 12, usedAfter: 12, requestedBy: 'member-uid' })),
);
await check(
  '不可不寫單位用量就領（繞過每週上限）',
  assertFails(allocateTags(member, { before: 12, count: 9, unitUsedBefore: 12, writeUsage: false, requestedBy: 'member-uid' })),
);
await check(
  '不可把用量記到別的週（避開本週上限）',
  assertFails(allocateTags(member, { before: 12, count: 9, weekIndex: THIS_WEEK - 1, requestedBy: 'member-uid' })),
);
await check(
  '單位不是完整分隊名稱會被擋（大湳）',
  assertFails(allocateTags(member, { before: 12, count: 1, unit: '大湳', requestedBy: 'member-uid' })),
);
await check(
  '不在月報表名單上的分隊會被擋（台北分隊）',
  assertFails(allocateTags(member, { before: 12, count: 1, unit: '台北分隊', requestedBy: 'member-uid' })),
);
await check(
  '同單位剛好領滿 30 張可以（已 12 張再領 18 張）',
  assertSucceeds(allocateTags(member, { before: 12, count: 18, unitUsedBefore: 12, requestedBy: 'member-uid' })),
);
await check(
  '別的單位不受影響（龜山分隊領 5 張）',
  assertSucceeds(allocateTags(member, { before: 30, count: 5, unit: '龜山分隊', requestedBy: 'member-uid' })),
);
await check(
  '一般使用者不可選救護科',
  assertFails(allocateTags(member, { before: 35, count: 1, unit: '救護科', requestedBy: 'member-uid' })),
);
await check(
  '管理員可選救護科，且不受每週 30 張上限（一次 40 張）',
  assertSucceeds(allocateTags(admin, { before: 35, count: 40, unit: '救護科', requestedBy: 'admin-uid' })),
);
await check(
  '管理員的救護科可以累計超過 30 張（已 40 張再領 50 張）',
  assertSucceeds(allocateTags(admin, { before: 75, count: 50, unit: '救護科', unitUsedBefore: 40, requestedBy: 'admin-uid' })),
);
await check(
  '管理員選一般分隊仍受每週 30 張上限',
  assertFails(allocateTags(admin, { before: 125, count: 31, unit: '八德分隊', requestedBy: 'admin-uid' })),
);
await check(
  '救護科單次仍不可超過 100 張',
  assertFails(allocateTags(admin, { before: 125, count: 101, unit: '救護科', unitUsedBefore: 90, requestedBy: 'admin-uid' })),
);
await check(
  '不可自己挑號碼（起始號不等於計數器的下一號）',
  assertFails(
    allocateTags(member, { before: 125, startSerial: 170, count: 2, advanceTo: 172, unit: '八德分隊', requestedBy: 'member-uid' }),
  ),
);
await check(
  '不可偷跳號（計數器推進的張數與紀錄不符）',
  assertFails(allocateTags(member, { before: 125, count: 2, advanceTo: 140, unit: '八德分隊', requestedBy: 'member-uid' })),
);
await check(
  '不可只推計數器不留領取紀錄',
  assertFails(setDoc(doc(member, 'triageTagCounter/main'), { nextSerial: 140 })),
);
await check(
  '不可冒用他人名義領取',
  assertFails(allocateTags(member, { before: 125, count: 1, unit: '八德分隊', requestedBy: 'unlocker-uid' })),
);
await check(
  '待審核帳號不可領傷票',
  assertFails(allocateTags(pending, { before: 125, count: 1, unit: '八德分隊', requestedBy: 'pending-uid' })),
);
await check(
  '任何已核准帳號讀得到單位本週用量',
  assertSucceeds(getDoc(doc(unlocker, `triageTagUnitWeeks/${THIS_WEEK}_大湳分隊`))),
);
await check(
  '解鎖專用帳號讀得到自己的領取紀錄',
  assertSucceeds(getDoc(doc(unlocker, 'triageTagIssues/0'))),
);
await check(
  '解鎖專用帳號讀不到別人的領取紀錄',
  assertFails(getDoc(doc(unlocker, 'triageTagIssues/10'))),
);
await check(
  '解鎖專用帳號帶上自己的條件可以查清單',
  assertSucceeds(getDocs(query(collection(unlocker, 'triageTagIssues'), where('requestedBy', '==', 'unlocker-uid')))),
);
await check(
  '解鎖專用帳號不帶條件查全部會被擋',
  assertFails(getDocs(collection(unlocker, 'triageTagIssues'))),
);
await check('一般使用者可看全部領取紀錄', assertSucceeds(getDocs(collection(member, 'triageTagIssues'))));
await check(
  '領取紀錄不可修改',
  assertFails(updateDoc(doc(admin, 'triageTagIssues/0'), { count: 1 })),
);
await check('計數器不可刪除（管理員也不行）', assertFails(deleteDoc(doc(admin, 'triageTagCounter/main'))));
await check(
  '一般使用者不可刪除單位用量',
  assertFails(deleteDoc(doc(member, `triageTagUnitWeeks/${THIS_WEEK}_大湳分隊`))),
);
await check('一般使用者不可刪除領取紀錄', assertFails(deleteDoc(doc(member, 'triageTagIssues/10'))));
await check('管理員可刪除領取紀錄', assertSucceeds(deleteDoc(doc(admin, 'triageTagIssues/10'))));

// ── 6.5 PDF 工具使用紀錄（v1.29）──
const usage = (uid, email, extra = {}) => ({
  uid, userName: '測試者', email, action: 'downloadAll', pageCount: 3, fileCount: 1, sourceCount: 1, markedPages: 0,
  usedAt: serverTimestamp(), ...extra,
});
await check('成員可記自己的 PDF 使用紀錄', assertSucceeds(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', 'member@example.com'))));
await check('解鎖專用帳號也可記自己的 PDF 使用紀錄', assertSucceeds(addDoc(collection(unlocker, 'pdfToolUsage'), usage('unlocker-uid', 'squad@example.com'))));
await check('不可冒名記別人的使用紀錄', assertFails(addDoc(collection(member, 'pdfToolUsage'), usage('admin-uid', 'member@example.com'))));
await check('使用紀錄的 email 必須是自己的', assertFails(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', ADMIN_EMAIL))));
await check('使用紀錄不收檔名等多餘欄位', assertFails(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', 'member@example.com', { fileName: '王小明.pdf' }))));
await check('使用紀錄時間必須是伺服器時間', assertFails(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', 'member@example.com', { usedAt: new Date('2020-01-01') }))));
await check('開啟檔案也可記使用紀錄', assertSucceeds(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', 'member@example.com', { action: 'open' }))));
await check('使用紀錄的動作必須是規定的五種之一', assertFails(addDoc(collection(member, 'pdfToolUsage'), usage('member-uid', 'member@example.com', { action: 'hack' }))));
await check('待審核者不可記使用紀錄', assertFails(addDoc(collection(pending, 'pdfToolUsage'), usage('pending-uid', 'pending@example.com'))));
await seed(async (db) => {
  await setDoc(doc(db, 'pdfToolUsage/u-1'), { ...usage('member-uid', 'member@example.com'), usedAt: new Date() });
});
await check('成員讀不到使用紀錄', assertFails(getDocs(collection(member, 'pdfToolUsage'))));
await check('解鎖專用帳號讀不到使用紀錄', assertFails(getDoc(doc(unlocker, 'pdfToolUsage/u-1'))));
await check('管理員可讀使用紀錄', assertSucceeds(getDocs(collection(admin, 'pdfToolUsage'))));
await check('使用紀錄不可修改（管理員也不行）', assertFails(updateDoc(doc(admin, 'pdfToolUsage/u-1'), { pageCount: 99 })));
await check('成員不可刪除使用紀錄', assertFails(deleteDoc(doc(member, 'pdfToolUsage/u-1'))));
await check('管理員可刪除使用紀錄（過期清理）', assertSucceeds(deleteDoc(doc(admin, 'pdfToolUsage/u-1'))));

// ── 數據紀錄（v1.48）──
const dataset = (ownerUid, extra = {}) => ({
  name: '每月件數', group: '', description: '', archived: false, defaultStats: null, ownerUid,
  fields: [{ id: 'count', name: '件數', type: 'number', unit: '件', options: [], formula: null, hidden: false }],
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
});
const datasetRecord = (createdBy, extra = {}) => ({
  values: { count: 3 }, rowOrder: 0, createdBy, createdByName: '測試',
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
});
await check('成員可建立數據表', assertSucceeds(setDoc(doc(member, 'datasets/ds-1'), dataset('member-uid'))));
await check('不可冒名建立數據表', assertFails(setDoc(doc(member, 'datasets/ds-2'), dataset('admin-uid'))));
await check('數據表不可沒有名稱', assertFails(setDoc(doc(member, 'datasets/ds-2'), dataset('member-uid', { name: '' }))));
await check('數據表不可沒有欄位', assertFails(setDoc(doc(member, 'datasets/ds-2'), dataset('member-uid', { fields: [] }))));
await check('解鎖專用帳號不可建立數據表', assertFails(setDoc(doc(unlocker, 'datasets/ds-2'), dataset('unlocker-uid'))));
await check('解鎖專用帳號讀不到數據表', assertFails(getDoc(doc(unlocker, 'datasets/ds-1'))));
await check('待審核者讀不到數據表', assertFails(getDocs(collection(pending, 'datasets'))));
await check('成員可改數據表欄位', assertSucceeds(updateDoc(doc(member, 'datasets/ds-1'), { description: '改過' })));
await check('不可改掉數據表建立者', assertFails(updateDoc(doc(member, 'datasets/ds-1'), { ownerUid: 'admin-uid' })));
await check('成員可新增資料', assertSucceeds(setDoc(doc(member, 'datasets/ds-1/records/r-1'), datasetRecord('member-uid'))));
await check('不可冒名新增資料', assertFails(setDoc(doc(member, 'datasets/ds-1/records/r-2'), datasetRecord('admin-uid'))));
await check('資料建立時間必須是伺服器時間', assertFails(setDoc(doc(member, 'datasets/ds-1/records/r-2'), datasetRecord('member-uid', { createdAt: new Date('2020-01-01') }))));
await check('成員可修改資料內容', assertSucceeds(updateDoc(doc(member, 'datasets/ds-1/records/r-1'), { values: { count: 5 } })));
await check('不可改掉資料建立者', assertFails(updateDoc(doc(member, 'datasets/ds-1/records/r-1'), { createdBy: 'admin-uid' })));
await check('成員可列出資料', assertSucceeds(getDocs(collection(member, 'datasets/ds-1/records'))));
await check('解鎖專用帳號讀不到資料', assertFails(getDocs(collection(unlocker, 'datasets/ds-1/records'))));
await check('解鎖專用帳號不可新增資料', assertFails(setDoc(doc(unlocker, 'datasets/ds-1/records/r-3'), datasetRecord('unlocker-uid'))));
const bulk = writeBatch(member);
for (let index = 0; index < 400; index += 1) bulk.set(doc(member, `datasets/ds-1/records/bulk-${index}`), datasetRecord('member-uid', { rowOrder: index }));
bulk.update(doc(member, 'datasets/ds-1'), { lastRecordAt: serverTimestamp(), lastRecordByName: '測試' });
await check('成員可一次批次寫入 400 筆', assertSucceeds(bulk.commit()));
await check('成員不可刪除資料', assertFails(deleteDoc(doc(member, 'datasets/ds-1/records/r-1'))));
await check('成員不可刪除數據表', assertFails(deleteDoc(doc(member, 'datasets/ds-1'))));
await check('管理員可刪除資料', assertSucceeds(deleteDoc(doc(admin, 'datasets/ds-1/records/r-1'))));
await check('管理員可刪除數據表', assertSucceeds(deleteDoc(doc(admin, 'datasets/ds-1'))));

// ── 標案（v1.50）──
const tender = (ownerUid, extra = {}) => ({
  name: '救護耗材採購', note: '', archived: false, ownerUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  years: { 2026: { budget: 1200000, extensionYears: 1, milestones: {}, expenses: {} } }, ...extra,
});
await check('成員可新增標案', assertSucceeds(setDoc(doc(member, 'tenders/t-1'), tender('member-uid'))));
await check('不可冒名新增標案', assertFails(setDoc(doc(member, 'tenders/t-2'), tender('admin-uid'))));
await check('標案不可沒有名稱', assertFails(setDoc(doc(member, 'tenders/t-2'), tender('member-uid', { name: '' }))));
await check('標案的年度必須是對照表', assertFails(setDoc(doc(member, 'tenders/t-2'), tender('member-uid', { years: [] }))));
await check('成員可記核銷', assertSucceeds(updateDoc(doc(member, 'tenders/t-1'), { 'years.2026.expenses.e1': { date: '2026-03-01', amount: 5000, note: '' } })));
await check('不可改掉標案建立者', assertFails(updateDoc(doc(member, 'tenders/t-1'), { ownerUid: 'admin-uid' })));
await check('成員可列出標案', assertSucceeds(getDocs(collection(member, 'tenders'))));
await check('解鎖專用帳號讀不到標案', assertFails(getDocs(collection(unlocker, 'tenders'))));
await check('解鎖專用帳號不可新增標案', assertFails(setDoc(doc(unlocker, 'tenders/t-3'), tender('unlocker-uid'))));
await check('待審核者讀不到標案', assertFails(getDoc(doc(pending, 'tenders/t-1'))));
await check('成員不可刪除標案', assertFails(deleteDoc(doc(member, 'tenders/t-1'))));
await check('管理員可刪除標案', assertSucceeds(deleteDoc(doc(admin, 'tenders/t-1'))));

// ── 7. 未登入者 ──
const anon = testEnv.unauthenticatedContext().firestore();
await check('未登入者不可讀業務', assertFails(getDoc(doc(anon, 'tasks/task-1'))));
await check(
  '未登入者不可讀解鎖工單',
  assertFails(getDoc(doc(anon, 'unlockRequests/req-mine'))),
);

await testEnv.cleanup();

const failed = results.filter((item) => !item.ok);
for (const item of results) {
  console.log(`${item.ok ? '✅' : '❌'} ${item.name}${item.ok ? '' : ` → ${item.message}`}`);
}
console.log(`\n${results.length - failed.length}/${results.length} 項通過`);
process.exit(failed.length === 0 ? 0 : 1);
