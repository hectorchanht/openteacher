# OpenTeacher

**[繁體中文](README.md) | [English](README.en.md)**

**你想學的一切，親手交給你。**

OpenTeacher 是 OpenSchool（Dawn Studio）的教學殿堂：一個將任何已驗證 canon 化為可學習路徑的教學引擎。AI 是老師，不是答案機器 — 唯一的衡量標準是*學完之後，你有否變得更聰明？*

**線上版本：** https://openteacher.dawnstudio.app/

## v2 — Svelte

以 **Svelte 5 + Vite** 建構、offline-first 的單頁靜態 app（沒有 tracker）。`dist/` 內的 build 產物會原樣上載至 Cloudflare Pages project `openteacher`；自訂域名為 `openteacher.dawnstudio.app`。

```bash
npm install
npm run build   # → dist/
```

Deployed == GitHub：重現已部署網站所需的一切均在此 repo（原始碼在 `src/`，靜態資產在 `public/`，內容在 `src/lib/data.js`）。

- **第一條路徑 —「The OpenTeacher Way」**：取自 pedagogy playbook 的六條 Dawn 教學規則，每條均為一張簡短教學卡，隨後一道 check。答錯會得到提示並可重試 — 絕無懲罰。Check 均有 affordance 處理：「Your move — tap one answer」pill、A/B/C/D 字母 chip、按下狀態，以及作答前一直顯示的「Needs your answer」標記。
- **Boss gate**：由全部六個步驟抽出、混合 3 條題目的 check（交錯式 teach-back）。每題只有一次機會；三題全對即可過關，否則重試至過關為止 — 過關時大門會明顯打開（spring 動畫）。失敗是設計的一部分。
- **進度地圖**以 `localStorage` 保存（key／shape 與 v1 相同 — 進度可延續）；雙語 EN / 繁中切換。地圖節點以 spring motion 亮起；在 `prefers-reduced-motion` 之下，所有動畫均即時完成。
- **Teach-back 路徑 — OpenDeFi 與 OpenMetaphysics**：每節 OpenDeFi 課堂及 OpenMetaphysics 各殿課堂均為一張卡，附真確度標籤、查核日期、來源及閱讀連結；然後由學習者以自己的文字解說。見下文「Teach-back 路徑」。
- **深色與淺色主題**：首次開啟為深色，已儲存的選擇優先；header 按鈕切換（`@dawn-studio/theme`，`src/lib/theme.js`）。兩套顏色值以 `light-dark()` 並列於 `src/astryx-scope.css`，文字對比至少 4.5:1（`test/theme.test.mjs`）。Canon Explorer 共用。
- **即將推出的科目，如實標示**：Bible（OpenBible）、Law（OpenLaw）、Health（OpenHealth）、Papers、Buddha、Earth。

## v1

原為單一檔案的靜態頁面（沒有 build 步驟）。v2 完整沿用其內容、行為及 chrome，並加入 Svelte 動畫／互動層。

Doctrine：[`docs/pedagogy/pedagogy-playbook-v1.md`](docs/pedagogy/pedagogy-playbook-v1.md)（憲法；VM 上 `~/workspace/openteacher/` 的 mirror）— teach-back、間隔 + 混合 check、誠實標籤、程度取決於學習者而絕不取決於年齡、先探索。§11 加入五十三參 multi-teacher relay 架構，§12 以五種善知識 pattern 作為 teach-back-ladder 的驗收準則，§13 + [`harvest-v1.md`](docs/pedagogy/harvest-v1.md) 為經 concept gate 篩選的 Zen／chavruta／Montessori／Freire 採擷。

## 離線

首次到訪時，整間學校即存入裝置：課堂、Canon Explorer 及其資料庫；其後沒有網絡亦可開啟。`offline.mjs` 按 build output 寫出清單（`dist/sw.js`），儲存由共用模組 Dawn Offline（dawn-studio `lib/dawn-offline`）負責。下述 teach-back 路徑須有網絡，因其課堂屬其他產品，不會複製到此；離線時該路徑會說明原因，並附上該產品的連結。

## Teach-back 路徑（由另一 Dawn 產品擁有的課堂）

`src/lib/teachback.js` 在學習者開啟路徑時，於瀏覽器讀取 `PATHS` 內該產品的課堂檔案，絕不在 build 時讀取，故新課堂毋須在此 deploy 即會出現：

