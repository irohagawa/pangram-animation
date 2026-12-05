# パングラムアニメGIF作成｜仕様書

最終更新：2026年12月5日（横幅可変化・自由利用の明記・`<html lang>` の修正・画質選択・GIFの静止フレーム統合・見出しとラベルの文言変更を反映。すべてGitHubへpush済み。noteへの投稿に成功）

> 本書は、仕様書（docx）、`App.tsx` / `App.css` の全文、設定ファイル一式（`package.json`、`package-lock.json`、`vite.config.ts`、`tsconfig*.json`、`eslint.config.js`、`index.html`、`main.tsx`、`index.css`、`gifenc.d.ts`、`README.md`）、および開発中の会話で確認できた内容を整理したものです。
> 設定ファイル一式は、実際に `npm ci` → `npm run build` → `npm run lint` を実行して検証しました（18章）。
> 次のファイルは中身を確認していないため、該当する記述は「未確認」と明記しています：`.github/workflows/deploy.yml`、`.gitignore`、`public/` と `src/assets/` の画像ファイル。

---

## 1. プロジェクト概要

日本語のパングラム作品を入力し、規定（レギュレーション）に沿った文字の配置とアニメーションをブラウザ上で確認し、PNG画像またはGIFアニメーションとして保存するWebアプリ。複数作品の一括処理と、ZIP形式でのまとめてダウンロードにも対応する。スマートフォンでの利用も想定している。

| 項目 | 内容 |
| --- | --- |
| アプリ名 | パングラムアニメGIF作成 |
| クレジット | Created by いろは川 |
| 公開URL | https://irohagawa.github.io/pangram-animation/ |
| GitHubリポジトリ | https://github.com/irohagawa/pangram-animation |
| 公開方式 | GitHub Pages（GitHub Actionsによるデプロイ） |
| 生成画像の利用 | 自由に使用してよい（画面上に明記） |

---

## 2. 制作環境・技術構成

| 項目 | 内容 |
| --- | --- |
| 開発OS | macOS |
| エディタ | Visual Studio Code |
| フロントエンド | React 19.3.1 + TypeScript 6.0（`~6.0.3`、ロック済み 6.0.3）+ Vite 8.4（ロック済み 8.4.1） |
| Viteプラグイン | `@vitejs/plugin-react` ^6.3.0 |
| パッケージ管理 | npm（`package.json` は `"private": true`、`"type": "module"`） |
| GIF生成 | `gifenc` ^1.0.3（ロック済み 1.0.3）。`GIFEncoder` / `quantize` / `applyPalette` を使用 |
| ZIP作成 | `jszip` ^3.10.2（ロック済み 3.10.2） |
| 型定義（gifenc） | 自作の `src/gifenc.d.ts` |
| 描画 | Canvas 2D API（描画ライブラリなし） |
| ソース管理 | Git / GitHub |
| 公開先 | GitHub Pages |
| Viteの設定 | `plugins: [react()]`、`base: '/pangram-animation/'` |
| エントリーポイント | `src/main.tsx`。`StrictMode` で `<App />` を `#root` に描画 |

### 2.1 npmスクリプト

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー（`vite`） |
| `npm run build` | `tsc -b && vite build`（型チェックのあとにビルド） |
| `npm run lint` | `eslint .` |
| `npm run preview` | ビルド結果のプレビュー（`vite preview`） |

ローカル開発の起動：

```bash
cd ~/Desktop/MyApp/pangram-animation
npm run dev
```

### 2.2 TypeScript設定

- `tsconfig.json` は参照のみ（`tsconfig.app.json` と `tsconfig.node.json`）。
- `tsconfig.app.json`（対象：`src`）：target `es2023`、lib `ES2023` + `DOM`、module `esnext`、moduleResolution `bundler`、`types: ["vite/client"]`、`jsx: react-jsx`、`verbatimModuleSyntax`、`erasableSyntaxOnly`、`allowImportingTsExtensions`、`noUnusedLocals`、`noUnusedParameters`、`noFallthroughCasesInSwitch`。
- `tsconfig.node.json`（対象：`vite.config.ts`）：module `nodenext`、`types: ["node"]` など。
- `strict` は明示されていないが、TypeScript 6.0 の既定で有効（`null` の代入や暗黙の `any` がエラーになることを確認済み）。

### 2.3 ESLint設定（`eslint.config.js`）

- 対象：`**/*.{ts,tsx}`（`dist` は除外）、グローバル：`globals.browser`。
- 適用ルール：`@eslint/js` recommended、`typescript-eslint` recommended、`eslint-plugin-react-hooks`（flat recommended）、`eslint-plugin-react-refresh`（vite）。

---

## 3. フォルダ構成

作業ディレクトリ：`~/Desktop/MyApp/pangram-animation`（`node_modules`、`.git`、`dist` は除く）

