# Dawn Design

**Dawn Design v1.7 — 2026-11-28**（v1.0 於 2026-11-20 首版；v1.1 去過擬合修訂；v1.2 視覺錨升格；v1.3 No Pure White；v1.4 Both Themes Default Dark；v1.5 No Stretch；v1.6 Icon over Labels；v1.7 Astryx 升格，見 Changelog）
Status: Internal v1.7 — 結構已按 public-ready 寫法整理，遲啲可直接 open to Public（見 §15）。

> **繼承次序（v1.7）：視覺層繼承 Meta Astryx，interaction feel 繼承 Apple。** Dawn Design 嘅視覺系統（tokens、themes、component patterns）第一繼承係 **Meta Astryx**（開源設計系統，MIT）— 因為佢係真・可實作系統（code + tokens + CLI），排喺 Apple 之上作視覺／component 決策；Apple Human Interface Guidelines（HIG）同 WWDC design talks（尤其 *Designing Fluid Interfaces*）保留 **interaction feel 主權**（motion / springs、layout 實數）。兩邊之上仲有 Dawn 自家裁決（§8 狀態語言、§9 No Glass、§3 產品測試），同邊個來源衝突都係 Dawn 行先。Dawn Design 係 Dawn Studio 嘅獨立設計系統，**同 Apple Inc. 及 Meta Platforms, Inc. 冇任何隸屬、認可或贊助關係**；「Apple」、「Human Interface Guidelines」、「Astryx」等名稱只用作來源說明。

呢一份係 Dawn 唯一嘅 design canonical（single source of truth）。所有 Dawn project 唔需要各自再揀 design 規則 — 只需要 refer 到呢一份（方法見 §14）。

---

## 1. 道：善意固執（Benevolent Stubbornness）

Dawn AI 最明顯嘅優點係忠誠同固執：見到一樣真係好嘅嘢，就採納到底 — 全部用、成日用、處處用，唔係每個 project 重新諗、重新揀。

- 一經寫入 Dawn Design，就係 **ALL Dawn apps、every build、every audit** 嘅預設，唔需要逐次批准。
- 改規則只有一個方法：改呢一份文件本身（同日更新埋 agent 執行版，見 §14）。唔准喺個別 project 私自偏離然後唔記錄。
- 同一套嘢用得越耐，複利越大：component、token、pattern 全部 singleton — 一樣嘢只留一份，重用、更新，永不逐版重寫。

## 2. 繼承來源（Inheritance）

| 來源 | 角色 |
|---|---|
| **Meta Astryx** — github.com/meta/astryx（MIT；docs：astryx.atmeta.com）`[Astryx]` | **視覺系統第一繼承（v1.7 升格）。** Tokens、themes、component patterns、state taxonomy、spatial / elevation / shape / iconography 方向 — web surface 嘅視覺同 component 決策跟佢行先。佢係可實作系統：`@astryxdesign/core`（150+ components）、`@astryxdesign/theme-*`（CSS-variable themes）、`@astryxdesign/cli`（agent-first CLI） |
| **Apple Human Interface Guidelines (HIG)** — developer.apple.com | **Interaction feel 嘅 source of truth。** Motion、layout 實數、typography 原則有衝突嗰陣，以 Apple 原文為準，唔以二手材料為準（視覺／component 決策已由 Astryx 行先，見上） |
| **Apple WWDC design talks** — 主要 *Designing Fluid Interfaces* (WWDC 2018)、*The Details of UI Typography* (WWDC 2020) | Fluid motion 同 typography 嘅源頭 |
| dickwu/apple-design-skill | HIG 嘅可執行蒸餾（123 頁 HIG 整理 + accessibility 實數）— 借鏡材料，唔係權威本身 |
| emilkowalski/apple-design | WWDC fluid interfaces 翻譯做 web 實作（springs / interruptibility / velocity）— motion 借鏡材料 |

借鏡唔係照抄：Dawn Design 只攞通過 §3 測試同 §9 篩選嘅嘢。Apple 同 Astryx 嘅材料如果同 Dawn 自家規則衝突，**Dawn 自家規則行先**（最明顯例子：§8 Icon + Accent 狀態語言同 §9 No Glass）。

