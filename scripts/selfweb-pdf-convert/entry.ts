/**
 * SelfWeb（個人網站）PDF 工具用的轉檔模組入口：把 EMS 的轉檔程式打包成 SelfWeb 可以 import() 的檔案。
 * 由 scripts/build-selfweb-pdf-convert.mjs 打包，轉檔邏輯只維護 EMS 這一份。
 */
export { convertFileToPdf } from '../../src/lib/pdfConvert';
export { detectFileKind, unsupportedFileReason } from '../../src/lib/pdfPageLogic';
export { WORKSPACE_ACCEPT } from '../../src/config/pdfTools';
