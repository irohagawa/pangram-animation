
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { useEffect, useMemo, useRef, useState } from 'react'
import JSZip from 'jszip'
import './App.css'

// ==================================================
// 1. 基本設定
// ==================================================

const CELL_SIZE = 96

// 作品を置くグリッドの最小列数（これ以上は作品に合わせて横に伸びる）
const MIN_GRID_COLUMNS = 11

// パレットの列数（右端に固定され、幅が伸びたときは左側に余白ができる）
const PALETTE_COLUMNS = 11

// 低品質で保存するときの画像の横幅
const LOW_QUALITY_WIDTH = 620

const CANVAS_PADDING = 12
const CANVAS_TOP = CANVAS_PADDING

const PALETTE_ROWS = 5
const PALETTE_PADDING = 12

const TILE_INSET = 1
const TILE_FONT = '52px sans-serif'

const COLORS = {
  background: '#f0f0f0',
  canvas: '#eeeeee',
  grid: '#cccccc',
  palette: '#111111',
  tile: '#ffffff',
  text: '#111111',
}

// アニメーション設定（ミリ秒）
const ANIMATION = {
  initialHold: 1000,
  moveInterval: 100,
  moveDuration: 300,
  cleanHold: 1000,
  finalHold: 3000,
  returnInterval: 100,
  paletteHold: 2000,
}

// ==================================================
// 2. レギュレーション
// ==================================================

const regulations = {
  NGS46: {
    description: 'あ〜わ＋を＋ん',
    characters:
      'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん',
  },

  kiz48: {
    description: 'あ〜わ＋を＋ん＋っ＋ー',
    characters:
      'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっー',
  },

  IRH47: {
    description: 'あ〜わ＋ゐ＋ゑ＋を',
    characters:
      'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑを',
  },

  IRH48: {
    description: 'あ〜わ＋ゐ＋ゑ＋を＋ん',
    characters:
      'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをん',
  },
}

type Regulation = keyof typeof regulations

type WritingDirection = 'horizontal' | 'vertical'

// 保存する画像の画質（high：標準サイズ、low：横幅を縮小して容量を小さくする）
type ImageQuality = 'high' | 'low'

type ValidationResult = {
  success: boolean
  message: string
} | null

type Position = {
  char: string
  x: number
  y: number
}

type MoveData = {
  char: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  order: number
  returnStartTime: number
}

// ==================================================
// 3. 50音表
// ==================================================

const BASE_KANA_COLUMNS = [
  ['あ', 'い', 'う', 'え', 'お'],
  ['か', 'き', 'く', 'け', 'こ'],
  ['さ', 'し', 'す', 'せ', 'そ'],
  ['た', 'ち', 'つ', 'て', 'と'],
  ['な', 'に', 'ぬ', 'ね', 'の'],
  ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ['ま', 'み', 'む', 'め', 'も'],
  ['や', '', 'ゆ', '', 'よ'],
  ['ら', 'り', 'る', 'れ', 'ろ'],
]

const SMALL_KANA: Record<string, string> = {
  'ぁ': 'あ',
  'ぃ': 'い',
  'ぅ': 'う',
  'ぇ': 'え',
  'ぉ': 'お',
  'ゃ': 'や',
  'ゅ': 'ゆ',
  'ょ': 'よ',
  'ゎ': 'わ',
  'ゕ': 'か',
  'ゖ': 'け',
}

// ==================================================
// 4. 文字列の正規化
// ==================================================

function normalizeWhitespace(text: string): string {
  return text.replace(/\s/g, '')
}

// 画像上でタイルを置かない文字
function isBlankChar(char: string): boolean {
  return char === ' ' || char === '　' || char === '\t'
}

// 表計算ソフトからコピーしたTSV形式のデータを解析
function parseBatchText(text: string): string[] {
  const works: string[] = []

  let currentCell = ''
  let insideQuotes = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    // 引用符の処理
    if (char === '"') {
      if (insideQuotes && text[i + 1] === '"') {
        currentCell += '"'
        i++
      } else {
        insideQuotes = !insideQuotes
      }

      continue
    }

    // 引用符の外側にあるタブ・改行はセルの区切り
    if (!insideQuotes && (char === '\t' || char === '\n' || char === '\r')) {
      const cell = currentCell.replace(/\r$/, '')

      if (cell.trim().length > 0) {
        works.push(cell)
      }

      currentCell = ''

      // CRLFの場合は2文字分進める
      if (char === '\r' && text[i + 1] === '\n') {
        i++
      }

      continue
    }

    currentCell += char
  }

  // 最後のセル
  if (currentCell.trim().length > 0) {
    works.push(currentCell)
  }

  return works
}

function normalizeDecoratedChar(
  char: string,
  regulation: Regulation,
): string {
  if (/\s/.test(char)) {
    return char
  }

  const normalized = char
    .normalize('NFD')
    .replace(/[\u3099\u309A]/g, '')
    .normalize('NFC')

  if (normalized === 'っ' && regulation !== 'kiz48') {
    return 'つ'
  }

  return SMALL_KANA[normalized] ?? normalized
}

function createCleanText(
  decoratedText: string,
  regulation: Regulation,
): string {
  return [...decoratedText]
    .map((char) => normalizeDecoratedChar(char, regulation))
    .join('')
}

// ==================================================
// 5. 清音表記の判定
// ==================================================