```
pangram-animation/
├── .github/
│   └── workflows/
│       └── deploy.yml          GitHub Pagesへのデプロイ用ワークフロー（未確認）
├── public/
│   ├── apple-touch-icon.png    iPhoneホーム画面用アイコン（180×180px）
│   ├── favicon.svg             ファビコン（index.html の <link rel="icon"> から参照）
│   └── icons.svg               （Viteテンプレート由来と思われる。用途は未確認）
├── src/
│   ├── assets/
│   │   ├── hero.png            （テンプレート由来と思われる。未使用の可能性）
│   │   ├── react.svg           （テンプレート由来。未使用の可能性）
│   │   └── vite.svg            （テンプレート由来。未使用の可能性）
│   ├── App.css                 アプリのスタイル
│   ├── App.tsx                 アプリ本体（約1700行。ロジック・描画・UIをすべて含む）
│   ├── gifenc.d.ts             gifenc の型定義（自作）
│   ├── index.css               全体スタイル（`* { box-sizing: border-box }` と `body { margin: 0 }` のみ）
│   └── main.tsx                エントリーポイント（StrictMode で App を描画）
├── .gitignore                  （未確認）
├── README.md                   Viteテンプレートの初期READMEのまま（アプリの説明はない）
├── eslint.config.js            ESLint設定
├── index.html                  タイトル、ファビコン、apple-touch-icon のリンク
├── package-lock.json
├── package.json
├── tsconfig.app.json           アプリ（src）用のTypeScript設定
├── tsconfig.json               上の2つを参照するだけの親設定
├── tsconfig.node.json          vite.config.ts 用のTypeScript設定
└── vite.config.ts              base: '/pangram-animation/'
```

`index.css` と `App.css` の両方に `* { box-sizing: border-box; }` があり、重複している（動作上の問題はない）。

### 3.1 確認状況

| 状態 | ファイル |
| --- | --- |
| 内容を確認済み | `App.tsx`、`App.css`、`main.tsx`、`index.css`、`gifenc.d.ts`、`vite.config.ts`、`index.html`、`package.json`、`package-lock.json`、`tsconfig*.json`、`eslint.config.js`、`README.md` |
| 未確認 | `.github/workflows/deploy.yml`、`.gitignore`、`public/` の画像3点、`src/assets/` の画像3点 |

---

## 4. 画面構成と基本操作

画面は1カラム（`.container`：最大幅760px、中央寄せ）で、上から次の順に並ぶ。

| 順 | 要素 | 内容 |
| --- | --- | --- |
| – | ヘッダー | タイトル「パングラムアニメGIF作成」、「Created by いろは川」、リンク2つ（いろは川のnote / いろは川のX (Twitter)） |
| – | 一括モードの切り替え | チェックボックス「複数のパングラムを一括でGIFアニメ化」（初期状態OFF） |
| ① | レギュレーションを選択 | ラジオボタン4種（NGS46 / kiz48 / IRH47 / IRH48） |
| ② | 作品を入力 | 単体モード：「② 作品を入力」／一括モード：「② 作品群を入力」 |
| ③ | 書字方向を選択 | 横書き / 縦書き（ラジオボタン） |
| ④ | 保存する画像の画質を選択 | 高品質（標準）/ 低品質（note投稿用など）（ラジオボタン）と注記文 |
| ⑤ | アニメーションを確認して保存 | 再生ボタン、Canvasプレビュー、保存ボタン、案内文 |
| – | フッター | 「Created by いろは川」 |

アニメーション再生中は、モード切替・レギュレーション・入力欄・クリアボタン・書字方向・画質・保存ボタンがすべて無効になる（再生ボタン自体は有効のまま停止できる）。

### 4.1 ヘッダーのリンク

| 表示 | URL（`App.tsx` の記述） |
| --- | --- |
| いろは川のnote | https://note.com/168gawa |
| いろは川のX (Twitter) | https://x.com/168gawa（実際のコードには共有用のクエリ文字列が付いている） |

※ 旧仕様書には note のURLが `https://note.com/168g` と記載されていた。現在のコードは `168gawa`。どちらが正しいか要確認。

### 4.2 単体モード

- 1作品を入力し、選択した規定に従って検証・表示する。
- 入力欄の上に「作品入力欄をクリア」ボタンがある（入力が空、または再生中は無効）。
- 説明文：「実際に表示したいかな表記を入力してください。」「濁点・半濁点・拗音・促音なども使用できます。」「スペースと改行は画像に反映されます。」
- 検証結果を入力欄の下に表示する（成功は緑、エラーは赤。`white-space: pre-line` で改行表示）。
- 再生ボタンは検証が成功しているときのみ有効。
- 空欄でもPNG保存は可能（空白のキャンバス＋パレットの画像を保存する）。

### 4.3 一括モード

- モード名：「複数のパングラムを一括でGIFアニメ化」。ONにすると「同一レギュレーションの作品であればまとめてGIFアニメ化できます。」を表示する。
- レギュレーション・書字方向は全作品共通。
- 表計算ソフトから作品群を貼り付ける（詳細は 8章）。
- プレビューと再生は先頭の1作品のみ。全作品の個別プレビューは行わない。
- 「入力作品数：N作品」と、全作品の検証結果（問題があれば作品番号）を表示する。

---

## 5. レギュレーション

| 名称 | 説明（画面表示） | 使用する文字 | 文字数 |
| --- | --- | --- | --- |
| NGS46 | あ〜わ＋を＋ん | 五十音（あ〜わ）＋を＋ん（ゐ・ゑなし） | 46 |
| kiz48 | あ〜わ＋を＋ん＋っ＋ー | NGS46 ＋ っ ＋ ー | 48 |
| IRH47 | あ〜わ＋ゐ＋ゑ＋を | わ行が「わ・ゐ・ゑ・を」。ん なし | 47 |
| IRH48 | あ〜わ＋ゐ＋ゑ＋を＋ん | IRH47 ＋ ん | 48 |