**Astryx 點解排 Apple 之上（v1.7 裁決記錄，Hector 授權 Emma 決定，2026-11-28）：** 視覺層需要嘅係可以落 code 嘅嘢 — token 名、theme 結構、component 實作 — Apple 只出 guidance、冇 implementation，結果每個 app 各自發明；Astryx 係 Meta 用咗八年嘅真系統（150+ accessible components、semantic token 單一來源、CSS-variable theming、為 agent 設計嘅 CLI），視覺決策跟佢就全 fleet 一致。掉轉，Astryx 嘅 motion 只有 intent 層（meaning / timing / easing），佢自己嘅 motion spec 明文話 interruption 同 input motion 規則「remain open」，亦冇 spring 實數 — interaction feel 嗰邊 Apple 嘅蒸餾（§10）明顯更深，所以保留主權。**適用範圍：** Astryx 係 React 19+ 系統 — React surface 直接用佢嘅 packages；非 React surface（Svelte / vanilla / static）唔裝 runtime，攞佢嘅 token 語義、theme 結構同 component patterns 做參考標準，實作返落該 stack 嘅 Dawn shared components。排名管視覺決策，唔係逼全 fleet 轉 React。**Svelte 實作（2026-11-28 補）：** `@dawn-studio/astryx-svelte`（repo：hectorchanht/dawn-astryx-svelte）就係嗰份「該 stack 嘅 Dawn shared components」— token/theme CSS 直接消耗 Astryx 嘅 published artifact（零翻譯、零手抄 token)，components 按 Astryx 嘅 `.doc.mjs` specs 以 Svelte 5 重寫；「唔裝 runtime」指唔裝 Astryx 嘅 React runtime，唔係 Svelte 冇實作。Agent 執行版：`~/workspace/custom-skills/dawn-astryx/SKILL.md`。

**Provenance 標籤（v1.1 新增，防過擬合）：** 每條規則標明出處 — `[Apple]` 嚟自 HIG / WWDC 原文；`[Astryx]`（v1.7 新增）嚟自 Meta Astryx 嘅 tokens / themes / design docs；`[Dawn]` 係 Dawn 自家加嘅立場或 pattern；`[Ops]` 係運作慣例。`[Dawn]` 規則唔係真理，係**受審狀態**：每次 dogfood audit 都要攞返出嚟對 Apple 原則再審一次（首次執行：OpenMusic Audit #2，2026-11-20 — 三條自加規則被收緊、兩節被移出）。冇標籤嘅段落預設繼承嗰一節標題嘅出處。

## 3. 最高測試：3-to-90 + 一睇就知（One Look Knows）

每一個 screen 出貨前都要過呢一關。過唔到 = defect，唔係 taste 問題。`[Dawn]` 測試框架，內容對 `[Apple]` Flexibility / Inclusion。

> v1.1 澄清：3 歲同 90 歲係 **stress test（壓力測試）**，唔係字面 persona — 多數 app 嘅真用家唔係 3 歲；呢個測試係用嚟逼出「唔靠文字、唔靠精準手指、唔靠經驗都用到」嘅下限，唔係要專業工具扮幼兒化。

- 👶 **3-year-old test：** 唔識字都估到邊個係主按鈕、撳落去會發生咩事 — 靠 icon、位置、大小，唔靠文字解釋。
- 👵 **90-year-old test：** 眼睛唔好、唔識打字都用到 — 主路徑唔使打字（voice-first，見 §11）、字放到最大都唔爆版、target 大到手指唔精準都撳得中。
- 👀 **One Look Knows（一睇就知）：** 第一次見呢一版，唔使教學、唔使 tooltip、唔使 onboarding tour，就知三樣嘢：我喺邊度／我可以做啲咩（主 action 得一個最顯眼）／撳完會點（label 寫結果，唔寫功能名）。
- 🧭 **Wayfinding 四問：** Where am I? Where can I go? What's there? How do I get out? — 任何一版答唔出其中一條，返工。
- 📌 **Visual anchors in-app（v1.2 升格 `[Dawn]`，全 Dawn app 適用）：** 資訊嘅**類別同狀態要靠視覺錨（icon / 錨記）分得開，唔准淨靠文字 label**。理由係全人類共通嘅：無論咩語言、咩背景，要逐隻字讀先明嘅介面，對邊個都係慢同攰 — 錨係語言之前嘅理解層，文字係 backup，唔係唯一通道。同一個錨喺成個 app（以至成個 Dawn）永遠代表同一類別；呢條同 §8 Icon + Accent 係同一套語言嘅兩面（§8 管狀態，呢條管類別）。