function validateCleanText(
  text: string,
  regulation: Regulation,
): ValidationResult {
  const normalized = normalizeWhitespace(text)

  if (normalized.length === 0) {
    return null
  }

  const required = [...regulations[regulation].characters]
  const input = [...normalized]

  const missing = required.filter(
    (char) => !input.includes(char),
  )

  const duplicated = required.filter(
    (char) => input.filter((c) => c === char).length > 1,
  )

  const invalid = [
    ...new Set(input.filter((char) => !required.includes(char))),
  ]

  const messages: string[] = []

  if (missing.length > 0) {
    messages.push(`不足している文字：${missing.join('、')}`)
  }

  if (duplicated.length > 0) {
    messages.push(`重複している文字：${duplicated.join('、')}`)
  }

  if (invalid.length > 0) {
    messages.push(`使用できない文字：${invalid.join('、')}`)
  }

  const success =
    missing.length === 0 &&
    duplicated.length === 0 &&
    invalid.length === 0

  return {
    success,
    message: success
      ? `${regulations[regulation].description}の文字が1度ずつすべて使われています。`
      : messages.join('\n'),
  }
}

// ==================================================
// 6. 50音順の移動順序
// ==================================================

function getKanaColumns(regulation: Regulation): string[][] {
  const lastColumn =
    regulation === 'IRH47' || regulation === 'IRH48'
      ? ['わ', 'ゐ', '', 'ゑ', 'を']
      : ['わ', '', '', '', 'を']

  return [...BASE_KANA_COLUMNS, lastColumn]
}

function getKanaOrder(regulation: Regulation): string[] {
  const columns = getKanaColumns(regulation)

  const available = [
    ...columns.flat(),
    ...(regulation !== 'IRH47' ? ['ん'] : []),
    ...(regulation === 'kiz48' ? ['っ', 'ー'] : []),
  ]

  const order = [
    'あ', 'い', 'う', 'え', 'お',
    'か', 'き', 'く', 'け', 'こ',
    'さ', 'し', 'す', 'せ', 'そ',
    'た', 'ち', 'つ', 'て', 'と',
    'な', 'に', 'ぬ', 'ね', 'の',
    'は', 'ひ', 'ふ', 'へ', 'ほ',
    'ま', 'み', 'む', 'め', 'も',
    'や', 'ゆ', 'よ',
    'ら', 'り', 'る', 'れ', 'ろ',
    'わ', 'ゐ', 'ゑ', 'を', 'ん',
    'っ', 'ー',
  ]

  return order.filter((char) => available.includes(char))
}

// ==================================================
// 7. Canvas上の座標計算
// ==================================================

function getPaletteTop(
  gridRows: number,
  hasText: boolean,
): number {
  if (!hasText) {
    return PALETTE_PADDING
  }

  return (
    CANVAS_TOP +
    gridRows * CELL_SIZE +
    CANVAS_PADDING +
    PALETTE_PADDING
  )
}

// 作品の描画に必要なグリッドの列数（最低 MIN_GRID_COLUMNS）
function getRequiredGridColumns(
  text: string,
  direction: WritingDirection,
): number {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')

  let columns = 0

  if (direction === 'horizontal') {
    // 各行で、文字が置かれる最も右の列まで
    for (const line of lines) {
      const chars = [...line]

      for (let i = chars.length - 1; i >= 0; i--) {
        if (!isBlankChar(chars[i])) {
          columns = Math.max(columns, i + 1)
          break
        }
      }
    }
  } else {
    // 文字を含む最後の行まで（行＝列）
    lines.forEach((line, index) => {
      if ([...line].some((char) => !isBlankChar(char))) {
        columns = index + 1
      }
    })
  }

  return Math.max(MIN_GRID_COLUMNS, columns)
}

// 画像の幅を計算
function getImageWidthFromColumns(gridColumns: number): number {
  return gridColumns * CELL_SIZE + CANVAS_PADDING * 2
}

function getImageWidth(
  text: string,
  direction: WritingDirection,
): number {
  return getImageWidthFromColumns(
    getRequiredGridColumns(text, direction),
  )
}

// パレットの列のx座標（右端基準：columnIndex 0 が最も右）
function getPaletteColumnX(
  imageWidth: number,
  columnIndex: number,
): number {
  return (
    imageWidth -
    PALETTE_PADDING -
    (columnIndex + 1) * CELL_SIZE
  )
}

// 画像の高さを計算
function getImageHeight(
  text: string,
  direction: WritingDirection,
): number {
  const gridRows = getRequiredGridRows(text, direction)
  const hasText = text.trim().length > 0
  const paletteTop = getPaletteTop(gridRows, hasText)

  return (
    paletteTop +
    CELL_SIZE * PALETTE_ROWS +
    PALETTE_PADDING
  )
}

function getPalettePosition(
  char: string,
  regulation: Regulation,
  imageWidth: number,
  gridRows: number,
): { x: number; y: number } | null {
  const paletteTop = getPaletteTop(gridRows, true)
  const columns = getKanaColumns(regulation)

  for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
    const rowIndex = columns[columnIndex].indexOf(char)

    if (rowIndex !== -1) {
      return {
        x: getPaletteColumnX(imageWidth, columnIndex),
        y: paletteTop + rowIndex * CELL_SIZE,
      }
    }
  }

  // 「ん」「っ」「ー」はパレットの左端の列
  const lastColumnX = getPaletteColumnX(
    imageWidth,
    PALETTE_COLUMNS - 1,
  )

  if (char === 'ん' && regulation !== 'IRH47') {
    return {
      x: lastColumnX,
      y: paletteTop,
    }
  }

  if (regulation === 'kiz48') {
    if (char === 'っ') {
      return {
        x: lastColumnX,
        y: paletteTop + 2 * CELL_SIZE,
      }
    }

    if (char === 'ー') {
      return {
        x: lastColumnX,
        y: paletteTop + 4 * CELL_SIZE,
      }
    }
  }

  return null
}