判定の条件：規定の文字が**すべて1度ずつ**使われていること（不足・重複・規定外の文字がないこと）。

---

## 6. 入力文字の正規化と判定

### 6.1 清音表記の自動生成（`createCleanText`）

入力された「装飾表記」から、1文字ずつ次の変換で「清音表記」を作る。

1. 空白文字（`\s`）はそのまま残す（改行・スペースの位置を保つため）。
2. NFD分解して、濁点・半濁点（U+3099、U+309A）を取り除き、NFCに戻す。
   - 例：が → か、ぱ → は、ゔ → う
3. `っ` は、**kiz48 以外**では `つ` に変換する（kiz48 では `っ` のまま）。
4. 小書き文字を通常文字に変換する。

| 小書き | 変換後 | 小書き | 変換後 |
| --- | --- | --- | --- |
| ぁ ぃ ぅ ぇ ぉ | あ い う え お | ゃ ゅ ょ | や ゆ よ |
| ゎ | わ | ゕ ゖ | か け |

`ー` は変換されない。そのため kiz48 以外では「使用できない文字」になる。

### 6.2 判定（`validateCleanText`）

- 清音表記から空白（`\s`）をすべて除いた文字列を判定対象にする。
- 空の場合は結果なし（`null`）。単体モードでは何も表示せず、再生・GIF保存は不可。
- メッセージは次の3種を、該当するものだけ改行区切りで表示する。
  - `不足している文字：あ、い、…`
  - `重複している文字：…`
  - `使用できない文字：…`
- 成功時：`{規定の説明}の文字が1度ずつすべて使われています。`
  （例：NGS46 なら「あ〜わ＋を＋んの文字が1度ずつすべて使われています。」）

### 6.3 装飾表記の表示

アニメーション完成状態では「清音 → 装飾 → 清音」と切り替える。装飾表記は、入力文字を NFC 正規化し、空白・改行を除いた文字列を、清音表記のタイルと**先頭から順番に**対応づけて表示する。

---

## 7. 画像のレイアウト仕様

### 7.1 基本定数

| 定数 | 値 | 意味 |
| --- | --- | --- |
| `CELL_SIZE` | 96px | 1マスの大きさ |
| `MIN_GRID_COLUMNS` | 11 | 作品グリッドの最小列数 |
| `PALETTE_COLUMNS` | 11 | パレットの列数（固定） |
| `PALETTE_ROWS` | 5 | パレットの行数 |
| `CANVAS_PADDING` | 12px | 作品領域の余白 |
| `CANVAS_TOP` | 12px | 作品領域の上端（`CANVAS_PADDING` と同値） |
| `PALETTE_PADDING` | 12px | パレット領域の余白 |
| `TILE_INSET` | 1px | タイルの内側の余白（タイル描画サイズは 94×94） |
| `TILE_FONT` | `52px sans-serif` | タイルの文字 |

### 7.2 色

| 用途 | 色 |
| --- | --- |
| 画像全体の背景 | `#f0f0f0` |
| 作品領域の背景 | `#eeeeee` |
| グリッド線 | `#cccccc`（線幅2px） |
| パレット背景 | `#111111` |
| タイル | `#ffffff`（枠線と文字は `#111111`、枠線幅2px） |

### 7.3 画像サイズ（2026-12-04 より横幅が可変）

| 項目 | 計算式 |
| --- | --- |
| 列数 | `max(11, 作品が必要とする列数)` |
| 画像の幅 | `列数 × 96 + 12 × 2`（11列のとき 1080px） |
| 作品の行数（横書き） | `max(1, 行数)`（末尾の空行も1行として数える） |
| 作品の行数（縦書き） | `max(1, 最長の行の文字数)` |
| 画像の高さ（作品あり） | `行数 × 96 + 528` |
| 画像の高さ（作品なし） | 504px |

**作品が必要とする列数**

- 横書き：各行で、空白でない文字が置かれる最も右の列まで（行末のスペースは数えない）。
- 縦書き：空白でない文字を含む最後の行まで（末尾の空行は数えない）。行が列になる。
- 上限は設けていない（9章の注意を参照）。

### 7.4 作品領域の配置

- **横書き**：各行を上から下へ、各行の文字を左から右へ置く。起点は左上。スペース（半角・全角）とタブはタイルを置かず、列だけ進む。
- **縦書き**：各行を右から左へ、各行の文字を上から下へ置く。1行目は常に右端の列になる（`x = 12 + (列数 − 1 − 行番号) × 96`）。
- 縦書きの `ー` は、タイル内で90度回転して描く。
- 作品がない（空欄）ときは、作品領域とグリッドを描かず、パレットだけを描く。

### 7.5 パレットの配置（右端基準）

- パレットの背景（黒）は画像の全幅に描く。
- パレットのタイルは**右端から数えて**配置する。右側の余白12pxは固定で、幅が増えた分は**左側の黒い余白として伸びる**。
- 列のx座標：`画像の幅 − 12 − (列番号 + 1) × 96`（列番号0が最も右）
- 11列の構成（右から）：