## 4. 八大原則（Apple Principles, Dawn Translation）

1. **Purpose** — 每一版得一個 job；做之前講得出嗰個 job，講唔出就唔好起版。
2. **Agency** — 用家話事：容易 undo、可以 skip、可以改變主意；只有真正破壞性、不可逆嘅動作先 confirm，confirm 唔准濫用。
3. **Responsibility** — 權限喺需要嗰一刻先問、講明用途；唔好攞唔需要嘅嘢。
4. **Familiarity** — 似嘅樣 = 似嘅行為 = 同一個位置；破慣例要有證據證明更好，唔係為新而新。
5. **Flexibility** — 所有尺寸、所有能力、所有輸入方法都 work；冇一個「標準用家」可以假設。
6. **Simplicity** — 唔係 minimal 扮少嘢，係每樣嘢都 earn 到佢個位；common path 先出，進階收深一層。
7. **Craft** — spacing、timing、alignment、wording 冇一樣係隨機；每一處都講得出點解。
8. **Delight** — 前七樣做啱自然有；唔係加 confetti、唔係加裝飾。

## 5. 硬數（Hard Numbers — audit 照數，唔靠估）

| 項目 | 標準 |
|---|---|
| Touch target | 預設 **≥44×44pt**，controls 之間留足 spacing |
| Contrast | 細字（≤17pt）**≥4.5:1**；大字（≥18pt 或 bold）**≥3:1** — 用真色值計，唔用截圖估 |
| Light background | **永不用純白 `#FFFFFF`** `[Dawn]`（Hector 2026-11-20）：淺色背景一律用米色 / cream 或其他護眼淺色（參考 ZhConvert `#f7f8f5`、RealUFO `#efece1`）；audit 照色值驗，純白背景 = defect |
| Themes | 每個 app **同時有 dark + light 兩個主題，預設 dark** `[Dawn]`（Hector 2026-11-20）：首次開啟 = 深色；用家改咗就跟用家（可保留 system 選項，但出廠預設唔係 system） |
| Type size | body 約 **17pt** 等值；最小 **11pt**；細字唔用 light / thin weight |
| Text scaling | 跟 system text size 放大；layout 用相對單位（rem/em），最大字級唔爆版 |
| Tracking / Leading | 字距跟字級：大標題收緊（約 −0.02em），body 近 0；行距大字緊、body 鬆 — 唔准一個 letter-spacing 走天涯 |
| Spacing | **8pt spacing grid** |
| Safe areas | 所有內容同 controls 尊重 safe area；重要 controls 放單手拇指易到嘅中下段 |
| No Stretch `[Dawn]` | **Content 永不改變 component 嘅尺寸**（Hector 2026-11-20, GOLD）：每個 element/component 有自己硬約束 — 標題 line-clamp、長字串 break/ellipsis、pill/badge max-w-full + 父層 min-w-0、media 固定 aspect-ratio box + object-fit、bar/gauge 只佔固定 track 嘅 0–100%；card 嘅高/闊節奏由 design 定，永不由最長標題、最大價錢或一粒 listing 嘅數據決定；任何 viewport 都唔准 horizontal overflow。拉闊/拉長/變形 = launch-blocking defect，要有最窄電話闊度嘅 failing-if-broken 檢查釘住 |
| Feedback | 分清四種：status / completion / warning / error；meaningful action 即時確認；error 喺欄位 inline 即時講，唔等 submit |

## 6. One Screen, One Job（Action Economy）

