# Swap Spot

Swap Spot은 11개 통화의 원화 환율, 환전 타이밍, 여행 환전 전략과 확률 예측을 보여주는 개인용 대시보드입니다.
Next.js App Router와 TypeScript로 구현했으며, 배포 대상은 Vercel Hobby입니다.

## 환율 카드와 일별 차트

- **최신 환율 카드**는 화면을 처음 열거나 다시 볼 때 조회하고, 탭이 보이는 동안 2분 간격으로 갱신합니다.
- 하나은행 고시값은 원천 고시 시각과 서버 수집 시각을 구분해 표시합니다.
- 하나은행에 없는 통화는 수출입은행의 최근 일별 값을 표시합니다.
- 하나은행의 CNY와 대시보드의 CNH는 구분합니다.
- **1주·1개월·3개월 차트**는 수출입은행의 일별 매매기준율을 거래일별로 표시합니다.
- 수집 예약은 한국시간 매일 오전 9시이며, Hobby에서는 15분 실행 변동이나 추가 지연이 있을 수 있습니다.
- 직전 날짜부터 최근 7일간 누락된 거래일을 확인합니다.
- 카드 조회는 장중 값을 일별 이력에 추가하지 않습니다.

## 로컬 실행

Node.js 24.x가 필요합니다.

```bash
npm ci
npm run dev
```

기본 주소는 `http://localhost:3000`입니다.
PowerShell에서 스크립트 실행 정책이 npm을 막으면 `npm.cmd`를 사용하세요.

1. `.env.example`을 `.env.local`로 복사하고 필요한 환경변수를 설정합니다.
2. 실제 이력을 쓰려면 `KOREAEXIM_API_KEY`를 설정하고 `npm run backfill -- 90`을 실행합니다.
3. API 키 없이 차트와 분석을 체험하려면 `npm run seed:demo`를 실행합니다.

로컬 이력과 알림은 기본적으로 `.data/`에 저장합니다.
데모 이력은 지역 저장소에만 작성되며 화면에서 데모로 표시됩니다.
암호화 키나 서비스 토큰은 브라우저 공개 환경변수로 설정하지 마세요.

## 기존 데이터 이관

먼저 기존 데이터베이스를 별도 위치에 백업합니다.
이관 명령은 기본적으로 읽기 전용 검사이며, `--apply`를 지정해야 대상 저장소에 씁니다.

```bash
npm run migrate -- path-to-backup.sqlite
npm run migrate -- path-to-backup.sqlite --apply
npm run backfill -- 365
```

PostgreSQL의 경우 읽기 전용 접속 문자열을 `LEGACY_DATABASE_URL`에 설정하고 `npm run migrate -- --postgres`로 검사한 뒤 `--apply`를 추가합니다.
`rates`와 `alerts` 배열을 담은 JSON 내보내기 파일도 사용할 수 있습니다.
수출입은행 매매기준율만 차트 이력에 이관하며, 기존 장중값이나 데모값을 정식 이력에 넣지 않습니다.
기존 프로그램에서 CNY로부터 변환됐을 수 있는 CNH 행은 별도 집계하고 수출입은행의 명시적 CNH 행으로 다시 채웁니다.
90일 이상을 요청한 백필은 초기 화면에 필요한 11개 통화의 데이터가 충분히 채워졌는지 검사하고, 부족하면 통화별 결과와 오류 상태를 반환합니다.
알림은 기존 ID와 활성 상태를 보존합니다.
날짜·통화별 이력과 알림 ID는 같은 이관을 다시 실행해도 중복되지 않습니다.

## Vercel Hobby 배포

1. Vercel Hobby 프로젝트에 Next.js를 연결하고 Node.js 24.x를 사용합니다.
2. 미리보기와 운영에 별도의 비공개 Vercel Blob Store를 연결합니다.
3. `KOREAEXIM_API_KEY`와 `CRON_SECRET`을 등록합니다. 기존 소유자 전용 알림 API를 사용하는 환경에는 `ALERT_OWNER_TOKEN`도 설정합니다.
4. ECOS 연결 상태 확인이 필요하면 `ECOS_API_KEY`도 등록합니다.
5. 첫 공개 전에 대상 저장소를 확인한 뒤 기존 이력을 이관하거나 최근 90일 이상을 적재합니다.
6. 운영 프로젝트의 Schedules 실행 내역에서 `daily-rates`의 첫 적재 결과와 마지막 거래일을 확인합니다.

Blob 연결 시 Vercel 통합의 자격 증명을 사용합니다.
로컬에서 대상 Blob을 직접 적재할 때만 해당 저장소의 `BLOB_READ_WRITE_TOKEN`을 설정하고 작업 후 로컬 환경에서 제거합니다.
예약 경로는 Vercel이 보낸 `Authorization: Bearer` 헤더를 `CRON_SECRET`과 비교합니다.
별도 승인 후 CLI로 배포하는 경우 첫 배포 대상을 확인하고 `vercel deploy --prod --skip-domain`으로 만든 배포를 검증한 다음 승격할 수 있습니다.
기존 운영 서비스는 백업·도메인·롤백 확인 후 종료합니다.

[Vercel Schedules 설정](https://vercel.com/docs/schedules/configuration) · [예약 경로 인증](https://vercel.com/docs/schedules/handle-runs#path-targets) · [비공개 Blob](https://vercel.com/docs/vercel-blob/private-storage) · [Vercel CLI 배포](https://vercel.com/docs/cli/deploying-from-cli)

## 브라우저 환율 알림

소유자가 잠금을 해제하고 브라우저 알림을 허용하면 지정한 환율에 도달했을 때 알려줍니다. 대시보드를 열어 둔 동안 동작합니다.

## API와 검증

Swagger UI는 `/docs`, OpenAPI 문서는 `/openapi.json`입니다.
최신값과 이력은 각각 `/api/rates/latest`, `/api/rates/USD?days=90`에서 조회합니다.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

환전 추천과 확률 예측은 과거 관측을 바탕으로 계산한 참고 정보입니다.