| 列番号（右から） | 内容（上から5行） |
| --- | --- |
| 0 | あ・い・う・え・お |
| 1 | か・き・く・け・こ |
| 2 | さ・し・す・せ・そ |
| 3 | た・ち・つ・て・と |
| 4 | な・に・ぬ・ね・の |
| 5 | は・ひ・ふ・へ・ほ |
| 6 | ま・み・む・め・も |
| 7 | や・（空）・ゆ・（空）・よ |
| 8 | ら・り・る・れ・ろ |
| 9 | NGS46・kiz48：わ・（空）・（空）・（空）・を<br>IRH47・IRH48：わ・ゐ・（空）・ゑ・を |
| 10（最も左） | ん（1行目）／ kiz48 のみ っ（3行目）・ー（5行目） |

- パレットの上端：作品あり `12 + 行数 × 96 + 12 + 12`、作品なし `12`。

---

## 8. アニメーション仕様

### 8.1 時間設定（ミリ秒）

| 項目 | 値 | 内容 |
| --- | --- | --- |
| `initialHold` | 1000 | 最初に静止して見せる時間 |
| `moveInterval` | 100 | 文字ごとの移動開始の間隔（往路） |
| `moveDuration` | 300 | 1文字の移動時間 |
| `cleanHold` | 1000 | 清音表記を見せる時間 |
| `finalHold` | 3000 | 装飾表記を見せる時間 |
| `returnInterval` | 100 | 文字ごとの移動開始の間隔（復路） |
| `paletteHold` | 2000 | 復路の後にパレットだけを見せる時間 |

### 8.2 流れ

1. **往路（パレット → キャンバス）**：50音順（下記）に、100msずつずらして各文字が移動を始める。移動時間は300ms。移動を始めた文字は、パレットから消える。
2. **清音表記**を `cleanHold`（1000ms）表示。
3. **装飾表記**を `finalHold`（3000ms）表示。
4. **清音表記**に戻して `cleanHold`（1000ms）表示。
5. **復路（キャンバス → パレット）**：50音順に、100msずつずらして各文字がパレットへ戻る。
6. `paletteHold`（2000ms）パレットのみを表示して、ループの先頭に戻る。

動きは smoothstep（`p² × (3 − 2p)`）で緩急をつける。

### 8.3 移動の順序（`getKanaOrder`）

あ行 → か → さ → た → な → は → ま → や・ゆ・よ → ら → わ・ゐ・ゑ・を・ん → っ・ー。規定に含まれる文字だけを、この順で並べる。同じ文字は1つだけなので、順番がそのまま移動の順番になる。

### 8.4 全体の長さ

文字数を N（規定の文字数）とすると：

```
全体の長さ = 1000 + (N−1)×100 + 300      （往路）
           + 1000 + 3000 + 1000            （清音・装飾・清音）
           + (N−1)×100 + 300               （復路）
           + 2000                          （パレットのみ）
           = 8600 + 200×(N−1) ミリ秒
```

例：NGS46（N=46）は 17,600ms（約17.6秒）。

### 8.5 プレビュー再生

`requestAnimationFrame` で描画し、経過時間を全体の長さで割った余りを使って無限にループする。停止すると静止画の表示に戻る。

---

## 9. 画像の生成と保存

### 9.1 PNG（`createPNGBlob`）

- 完成状態ではなく、**静止画（`drawImage`）**を描く。パレットに全文字が揃い、作品が装飾表記で配置された画像になる。
- 画像サイズは 7.3 の式による。
- 保存ファイル名は `pangram.png`（単体モード）。単体モードでも一括モードと同じく `createPNGBlob` で画像を新たに描画して書き出す（以前はプレビューのCanvasをそのまま書き出していた）。
- 画質が「低品質」のときは、横幅620pxに縮小した画像を書き出す（9.8節）。

### 9.2 GIF（`createGIFBlob`）

- オフスクリーンCanvasに、0ms から全体の長さ未満まで、**100msごと**に1フレームを描画する（10fps相当）。
- **静止フレームの統合**：直前のフレームとピクセルがまったく同じ場合は、新しいフレームを作らず、直前のフレームの表示時間（delay）を100msずつ延ばす。待機中の静止区間が1枚になり、フレーム数と容量が減る。再生時間と見た目は変わらない。
  - 例：NGS46（全体17,600ms）は176フレーム → 97フレーム。最長の表示時間は約5.1秒。
- 統合後の各フレームで `quantize(…, 256)` と `applyPalette` を行い、`writeFrame(index, 幅, 高さ, { palette, delay, repeat: 0 })` で書き込む（`delay` は統合したフレームの合計時間、`repeat: 0` は無限ループ）。
- 画質が「低品質」のときは、描画したフレームを縮小用のCanvasに写してから取り出す（9.8節）。
- 生成は同期処理で、ブラウザのメインスレッド上で行う。
- 保存ファイル名は `pangram.gif`。

### 9.3 一括保存

| 種類 | 生成方法 | ZIPファイル名 | 中のファイル名 |
| --- | --- | --- | --- |
| GIF | 各作品のGIFを順に同期生成 | `pangrams-gif.zip` | `01.gif`、`02.gif`、… |
| PNG | 各作品のPNGを順に生成 | `pangrams-png.zip` | `01.png`、`02.png`、… |

- ファイル名は作品の順番による2桁以上の連番（100作品以上は3桁）。
- ZIPは `JSZip.generateAsync({ type: 'blob' })` で作る。

