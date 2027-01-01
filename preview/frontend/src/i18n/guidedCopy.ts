// OpenAI-Codex_Website_3: copy for the guided preview and completion links.
type GuidedLang = "en" | "zh_tw" | "zh_cn";
const en = {
  title: "Try the desktop workflow", boundary: "Simulation only. Samples stay in this page; no files or services are accessed.",
  steps: "Choose a sample, run it, then review the result.", video: "Download video", audio: "Extract audio", convert: "Convert file",
  run: "Run sample", stop: "Stop", expand: "Expand full interface", simple: "Return to guided demo",
  expandHint: "Use the expand button above to open the full interface.",
  options: "Optional settings", subtitles: "Simulate subtitles", cookie: "Use a cookie file (simulation)",
  cookieHint: "This switches a built-in sample only. No cookie file is read.", advanced: "Advanced settings",
  output: "Sample output folder", quality: "Sample quality", high: "High", balanced: "Balanced",
  ready: "Ready to run", running: "Simulation running", done: "Simulation completed", stopped: "Simulation stopped", failed: "Simulation could not finish",
  getApp: "Get desktop App", guide: "View installation guide", next: "Next steps",
};
export const guidedCopy: Record<GuidedLang, typeof en> = {
  en,
  zh_tw: {
    title: "試玩桌面工作流程", boundary: "僅供模擬。範例留在此頁面，不會存取檔案或服務。",
    steps: "選擇範例、執行，再查看結果。", video: "下載影片", audio: "擷取音訊", convert: "轉換檔案",
    run: "執行範例", stop: "停止", expand: "展開完整介面", simple: "返回簡易示範",
    expandHint: "使用上方的展開按鈕開啟完整介面。",
    options: "選用設定", subtitles: "模擬字幕", cookie: "使用 Cookie 檔案（模擬）",
    cookieHint: "此選項只切換內建範例，不會讀取 Cookie 檔案。", advanced: "進階設定",
    output: "示例輸出資料夾", quality: "示例品質", high: "高", balanced: "均衡",
    ready: "準備執行", running: "正在模擬", done: "模擬已完成", stopped: "模擬已停止", failed: "無法完成模擬",
    getApp: "取得桌面 App", guide: "查看安裝教學", next: "後續步驟",
  },
  zh_cn: {
    title: "试用桌面工作流程", boundary: "仅供模拟。示例留在此页面，不会访问文件或服务。",
    steps: "选择示例、运行，再查看结果。", video: "下载视频", audio: "提取音频", convert: "转换文件",
    run: "运行示例", stop: "停止", expand: "展开完整界面", simple: "返回简易演示",
    expandHint: "使用上方的展开按钮打开完整界面。",
    options: "可选设置", subtitles: "模拟字幕", cookie: "使用 Cookie 文件（模拟）",
    cookieHint: "此选项只切换内置示例，不会读取 Cookie 文件。", advanced: "高级设置",
    output: "示例输出文件夹", quality: "示例质量", high: "高", balanced: "均衡",
    ready: "准备运行", running: "正在模拟", done: "模拟已完成", stopped: "模拟已停止", failed: "无法完成模拟",
    getApp: "获取桌面 App", guide: "查看安装教程", next: "后续步骤",
  },
};