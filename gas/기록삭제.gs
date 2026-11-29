/**
 * 기록삭제.gs  (2026-11-24)
 * 교사 모드 '🗑️ 기록 초기화'에서 100칸 계산·구구단 기록을 지웁니다. 이미 받은 포인트는 그대로 둡니다.
 *
 * 순서 (모두 한 번의 잠금 안에서 — 그 사이에 학생이 저장해도 섞이지 않음)
 *   1) 그 반의 포인트 가운데 아직 '수학포인트내역' 탭(통장)에 안 적힌 것을 먼저 적음
 *      → 통장에 적힌 포인트는 기록 줄을 지워도 남음 (포인트내역.gs의 원칙)
 *   2) 기록 줄 삭제
 *      - 100칸 계산 : '100칸계산' 탭 — 학년·반 + 단계(예: 5단계: 나눗셈 50칸)
 *      - 구구단     : '구구단' 탭(응시 한 번에 한 줄) — 학년·반 + 문항 수로 나눈 단계
 *                     '구구단문항' 탭(문항 하나에 한 줄) — 지운 응시에 딸린 줄을 함께 지움
 *
 * 연결: 기록.gs의 deleteSpecificRecords 맨 앞에서 이 파일의 deleteFluencyRecords_를 부릅니다.
 *       API.gs는 고치지 않아도 됩니다(선생님 비밀번호 확인은 deleteSpecificRecords가 이미 받음).
 * 필요한 다른 파일: 기록.gs(colIdx_·normGrade_·getStudentList), API.gs(withLock_)
 *   포인트를 먼저 적으려면: 포인트.gs(mpBuildAll_·mpOptions_), 포인트내역.gs(mpLedgerSync_·mpRosterEmails_·MP_LOCKED)
 *   (포인트 파일이 없으면 포인트 적기는 건너뛰고 삭제만 합니다)
 *
 * 지운 뒤 달라지는 것
 *   - 반 평균·내 기록·진단분석보고서·뱃지(100칸 마스터·구구단 마스터·연속 훈련)는 남은 기록으로 다시 계산됩니다.
 *   - 모은 포인트·남은 포인트·포인트 뱃지(100·300·600)는 그대로입니다.
 */

var DEL_H100_SHEET = '100칸계산';
var DEL_GUGU_SHEET = '구구단';
var DEL_GUGU_ITEMS = '구구단문항';
var DEL_ALL = '모든 단계';
// 화면(index.html의 RESET_GUGU_LEVELS)과 이름을 맞춤 — [문항 수 최소, 최대]
var DEL_GUGU_LEVELS = {
  '구구단 20문항': [20, 39],
  '구구단 40문항': [40, 71],
  '구구단 72문항': [72, 100000],
  '연습(20문항 미만)': [1, 19]
};
var DEL_ITEM_GAP_MS = 120000;   // 문항 줄과 응시 줄의 저장 시각 차이가 이 안이면 같은 응시로 봄

/** 기록.gs의 deleteSpecificRecords가 부름: req = { grade, classNum, operation, level } */
function deleteFluencyRecords_(req) {
  var g = normGrade_(req.grade), c = String(req.classNum || '').trim(), level = String(req.level || '').trim();
  if (!g || !c || !level) return { status: 'error', message: '학년·반·단계를 모두 골라 주세요.' };
  if (req.operation === '구구단' && level !== DEL_ALL && !DEL_GUGU_LEVELS[level]) {
    return { status: 'error', message: '알 수 없는 구구단 단계입니다: ' + level };
  }

  return withLock_(function () {
    // 1) 포인트 먼저 통장에
    var saved = delSavePoints_(g, c);

    // 2) 기록 삭제
    var out = { status: 'success', deletedCount: 0 };
    if (req.operation === '100칸 계산') {
      out.deletedCount = delH100_(g, c, level);
    } else {
      var r = delGugu_(g, c, level);
      out.deletedCount = r.tests;
      out.itemCount = r.items;
    }
    var notes = [];
    if (out.itemCount) notes.push('구구단문항 탭에서 문항 기록 ' + out.itemCount + '줄도 함께 지웠습니다.');
    notes.push(saved > 0 ? '지우기 전에 아직 통장에 없던 포인트 ' + saved + '건을 수학포인트내역 탭에 먼저 적었습니다. 포인트는 그대로입니다.'
      : '이미 받은 포인트는 수학포인트내역 탭에 있어 그대로입니다.');
    out.note = notes.join('\n');
    return out;
  });
}