### 9.4 一括入力の解析（`parseBatchText`）

表計算ソフトからのコピー（TSV）を想定した、引用符対応のパーサー。

- 引用符（`"`）の内側では、タブ・改行を作品内の文字として保持する。引用符内の `""` は `"` 1文字として扱う。
- 引用符の外側のタブ・改行（LF / CR / CRLF）は、セルの区切りとして扱う（行とセルを区別せず、**各セル＝1作品**）。
- 空のセル・空白のみのセルは無視する。
- 作品番号は、空でない作品の出現順（1から）。表計算ソフト上のセル位置ではない。
- エラー表示：全作品が成功なら「すべての作品がレギュレーションを満たしています。」、問題があれば「エラー：1作品目、3作品目に問題があります。」。
- 解析結果・検証結果・エラー番号は `useMemo` でメモ化している。

### 9.5 保存ボタンの有効条件

| ボタン | 有効になる条件 |
| --- | --- |
| 静止画像を保存（PNG） | 再生中でなく、保存処理中でない（空欄・エラーでも可） |
| アニメーションを保存（GIF） | 単体：検証が成功／再生中でなく、保存処理中でない |
| 静止画像をまとめて保存（PNG・ZIP） | 作品が1件以上、エラーなし、再生中でなく、保存処理中でない |
| アニメーションをまとめて保存（GIF・ZIP） | 同上 |

### 9.6 保存処理・二重実行の防止

- 保存開始時に `savingLockRef`（`useRef`）を同期的に立て、`isSaving`（React state）でボタンを無効にする。
- `waitForRender()`（`requestAnimationFrame` を2回待つ）で、ボタンの無効化を画面に反映してから画像生成を始める。
- 保存処理が終わった後も、**1.5秒間**はボタンを無効にし、その後に再び有効にする（`finally` 内）。
- ダウンロードは、Object URL を作ってアンカー要素をクリックし、1秒後に URL を解放する（`downloadBlob`）。

### 9.7 保存ボタン周辺の案内文（`.save-note`、中央揃え・小さめ・グレー）

保存ボタン群の下に、次の2つを上から順に表示する。

1. 「生成した画像（PNG・GIF）は自由にお使いいただけます。」（2026-12-04 追加。`.usage-note`）
2. 「アニメーションの保存には時間がかかることがあります。」

### 9.8 画質の選択（2026-12-04 追加）

保存する画像（PNG・GIF、単体・一括の両方）の大きさを選べる。④「保存する画像の画質」として、③書字方向の次に独立したセクションで表示する。

| 選択肢 | 表示 | 保存する画像 |
| --- | --- | --- |
| 高品質（初期値） | 高品質（標準） | 7.3節のサイズのまま |
| 低品質 | 低品質（note投稿用など） | 横幅620pxに縮小（縦横比は維持、高さは `round(高さ × 620 ÷ 幅)`） |

- 画面のプレビューは画質に関係なく同じ（縮小は保存時のみ）。
- 縮小は、Canvasの `drawImage` に `imageSmoothingQuality = 'high'` を指定して行う。
- 幅が620px以下の画像は縮小しない（現状の仕様では幅は最小1080pxのため、低品質では常に620pxになる）。
- 幅が広い作品（12列以上）でも、低品質の幅は620px固定。そのぶん1マスは小さくなる。
- 注記文：「以下のプレビューは実際の画質とは異なります。」（保存する画像は選んだ画質で縮小されるが、画面のプレビューは常に標準サイズのままであることを示す。2026-12-05 に、以前の説明文から変更）
- 設計の背景：noteにGIFを投稿できない問題（7.3MBのGIFで失敗）への対応。noteは横幅620pxを超える画像を縮小して表示する。この対応後、noteへの投稿に成功した（2026-12-05。投稿に使った画質は未確認）。

**容量の目安**（NGS46、5行の作品、Node上の描画での測定。ブラウザでは多少異なる）

| 作品 | 画質 | 画像サイズ | GIFの容量 |
| --- | --- | --- | --- |
| 横書き | 変更前（統合なし） | 1080×1008 | 約6.3MB |
| 横書き | 高品質 | 1080×1008 | 約3.6MB |
| 横書き | 低品質 | 620×579 | 約2.3MB |
| 縦書き | 高品質 | 1080×1488 | 約4.6MB |
| 縦書き | 低品質 | 620×854 | 約2.8MB |
| 横書き15列 | 高品質 | 1464×912 | 約3.7MB |
| 横書き15列 | 低品質 | 620×386 | 約1.6MB |

---

## 10. プレビューCanvasの表示

- Canvasの内部サイズは画像と同じ（幅は列数に応じて可変、高さは 7.3 の式）。
- 表示は `width: 100%` かつ `max-width` で制限する。`max-width` は `360px × 画像の幅 / 1080` をインラインで指定し、**列が増えても1マスの表示サイズが変わらない**ようにしている。画面幅に収まらない場合は縮小される。
- 画像エリア（`.image-area`）は破線の枠で、Canvasを中央に置く。

---

## 11. コード構成（`src/App.tsx`）

セクションコメントで次のように分かれている。