| 路徑 | 檔案 | 格式 |
|---|---|---|
| `opendefi` | https://opendefi.dawnstudio.app/lessons.json | `opendefi.lessons/v1` |
| `openmetaphysics` | https://openmetaphysics.dawnstudio.app/lessons.json | `openmetaphysics.lessons/v1` |

所有標題、標籤、日期及來源均由該產品擁有；沒有任何一項複製到此 repo 或 storage。議定的 contract 見 OpenDeFi 的 `GRILLING.md`，「Q4a format fit」一節。

- 必需欄位：`format`，以及每節課堂的 `id`、`url`、`title.en`、`title.zh`、`label`、`checked`、`sources[].url`、`sources[].title`。可選欄位：`group`（同組課堂上方的標題，例如某一殿）、`labels`（該課每一類陳述，取代單一 `label` 顯示）、`sources[].title_zh`。其他欄位一律忽略。若其中一項格式有變，或檔案無法載入，路徑會如實說明並連結至該產品。
- Deep link：`https://openteacher.dawnstudio.app/#path=<path>&lesson=<id>`。id 不明時仍會開啟路徑，並說明找不到該課堂。
- 進度按課堂 id 儲存於此瀏覽器（`openteacher-v1-teachback`），與第一條路徑的 key 分開。「Reset my progress」會清除聲稱，但保留學習者的文字。
- 完成一張卡屬學習者自己的聲稱，並如此標示。這不會授予 ladder 第 2 級，該級須由 judge 評定。
- 其他產品如要加入，只需在 `PATHS` 加一個 entry；頁面會顯示所有 entry，每日 contract check 亦會讀取所有 entry。

## 測試

```bash
npm test   # node:test，無額外 deps
```

`test/ladder.test.mjs` 以 playbook §12 驗收準則（`src/lib/ladder.js`）檢查線上路徑內容（`src/lib/data.js`），檢查 §12 表格與程式碼準則清單一致，並以刻意弄壞的 fixture 證明每項自動準則均會失敗。App 不會 import `ladder.js`，故已部署的 bundle 不變。

`test/progress.test.mjs` 固定 `src/lib/state.svelte.js` 內的已存進度 seam（以 devDependencies 已有的 Svelte compiler 編譯，並配合假的 `localStorage` 執行）：v1 的 key 及 shape、storage 損毀或被封鎖時退回全新開始、`data.js` 每個步驟各有一個進度 slot，另加 UI 文案的 en/zh 對等，以及 component 所讀取的每個 `t.<key>` 均存在。

`test/teachback.test.mjs` 固定 teach-back reader、其 deep link、已存進度及渲染後的卡。設定 `TEACHBACK_LIVE=1` 時亦會讀取真實檔案；`.github/workflows/teachback-contract.yml` 每日執行此項，遇 drift 即轉紅，且不屬 deploy gate。

## Canon DB + Explorer（`/canon/`）

OpenSchool 唯一的 canon DB（Hector 2026-11-21）：Muse 為學校產生的每份 MD，均為 `public/canon/canon.json` 的一個 row，其真確度標籤、司法管轄區、來源及標籤損毀情況均**以欄位形式**保留。只由 `canon/ingest.mjs` 根據 `canon/manifest.json` 建立（Space seed 另加 `canon/queue.jsonl`）— 絕不手動編輯。

```bash
node canon/ingest.mjs                     # 重建 + 驗證（有任何問題即 exit 1）
node canon/ingest.mjs check               # 以來源驗證已 commit 的 DB；canon/sources 下有散落 MD 即失敗
node canon/ingest.mjs add <f.md> --hall <hall> --kind <kind> --origin <origin>   # FUTURE RULE：MD 一經加入即告完成
node canon/ingest.mjs seed <f.md> --hall <hall> --space <name>                   # SPACES ARE SEEDS
node canon/ingest.mjs sweep <root> [--add]                                       # PAST SWEEP
```

`npm run build` 會先執行 `check`，故過時的 DB 無法 deploy。Canon Explorer（`canon/index.html` → `/canon/`）是對該 JSON 的即時查詢：可組合的 facet（hall、標籤、司法管轄區、來源類型、主題、origin、日期、link degree），shelf／timeline／link graph／charts／table／integrity 檢視，以及全文搜尋。已知缺口記錄於 manifest 的 `missing` row，並在 Explorer 中顯示。
