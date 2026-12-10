/**
 * PDF 工具（小工具頁的 PDF 工作區）的參數設定（配置驅動）。
 * 尺寸、上限、工具列定義集中於此，調整只改這裡。
 */
import type { PdfFileKind } from '../types/pdfTools';

export const PDF_TOOLS_CONFIG = {
  /** 頁面清單縮圖寬度（px，CSS 尺寸；實際繪製會再乘上裝置像素比）。 */
  thumbWidth: 104,
  /** 縮圖框的高寬比（直式 A4 約 1.414），旋轉成橫向時縮小以塞進同一個框。 */
  thumbBoxRatio: 1.414,
  /** 縮圖離畫面多遠就先畫（px），捲動時比較不會看到空白。 */
  thumbPreloadMargin: '300px',
  /** 超過這個大小提醒「處理可能較久」。 */
  largeFileWarnBytes: 100 * 1024 * 1024,
  /** A4 尺寸（pt，短邊 × 長邊）。 */
  a4Size: [595.28, 841.89] as const,
  /** 圖片放進 A4 時四周留白（pt）。 */
  imageMargin: 24,
  /** 拆分預告最多列出幾個檔名，其餘以「…」帶過。 */
  splitPreviewNameCount: 6,
} as const;

/** 工作區的參數。 */
export const PDF_WORKSPACE_CONFIG = {
  /** 「復原上一步」最多記幾步。 */
  historyLimit: 50,
  /** 框選：滑鼠移動超過這麼多（px）才算開始拉框，否則當成點空白處（取消勾選）。 */
  marqueeMinDrag: 4,
  /** 框選拉到清單上下緣這麼近（px）時自動捲動，每次捲這麼多（px）。 */
  marqueeAutoScrollEdge: 32,
  marqueeAutoScrollStep: 16,
  /** 大圖縮放級距（相對於「符合寬度」）。 */
  zoomSteps: [0.5, 0.75, 1, 1.25, 1.5, 2, 3],
  /** 大圖繪製解析度：依顯示寬度×裝置像素比，以這個級距往上取整（避免每縮放一點就重畫）。 */
  viewerRenderBucket: 512,
  /** 大圖繪製的長邊上限（px），放很大時避免吃光記憶體。 */
  viewerMaxRenderSide: 4096,
  /** 大圖最多快取幾張（切回剛看過的頁不用重畫）。 */
  viewerCacheSize: 8,
  /** 頁面清單上分辨來源檔的顏色（依加入順序輪流使用）。 */
  sourceColors: ['#2563eb', '#16a34a', '#d97706', '#db2777', '#7c3aed', '#0891b2'],
  /** 頁面來自多個檔案時，下載檔名的預設值（只有一個檔案時用「原檔名_已處理」）。 */
  defaultMergedName: '合併後的檔案',
} as const;

/** 側邊預覽面板（點頁面時大圖從視窗右側滑出，仿 Claude 開檔的預覽）。 */
export const PDF_PREVIEW_PANEL_CONFIG = {
  /** 第一次打開時佔視窗寬度的比例（之後記住使用者拖曳後的比例）。 */
  defaultRatio: 0.5,
  /** 面板最窄（px）。 */
  minWidth: 380,
  /** 左邊頁面清單最少保留的寬度（px）。 */
  minRemainingWidth: 420,
  /** 視窗至少這麼寬（px）才並排；更窄（手機）時預覽蓋滿整個畫面。 */
  sideBySideMinWidth: 768,
  /** 滑出動畫時間（ms）。 */
  slideMs: 200,
  /** 記住拖曳後寬度比例的瀏覽器儲存鍵（只存在這台瀏覽器）。 */
  storageKey: 'ems.pdfPreviewPanelRatio',
} as const;

/** PDF 工具使用紀錄的參數（管理員在小工具頁的「使用紀錄」查看）。 */
export const PDF_USAGE_CONFIG = {
  /** 保留幾天：只顯示這段期間的紀錄，管理員打開時順手刪掉更舊的。 */
  retentionDays: 30,
  /** 一次最多刪幾筆過期紀錄（Firestore 批次寫入上限 500）。 */
  cleanupBatchSize: 400,
  /** 動作的顯示名稱。 */
  actionLabels: {
    open: '開啟檔案',
    downloadAll: '下載全部',
    downloadSelected: '只下載勾選的頁',
    perSource: '各檔分開下載',
    split: '拆分下載',
  },
} as const;

/**
 * pdf.js 讀檔資源的位置（由 vite.config.ts 複製到 public/pdfjs/）。
 * 中文字型對照表、標準字型、掃描檔影像解碼器、色彩描述檔；只有檔案用到時才會下載。
 */
export const PDFJS_RESOURCE_BASE = `${import.meta.env.BASE_URL}pdfjs/`;