// 作品の描画に必要なグリッドの行数
function getRequiredGridRows(
  text: string,
  direction: WritingDirection,
): number {
  const normalizedText = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

  const lines = normalizedText.split('\n')

  if (direction === 'horizontal') {
    return Math.max(1, lines.length)
  }

  const maxLength = Math.max(
    ...lines.map((line) => [...line].length),
  )

  return Math.max(1, maxLength)
}

// 文章の各文字とCanvas上の座標を取得
function getTextPositions(
  text: string,
  direction: WritingDirection,
): Position[] {
  const normalizedText = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

  const lines = normalizedText.split('\n')
  const positions: Position[] = []
  const gridColumns = getRequiredGridColumns(text, direction)

  if (direction === 'horizontal') {
    lines.forEach((line, row) => {
      if (row >= getRequiredGridRows(text, direction)) return

      const chars = [...line]

      chars.forEach((char, column) => {
        if (isBlankChar(char)) return

        positions.push({
          char,
          x: CANVAS_PADDING + column * CELL_SIZE,
          y: CANVAS_TOP + row * CELL_SIZE,
        })
      })
    })
  } else {
    lines.forEach((line, column) => {
      const chars = [...line]

      chars.forEach((char, row) => {
        if (isBlankChar(char)) return

        positions.push({
          char,
          x:
            CANVAS_PADDING +
            (gridColumns - 1 - column) * CELL_SIZE,
          y: CANVAS_TOP + row * CELL_SIZE,
        })
      })
    })
  }

  return positions
}

// 清音表記の配置を基準に装飾表記を配置
function getDecoratedPositions(
  cleanText: string,
  decoratedText: string,
  direction: WritingDirection,
): Position[] {
  const cleanPositions = getTextPositions(cleanText, direction)

  const decoratedChars = [
    ...decoratedText
      .normalize('NFC')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\s/g, ''),
  ]

  return cleanPositions.map((position, index) => ({
    ...position,
    char: decoratedChars[index] ?? position.char,
  }))
}

// ==================================================
// 8. Canvas描画
// ==================================================

function drawTile(
  ctx: CanvasRenderingContext2D,
  char: string,
  x: number,
  y: number,
  direction: WritingDirection = 'horizontal',
): void {
  const size = CELL_SIZE - TILE_INSET * 2

  ctx.fillStyle = COLORS.tile
  ctx.fillRect(
    x + TILE_INSET,
    y + TILE_INSET,
    size,
    size,
  )

  ctx.strokeStyle = COLORS.text
  ctx.lineWidth = 2
  ctx.strokeRect(
    x + TILE_INSET,
    y + TILE_INSET,
    size,
    size,
  )

  ctx.fillStyle = COLORS.text
  ctx.font = TILE_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  if (char === 'ー' && direction === 'vertical') {
    ctx.save()
    ctx.translate(
      x + CELL_SIZE / 2,
      y + CELL_SIZE / 2,
    )
    ctx.rotate(Math.PI / 2)
    ctx.fillText(char, 0, 0)
    ctx.restore()
  } else {
    ctx.fillText(
      char,
      x + CELL_SIZE / 2,
      y + CELL_SIZE / 2,
    )
  }
}

// 画像全体の背景
function drawBackground(
  ctx: CanvasRenderingContext2D,
  imageWidth: number,
  imageHeight: number,
): void {
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, imageWidth, imageHeight)
}

// キャンバスの背景
function drawCanvasArea(
  ctx: CanvasRenderingContext2D,
  gridColumns: number,
  gridRows: number,
): void {
  ctx.fillStyle = COLORS.canvas
  ctx.fillRect(
    CANVAS_PADDING,
    CANVAS_TOP - CANVAS_PADDING,
    CELL_SIZE * gridColumns,
    CELL_SIZE * gridRows + CANVAS_PADDING * 2,
  )
}

// グリッド
function drawGrid(
  ctx: CanvasRenderingContext2D,
  gridColumns: number,
  gridRows: number,
): void {
  ctx.strokeStyle = COLORS.grid
  ctx.lineWidth = 2

  for (let x = 0; x <= gridColumns; x++) {
    const xPosition = CANVAS_PADDING + x * CELL_SIZE

    ctx.beginPath()
    ctx.moveTo(xPosition, CANVAS_TOP)
    ctx.lineTo(
      xPosition,
      CANVAS_TOP + gridRows * CELL_SIZE,
    )
    ctx.stroke()
  }

  for (let y = 0; y <= gridRows; y++) {
    const yPosition = CANVAS_TOP + y * CELL_SIZE

    ctx.beginPath()
    ctx.moveTo(CANVAS_PADDING, yPosition)
    ctx.lineTo(
      CANVAS_PADDING + gridColumns * CELL_SIZE,
      yPosition,
    )
    ctx.stroke()
  }
}

// パレットの背景
function drawPaletteBackground(
  ctx: CanvasRenderingContext2D,
  imageWidth: number,
  gridRows: number,
  hasText: boolean,
): void {
  ctx.fillStyle = COLORS.palette

  const paletteTop = getPaletteTop(gridRows, hasText)

  ctx.fillRect(
    0,
    paletteTop - PALETTE_PADDING,
    imageWidth,
    CELL_SIZE * PALETTE_ROWS + PALETTE_PADDING * 2,
  )
}

