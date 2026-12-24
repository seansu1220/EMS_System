/** 複製到剪貼簿：表格（貼進 Word、Excel、簡報仍是表格）、文字、圖片。不依賴 React。 */

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function clipboardError(action: string, error: unknown): Error {
  return new Error(`${action}失敗（clipboard）：${(error as Error).message}。請確認瀏覽器允許這個網站使用剪貼簿。`);
}

/** 第一列當標題列。 */
export async function copyTable(rows: readonly (readonly string[])[]): Promise<void> {
  try {
    const cellStyle = 'border:1px solid #94a3b8;padding:4px 8px';
    const html = `<table style="border-collapse:collapse">${rows
      .map((row, rowIndex) => {
        const tag = rowIndex === 0 ? 'th' : 'td';
        return `<tr>${row.map((cell) => `<${tag} style="${cellStyle}">${escapeHtml(cell)}</${tag}>`).join('')}</tr>`;
      })
      .join('')}</table>`;
    const text = rows.map((row) => row.join('\t')).join('\n');
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ]);
  } catch (error) {
    throw clipboardError('複製表格', error);
  }
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    throw clipboardError('複製文字', error);
  }
}

/** 畫成兩倍大的 PNG，貼進簡報放大也清楚。 */
async function svgToPng(svg: SVGSVGElement): Promise<Blob> {
  const { width, height } = svg.viewBox.baseVal;
  const scale = 2;
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('瀏覽器無法繪圖');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('產生圖片失敗'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function copyChart(svg: SVGSVGElement): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await svgToPng(svg) })]);
  } catch (error) {
    throw clipboardError('複製圖片', error);
  }
}