/** 그 반의 새 포인트를 통장에 적음. 돌려줌: 적은 줄 수 (포인트 파일이 없으면 0) */
function delSavePoints_(g, c) {
  if (typeof mpBuildAll_ !== 'function' || typeof mpLedgerSync_ !== 'function' || typeof mpOptions_ !== 'function') return 0;
  var list = getStudentList(), names = {};
  var cls = (list[g] || {})[c] || {};
  Object.keys(cls).forEach(function (n) { names[n] = cls[n]; });
  var calc = mpBuildAll_(g, c, null, mpOptions_());
  var before = MP_LOCKED;
  MP_LOCKED = true;   // 이미 withLock_ 안이므로 통장 쪽에서 잠금을 다시 잡지 않음
  try {
    return Math.max(0, mpLedgerSync_(g, c, calc, names, mpRosterEmails_(g, c)));
  } finally {
    MP_LOCKED = before;
  }
}

/** '100칸계산' 탭에서 지움. level이 '모든 단계'면 그 반의 100칸 기록을 모두 지움 */
function delH100_(g, c, level) {
  return delRows_(DEL_H100_SHEET, function (h) {
    var cG = colIdx_(h, '학년', 1), cC = colIdx_(h, '반', 2), cS = colIdx_(h, '단계', 5);
    return function (r) {
      return normGrade_(r[cG]) === g && String(r[cC]).trim() === c &&
        (level === DEL_ALL || String(r[cS]).trim() === level);
    };
  }).deleted;
}

/** '구구단' 탭과 '구구단문항' 탭에서 지움 */
function delGugu_(g, c, level) {
  var range = level === DEL_ALL ? null : DEL_GUGU_LEVELS[level];
  var gone = {}, kept = {};   // 번호 → [저장 시각(ms)…]
  function push(map, n, t) { if (!isNaN(t)) (map[n] = map[n] || []).push(t); }

  var tests = delRows_(DEL_GUGU_SHEET, function (h) {
    var cAt = colIdx_(h, '제출일시', 0), cG = colIdx_(h, '학년', 1), cC = colIdx_(h, '반', 2), cN = colIdx_(h, '번호', 3), cQ = colIdx_(h, '문항수', 5);
    return function (r) {
      if (normGrade_(r[cG]) !== g || String(r[cC]).trim() !== c) return false;
      var q = Number(r[cQ]) || 0, n = String(r[cN]).trim(), t = delTime_(r[cAt]);
      var hit = !range || (q >= range[0] && q <= range[1]);
      push(hit ? gone : kept, n, t);
      return hit;
    };
  }).deleted;

  // 문항 줄: '모든 단계'면 그 반 것을 모두, 아니면 '가장 가까운 응시 줄'이 지운 줄인 것만
  var items = delRows_(DEL_GUGU_ITEMS, function (h) {
    var cAt = colIdx_(h, '제출일시', 0), cG = colIdx_(h, '학년', 2), cC = colIdx_(h, '반', 3), cN = colIdx_(h, '번호', 4);
    return function (r) {
      if (normGrade_(r[cG]) !== g || String(r[cC]).trim() !== c) return false;
      if (!range) return true;
      var n = String(r[cN]).trim(), t = delTime_(r[cAt]);
      if (isNaN(t)) return false;
      var dGone = delNearest_(gone[n], t), dKept = delNearest_(kept[n], t);
      return dGone <= DEL_ITEM_GAP_MS && dGone <= dKept;
    };
  }).deleted;

  return { tests: tests, items: items };
}

/**
 * 탭에서 조건에 맞는 줄을 지우고 나머지를 한 번에 다시 씀 (한 줄씩 지우는 것보다 훨씬 빠름)
 * makeTest(머리글) → function(줄) { return 지울지 }
 * 1행(머리글)과 머리글 고정은 그대로 둠
 */
function delRows_(sheetName, makeTest) {
  var sh = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sh || sh.getLastRow() < 2) return { deleted: 0 };
  var data = sh.getDataRange().getValues(), h = data[0].map(String), test = makeTest(h);
  var keep = [data[0]], deleted = 0;
  for (var i = 1; i < data.length; i++) {
    if (test(data[i])) deleted++; else keep.push(data[i]);
  }
  if (!deleted) return { deleted: 0 };
  var width = data[0].length;
  sh.getRange(1, 1, data.length, width).clearContent();
  sh.getRange(1, 1, keep.length, width).setValues(keep);
  return { deleted: deleted };
}

function delTime_(v) {
  var d = v instanceof Date ? v : new Date(v);
  return d.getTime();
}

/** 시각 목록 가운데 t와 가장 가까운 것과의 차이(ms). 목록이 없으면 Infinity */
function delNearest_(list, t) {
  var best = Infinity;
  (list || []).forEach(function (x) { var d = Math.abs(x - t); if (d < best) best = d; });
  return best;
}


/**
 * API.gs가 선생님 전용 기능으로 부르는 이름 (2026-11-24 추가)
 * 이 함수가 없으면 서버 전체가 'deleteDrillRecords is not defined' 오류로 멈춥니다.
 */
function deleteDrillRecords(req) {
  return deleteFluencyRecords_(req || {});
}