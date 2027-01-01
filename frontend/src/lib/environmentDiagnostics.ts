// OpenAI-Codex_Source_Code_3: report only observable capabilities and discard selected paths.
import { isAbsoluteNativePath } from "./operation";

export type DiagnosticLanguage = "en" | "zh_tw" | "zh_cn";
export type PickerStatus = "unknown" | "unavailable" | "selected" | "cancelled" | "failed";
export type GraphicsStatus = "unknown" | "webgl2" | "webgl" | "unavailable";

export async function checkNativePicker(desktop: boolean, select: () => Promise<unknown>): Promise<PickerStatus> {
  if (!desktop) return "unavailable";
  try {
    const result = await select();
    if (result === null) return "cancelled";
    return isAbsoluteNativePath(result) ? "selected" : "failed";
  } catch { return "failed"; }
}

// A WebGL context measures renderer capability only. It cannot identify a native library.
export function checkGraphics(createCanvas: () => HTMLCanvasElement): GraphicsStatus {
  for (const kind of ["webgl2", "webgl"] as const) {
    try {
      const canvas = createCanvas();
      const context = kind === "webgl2" ? canvas.getContext("webgl2") : canvas.getContext("webgl");
      if (context) {
        try { context.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* Best effort. */ }
        return kind;
      }
    } catch { /* Try the next context type. */ }
  }
  return "unavailable";
}

const en = {
  title: "Environment diagnostics", picker: "Native folder picker", graphics: "WebGL renderer",
  library: "Native graphics library (libGLESv2)", unknown: "Unknown / not checked",
  unavailable: "Unavailable", selected: "Folder selected successfully", cancelled: "Cancelled",
  failed: "Picker failed or returned an invalid path", webgl2: "WebGL 2 available", webgl: "WebGL available",
  checkPicker: "Test folder picker", checkGraphics: "Check renderer", waiting: "Waiting for folder selection…",
  privacy: "The picker opens the system dialog. The selected path is discarded after the check.",
  guidance: "On Linux, check the desktop portal and zenity if the picker fails. For a missing graphics library, start the app from a terminal to see the loader message and consult the Linux troubleshooting guide.",
  limit: "WebGL availability does not identify libGLESv2. Native library status remains unknown here.",
};

const translations: Record<DiagnosticLanguage, Record<keyof typeof en, string>> = {
  en,
  zh_tw: {
    title: "環境診斷", picker: "原生資料夾選擇器", graphics: "WebGL 繪圖功能",
    library: "原生圖形函式庫（libGLESv2）", unknown: "未知／尚未檢查",
    unavailable: "無法使用", selected: "已成功選擇資料夾", cancelled: "已取消",
    failed: "選擇器失敗或傳回無效路徑", webgl2: "WebGL 2 可用", webgl: "WebGL 可用",
    checkPicker: "測試資料夾選擇器", checkGraphics: "檢查繪圖功能", waiting: "等待選擇資料夾…",
    privacy: "測試會開啟系統對話框。檢查後會捨棄所選路徑。",
    guidance: "Linux 選擇器失敗時，請檢查桌面入口服務及 zenity。若缺少圖形函式庫，請從終端機啟動以查看載入訊息，並參閱 Linux 排難指南。",
    limit: "WebGL 可用性無法識別 libGLESv2，此處的原生函式庫狀態仍為未知。",
  },
  zh_cn: {
    title: "环境诊断", picker: "原生文件夹选择器", graphics: "WebGL 绘图功能",
    library: "原生图形库（libGLESv2）", unknown: "未知／尚未检查",
    unavailable: "无法使用", selected: "已成功选择文件夹", cancelled: "已取消",
    failed: "选择器失败或返回无效路径", webgl2: "WebGL 2 可用", webgl: "WebGL 可用",
    checkPicker: "测试文件夹选择器", checkGraphics: "检查绘图功能", waiting: "等待选择文件夹…",
    privacy: "测试会打开系统对话框。检查后会丢弃所选路径。",
    guidance: "Linux 选择器失败时，请检查桌面门户服务及 zenity。若缺少图形库，请从终端启动以查看加载消息，并参阅 Linux 排障指南。",
    limit: "WebGL 可用性无法识别 libGLESv2，此处的原生库状态仍为未知。",
  },
};

export function environmentText(lang: DiagnosticLanguage) { return translations[lang]; }