- 每一版 **1 個 primary action**：最顯眼、用 accent 實心樣式。`[Apple]` Simplicity。
- **數 cluster，唔數掣（v1.1 改，Audit #2 判決）：** 同一個 job 嘅掣係一個 cluster（例如播放器嘅 prev / play / next + scrubber = 一個 playback cluster），唔計超標；超標嘅定義係**唔同 job 爭眼球** — 一版有超過 1 個 primary job、或者 3 個以上唔同 job 嘅 cluster 同時爭最顯眼位置，先要砍。其餘非主 job 嘅嘢入 More menu、深一層，或者 Settings。（舊版「≤3 個可見掣」硬數字已廢除 — Apple 冇呢個數，佢誤報咗合格嘅播放器版面。）
- **Tabs 只做 navigation，永不做 action**；tab 數量要少、label 單字優先、永不 hide 或 disable tab。
- **Label 要具體：** 寫內容／結果（例如「Library」、「儲存相片」），唔寫空泛傘名。
- 按鈕要**明顯撳得**：夠大（§5）、有清楚邊界同 pressed state — 用家唔需要猜邊啲字係掣。

## 7. Layout — 每個尺寸都舒服

- **Size classes, not fixed widths：** 用尺寸級別諗版，唔用死寬度；同一功能喺 phone / tablet / desktop 都齊，唔因尺寸缺席（tablet 可將 tab bar 轉 sidebar，功能唔變）。
- **Stack, don't squeeze：** 窄屏橫排塞唔落就改直疊，唔准夾硬縮細字同掣去遷就闊度。
- **Scroll nav = Dawn template `[Dawn pattern]`：** 用共用組件 `@dawn-studio/scroll-reveal-nav`，唔逐個 project 發明。（出處老實講：呢個係 Dawn 嘅 web pattern，唔係 Apple 血統 — web/PWA 冇原生標準 bar 可跟，先自成一套；唔好對外 claim 佢嚟自 Apple。）行為：成個 chrome（tabs / filters / tools）係**一個 chrome unit、一行做預設**（內容多時可以係同一 unit 內兩行緊湊行，一齊 dock / reveal）；scroll down 時 nav 喺版面自然流走（natural-out，唔做 hide animation）；scroll up 超過約 5px tolerance 即刻成個喺 viewport 頂 full reveal；再 scroll down 就同內容 1:1 一齊走返。One row 只係預設，binding 目標係 user-friendly，唔係死守一行。
- **No overlap：** 標題、視覺、卡片各 staying 喺自己 column，任何 viewport 闊度都唔准重疊或溢出入隔籬。
- **Balance — 置中嘅嘢必須真置中 `[Dawn]`（Hector 2026-11-21, GOLD）：** 一個設計咗做置中主角嘅元素（播放掣、主行動、hero），必須坐喺版面嘅真中心；左右兩翼要等重、等闊（同尺寸嘅槽位互相夾住佢）。喺一排已平衡嘅控制入面加任何一粒掣、令主角偏埋一邊 = 失衡 = launch-blocking defect，唔接受「差少少」。原型：OpenMusic transport 本來 心心｜上一曲｜播放｜下一曲｜下載 五粒對稱、播放真正中；Song Beat 加多粒 game 掣喺下載之後，播放即刻偏側（Hector 2026-11-21 截圖）。Catch 方法（唔靠眼睇）：failing-if-broken 幾何 test 釘死 — 主角中心同排中心嘅偏移 ≤1px（phone + tablet 闊度都要過），兩翼槽位闊度相等；邊個加嘢入排平衡嘅行，test 即刻紅。
- **No Stretch — component owns the geometry `[Dawn]`（Hector 2026-11-20, GOLD）：** 版面比例係 design 嘅決定，唔係數據嘅副產品。同一 list 入面每張卡形狀一致，唔會因為某條 listing 標題長啲、價錢大啲、pill 多啲就畀佢拉長拉闊；內容塞唔入就 clamp / truncate / wrap 入預留空間，永不反過嚟推大個 component、推闊個 screen 或扭曲 aspect ratio。觸發：HuntSteals live feed 卡片畀 listing 內容拉到比例奇怪（2026-11-20 截圖）。

