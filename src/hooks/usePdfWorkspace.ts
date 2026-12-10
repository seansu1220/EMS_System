/**
 * PDF 工作區的狀態：來源檔（含 pdf.js 預覽文件）＋頁面清單（reducer 在 lib/pdfWorkspace.ts）。
 * 加入檔案時逐一讀取，圖片、Word、Excel、文字檔當場在瀏覽器內轉成 PDF（v1.47）；
 * 清空或離開頁面時關閉所有 pdf.js 文件釋放記憶體。
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { PDF_WORKSPACE_CONFIG } from '../config/pdfTools';
import { loadPdfDocument, readFileBytes } from '../lib/pdfEngine';
import { detectFileKind, unsupportedFileReason } from '../lib/pdfPageLogic';
import { closePdfPreview, getPageGeometry, openPdfForPreview } from '../lib/pdfRender';
import { EMPTY_WORKSPACE, workspaceReducer } from '../lib/pdfWorkspace';
import type { ConvertProgress } from '../types/pdfConvert';
import type { ImagePageMode, PageSize, WorkPage, WorkSource } from '../types/pdfTools';

/** 讀一個檔案成為來源檔；不支援或讀不了時丟出中文訊息。 */
async function loadSource(
  file: File,
  id: string,
  colorIndex: number,
  imageMode: ImagePageMode,
  onProgress?: ConvertProgress,
): Promise<WorkSource> {
  const kind = detectFileKind(file);
  if (!kind) throw new Error(unsupportedFileReason(file.name));
  const raw = await readFileBytes(file);
  let bytes = raw;
  if (kind !== 'pdf') {
    // 轉檔程式與函式庫用到才下載，只處理 PDF 的人不會多載任何東西。
    const { convertFileToPdf } = await import('../lib/pdfConvert');
    bytes = await convertFileToPdf(raw, kind, file.name, imageMode, onProgress);
  }
  const pageCount = (await loadPdfDocument(bytes, file.name)).getPageCount();
  const preview = await openPdfForPreview(bytes, file.name);
  const pageSizes: PageSize[] = [];
  const baseRotations: number[] = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const geometry = await getPageGeometry(preview, pageNumber);
    pageSizes.push({ width: geometry.width, height: geometry.height });
    baseRotations.push(geometry.rotation);
  }
  return { id, name: file.name, kind, bytes, pageCount, pageSizes, baseRotations, preview, colorIndex };
}

export interface AddFilesResult {
  addedFiles: number;
  addedPages: number;
  /** 這次新加入的第一頁（null＝一頁都沒加進來）。 */
  firstPageId: string | null;
  skipped: string[];
}

export function usePdfWorkspace() {
  const [state, dispatch] = useReducer(workspaceReducer, EMPTY_WORKSPACE);
  const [sources, setSources] = useState<ReadonlyMap<string, WorkSource>>(new Map());
  const sourcesRef = useRef(sources);
  const counters = useRef({ source: 0, page: 0 });
  sourcesRef.current = sources;

  useEffect(() => () => sourcesRef.current.forEach((source) => closePdfPreview(source.preview)), []);

  /**
   * 依序加入檔案（頁面接在清單最後）；回傳加入了幾個檔、幾頁、新加入的第一頁，以及讀不了的檔案與原因。
   * onProgress：轉檔較久（Word、Excel）時回報進度。
   */
  const addFiles = useCallback(async (files: File[], imageMode: ImagePageMode, onProgress?: ConvertProgress): Promise<AddFilesResult> => {
    const skipped: string[] = [];
    const loaded: WorkSource[] = [];
    for (const file of files) {
      const id = `s${++counters.current.source}`;
      try {
        const colorIndex = (counters.current.source - 1) % PDF_WORKSPACE_CONFIG.sourceColors.length;
        loaded.push(await loadSource(file, id, colorIndex, imageMode, onProgress));
      } catch (error) {
        skipped.push((error as Error).message);
      }
    }
    if (loaded.length === 0) return { addedFiles: 0, addedPages: 0, firstPageId: null, skipped };
    setSources((current) => new Map([...current, ...loaded.map((source) => [source.id, source] as const)]));
    const pages: WorkPage[] = loaded.flatMap((source) =>
      Array.from({ length: source.pageCount }, (_, index) => ({
        id: `p${++counters.current.page}`,
        sourceId: source.id,
        sourcePageIndex: index,
        rotation: 0,
        marks: [],
      })),
    );
    dispatch({ type: 'addPages', pages });
    return { addedFiles: loaded.length, addedPages: pages.length, firstPageId: pages[0]?.id ?? null, skipped };
  }, []);

  /** 清空工作區：關閉所有預覽文件。 */
  const reset = useCallback(() => {
    sourcesRef.current.forEach((source) => closePdfPreview(source.preview));
    setSources(new Map());
    dispatch({ type: 'reset' });
  }, []);

  return { state, dispatch, sources, addFiles, reset };
}