| セクション | 主な内容 |
| --- | --- |
| 1. 基本設定 | 定数、`COLORS`、`ANIMATION` |
| 2. レギュレーション | `regulations`、型定義（`Regulation`、`WritingDirection`、`ValidationResult`、`Position`、`MoveData`） |
| 3. 50音表 | `BASE_KANA_COLUMNS`、`SMALL_KANA` |
| 4. 文字列の正規化 | `normalizeWhitespace`、`isBlankChar`、`parseBatchText`、`normalizeDecoratedChar`、`createCleanText` |
| 5. 清音表記の判定 | `validateCleanText` |
| 6. 50音順の移動順序 | `getKanaColumns`、`getKanaOrder` |
| 7. Canvas上の座標計算 | `getPaletteTop`、`getRequiredGridColumns`、`getImageWidthFromColumns`、`getImageWidth`、`getPaletteColumnX`、`getImageHeight`、`getPalettePosition`、`getRequiredGridRows`、`getTextPositions`、`getDecoratedPositions` |
| 8. Canvas描画 | `drawTile`、`drawBackground`、`drawCanvasArea`、`drawGrid`、`drawPaletteBackground`、`drawPalette`、`drawImage` |
| 9. アニメーション | `getMoveData`、`getAnimationTimes`、`getAnimationDuration`、`getAnimatedPosition`、`drawMovingTiles`、`drawAnimationFrame`、`getOutputSize`、`isSameImageData`、`writeGIFFrame`、`createGIFBlob`、`createPNGBlob`、`downloadBlob`、`waitForRender`、`waitBeforeResetSaving` |
| 10. メインコンポーネント | `App`（state、`useMemo`、`useEffect` 2本、保存ハンドラ4つ、JSX） |

### 11.1 主な state・ref

| 名前 | 内容 |
| --- | --- |
| `regulation` | 選択中のレギュレーション（初期値 `NGS46`） |
| `decoratedText` | 単体モードの入力 |
| `batchText` | 一括モードの入力 |
| `direction` | 書字方向（初期値 `horizontal`） |
| `imageQuality` | 保存画像の画質（`'high'` / `'low'`、初期値 `'high'`。型は `ImageQuality`、低品質の幅は定数 `LOW_QUALITY_WIDTH` = 620） |
| `isPlaying` | アニメーション再生中か |
| `isSaving` / `savingLockRef` | 保存処理中か（state と同期ロック） |
| `isBatchMode` | 一括モードか（初期値 false） |
| `canvasRef` / `animationFrameRef` | Canvas要素 / アニメーションのフレームID |

### 11.2 最適化

- アニメーションフレーム内の処理は `for...of` と `Set` で行い、中間配列の生成を抑えている。
- 一括入力の解析結果・検証結果・エラー番号は `useMemo` でメモ化している。
- `drawAnimationFrame` は `MoveData` の配列を引数として受け取る。

---

## 12. ホーム画面アイコン（iPhone向け）

- 正方形・四隅を丸めていない、カラフルなひらがなのデザイン。
- ファイル：`public/apple-touch-icon.png`（180×180px、PNG）。
- `index.html` の `<head>` に次を追加。

```html
<link rel="apple-touch-icon" href="/pangram-animation/apple-touch-icon.png" />
```

- `index.html` の現状：

| 項目 | 内容 |
| --- | --- |
| `<title>` | 「パングラムアニメ化ツール」（画面の見出し「パングラムアニメGIF作成」とは異なる） |
| `<html lang>` | `ja`（2026-12-04 に `en` から修正） |
| ファビコン | `href="/favicon.svg"`。ビルド時にViteが `/pangram-animation/favicon.svg` へ書き換える（ビルド結果で確認済み） |
| apple-touch-icon | ベースパスを手書きしており、ビルド後もそのまま `/pangram-animation/apple-touch-icon.png` |
| viewport | `width=device-width, initial-scale=1.0` |

- iPhone の「ホーム画面に追加」は Safari の共有メニューから行う（Webページ側からOSのメニューを開くことはできない）。
- Android向けManifest、PWA化、オフライン対応は現時点で行わない方針。

---

## 13. デプロイ・Git運用

作業ディレクトリ：`~/Desktop/MyApp/pangram-animation`

```bash
git status
git add <変更ファイル>
git commit -m "変更内容を表すメッセージ"
git push origin main
```

push後、GitHubリポジトリの Actions で最新ワークフローに緑のチェックが付いたことを確認する。成功後、GitHub Pages の公開サイトで動作を確認する。

---

## 14. 変更履歴

### 2026-12-04（横幅の可変化、自由利用の明記）

**変更内容**

- 作品グリッドの横幅を、固定の11マスから可変（最低11マス）にした。
  - 作品が11列を超える場合、画像の幅が伸びる。
  - パレットは右端基準で配置し、右側の余白は固定。伸びた分は左側に黒い余白として現れる。
  - 縦書きは1行目が右端になるため、伸びた分は左側に広がる。
  - 横書きは起点が左端のため、伸びた分は右側に広がる。
- 保存ボタンの下に「生成した画像（PNG・GIF）は自由にお使いいただけます。」を追加した。
- プレビューCanvasの最大表示幅を、画像の幅に比例させた。

**副次的な効果**

- 変更前は、横書きで12文字目以降（縦書きは12行目以降）が、判定は成功するのに描画から欠落していた。この不具合が解消された。

**コード上の変更点**