/** 副檔名 → 檔案種類（v1.47 起 Word、Excel、文字檔、其他圖片也收，加入時在瀏覽器內轉成 PDF）。 */
export const FILE_KIND_BY_EXTENSION: Readonly<Record<string, PdfFileKind>> = {
  pdf: 'pdf',
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'image',
  gif: 'image',
  bmp: 'image',
  avif: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'heic',
  heif: 'heic',
  docx: 'word',
  xlsx: 'excel',
  xlsm: 'excel',
  xls: 'excel',
  ods: 'excel',
  csv: 'excel',
  txt: 'text',
};

/** 檔名沒有副檔名時改看 MIME 類型。 */
export const FILE_KIND_BY_MIME: Readonly<Record<string, PdfFileKind>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'image',
  'image/gif': 'image',
  'image/bmp': 'image',
  'image/avif': 'image',
  'image/tiff': 'image',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
  'application/vnd.ms-excel': 'excel',
  'text/csv': 'excel',
  'text/plain': 'text',
};

/** 收不了、但知道怎麼處理的檔案：告訴使用者怎麼先轉好（副檔名 → 說明）。 */
export const UNSUPPORTED_FILE_HINTS: Readonly<Record<string, string>> = {
  doc: '舊版 Word 檔（.doc），請在 Word「另存新檔」存成 .docx 再加入',
  rtf: 'RTF 檔，請在 Word 開啟後「另存新檔」存成 .docx 再加入',
  odt: 'ODT 檔，請另存成 .docx 再加入',
  ppt: 'PowerPoint 檔，請在 PowerPoint「另存新檔」直接選 PDF',
  pptx: 'PowerPoint 檔，請在 PowerPoint「另存新檔」直接選 PDF',
  pages: 'Pages 檔，請在 Pages「輸出為」PDF',
  numbers: 'Numbers 檔，請在 Numbers「輸出為」PDF',
  key: 'Keynote 檔，請在 Keynote「輸出為」PDF',
};

/** 選檔視窗的檔案類型篩選（`image/*` 讓手機可以直接從相簿選）。 */
export const WORKSPACE_ACCEPT = [
  ...Object.keys(FILE_KIND_BY_EXTENSION).map((extension) => `.${extension}`),
  ...Object.keys(FILE_KIND_BY_MIME),
  'image/*',
].join(',');

/**
 * Word、Excel、文字檔、其他圖片轉 PDF 的參數（v1.47）。
 * Word／Excel／文字檔是先在隔離的 iframe 裡排好版，再一頁一頁畫成圖片放進 PDF，所以輸出的文字不能選取。
 */
export const PDF_CONVERT_CONFIG = {
  /** 轉成圖片的解析度（dpi）。 */
  renderDpi: 180,
  /** 一頁圖片的長邊上限（px），避免手機吃光記憶體。 */
  maxRenderSide: 4000,
  /** 頁面圖片的 JPEG 品質（0～1）。 */
  jpegQuality: 0.9,
  /** 一個檔案最多轉幾頁，超過就停下來請使用者先刪減（避免瀏覽器當掉）。 */
  maxPagesPerFile: 300,
  /** 斷頁點至少要用掉一頁可用高度的這個比例，不然寧可從中間切開。 */
  minPageFillRatio: 0.5,
  /** 隔離 iframe 的寬度（px），要比最寬的頁面寬。 */
  sandboxWidthPx: 2400,
  /** CSS px 換算 PDF pt（96 dpi → 72 dpi）。 */
  pointsPerCssPx: 0.75,
  /** 文字檔、Excel 的頁邊留白（pt，約 1.5 公分）。 */
  pageMarginPt: 42,
  /** 文字檔的字型與字級（pt）。 */
  textFontFamily: '"Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif',
  textFontSizePt: 11,
  /** 其他格式圖片轉檔：長邊上限（px）、照片類用 JPEG，這些副檔名（圖示、截圖類）改用不失真的 PNG。 */
  imageMaxSide: 6000,
  losslessImageExtensions: ['gif', 'bmp'],
} as const;

/** Excel 轉 PDF 的參數。 */
export const SHEET_CONVERT_CONFIG = {
  /** 欄寬（Excel 的「字元數」）換成 px：字元數 × 這個值 ＋ 左右留白。 */
  charWidthPx: 7,
  columnPaddingPx: 5,
  /** 沒設定欄寬、列高時的預設值（字元數、pt）。 */
  defaultColumnWidthChars: 8.43,
  defaultRowHeightPt: 15,
  /** 沒設定字型時的預設字型與字級（pt）。 */
  defaultFontFamily: '"新細明體", PMingLiU, "Microsoft JhengHei", "PingFang TC", sans-serif',
  defaultFontSizePt: 11,
  /** 工作表一條框線都沒有時補上的淡格線。 */
  gridlineColor: '#d4d4d8',
  /** 縮排一級的寬度（px）。 */
  indentPx: 9,
  /** 讀試算表時最多看幾列、幾欄（超大的匯出檔避免卡死）。 */
  maxRows: 20000,
  maxColumns: 200,
  /**
   * Office 預設佈景主題色（Excel 用「佈景主題色＋深淺」指定顏色時換算用），
   * 依序為 背景1、文字1、背景2、文字2、輔色1～6。
   */
  themeColors: ['#FFFFFF', '#000000', '#E7E6E6', '#44546A', '#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'],
  /** Excel 框線樣式 → CSS（寬度與線型）。 */
  borderStyles: {
    thin: '1px solid',
    hair: '1px solid',
    dotted: '1px dotted',
    dashed: '1px dashed',
    dashDot: '1px dashed',
    dashDotDot: '1px dashed',
    slantDashDot: '1px dashed',
    medium: '2px solid',
    mediumDashed: '2px dashed',
    mediumDashDot: '2px dashed',
    mediumDashDotDot: '2px dashed',
    thick: '3px solid',
    double: '3px double',
  } as Readonly<Record<string, string>>,
} as const;