// パレットの文字
function drawPalette(
  ctx: CanvasRenderingContext2D,
  regulation: Regulation,
  imageWidth: number,
  gridRows: number,
  hiddenChars: Set<string> = new Set(),
  direction: WritingDirection = 'horizontal',
  hasText: boolean = true,
): void {
  const paletteTop = getPaletteTop(gridRows, hasText)

  const kanaColumns = getKanaColumns(regulation)

  kanaColumns.forEach((column, columnIndex) => {
    column.forEach((char, rowIndex) => {
      if (!char || hiddenChars.has(char)) return

      const x = getPaletteColumnX(imageWidth, columnIndex)

      const y = paletteTop + rowIndex * CELL_SIZE

      drawTile(ctx, char, x, y, direction)
    })
  })

  // 「ん」「っ」「ー」はパレットの左端の列
  const lastColumnX = getPaletteColumnX(
    imageWidth,
    PALETTE_COLUMNS - 1,
  )

  if (
    regulations[regulation].characters.includes('ん') &&
    !hiddenChars.has('ん')
  ) {
    drawTile(ctx, 'ん', lastColumnX, paletteTop, direction)
  }

  if (regulation === 'kiz48') {
    if (!hiddenChars.has('っ')) {
      drawTile(
        ctx,
        'っ',
        lastColumnX,
        paletteTop + 2 * CELL_SIZE,
        direction,
      )
    }

    if (!hiddenChars.has('ー')) {
      drawTile(
        ctx,
        'ー',
        lastColumnX,
        paletteTop + 4 * CELL_SIZE,
        direction,
      )
    }
  }
}

// Canvas全体の静止画を描画
function drawImage(
  ctx: CanvasRenderingContext2D,
  regulation: Regulation,
  cleanText: string,
  decoratedText: string,
  direction: WritingDirection,
  gridRows: number,
  imageHeight: number,
): void {
  const hasText = cleanText.trim().length > 0
  const gridColumns = getRequiredGridColumns(cleanText, direction)
  const imageWidth = getImageWidthFromColumns(gridColumns)

  drawBackground(ctx, imageWidth, imageHeight)

  if (hasText) {
    drawCanvasArea(ctx, gridColumns, gridRows)
    drawGrid(ctx, gridColumns, gridRows)
  }

  drawPaletteBackground(ctx, imageWidth, gridRows, hasText)
  drawPalette(
    ctx,
    regulation,
    imageWidth,
    gridRows,
    new Set(),
    direction,
    hasText,
  )

  if (hasText) {
    const positions = getDecoratedPositions(
      cleanText,
      decoratedText,
      direction,
    )

    for (const position of positions) {
      drawTile(ctx, position.char, position.x, position.y, direction)
    }
  }

}

// ==================================================
// 9. アニメーション
// ==================================================

// 文字の移動データを作成
function getMoveData(
  regulation: Regulation,
  cleanText: string,
  direction: WritingDirection,
): MoveData[] {
  const gridRows = getRequiredGridRows(cleanText, direction)
  const imageWidth = getImageWidth(cleanText, direction)
  const kanaOrder = getKanaOrder(regulation)
  const positions = getTextPositions(cleanText, direction)

  const moveEnd =
    ANIMATION.initialHold +
    (kanaOrder.length - 1) * ANIMATION.moveInterval +
    ANIMATION.moveDuration

  const returnStart =
    moveEnd +
    ANIMATION.cleanHold +
    ANIMATION.finalHold +
    ANIMATION.cleanHold

  const moveData: MoveData[] = []

  for (const position of positions) {
    const from = getPalettePosition(
      position.char,
      regulation,
      imageWidth,
      gridRows,
    )

    if (!from) continue

    const order = kanaOrder.indexOf(position.char)

    if (order === -1) continue

    moveData.push({
      char: position.char,
      from,
      to: {
        x: position.x,
        y: position.y,
      },
      order,
      returnStartTime:
        returnStart +
        order * ANIMATION.returnInterval,
    })
  }

  return moveData.sort((a, b) => a.order - b.order)
}

// アニメーションの時間を計算
function getAnimationTimes(moves: MoveData[]) {
  let lastOrder = 0

  for (const move of moves) {
    lastOrder = Math.max(lastOrder, move.order)
  }

  const moveEnd =
    ANIMATION.initialHold +
    lastOrder * ANIMATION.moveInterval +
    ANIMATION.moveDuration

  const cleanEnd = moveEnd + ANIMATION.cleanHold
  const decoratedEnd = cleanEnd + ANIMATION.finalHold
  const returnStart = decoratedEnd + ANIMATION.cleanHold

  return {
    moveEnd,
    cleanEnd,
    decoratedEnd,
    returnStart,
  }
}

// アニメーション全体の長さを計算
function getAnimationDuration(moves: MoveData[]): number {
  let returnEnd = 0

  for (const move of moves) {
    returnEnd = Math.max(
      returnEnd,
      move.returnStartTime + ANIMATION.moveDuration,
    )
  }

  return returnEnd + ANIMATION.paletteHold
}

// アニメーション中の文字の座標を計算
function getAnimatedPosition(
  move: MoveData,
  elapsed: number,
  returning = false,
): { x: number; y: number; progress: number } {
  const startTime = returning
    ? move.returnStartTime
    : ANIMATION.initialHold +
    move.order * ANIMATION.moveInterval

  const from = returning ? move.to : move.from
  const to = returning ? move.from : move.to

  const progress = Math.max(
    0,
    Math.min(
      1,
      (elapsed - startTime) / ANIMATION.moveDuration,
    ),
  )

  const eased = progress * progress * (3 - 2 * progress)

  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased,
    progress,
  }
}

// 移動中の文字を描画
function drawMovingTiles(
  ctx: CanvasRenderingContext2D,
  moves: MoveData[],
  elapsed: number,
  direction: WritingDirection,
  returning = false,
): void {
  for (const move of moves) {
    const position = getAnimatedPosition(
      move,
      elapsed,
      returning,
    )

    drawTile(
      ctx,
      move.char,
      position.x,
      position.y,
      direction,
    )
  }
}