- 削除した定数：`IMAGE_WIDTH`、`GRID_COLUMNS`
- 追加した定数：`MIN_GRID_COLUMNS`（11）、`PALETTE_COLUMNS`（11）
- 追加した関数：`getRequiredGridColumns`、`getImageWidthFromColumns`、`getImageWidth`、`getPaletteColumnX`、`isBlankChar`
- 引数を変更した関数：`getPalettePosition`（幅を追加）、`drawBackground`（幅を追加）、`drawCanvasArea` / `drawGrid`（列数を追加）、`drawPaletteBackground` / `drawPalette`（幅を追加）
- `App.css`：`.usage-note` を追加

**確認内容**

- TypeScriptの型チェック（strict、未使用変数の検出あり）を通過。
- 11列以内の作品について、変更前後で静止画・アニメーション全フレームの描画命令が一致することを、4規定×縦横で確認（428件）。
- 15列の横書き・14行の縦書きで、タイル座標・パレットの右端固定を確認し、描画した画像でも見た目を確認。
- 公開サイトでの動作確認と GitHub への push は完了（ユーザー確認済み）。

### 2026-12-04（`index.html` の言語指定）

- `<html lang="en">` を `<html lang="ja">` に変更した（コンテンツが日本語のため）。
- 変更はこの1行のみ。`npm run build` が成功し、ビルド後の `dist/index.html` でも `lang="ja"` になることを確認した。
- GitHubへのpushは未実施（`index.html` を差し替えて、13章の手順で反映する）。

### 2026-12-04（画質の選択、GIFの静止フレーム統合）

**背景**：noteにGIFを投稿できない（7.3MBのGIFでアップロードに失敗）。fpsは10fpsで、fpsに制限は見つからなかったため、容量の削減を優先した。

**変更内容**

- ④「保存する画像の画質」（高品質 / 低品質のラジオボタン）を追加。書字方向（③）の次の独立したセクション。初期値は高品質。低品質は横幅620pxで保存する。PNG・GIF、単体・一括のすべての保存に適用（9.8節）。
- GIF生成で、直前と同じフレームを1枚にまとめて表示時間を延ばすようにした（9.2節）。再生時間・見た目は変わらない。
- 単体モードのPNG保存を、プレビューCanvasの書き出しから `createPNGBlob` による再描画に変更した（出力される画像は同じ）。
- セクション番号：③書字方向、④保存する画像の画質（新規）、⑤アニメーションを確認して保存（旧④）。

**コード上の変更点**

- 追加：型 `ImageQuality`、定数 `LOW_QUALITY_WIDTH`、関数 `getOutputSize`、`isSameImageData`、`writeGIFFrame`、state `imageQuality`
- 引数を変更：`createGIFBlob`、`createPNGBlob`（画質を追加）
- `App.css`：`.quality-note` を追加

**確認内容**

- 型チェック・ビルド成功、`npm run lint` は警告1件のまま（16章の項目4。新たな警告なし）。
- Node上で `createGIFBlob` / `createPNGBlob` を実行し、Pillowで確認：4パターン（横書き・縦書き・15列の高品質 / 低品質）すべてで、フレーム数97、合計再生時間17,600ms、ループ無限、画像サイズは想定どおり（低品質は620px幅）。
- 低品質のPNGを目視で確認し、文字が読めること、パレットの右端が保たれていることを確認。
- noteへの実際のアップロード、ブラウザ実機での保存は未確認。

### 2026-12-05（見出し・ラベルの文言変更、noteへの投稿成功）

- noteへの投稿に成功した。
- ユーザーが `App.tsx` に軽微な変更を加えてGitHubへpushした。変更はすべて文言のみ。

| 箇所 | 変更前 | 変更後 |
| --- | --- | --- |
| ③の見出し | ③ 書字方向 | ③ 書字方向を選択 |
| ④の見出し | ④ 保存する画像の画質 | ④ 保存する画像の画質を選択 |
| 高品質のラベル | 高品質（標準サイズ） | 高品質（標準） |
| 低品質のラベル | 低品質（横幅620px・容量小） | 低品質（note投稿用など） |
| ④の注記文 | 低品質にすると、保存するPNG・GIFの横幅が620pxに縮小され、…noteなどにアップロードできないときにお試しください。 | 以下のプレビューは実際の画質とは異なります。 |

- 機能・ロジックの変更はない（差分は上記5か所のみ）。pushされた `App.tsx` で、`npm run build` が成功し、`npm run lint` は警告1件のまま（16章の項目4）であることを確認した。

---

## 15. 現時点の仕様・注意事項

- 一括モードは単体モードと共通の規定・書字方向を使用する。
- 一括モードのプレビューは先頭作品のみ。
- 一括GIF保存は、各作品のGIFを個別に作成してからZIP化する。
- **列数に上限は設けていない。** 極端に長い行（例：100文字）を入力すると、画像が非常に横長になり、GIFの生成が重くなる。スマートフォンではCanvasの大きさの制限に当たる可能性がある。
- 描画フォントは `sans-serif` のため、閲覧する端末（Mac・iPhone・Windowsなど）によって字形が異なる。
- 空白文字の扱い：判定は `\s` 全般を除くが、描画でタイルを置かないのは半角スペース・全角スペース・タブのみ。ノーブレークスペースなどが混ざると位置がずれる可能性がある。
- 本書は、会話内で確認できた仕様・コードの整理であり、全ソースコードの監査書ではない。`deploy.yml`、`.gitignore`、画像ファイルは未確認（3.1節）。

