// AU 일학습병행 - Firestore 자동 백업 스크립트
// 매일 자정 GitHub Actions에 의해 실행됨

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Service Account 인증
const serviceAccount = require('./.secrets/sa.json');
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  projectId: 'au-ilhaksub'
});

const db = admin.firestore();

// 백업할 컬렉션 목록
//
// ⚠️ 새 기능을 만들어 컬렉션이 생기면 여기에 꼭 추가할 것.
//    2026-11 점검에서 올해 만든 서류 관련 컬렉션이 통째로 빠져 있는 걸 발견했다.
//    기업현장교사 전자서명이 들어간 서류들이 백업되지 않고 있었다.
//    (firestore.rules 의 match 블록 목록과 맞춰보면 빠진 게 있는지 알 수 있다)
const COLLECTIONS = [
  // ── 앱 공통 ──
  'users',
  'notices',
  'consulting',
  'consultingIndex',   // 2026-12-15 — 기기별 상담 문서 ID 목록표 (개인정보 없음)
  'library',
  'calendar_events',
  'exam_schedules',
  'surveyConfig',
  'audit_logs',
  'scheduled_notifications',
  'recurring_notifications',   // 2026-12-21 — 센터 반복 공지 예약 (매월·매주 등)
  'applications',
  'feedback',
  'jobs',
  'notifications',
  'app_config',
  'admins',
  // ── 학습기업 · 훈련과정 ──
  'companies',
  'companyPrivate',   // 학습기업 담당자·연락처·사업장번호 (관리자 전용, 2026-12-16 분리)
  'companyAccounts',
  'courses',
  'workers',
  'dropouts',
  'firmNotifications',
  // ── 서류 (전자서명 포함 — 제일 중요) ──
  'teacherOpinions',
  'ojtCounseling',
  'checklists',
  'assessments',
  'counseling',
  // ── 훈련운영 (지금은 꺼둔 기능) ──
  'trainingUnits',
  'trainingMonths',
  'trainingLogs',
  // ── 보강 ──
  //  문항을 손으로 다시 만들려면 한참 걸린다. 꼭 백업한다.
  'makeupQuestions',
  //  응시 결과·과제는 훈련시간 보충 증빙이라 더 중요하다.
  'makeupRecords'
];

async function backupCollection(name) {
  console.log(`📦 Backing up ${name}...`);
  const snapshot = await db.collection(name).get();
  const docs = {};
  snapshot.forEach(doc => {
    const data = doc.data();
    // Timestamp → ISO string 변환 (JSON 직렬화 위해)
    docs[doc.id] = JSON.parse(JSON.stringify(data, (key, value) => {
      if (value && value._seconds !== undefined) {
        return new Date(value._seconds * 1000).toISOString();
      }
      return value;
    }));
  });
  return { count: snapshot.size, docs };
}

async function main() {
  // 백업은 한국시간 새벽 3시(UTC 18시)에 돌기 때문에 UTC 날짜를 쓰면
  // 파일명이 실제 실행일보다 하루 이르게 찍힌다 → 한국 시각 기준으로 계산
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const today = kst.toISOString().split('T')[0];
  const backupDir = path.join(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const backup = {
    timestamp: new Date().toISOString(),
    project: 'au-ilhaksub',
    collections: {}
  };

  let totalDocs = 0;
  for (const col of COLLECTIONS) {
    try {
      const result = await backupCollection(col);
      backup.collections[col] = result.docs;
      totalDocs += result.count;
      console.log(`   ✅ ${col}: ${result.count} docs`);
    } catch (e) {
      console.warn(`   ⚠️ ${col}: ${e.message}`);
      backup.collections[col] = { _error: e.message };
    }
  }

  // 백업 파일 저장
  const filename = path.join(backupDir, `backup-${today}.json`);
  fs.writeFileSync(filename, JSON.stringify(backup, null, 2), 'utf8');

  // 요약 파일 (최신 백업 정보)
  // 이 파일만 매일 저장소에 커밋된다 — 백업이 돌고 있는지 여기서 확인할 수 있다.
  const sizeKB = Number((fs.statSync(filename).size / 1024).toFixed(1));
  const summary = {
    lastBackup: new Date().toISOString(),
    totalDocs,
    sizeKB,
    file: `backup-${today}.json`,
    // ⚠️ 2026-12-09 부터 전체 백업은 저장소에 올리지 않는다 (공개 저장소라 웹에 그대로 노출됨).
    //    예전 문구("매월 1일 것은 backups/ 폴더에 남습니다")는 사실과 달라 고쳤다.
    note: '전체 백업은 Actions → 해당 실행 → Artifacts 에서 90일간 받을 수 있습니다. 개인정보가 들어 있어 저장소에는 올리지 않습니다.',
    collections: Object.keys(backup.collections).map(k => ({
      name: k,
      count: backup.collections[k]._error ? 'error' : Object.keys(backup.collections[k]).length
    }))
  };
  fs.writeFileSync(path.join(backupDir, 'latest.json'), JSON.stringify(summary, null, 2), 'utf8');

  console.log(`\n🎉 Backup complete!`);
  console.log(`   File: ${filename}`);
  console.log(`   Total docs: ${totalDocs}`);
  console.log(`   Size: ${(fs.statSync(filename).size / 1024).toFixed(1)} KB`);
}

main().catch(e => {
  console.error('❌ Backup failed:', e);
  process.exit(1);
});