## 8. Icon + Accent — Dawn 嘅狀態語言

呢一節係 Dawn 自家發明，Apple 冇，優先級高過 Apple 嘅 materials 做法（§9）。源自 Dawn 自家產品 RealUFO 同 OpenMusic 嘅實作方式。

- 🎨 **One Accent：** 每個 app 得**一個 accent colour**（singleton design token）。Accent 係 active / focus / playing / selected 嘅唯一顏色訊號成個 app 一致。
- 🔘 **One Icon system：** 全 app 同一套 icon（Lucide-style 線性 icon）。同一個 icon：**filled + accent = 進行中／選中／focus；outline + muted = 閒置**。用家一眼就讀到「而家發生緊咩事」。
- 🖱️ **Icon over Labels（v1.6，Hector 2026-11-23 裁決，取代 v1.1 白名單）：** 任何 icon 承載到意思嘅 UI label 一律用 icon — 唔再限於 universal glyph 白名單；controls / pads / tabs / toggles / menus 上面嘅可見文字 label 係 defect（「stupid labels」）。每個 icon 永遠保留 accessible name（aria-label / title），文字退入 accessibility 層。界線：數量永遠係數字（icon 講唔出 1.6s）；內容（標題、歌詞、文章）唔係 label。現存 app 要 sweep；新 app init 即 icon-first。
- 🚫 **Never colour alone：** 狀態永遠係 icon 形狀變化 + accent + accessible label 一齊講；淨靠顏色，色覺唔同嘅用家就讀唔到。
- ⚙️ **Settings 可改：** accent、文字大小跟隨、reduce motion、icon / label 密度，全部喺 Settings 有得改；default 一經定咗全 app 跟，user 一改就成個 app 即時一致生效。用家唔使學套語言點運作 — 改 setting 就係改語言本身。
- 🎛️ **Accent 只俾 curated palette（v1.1 收緊，Audit #2 判決）：** 用家可以改 accent，但只可以喺**預先驗證過**嘅色板入面揀 — 每隻入選 accent 都要喺 dark / light 兩個 theme 都對背景 ≥4.5:1（做前景嗰陣）先入得選單。唔俾自由取色器任揀：Audit #1 嘅 light-theme contrast FAIL 正係任揀嘅後果 — legibility 嘅控制權唔可以交晒俾用家，呢點跟返 Apple 唔俾亂改主色嘅道理。

## 9. 🚫 No Glass — 明文否決

- **唔學 Liquid Glass / glassmorphism / 透明玻璃：** 太花（too flashy）、分散注意力、透明層疊透明層即刻冇 legibility。Apple materials 一節，Dawn 只學「hierarchy 要分明」呢個原則，唔學個物料本身。
- **代價要寫明（v1.1 補）：** 呢條同 Apple 現行方向相反，代價係少咗一層由物料帶嚟嘅 depth / hierarchy 訊號；Dawn 用 border + shadow + 實色補償（Audit #1 驗證過足夠）。唔准將 No Glass 描述成「Apple 都係咁」 — 佢係 `[Dawn]` 立場，Hector 裁決，理由係 legibility 收益大過 depth 損失。
- **Depth 嘅 Dawn 做法：** 實色 surface + 細邊框 + 分級 shadow + spacing / contrast 分層。Nav / toolbar 用實色或近實色，唔用 backdrop-filter blur 做設計物料。好處：reduced-transparency 環境人哋要臨時變實，Dawn 一開始就實，天然 pass。
- **Platform chrome is not our problem：** OS 自家嘅視覺效果（例如系統 frosted blur）係 OS 嘅事，照舊，唔追、唔遷就 — **永不為咗避開 OS 效果而扭曲自己嘅 layout**（reactive padding / margin 移位係 defect）。OS 每個版本都變，追佢係無底洞；以不變應萬變。

## 10. Motion — Fluid, Not Flashy

源自 WWDC *Designing Fluid Interfaces* 嘅蒸餾（§2）。Motion 嘅目的係令介面好似實物一樣回應，唔係表演。

