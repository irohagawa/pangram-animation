
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { useEffect, useRef, useState } from 'react'
import './App.css'

// ==================================================
// 1. 基本設定
// ==================================================

const IMAGE_WIDTH = 1080

const CELL_SIZE = 96
const GRID_COLUMNS = 11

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

function getPalettePosition(
  char: string,
  regulation: Regulation,
  gridRows: number,
): { x: number; y: number } | null {
  const paletteTop = getPaletteTop(gridRows, true)
  const columns = getKanaColumns(regulation)

  for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
    const rowIndex = columns[columnIndex].indexOf(char)

    if (rowIndex !== -1) {
      return {
        x:
          PALETTE_PADDING +
          (GRID_COLUMNS - 1 - columnIndex) * CELL_SIZE,
        y: paletteTop + rowIndex * CELL_SIZE,
      }
    }
  }

  if (char === 'ん' && regulation !== 'IRH47') {
    return {
      x: PALETTE_PADDING,
      y: paletteTop,
    }
  }

  if (regulation === 'kiz48') {
    if (char === 'っ') {
      return {
        x: PALETTE_PADDING,
        y: paletteTop + 2 * CELL_SIZE,
      }
    }

    if (char === 'ー') {
      return {
        x: PALETTE_PADDING,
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

  if (direction === 'horizontal') {
    lines.forEach((line, row) => {
      if (row >= getRequiredGridRows(text, direction)) return

      const chars = [...line]

      chars.forEach((char, column) => {
        if (column >= GRID_COLUMNS) return
        if (char === ' ' || char === '　' || char === '\t') return

        positions.push({
          char,
          x: CANVAS_PADDING + column * CELL_SIZE,
          y: CANVAS_TOP + row * CELL_SIZE,
        })
      })
    })
  } else {
    lines.forEach((line, column) => {
      if (column >= GRID_COLUMNS) return

      const chars = [...line]

      chars.forEach((char, row) => {
        if (char === ' ' || char === '　' || char === '\t') return

        positions.push({
          char,
          x:
            CANVAS_PADDING +
            (GRID_COLUMNS - 1 - column) * CELL_SIZE,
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
  imageHeight: number,
): void {
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, IMAGE_WIDTH, imageHeight)
}

// キャンバスの背景
function drawCanvasArea(
  ctx: CanvasRenderingContext2D,
  gridRows: number,
): void {
  ctx.fillStyle = COLORS.canvas
  ctx.fillRect(
    CANVAS_PADDING,
    CANVAS_TOP - CANVAS_PADDING,
    CELL_SIZE * GRID_COLUMNS,
    CELL_SIZE * gridRows + CANVAS_PADDING * 2,
  )
}

// グリッド
function drawGrid(
  ctx: CanvasRenderingContext2D,
  gridRows: number,
): void {
  ctx.strokeStyle = COLORS.grid
  ctx.lineWidth = 2

  for (let x = 0; x <= GRID_COLUMNS; x++) {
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
      CANVAS_PADDING + GRID_COLUMNS * CELL_SIZE,
      yPosition,
    )
    ctx.stroke()
  }
}

// パレットの背景
function drawPaletteBackground(
  ctx: CanvasRenderingContext2D,
  gridRows: number,
  hasText: boolean,
): void {
  ctx.fillStyle = COLORS.palette

  const paletteTop = getPaletteTop(gridRows, hasText)

  ctx.fillRect(
    0,
    paletteTop - PALETTE_PADDING,
    IMAGE_WIDTH,
    CELL_SIZE * PALETTE_ROWS + PALETTE_PADDING * 2,
  )
}

// パレットの文字
function drawPalette(
  ctx: CanvasRenderingContext2D,
  regulation: Regulation,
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

      const x =
        PALETTE_PADDING +
        (GRID_COLUMNS - 1 - columnIndex) * CELL_SIZE

      const y = paletteTop + rowIndex * CELL_SIZE

      drawTile(ctx, char, x, y, direction)
    })
  })

  if (
    regulations[regulation].characters.includes('ん') &&
    !hiddenChars.has('ん')
  ) {
    drawTile(ctx, 'ん', PALETTE_PADDING, paletteTop, direction)
  }

  if (regulation === 'kiz48') {
    if (!hiddenChars.has('っ')) {
      drawTile(
        ctx,
        'っ',
        PALETTE_PADDING,
        paletteTop + 2 * CELL_SIZE,
        direction,
      )
    }

    if (!hiddenChars.has('ー')) {
      drawTile(
        ctx,
        'ー',
        PALETTE_PADDING,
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

  drawBackground(ctx, imageHeight)

  if (hasText) {
    drawCanvasArea(ctx, gridRows)
    drawGrid(ctx, gridRows)
  }

  drawPaletteBackground(ctx, gridRows, hasText)
  drawPalette(ctx, regulation, gridRows, new Set(), direction, hasText)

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
): void {

  const gridRows = getRequiredGridRows(cleanText, direction)
  const hasText = cleanText.trim().length > 0

  const paletteTop = getPaletteTop(gridRows, hasText)

  const imageHeight =
    paletteTop +
    CELL_SIZE * PALETTE_ROWS +
    PALETTE_PADDING

  const moves = getMoveData(
    regulation,
    cleanText,
    direction,
  )

  const lastOrder =
    moves.length > 0
      ? Math.max(...moves.map((move) => move.order))
      : 0

  const moveEnd =
    ANIMATION.initialHold +
    lastOrder * ANIMATION.moveInterval +
    ANIMATION.moveDuration

  const cleanEnd = moveEnd + ANIMATION.cleanHold
  const decoratedEnd = cleanEnd + ANIMATION.finalHold
  const returnStart = decoratedEnd + ANIMATION.cleanHold


  drawBackground(ctx, imageHeight)

  if (hasText) {
    drawCanvasArea(ctx, gridRows)
    drawGrid(ctx, gridRows)
  }

  drawPaletteBackground(ctx, gridRows, hasText)


  // 往路：パレットからキャンバスへ
  if (elapsed < moveEnd) {
    const activeMoves = moves.filter((move) => {
      const startTime =
        ANIMATION.initialHold +
        move.order * ANIMATION.moveInterval

      return elapsed >= startTime
    })

    const hiddenChars = new Set(
      activeMoves.map((move) => move.char),
    )

    drawPalette(ctx, regulation, gridRows, hiddenChars, direction, hasText)
    drawMovingTiles(ctx, activeMoves, elapsed, direction)
    return
  }

  // 完成状態：清音・装飾・清音
  if (elapsed < returnStart) {
    const hiddenChars = new Set(
      moves.map((move) => move.char),
    )

    drawPalette(ctx, regulation, gridRows, hiddenChars, direction, hasText)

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
  const returningMoves = moves.filter((move) => {
    return (
      elapsed >= move.returnStartTime &&
      elapsed < move.returnStartTime + ANIMATION.moveDuration
    )
  })

  const notReturnedMoves = moves.filter((move) => {
    return elapsed < move.returnStartTime + ANIMATION.moveDuration
  })

  const hiddenChars = new Set(
    notReturnedMoves.map((move) => move.char),
  )

  drawPalette(ctx, regulation, gridRows, hiddenChars, direction, hasText)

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

  const [isPlaying, setIsPlaying] = useState(false)

  // 清音表記を自動生成
  const cleanText = createCleanText(
    decoratedText,
    regulation,
  )

  // 画像サイズを計算

  const gridRows = getRequiredGridRows(cleanText, direction)
  const hasText = cleanText.trim().length > 0

  const paletteTop = getPaletteTop(gridRows, hasText)

  const imageHeight =
    paletteTop +
    CELL_SIZE * PALETTE_ROWS +
    PALETTE_PADDING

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

    canvas.height = imageHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    drawImage(
      ctx,
      regulation,
      cleanText,
      decoratedText,
      direction,
      gridRows,
      imageHeight,
    )
  }, [
    isPlaying,
    regulation,
    cleanText,
    decoratedText,
    direction,
    gridRows,
    imageHeight,
  ])

  // アニメーション再生
  useEffect(() => {
    if (!isPlaying) return

    const canvas = canvasRef.current
    if (!canvas) return

    canvas.height = imageHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const startTime = performance.now()

    const moves = getMoveData(
      regulation,
      cleanText,
      direction,
    )

    const returnEnd =
      moves.length > 0
        ? Math.max(
          ...moves.map(
            (move) =>
              move.returnStartTime + ANIMATION.moveDuration,
          ),
        )
        : 0

    const animationDuration =
      returnEnd + ANIMATION.paletteHold

    const animate = (now: number) => {
      const elapsed =
        (now - startTime) % animationDuration

      drawAnimationFrame(
        ctx,
        regulation,
        cleanText,
        decoratedText,
        direction,
        elapsed,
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
    imageHeight,
  ])

  // ==================================================
  // 画面表示
  // ==================================================

  // PNG画像を保存
function handleSavePNG(): void {
  const canvas = canvasRef.current
  if (!canvas) return

  canvas.toBlob((blob) => {
    if (!blob) return

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'pangram.png'
    link.click()

    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }, 'image/png')
}

  // GIFアニメーションを保存
  function handleSaveGIF(): void {
    const gridRows = getRequiredGridRows(cleanText, direction)
    const hasText = cleanText.trim().length > 0
    const paletteTop = getPaletteTop(gridRows, hasText)

    const imageHeight =
      paletteTop +
      CELL_SIZE * PALETTE_ROWS +
      PALETTE_PADDING

    const moves = getMoveData(regulation, cleanText, direction)

    const returnEnd =
      moves.length > 0
        ? Math.max(
          ...moves.map(
            (move) =>
              move.returnStartTime + ANIMATION.moveDuration,
          ),
        )
        : 0

    const animationDuration =
      returnEnd + ANIMATION.paletteHold

    const frameInterval = 100

    const offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = IMAGE_WIDTH
    offscreenCanvas.height = imageHeight

    const ctx = offscreenCanvas.getContext('2d')
    if (!ctx) return

    const gif = GIFEncoder()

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
      )

      const imageData = ctx.getImageData(
        0,
        0,
        IMAGE_WIDTH,
        imageHeight,
      )

      const palette = quantize(imageData.data, 256)
      const index = applyPalette(imageData.data, palette)

      gif.writeFrame(index, IMAGE_WIDTH, imageHeight, {
        palette,
        delay: frameInterval,
        repeat: 0,
      })
    }

    gif.finish()

    const gifData = new Uint8Array(gif.bytes())

    const blob = new Blob([gifData.buffer as ArrayBuffer], {
      type: 'image/gif',
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'pangram.gif'
    link.click()

    URL.revokeObjectURL(url)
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

      <section className="section">
        <h2>③ 書字方向</h2>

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
        <h2>④ アニメーションを確認して保存</h2>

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
            width={IMAGE_WIDTH}
            height={imageHeight}
          />
        </div>

        <div className="save-buttons">
          <button
            type="button"
            onClick={handleSavePNG}
            disabled={isPlaying}
          >
            静止画像を保存（PNG）
          </button>

          <button
            type="button"
            onClick={handleSaveGIF}
            disabled={!result?.success || isPlaying}
          >
            アニメーションを保存（GIF）
          </button>
        </div>
      </section>

      <footer>
        <p>Created by いろは川</p>
      </footer>

    </main>
  )
}

export default App