// アニメーションの1フレームを描画
function drawAnimationFrame(
  ctx: CanvasRenderingContext2D,
  regulation: Regulation,
  cleanText: string,
  decoratedText: string,
  direction: WritingDirection,
  elapsed: number,
  moves: MoveData[],
): void {
  const gridRows = getRequiredGridRows(cleanText, direction)
  const gridColumns = getRequiredGridColumns(cleanText, direction)
  const hasText = cleanText.trim().length > 0
  const imageWidth = getImageWidthFromColumns(gridColumns)
  const imageHeight = getImageHeight(cleanText, direction)

  const {
    moveEnd,
    cleanEnd,
    decoratedEnd,
    returnStart,
  } = getAnimationTimes(moves)


  drawBackground(ctx, imageWidth, imageHeight)

  if (hasText) {
    drawCanvasArea(ctx, gridColumns, gridRows)
    drawGrid(ctx, gridColumns, gridRows)
  }

  drawPaletteBackground(ctx, imageWidth, gridRows, hasText)


  // 往路：パレットからキャンバスへ
  if (elapsed < moveEnd) {
    const activeMoves: MoveData[] = []
    const hiddenChars = new Set<string>()

    for (const move of moves) {
      const startTime =
        ANIMATION.initialHold +
        move.order * ANIMATION.moveInterval

      if (elapsed >= startTime) {
        activeMoves.push(move)
        hiddenChars.add(move.char)
      }
    }
    drawPalette(
      ctx,
      regulation,
      imageWidth,
      gridRows,
      hiddenChars,
      direction,
      hasText,
    )
    drawMovingTiles(ctx, activeMoves, elapsed, direction)
    return
  }

  // 完成状態：清音・装飾・清音
  if (elapsed < returnStart) {
    const hiddenChars = new Set(
      moves.map((move) => move.char),
    )

    drawPalette(
      ctx,
      regulation,
      imageWidth,
      gridRows,
      hiddenChars,
      direction,
      hasText,
    )

    const cleanPositions = getTextPositions(
      cleanText,
      direction,
    )

    const decoratedPositions = getDecoratedPositions(
      cleanText,
      decoratedText,
      direction,
    )

    const showDecorated =
      elapsed >= cleanEnd && elapsed < decoratedEnd

    cleanPositions.forEach((position, index) => {
      const char = showDecorated
        ? decoratedPositions[index]?.char ?? position.char
        : position.char

      drawTile(ctx, char, position.x, position.y, direction)
    })

    return
  }

  // 復路：キャンバスからパレットへ
  const returningMoves: MoveData[] = []
  const hiddenChars = new Set<string>()

  for (const move of moves) {
    const returnEnd =
      move.returnStartTime + ANIMATION.moveDuration

    if (elapsed >= move.returnStartTime && elapsed < returnEnd) {
      returningMoves.push(move)
    }

    if (elapsed < returnEnd) {
      hiddenChars.add(move.char)
    }
  }

  drawPalette(
      ctx,
      regulation,
      imageWidth,
      gridRows,
      hiddenChars,
      direction,
      hasText,
    )

  // まだ復路を開始していない文字
  moves.forEach((move) => {
    if (elapsed < move.returnStartTime) {
      drawTile(
        ctx,
        move.char,
        move.to.x,
        move.to.y,
        direction,
      )
    }
  })

  // 復路を移動中の文字
  drawMovingTiles(
    ctx,
    returningMoves,
    elapsed,
    direction,
    true,
  )
}

// 保存する画像のサイズ（低品質のときは横幅を LOW_QUALITY_WIDTH に縮小）
function getOutputSize(
  imageWidth: number,
  imageHeight: number,
  quality: ImageQuality,
): { width: number; height: number } {
  if (quality === 'high' || imageWidth <= LOW_QUALITY_WIDTH) {
    return { width: imageWidth, height: imageHeight }
  }

  return {
    width: LOW_QUALITY_WIDTH,
    height: Math.round((imageHeight * LOW_QUALITY_WIDTH) / imageWidth),
  }
}

// 2つの画像データがまったく同じか
function isSameImageData(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
): boolean {
  if (a.length !== b.length) return false

  const a32 = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2)
  const b32 = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2)

  for (let i = 0; i < a32.length; i++) {
    if (a32[i] !== b32[i]) return false
  }

  return true
}

// 1フレームをGIFに書き込む
function writeGIFFrame(
  gif: ReturnType<typeof GIFEncoder>,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  delay: number,
): void {
  const palette = quantize(data, 256)
  const index = applyPalette(data, palette)

  gif.writeFrame(index, width, height, {
    palette,
    delay,
    repeat: 0,
  })
}