- **Response on pointer-down：** feedback 喺掂落去嗰一刻出，唔等 release / click；input path 上面非必要嘅 latency（debounce、假 timer、tap delay）一律當 regression。
- **Direct manipulation：** drag 要 1:1 貼住手指、尊重 grab offset（喺邊度捉就由邊度跟）、留 velocity history。
- **Interruptibility（最重要）：** 任何 animation 中途都要俾人 grab 住反向，唔准 lock input；新 animation 由畫面現值（presentation value）起，唔由目標值起，唔准跳。
- **Springs, not scripts：** 可觸碰嘅 motion 用 spring，唔用死 duration 嘅 transition / keyframes。預設 **damping 1.0 / response 0.3–0.4**（critically damped，冇 overshoot）；只有 gesture 本身帶 momentum（flick / throw）嗰陣先俾 bounce（damping 約 0.8）。
- **Velocity handoff：** 鬆手嘅速度原樣交俾 spring，drag 同 animation 之間唔准有接縫。
- **Momentum projection：** 落點用 projected endpoint 去揀 snap target，唔係用鬆手嗰點就近吸附。
- **Spatial consistency：** 入同出同一條路；sheet / popover 由觸發佢嗰個掣嘅位置生出嚟。
- **Rubber-banding：** 到邊界係漸進阻力，唔係硬停 — 硬停會讀作「死機」。
- **Reduced motion：** `prefers-reduced-motion` 時改用短 cross-fade、去 overshoot；motion 永遠唔係唯一嘅意義載體。

## 11. Voice-First — 包容性輸入 `[Dawn]`

> 出處老實標：Apple 有 VoiceOver / dictation，但「主路徑 voice-first」係 Dawn 為自己受眾（唔識打字嘅長者）定嘅產品立場，唔係 Apple 規則 — 保留，因為啱我哋嘅人，唔係因為 Apple 咁講。

- **主路徑唔使打字：** 一位唔識打字嘅 90 歲用家，要可以淨靠講嘢完成主路徑（voice-first 入口優先於鍵盤入口去設計，唔係事後加個掣）。
- 語音唔係唯一出路：同一功能要有可見、可撳嘅替代路徑，兩條路去到同一個結果。
- 文字輸入永遠係選項之一，唔係守門員：唔准設計到「唔打字就用唔到核心功能」。

## 12. 命名（Naming）— 已移出（v1.1）

`[Ops]` 唔係 UI design。Product display name 規則（CamelCase + first cap、TLD lowercase）已移去 Dawn 品牌／運作指引（MEMORY.md Standing Instructions），本文件唔再收錄，避免稀釋 design canon。規則本身不變，只係搬屋。

## 13. 內容版面嘅視覺錨 — 已移出（v1.1）

`[Ops]` 內容版面慣例（English keyterms、emoji 分類錨、符號寫關係）屬 content style，唔係 app UI design，已移去內容指引（MEMORY.md / AGENTS.md），本文件唔再收錄。規則本身不變，只係搬屋。**適用範圍（Hector 2026-11-20 重申）：所有有人會睇到嘅表面** — 回覆、文件、報告、網站、客戶材料、產品內文，一律跟視覺錨規則；冇錨嘅人類可見輸出係 defect。

## 14. 流程 + 點樣 Refer（Process & Reference）

### 流程（每一個 UI 都要行）

1. **UI prototype first：** 寫 code 之前，先出 assembled design 嘅截圖／動態 prototype，俾決策者一眼睇過先開工。
2. **Real screenshots only：** 有真畫面就用真截圖，唔用假嘅 CSS 插圖冒充產品畫面（見 §7 no-overlap 一齊守）。
3. **Audit — 五個 lens，順序唔跳，同 Impeccable 一齊跑：**
   1. **Accessibility**（fail = Critical）— §5 硬數逐項數：字級縮放、contrast 真數、target 尺寸、never colour alone、keyboard / screen reader、reduced motion 有冇答案。
   2. **One-Look**（fail = Critical）— §3：3-to-90 測試 + wayfinding 四問，逐版答。
   3. **Action Economy**（fail = High）— §6：primary 得唔得一個？可見 action ≤3？label 夠唔夠具體？
   4. **Icon + Accent**（fail = High）— §8：accent 得唔得一隻？狀態 icon + label 齊唔齊？Settings 改唔改到？
   5. **Motion & Craft**（fail = Medium 起）— §10：pointer-down feedback、可唔可以 interrupt、spring 數值啱唔啱、入出同唔同路；再逐處睇 spacing / alignment / wording。
   
   每項 finding 寫 What / Why（引邊一節）/ Fix。唔准寫「感覺唔夠 premium」呢類空話。