---

## 16. 改良候補（未実施）

1. **列数の上限**：上限（例：40列）を設け、超えた場合はエラーメッセージを表示する（要判断）。
2. **GIF生成の高速化・軽量化**（静止フレームの統合は2026-12-04に実施済み）
   - パレットを1回だけ作り、全フレームで使い回す（現在は統合後の各フレームで `quantize`）。
   - 前フレームとの差分領域だけを書き込む。
   - Web Worker化、または処理の分割で画面の固まりを防ぐ。
   - 進捗表示（特に一括保存）。
3. **コードの分割**：`App.tsx`（約1700行）を、規定・正規化、座標・描画、アニメーション、GIF/PNG出力、UIに分ける。
4. **React Hooks の依存配列**：アニメーション再生の `useEffect` の依存配列に `previewText` がない（`npm run lint` で警告1件として確認済み）。再生中は入力が無効なので現状は問題にならない。依存配列の `decoratedText` を `previewText` に置き換えると警告が消える。
5. **空白文字の扱いの統一**：`isBlankChar` を `\s` 全般に合わせる。
6. **Viteテンプレートの残り**：`src/assets/` の画像、`public/icons.svg` が未使用であれば削除する。
7. **noteのURL**：`168g` と `168gawa` のどちらが正しいか確認する。
8. **`index.html` の `<title>`**：現状「パングラムアニメ化ツール」で、画面の見出し「パングラムアニメGIF作成」と異なる。揃えるか決める。（`<html lang>` は 2026-12-04 に `ja` へ修正済み）
9. **README.md**：Viteテンプレートの初期内容のままなので、アプリの説明に書き換える。
10. **`index.css` と `App.css` の重複**：`box-sizing` の指定が重複している。

---

## 17. 次回再開時の確認項目

- 公開サイトで単体PNG・GIF保存を確認する（高品質・低品質の両方）。
- noteへの投稿：成功を確認済み（2026-12-05）。高品質のGIFでも投稿できるかは未確認。失敗した場合は、エラーメッセージの文言・ファイルサイズ・端末を記録する。
- 高品質のGIFの容量が、統合後に小さくなっているか（実機）を確認する。
- 空欄時の単体PNG保存を確認する。
- 12列以上の作品（横書き・縦書き）で、画像・GIF・一括ZIPが正しく作られることを確認する。
- 一括PNG ZIP・GIF ZIPの内容と連番ファイル名を確認する。
- 保存ボタンの連続クリック時に二重保存されないことを確認する。
- iPhone Safariでホーム画面追加時のアイコン表示を確認する。
- スマートフォン実機でレイアウト・入力・ダウンロード・幅が広いときのプレビュー表示を確認する。

---

## 18. 検証記録（2026-12-04）

アップロードされた設定ファイル一式と、横幅可変化後の `App.tsx` / `App.css` で、サンドボックス上にプロジェクトを再構築して確認した。

| 確認項目 | 結果 |
| --- | --- |
| `npm ci`（`package-lock.json` どおりに導入） | 成功（脆弱性 0 件） |
| `npm run build`（`tsc -b && vite build`） | 成功（19モジュール、JS 約341 kB / gzip 約107 kB、CSS 約2.2 kB） |
| ビルド後の `index.html` | ファビコンは `/pangram-animation/favicon.svg` に書き換わり、apple-touch-icon は `/pangram-animation/apple-touch-icon.png` のまま。JS・CSS は `/pangram-animation/assets/` 配下 |
| `npm run lint` | エラー 0 件、警告 1 件（再生用 `useEffect` の依存配列に `previewText` がない。16章の項目4） |
| `<html lang="ja">` への変更後の `npm run build` | 成功。`dist/index.html` が `lang="ja"` になることを確認 |
| TypeScriptの strict | 明示なしだが有効（検証用コードでエラーになることを確認） |

### 画質選択・静止フレーム統合後の検証

| 確認項目 | 結果 |
| --- | --- |
| `npm run build` | 成功 |
| `npm run lint` | エラー 0 件、警告 1 件（16章の項目4のまま） |
| GIFの構造（Pillow） | 4パターンとも 97 フレーム、合計 17,600ms、ループ無限。最長の表示時間 5,100ms、最短 100ms |
| 画像サイズ | 高品質 1080×1008 / 1080×1488 / 1464×912、低品質 620×579 / 620×854 / 620×386 |
| 低品質PNGの目視確認 | 文字が読める。パレットは右端基準のまま |

### pushされた `App.tsx`（2026-12-05）の検証

| 確認項目 | 結果 |
| --- | --- |
| `npm run build` | 成功 |
| `npm run lint` | エラー 0 件、警告 1 件（16章の項目4のまま） |
| 変更前（直前の版）との差分 | 文言の5か所のみ（14章） |

制約：

- `public/` の画像は未アップロードのため、同じ名前のダミー画像で代用した。画像そのものの確認はしていない。
- `deploy.yml` は未確認のため、GitHub Actionsでのデプロイ手順は検証していない。
- ブラウザ実機での動作（GIF保存、スマートフォン表示）は、このサンドボックスでは確認できていない。