// GIFデータを生成する共通関数
function createGIFBlob(
  regulation: Regulation,
  cleanText: string,
  decoratedText: string,
  direction: WritingDirection,
  quality: ImageQuality,
): Blob | null {
  const imageWidth = getImageWidth(cleanText, direction)
  const imageHeight = getImageHeight(cleanText, direction)
  const { width: outputWidth, height: outputHeight } = getOutputSize(
    imageWidth,
    imageHeight,
    quality,
  )
  const needsScaling =
    outputWidth !== imageWidth || outputHeight !== imageHeight

  const moves = getMoveData(regulation, cleanText, direction)

  const animationDuration = getAnimationDuration(moves)

  const frameInterval = 100

  const offscreenCanvas = document.createElement('canvas')
  offscreenCanvas.width = imageWidth
  offscreenCanvas.height = imageHeight

  const ctx = offscreenCanvas.getContext('2d')
  if (!ctx) return null

  // 低品質のときは、描画したフレームを縮小用のCanvasに写して取り出す
  let scaledCanvas: HTMLCanvasElement | null = null
  let scaledCtx: CanvasRenderingContext2D | null = null

  if (needsScaling) {
    scaledCanvas = document.createElement('canvas')
    scaledCanvas.width = outputWidth
    scaledCanvas.height = outputHeight
    scaledCtx = scaledCanvas.getContext('2d')
    if (!scaledCtx) return null

    scaledCtx.imageSmoothingEnabled = true
    scaledCtx.imageSmoothingQuality = 'high'
  }

  const gif = GIFEncoder()

  // 直前のフレームと同じ画像が続くときは、1枚にまとめて表示時間を長くする
  let pendingData: Uint8ClampedArray | null = null
  let pendingDelay = 0

  for (
    let elapsed = 0;
    elapsed < animationDuration;
    elapsed += frameInterval
  ) {
    drawAnimationFrame(
      ctx,
      regulation,
      cleanText,
      decoratedText,
      direction,
      elapsed,
      moves,
    )

    let imageData: ImageData

    if (scaledCanvas && scaledCtx) {
      scaledCtx.drawImage(
        offscreenCanvas,
        0,
        0,
        outputWidth,
        outputHeight,
      )
      imageData = scaledCtx.getImageData(
        0,
        0,
        outputWidth,
        outputHeight,
      )
    } else {
      imageData = ctx.getImageData(0, 0, imageWidth, imageHeight)
    }

    if (
      pendingData !== null &&
      isSameImageData(pendingData, imageData.data)
    ) {
      pendingDelay += frameInterval
      continue
    }

    if (pendingData !== null) {
      writeGIFFrame(
        gif,
        pendingData,
        outputWidth,
        outputHeight,
        pendingDelay,
      )
    }

    pendingData = imageData.data
    pendingDelay = frameInterval
  }

  if (pendingData !== null) {
    writeGIFFrame(
      gif,
      pendingData,
      outputWidth,
      outputHeight,
      pendingDelay,
    )
  }

  gif.finish()

  const gifData = new Uint8Array(gif.bytes())

  return new Blob([gifData.buffer as ArrayBuffer], {
    type: 'image/gif',
  })
}


// 静止画PNGデータを生成する共通関数
function createPNGBlob(
  regulation: Regulation,
  cleanText: string,
  decoratedText: string,
  direction: WritingDirection,
  quality: ImageQuality,
): Promise<Blob | null> {
  const gridRows = getRequiredGridRows(cleanText, direction)
  const imageWidth = getImageWidth(cleanText, direction)
  const imageHeight = getImageHeight(cleanText, direction)

  const canvas = document.createElement('canvas')
  canvas.width = imageWidth
  canvas.height = imageHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)

  drawImage(
    ctx,
    regulation,
    cleanText,
    decoratedText,
    direction,
    gridRows,
    imageHeight,
  )

  // 低品質のときは、横幅を縮小した画像を書き出す
  const { width: outputWidth, height: outputHeight } = getOutputSize(
    imageWidth,
    imageHeight,
    quality,
  )

  let outputCanvas = canvas

  if (outputWidth !== imageWidth || outputHeight !== imageHeight) {
    const scaledCanvas = document.createElement('canvas')
    scaledCanvas.width = outputWidth
    scaledCanvas.height = outputHeight

    const scaledCtx = scaledCanvas.getContext('2d')
    if (!scaledCtx) return Promise.resolve(null)

    scaledCtx.imageSmoothingEnabled = true
    scaledCtx.imageSmoothingQuality = 'high'
    scaledCtx.drawImage(canvas, 0, 0, outputWidth, outputHeight)

    outputCanvas = scaledCanvas
  }

  return new Promise<Blob | null>((resolve) => {
    outputCanvas.toBlob(resolve, 'image/png')
  })
}

// Blobをダウンロード
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.click()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 画面更新を待つ
function waitForRender(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve())
    })
  })
}

// 保存ボタンを一定時間後に再有効化
function waitBeforeResetSaving(
  setIsSaving: (value: boolean) => void,
  releaseLock: () => void,
): void {
  setTimeout(() => {
    releaseLock()
    setIsSaving(false)
  }, 1500)
}