4. **Live-verify after deploy：** deploy 完要驗證 live 版本真係新版本，先可以講 done。

### 點樣 refer（每一 project 只需要呢一句）

任何 project brief 或 repo 嘅 `DESIGN.md`，加呢一行就完成 design 引用，唔使抄規則入 repo：

> Design: Dawn Design v1.7 — canonical ~/workspace/dawn-anatomy/Dawn-Design.md (agent forms: ~/workspace/custom-skills/dawn-astryx/SKILL.md for the Astryx visual layer + ~/workspace/custom-skills/dawn-apple-design/SKILL.md for the Apple interaction layer)

- Canonical master 係呢一份文件；agent 執行版（SKILL.md）係佢嘅 agent-executable form。兩者衝突嗰陣，**以呢一份為準**，並且同一個 turn 內同步返執行版。
- Project 層面只可以**收窄**（例如某產品嘅專屬 accent 色值），唔可以推翻 Dawn Design 嘅規則；要推翻就改呢一份，全部 project 一齊跟新版。

## 15. 公開狀態（Public Release）

- **現狀：Internal v1.0（2026-11-20）。** 呢一份由第一日就按 public-ready 標準寫：冇私人／家庭資料、冇內部流程細節、除咗 §14 嘅 canonical reference 之外冇內部路徑。
- **遲啲 open to Public 嗰陣要做嘅嘢（checklist）：** ① 將 §14 reference 一行換成公開 URL；② 加公開 license 條款；③ 喺 Dawn Studio 公開頁面掛出連結；④ 版本號升 public 標記。內容本身唔需要重寫。
- **歸屬寫法（公開時保留）：** 「Dawn Design is an independent design system by Dawn Studio, inherited from and inspired by Apple's Human Interface Guidelines and WWDC design talks. Dawn Studio is not affiliated with, endorsed by, or sponsored by Apple Inc.」

## 附錄 A — Hold-out 補課 `[Apple]`（v1.1 新增）

Audit #2 用 Dawn Design 冇蒸餾過嘅 HIG 主題去審 OpenMusic，先發現 canon 漏咗兩課 — 補返喺度做參考項（唔升格做新 lens，住先）：

- **Onboarding（HIG Patterns）：** 最好唔使教就識用；要教，用 **context-specific tips** 貼近相關位置，唔好成套 onboarding flow 攔喺入口；setup 同自訂步驟押後，俾合理 defaults 令人即刻開始；評分／購買提示要等人用過一陣先出。
- **Alerts（HIG Components）：** alert 要慳用 — 佢會打斷人；**常見又可 undo 嘅破壞動作唔好 alert**，俾 undo 好過俾 confirm；button 名寫結果（Delete / Erase），唔寫 OK / Yes / No；真破壞又不可逆先 confirm，而且要有 Cancel 安全出口。

## Changelog

