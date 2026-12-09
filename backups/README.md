# 🗄️ Firestore 자동 백업

매일 한국시간 새벽 3시에 GitHub Actions 가 자동으로 백업합니다.
워크플로우: `.github/workflows/backup.yml`

## 📁 백업 파일은 어디 있나

**이 폴더에는 전체 백업 파일이 없습니다.** 일부러 두지 않습니다.

| 무엇 | 어디에 | 보관 |
|---|---|---|
| **전체 백업** (`backup-YYYY-MM-DD.json`) | GitHub Actions 아티팩트 | 90일 |
| 요약 (`latest.json`) | 이 폴더 | 계속 |

`latest.json` 에는 **컬렉션 이름과 건수만** 들어 있습니다. 개인정보는 없습니다.
백업이 제대로 돌고 있는지 확인하는 용도입니다.

## ⚠️ 전체 백업을 이 폴더에 두면 안 되는 이유

이 저장소는 **공개**이고 `.nojekyll` 때문에 `.json` 파일이 웹에 그대로 서빙됩니다.
2026-12-09 점검에서, 매월 1일 백업을 커밋하던 설정 때문에

```
https://dks3275-rgb.github.io/backups/backup-2026-12-01.json
```

주소만 아는 사람이 **면담일지·휴대폰번호·주소를 포함한 1,000건을 통째로** 내려받을 수 있는
상태였음을 확인했습니다. `firestore.rules` 로 잠가둔 `counseling`(매우 민감) 까지
규칙을 우회해 공개된 셈이었습니다.

그래서 **전체 백업은 저장소에 커밋하지 않습니다.**
`.gitignore` 에 `backups/backup-*.json` 을 넣어 실수로도 올라가지 않게 막아뒀습니다.

> 되돌리지 마세요. 되돌리면 같은 유출이 다시 생깁니다.

## 📥 백업 받는 방법 (복구할 때)

1. GitHub 저장소 → **Actions** 탭
2. 왼쪽에서 **Daily Firestore Backup** 선택
3. 원하는 날짜의 실행 클릭
4. 아래 **Artifacts** 에서 `firestore-backup-…` 내려받기

받은 파일은 개인정보가 들어 있으니 **PC에 오래 두지 말고, 다 쓰면 지우세요.**

## 🛠️ 수동 실행

Actions 탭 → Daily Firestore Backup → **Run workflow**

## ♻️ 복구

Firebase 콘솔에서 수동으로 데이터를 복원합니다.
(백업 JSON 구조: `{ timestamp, project, collections: { 컬렉션명: [문서…] } }`)

## 🔐 필수 설정 (1회, 이미 되어 있음)

GitHub 저장소 Secrets 에 `FIREBASE_SA_JSON` —
Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성 으로 받은 JSON 전체.

저장소 → Settings → Secrets and variables → Actions → New repository secret