// ==================================================
// 10. メインコンポーネント
// ==================================================

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationFrameRef = useRef<number | null>(null)

  const [regulation, setRegulation] =
    useState<Regulation>('NGS46')

  const [decoratedText, setDecoratedText] = useState('')

  const [direction, setDirection] =
    useState<WritingDirection>('horizontal')

  // 保存する画像の画質（初期値は高品質）
  const [imageQuality, setImageQuality] =
    useState<ImageQuality>('high')

  const [isPlaying, setIsPlaying] = useState(false)

  // 保存処理中・連続クリック防止
  const [isSaving, setIsSaving] = useState(false)

  const [isBatchMode, setIsBatchMode] = useState(false)
  const [batchText, setBatchText] = useState('')

  const savingLockRef = useRef(false)

  // 一括入力された作品を配列に変換
  const batchWorks = useMemo(
    () => parseBatchText(batchText),
    [batchText],
  )

  // 一括入力された各作品を検証
  const batchResults = useMemo(
    () =>
      batchWorks.map((work) => {
        const clean = createCleanText(work, regulation)
        return validateCleanText(clean, regulation)
      }),
    [batchWorks, regulation],
  )

  // エラーがある作品の番号
  const batchErrors = useMemo(
    () =>
      batchResults
        .map((result, index) =>
          !result || !result.success ? index + 1 : null
        )
        .filter((index): index is number => index !== null),
    [batchResults],
  )

  // プレビューに表示する作品（一括モードでは最初の作品）
  const previewText = isBatchMode
    ? (batchWorks[0] ?? '')
    : decoratedText

  // 清音表記を自動生成
  const cleanText = createCleanText(
    previewText,
    regulation,
  )

  // 画像サイズを計算
  const gridRows = getRequiredGridRows(cleanText, direction)
  const imageWidth = getImageWidth(cleanText, direction)
  const imageHeight = getImageHeight(cleanText, direction)

  // 自動生成された清音表記を判定
  const result = validateCleanText(
    cleanText,
    regulation,
  )

  // 静止画を描画
  useEffect(() => {
    if (isPlaying) return

    const canvas = canvasRef.current
    if (!canvas) return

    canvas.width = imageWidth
    canvas.height = imageHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    drawImage(
      ctx,
      regulation,
      cleanText,
      previewText,
      direction,
      gridRows,
      imageHeight,
    )
  }, [
    isPlaying,
    regulation,
    cleanText,
    previewText,
    decoratedText,
    direction,
    gridRows,
    imageWidth,
    imageHeight,
  ])

  // アニメーション再生
  useEffect(() => {
    if (!isPlaying) return

    const canvas = canvasRef.current
    if (!canvas) return

    canvas.width = imageWidth
    canvas.height = imageHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const startTime = performance.now()

    const moves = getMoveData(
      regulation,
      cleanText,
      direction,
    )

    const animationDuration = getAnimationDuration(moves)

    const animate = (now: number) => {
      const elapsed =
        (now - startTime) % animationDuration

      drawAnimationFrame(
        ctx,
        regulation,
        cleanText,
        previewText,
        direction,
        elapsed,
        moves,
      )

      animationFrameRef.current =
        requestAnimationFrame(animate)
    }

    animationFrameRef.current =
      requestAnimationFrame(animate)

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
    }
  }, [
    isPlaying,
    regulation,
    cleanText,
    decoratedText,
    direction,
    gridRows,
    imageWidth,
    imageHeight,
  ])

  // ==================================================
  // 画面表示
  // ==================================================

  // PNG画像を保存
  async function handleSavePNG(): Promise<void> {
    if (savingLockRef.current) return

    savingLockRef.current = true
    setIsSaving(true)
    // ボタンの無効化を画面に反映してからPNG生成を開始
    await waitForRender()

    try {
      const blob = await createPNGBlob(
        regulation,
        cleanText,
        decoratedText,
        direction,
        imageQuality,
      )

      if (!blob) return

      downloadBlob(blob, 'pangram.png')
    } finally {
      waitBeforeResetSaving(setIsSaving, () => {
        savingLockRef.current = false
      })
    }
  }

  // GIFアニメーションを保存
  async function handleSaveGIF(): Promise<void> {
    if (savingLockRef.current) return
    savingLockRef.current = true
    setIsSaving(true)

    // ボタンの無効化を画面に反映してからGIF生成を開始
    await waitForRender()

    try {
      const blob = createGIFBlob(
        regulation,
        cleanText,
        decoratedText,
        direction,
        imageQuality,
      )

      if (!blob) return

      downloadBlob(blob, 'pangram.gif')
    } finally {
      waitBeforeResetSaving(setIsSaving, () => {
        savingLockRef.current = false
      })
    }
  }

  // 複数のGIFを生成してZIPで保存
  async function handleSaveBatchGIF(): Promise<void> {
    if (
      savingLockRef.current ||
      batchWorks.length === 0 ||
      batchErrors.length > 0
    ) return

    savingLockRef.current = true
    setIsSaving(true)
    // ボタンの無効化を画面に反映してからPNG生成を開始
    await waitForRender()

    try {
      const zip = new JSZip()

      batchWorks.forEach((work, index) => {
        const clean = createCleanText(work, regulation)

        const blob = createGIFBlob(
          regulation,
          clean,
          work,
          direction,
          imageQuality,
        )

        if (blob) {
          const filename = `${String(index + 1).padStart(2, '0')}.gif`
          zip.file(filename, blob)
        }
      })

      const zipBlob = await zip.generateAsync({ type: 'blob' })

      downloadBlob(zipBlob, 'pangrams-gif.zip')
    } finally {
      waitBeforeResetSaving(setIsSaving, () => {
        savingLockRef.current = false
      })
    }
  }

  // 複数のPNGを生成してZIPで保存
  async function handleSaveBatchPNG(): Promise<void> {
    if (
      savingLockRef.current ||
      batchWorks.length === 0 ||
      batchErrors.length > 0
    ) return

    savingLockRef.current = true
    setIsSaving(true)
    await waitForRender()

    try {
      const zip = new JSZip()

      for (let index = 0; index < batchWorks.length; index++) {
        const work = batchWorks[index]
        const clean = createCleanText(work, regulation)

        const blob = await createPNGBlob(
          regulation,
          clean,
          work,
          direction,
          imageQuality,
        )

        if (blob) {
          const filename = `${String(index + 1).padStart(2, '0')}.png`
          zip.file(filename, blob)
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' })
      downloadBlob(zipBlob, 'pangrams-png.zip')
    } finally {
      waitBeforeResetSaving(setIsSaving, () => {
        savingLockRef.current = false
      })
    }
  }

  return (
    <main className="container">

      <header className="header">
        <h1>パングラムアニメGIF作成</h1>

        <p className="credit">
          Created by いろは川
        </p>

        <nav className="social-links">
          <a
            href="https://note.com/168gawa"
            target="_blank"
            rel="noreferrer"
          >
            いろは川のnote
          </a>

          <a
            href="https://x.com/168gawa?s=11&t=5Mbs20s6_3sys9gYyPmfWw"
            target="_blank"
            rel="noreferrer"
          >
            いろは川のX (Twitter)
          </a>
        </nav>
      </header>

      <section className="section">
        <label>
          <input
            type="checkbox"
            checked={isBatchMode}
            onChange={(event) =>
              setIsBatchMode(event.target.checked)
            }
            disabled={isPlaying}
          />
          複数のパングラムを一括でGIFアニメ化
        </label>

        {isBatchMode && (
          <p>
            同一レギュレーションの作品であればまとめてGIFアニメ化できます。
          </p>
        )}
      </section>

      <section className="section">
        <h2>① レギュレーションを選択</h2>

        <div className="regulations">
          {(Object.keys(regulations) as Regulation[]).map((key) => (
            <label key={key}>
              <input
                type="radio"
                name="regulation"
                value={key}
                checked={regulation === key}
                onChange={() => setRegulation(key)}
                disabled={isPlaying}
              />

              <strong>{key}</strong>：
              {regulations[key].description}
            </label>
          ))}
        </div>
      </section>

      {!isBatchMode ? (
        <section className="section">
          <h2>② 作品を入力</h2>

          <p className="description">
            <span>実際に表示したいかな表記を入力してください。</span>
            <span>濁点・半濁点・拗音・促音なども使用できます。</span>
            <span>スペースと改行は画像に反映されます。</span>
          </p>

          <button
            type="button"
            onClick={() => setDecoratedText('')}
            disabled={isPlaying || decoratedText.length === 0}
          >
            作品入力欄をクリア
          </button>

          <textarea
            className="work-input"
            placeholder="ここに作品を入力してください。"
            rows={12}
            value={decoratedText}
            onChange={(event) =>
              setDecoratedText(event.target.value)
            }
            disabled={isPlaying}
          />

          {result && (
            <p
              className={`result ${result.success ? 'success' : 'error'
                }`}
            >
              {result.message}
            </p>
          )}
        </section>
      ) : (
        <section className="section">
          <h2>② 作品群を入力</h2>

          <p className="description">
            <span>表計算ソフトから作品群をコピーして貼り付けてください。</span>
            <span>タブ・改行で区切られた各セルを1作品として扱います。</span>
            <span>空のセルは無視されます。</span>
          </p>

          <button
            type="button"
            onClick={() => setBatchText('')}
            disabled={isPlaying || batchText.length === 0}
          >
            作品群入力欄をクリア
          </button>

          <textarea
            className="work-input"
            placeholder="ここに作品群を貼り付けてください。"
            rows={12}
            value={batchText}
            onChange={(event) =>
              setBatchText(event.target.value)
            }
            disabled={isPlaying}
          />
          {batchWorks.length > 0 && (
            <p>
              {batchErrors.length === 0
                ? 'すべての作品がレギュレーションを満たしています。'
                : `エラー：${batchErrors.map((index) => `${index}作品目`).join('、')}に問題があります。`}
            </p>
          )}
          <p>
            入力作品数：{batchWorks.length}作品
          </p>
        </section>
      )}

      <section className="section">
        <h2>③ 書字方向を選択</h2>

        <div className="direction">
          <label>
            <input
              type="radio"
              name="direction"
              value="horizontal"
              checked={direction === 'horizontal'}
              onChange={() => setDirection('horizontal')}
              disabled={isPlaying}
            />
            横書き
          </label>

          <label>
            <input
              type="radio"
              name="direction"
              value="vertical"
              checked={direction === 'vertical'}
              onChange={() => setDirection('vertical')}
              disabled={isPlaying}
            />
            縦書き
          </label>
        </div>
      </section>

      <section className="section">
        <h2>④ 保存する画像の画質を選択</h2>

        <div className="direction">
          <label>
            <input
              type="radio"
              name="imageQuality"
              value="high"
              checked={imageQuality === 'high'}
              onChange={() => setImageQuality('high')}
              disabled={isPlaying}
            />
            高品質（標準）
          </label>

          <label>
            <input
              type="radio"
              name="imageQuality"
              value="low"
              checked={imageQuality === 'low'}
              onChange={() => setImageQuality('low')}
              disabled={isPlaying}
            />
            低品質（note投稿用など）
          </label>
        </div>

        <p className="description quality-note">
          以下のプレビューは実際の画質とは異なります。
        </p>
      </section>

      <section className="section">
        <h2>⑤ アニメーションを確認して保存</h2>

        <div className="action-buttons">
          <button
            type="button"
            onClick={() => setIsPlaying((prev) => !prev)}
            disabled={!result?.success}
          >
            {isPlaying
              ? 'アニメーションを停止'
              : 'アニメーションを再生'}
          </button>
        </div>

        <div className="image-area">
          <canvas
            ref={canvasRef}
            width={imageWidth}
            height={imageHeight}
            style={{
              // 横幅が伸びても1マスの表示サイズが変わらないようにする
              maxWidth: `${Math.round((360 * imageWidth) / 1080)}px`,
            }}
          />
        </div>

        <div className="save-buttons">
          {isBatchMode ? (
            <>
              <button
                type="button"
                onClick={handleSaveBatchPNG}
                disabled={
                  batchWorks.length === 0 ||
                  batchErrors.length > 0 ||
                  isPlaying ||
                  isSaving
                }
              >
                静止画像をまとめて保存（PNG・ZIP）
              </button>

              <button
                type="button"
                onClick={handleSaveBatchGIF}
                disabled={
                  batchWorks.length === 0 ||
                  batchErrors.length > 0 ||
                  isPlaying ||
                  isSaving
                }
              >
                アニメーションをまとめて保存（GIF・ZIP）
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSavePNG}
                disabled={isPlaying || isSaving}
              >
                静止画像を保存（PNG）
              </button>

              <button
                type="button"
                onClick={handleSaveGIF}
                disabled={!result?.success || isPlaying || isSaving}
              >
                アニメーションを保存（GIF）
              </button>
            </>
          )}
        </div>

        <p className="save-note usage-note">
          生成した画像（PNG・GIF）は自由にお使いいただけます。
        </p>

        <p className="save-note">
          アニメーションの保存には時間がかかることがあります。
        </p>
      </section>

      <footer>
        <p>Created by いろは川</p>
      </footer>

    </main>
  )
}

export default App