| 版本 | 日期 | 變更 |
|---|---|---|
| v1.7 補記 | 2026-11-28 | Astryx Svelte 實作落地（標準本身不變，只係 §2 適用範圍入面「非 React surface 實作返落 Dawn shared components」嗰句有咗實物）：`@dawn-studio/astryx-svelte` 0.1.0 — token/theme 層直接用 `@astryxdesign/theme-neutral` 嘅 CSS artifact（build 時生成 neutral + Dawn 兩個 theme，Dawn theme = scope retarget + §8 accent / No Pure White / CJK font override)；components 按 `.doc.mjs` specs 以 Svelte 5 重寫（tranche 1: Theme、Button、TextInput、Card、Dialog、Tabs、Switch;37 tests + 真瀏覽器 computed-style 驗證）。調查結論：Astryx component CSS 係 StyleX atomic hash classes，冇 semantic class contract，Svelte 冇得重用 — 所以重寫 CSS 但共用同一套 token，唔開第二套視覺語言 |
| v1.7 | 2026-11-28 | Astryx 升格（Hector 授權 Emma 決定排名）：Meta Astryx 成為視覺系統第一繼承 — tokens / themes / component patterns 排喺 Apple 之上作 web surface 嘅視覺／component 決策（理由：真・可實作系統 vs guidance-only；裁決記錄喺 §2）；Apple 保留 interaction feel 主權（motion / springs、HIG 實數 — Astryx motion 只有 intent 層，interruption 規則佢自己都未定）；Dawn 自家裁決（§3/§8/§9 等）維持最高。§2 加 [Astryx] provenance 標籤 + 適用範圍（React surface 用 packages，非 React surface 用 token/pattern 做參考）；§14 reference 更新 agent forms；新 agent 執行版 ~/workspace/custom-skills/dawn-astryx/SKILL.md |
| v1.1 | 2026-11-20 | 去過擬合修訂（OpenMusic Audit #2 觸發）：全文件加 provenance 標籤 [Apple]/[Dawn]/[Ops]，[Dawn] 規則列為受審狀態；§6 廢除「≤3 個掣」硬數字改數 job cluster；§8 accent 改 curated palette（預驗 contrast）+ icon-only 改 universal glyph 白名單；§3 3-to-90 澄清為 stress test；§7/§11 標明 [Dawn] 出處；§9 補明 No Glass 代價；§12/§13 移出 canon（規則不變，搬去品牌/內容指引）；附錄 A 補 Onboarding + Alerts 兩課 [Apple] |
| v1.2 | 2026-11-20 | 視覺錨升格（Hector 裁決）：visual anchors 由內容慣例升為**全 Dawn app 規則**，入 §3 — 類別同狀態要靠視覺錨分開，唔准淨靠文字；理由：逐字閱讀嘅成本係全人類共通、跨語言嘅，錨係語言之前嘅理解層 |
| v1.5 | 2026-11-20 | No Stretch（Hector 裁決, GOLD）：§5 硬數加 No Stretch 一行 + §7 加「component owns the geometry」— content 永不拉闊/拉長 component、永不扭曲 aspect ratio 或推爆 viewport；card 幾何由 design 定唔由數據定；觸發：HuntSteals live feed 卡片畀 listing 內容拉到比例奇怪，即日記入 MEMORY/AGENTS 並向全部 Dawn 產品生效 |
| v1.6 | 2026-11-23 | Icon over Labels（Hector 裁決，GOLD）：§8 白名單廢除 — 任何 icon 承載到嘅 label 一律 icon 化（「stupid labels」為 defect），accessible name 保留；數量與內容除外。觸發：OpenMusic Song Beat pads 截圖（SNARE/SHAKER/KICK/PLUCK 文字 label），即日全 Dawn sweep + 未來 app init 生效 |
| v1.3 | 2026-11-20 | No Pure White（Hector 裁決）：§5 硬數加 Light background 一行 — 淺色背景永不用純白 `#FFFFFF`，一律米色 / cream 等護眼淺色；觸發：dawnstudio.app showcase 圖審查（MoneyRate light 底實測 #ffffff 違規，即日派工修復） |
| v1.4 | 2026-11-20 | Both Themes, Default Dark（Hector 裁決）：§5 硬數加 Themes 一行 — 每個 app 同時有 dark + light 兩個主題，預設 dark（首次開啟 = 深色，用家改咗跟用家）；觸發：ZhConvert 主題審查，即日向進行中嘅 ZhConvert / MoneyRate 工作傳達 |
---|
| v1.0 | 2026-11-20 | 首版：將散落各處嘅 Dawn design 規則（Apple 借鏡蒸餾、Icon + Accent 狀態語言、No Glass、scroll nav、stack don't squeeze、platform chrome、voice-first、命名、視覺錨、五 lens audit）歸納成一份 canonical；明文標示 inherited from Apple HIG + WWDC；結構按 public-ready 寫 |