/** 標記（塗黑／馬賽克／螢光筆）的參數。 */
export const PDF_EDIT_CONFIG = {
  /** 輸出時轉成圖片的倍率（1 = 72 dpi；2.5 ≈ 180 dpi，文字清楚、檔案不會太大）。 */
  exportScale: 2.5,
  /** 轉成圖片時長邊最多幾個像素（海報等超大頁面避免吃光記憶體）。 */
  maxExportSide: 5000,
  /** 轉成圖片的 JPEG 品質（0～1）。 */
  jpegQuality: 0.92,
  /**
   * 馬賽克格子大小＝頁面寬度 × 這個比例。
   * 刻意比一般內文字高還大，避免馬賽克後還能被軟體還原出文字。
   */
  mosaicBlockRatio: 1 / 45,
  /** 框選小於這個像素數視為誤點，不建立標記。 */
  minMarkPixels: 4,
  /** 螢光筆顏色（以「色彩增值」疊上，底下的字仍看得清楚）。 */
  highlightColors: [
    { name: '黃', value: '#fde047' },
    { name: '綠', value: '#86efac' },
    { name: '粉紅', value: '#f9a8d4' },
    { name: '藍', value: '#93c5fd' },
  ],
} as const;

/** 直式工具列的標記工具（順序即顯示順序）。 */
export const PDF_EDIT_TOOLS = [
  { key: 'browse', icon: '🖐', name: '瀏覽', hint: '只看、不畫' },
  { key: 'blackout', icon: '⬛', name: '塗黑', hint: '在大圖上拖曳框出要塗黑的範圍' },
  { key: 'mosaic', icon: '▦', name: '馬賽克', hint: '在大圖上拖曳框出要打馬賽克的範圍' },
  { key: 'highlight', icon: '🖍', name: '螢光筆', hint: '在大圖上拖曳框出要標示的文字' },
] as const;

/** 「不用印出來再掃描」的轉 PDF 小技巧（配置驅動，新增情境即加一筆）。 */
export const PDF_CONVERT_TIPS: readonly { title: string; steps: readonly string[] }[] = [
  {
    title: '電腦上的網頁、文件（Chrome、Edge）',
    steps: [
      '在要轉的畫面按 Ctrl＋P（或網頁上的「列印」按鈕）。',
      '「目的地」或「印表機」改選「另存為 PDF」（Edge 叫「儲存為 PDF」）。',
      '按「儲存」，選好位置就完成，不用真的印出來。',
    ],
  },
  {
    title: 'Word、Excel、圖片：直接丟進上面的 PDF 工具',
    steps: [
      'Word（.docx）、Excel（.xlsx、.xls、.csv）、文字檔、各種圖片（含 iPhone 的 HEIC）都可以直接加進來，會自動轉成 PDF 頁面。',
      '轉出來的頁面是圖片，文字不能再選取、搜尋；需要可以選取文字，或排版跟原檔不完全一樣時，改用下面「其他程式」的列印方式。',
      '舊版 Word（.doc）請先在 Word 另存成 .docx；PowerPoint 請在 PowerPoint「另存新檔」直接選 PDF。',
    ],
  },
  {
    title: '電腦上的其他程式（PowerPoint、看圖軟體…）',
    steps: [
      '一樣按列印，印表機選「Microsoft Print to PDF」。',
      '按列印後會問你要存在哪裡、檔名叫什麼，存好就是 PDF。',
    ],
  },
  {
    title: 'iPhone（Safari）',
    steps: [
      '按下方的「分享」→「列印」。',
      '在列印選項畫面按右上角的「分享」圖示（較舊的 iOS 沒有這個圖示：改用兩指在預覽頁往外撥放大，再按分享）。',
      '選「儲存到檔案」就存成 PDF 了。',
    ],
  },
  {
    title: 'Android（Chrome）',
    steps: ['右上角 ⋮ →「分享」→「列印」。', '上方的印表機改選「儲存為 PDF」，再按 PDF 圖示存檔。'],
  },
  {
    title: '紙本文件（真的只有紙的時候）',
    steps: [
      'iPhone：「備忘錄」新增一則 → 相機圖示 →「掃描文件」，會自動裁切、拉正並存成 PDF。',
      'Android：「Google 雲端硬碟」右下角 ＋ →「掃描」，一樣直接產生 PDF。',
      '已經拍好的照片、截圖：直接加進上面的 PDF 工具，下載就是 PDF。',
    ],
  },
];
