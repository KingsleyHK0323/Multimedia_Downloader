<!-- OpenAI-Codex: clarified the project-guide role and added release and manual links. -->
<script lang="ts">
  import { onDestroy } from 'svelte';

  type Locale = 'en' | 'zh-TW' | 'zh-CN';
  type Mode = 'download' | 'convert' | 'assistant';
  type Job = { name: string; detail: string; status: 'ready' | 'running' | 'complete'; progress: number };

  const copy = {
    en: {
      pageTitle: 'Multimedia Downloader — official project guide', homeLabel: 'Multimedia Downloader home', navigationLabel: 'Main navigation', projectIndexLabel: 'Project index', skipToContent: 'Skip to main content',
      navProject: 'Project', navWorkflows: 'Workflows', navAbout: 'About', navResources: 'Resources', tryDemo: 'Try the demo', tryFlow: 'Try this flow',
      title: 'A field guide to\nMultimedia Downloader.', intro: 'Learn what the source-available app can do, then explore its workflows in a browser-only simulation before installing it.',
      demoLabel: 'Interactive app preview', bannerAlt: 'Official Multimedia Downloader banner with the app icon, project name, and interface preview.', simulated: 'SIMULATION · LOCAL ONLY', fieldGuide: 'FIELD GUIDE', mediaTools: 'MEDIA TOOLS', sourceAvailable: 'Source available', inBrowser: 'IN THE BROWSER', localSimulation: 'LOCAL SIMULATION',
      tabDownload: 'Download', tabConvert: 'Convert', tabAssistant: 'AI assistant', urlLabel: 'Media URL', urlPlaceholder: 'Paste a video or audio link', formatLabel: 'Output format', startDownload: 'Run sample download', startConvert: 'Run sample conversion', askAssistant: 'Draft a plan',
      queueTitle: 'Activity', queueEmpty: 'Your next example will appear here.', sampleTitle: 'Example item', sampleDetail: 'Sample media · 1080p', ready: 'Ready to preview', running: 'Simulating task…', complete: 'Example complete', output: 'Example output',
      expand: 'Open full view', close: 'Close full view', demoNotice: 'This is a browser-only simulation. It does not contact media sites, download files, or convert media.',
      workflowTitle: 'Three workflows, one queue.', workflowIntro: 'Explore the shape of the real app: provide an input, choose an output, and review the result. Here, every value is fictional.',
      downloadTitle: 'Bring a media link', downloadBody: 'The real app uses yt-dlp to retrieve supported video and audio sources, with options for quality, subtitles, and cookies where needed.',
      convertTitle: 'Change the format', convertBody: 'Choose a source file and an output format. The real app uses ffmpeg for audio extraction and media conversion.',
      assistantTitle: 'Review before running', assistantBody: 'Describe a batch task and the assistant drafts a queue. In the real app, nothing runs until you confirm the plan.',
      assistantPlaceholder: 'e.g. Convert these clips to MP4', planReady: 'Draft plan', confirm: 'Confirm sample plan', cancel: 'Clear plan', confirmation: 'Plan confirmed. A fictional example was added to Activity.',
      sourceFile: 'Example source file', selectExample: 'Select a sample file', formatMp4: 'MP4 video', formatMp3: 'MP3 audio', formatWav: 'WAV audio', formatFlac: 'FLAC audio', formatWebm: 'WebM video',
      aboutTitle: 'A cross-platform downloader and converter.', aboutBody: 'Multimedia Downloader combines yt-dlp and ffmpeg in a source-available app for Windows, macOS, Linux, and web. The project also includes an optional AI assistant for planning batch work.',
      facts: ['Video and audio downloads', 'Format conversion and audio extraction', 'Batch queue with per-item progress', 'English, 繁體中文, 简体中文'],
      stepsTitle: 'A simple path through the app.', steps: [{ title: 'Add an input', body: 'Paste a supported media URL or choose a local file.' }, { title: 'Set the output', body: 'Pick a format and the options relevant to your task.' }, { title: 'Review the queue', body: 'Check the example items and progress before they finish.' }],
      sourceTitle: 'Get the real app and its guide.', sourceBody: 'This site explains the project and simulates its workflows with fictional examples. It does not contact media sites, download files, or convert media. Visit Releases for the app and the user manual for setup.', sourceCta: 'View source', releaseCta: 'View releases', manualCta: 'Read the user manual', apiCta: 'API reference', communityCta: 'Join the Discord community', language: 'Language', footer: '© 2026 Kingsley · Official project guide.', source: 'Project source', community: 'Discord community', contentLicense: 'Content: CC BY-NC-SA 4.0', codeLicense: 'Code: PolyForm Noncommercial 1.0.0',
      urlType: 'URL', videoSource: 'VIDEO SOURCE', resolution: '1080p · MP4', recording: 'FIELD RECORDING', stereo: '48 kHz · Stereo', proposedQueue: 'PROPOSED QUEUE', reviewRequired: 'REVIEW REQUIRED', sampleClipA: 'Sample clip A', sampleClipB: 'Sample clip B', nothingRuns: 'Nothing runs until confirmed.', confirmPlan: 'Confirm plan',
      mockTag: 'Fictional sample', inputRequired: 'Enter a sample URL to continue.', invalidPrompt: 'Add a short task description first.', dropped: 'Drop a sample item here',
    },
    'zh-TW': {
      pageTitle: 'Multimedia Downloader — 官方專案指南', homeLabel: 'Multimedia Downloader 首頁', navigationLabel: '主要導覽', projectIndexLabel: '專案索引', skipToContent: '跳至主要內容',
      navProject: '專案', navWorkflows: '工作流程', navAbout: '關於', navResources: '專案資源', tryDemo: '試用模擬 App', tryFlow: '試走此流程',
      title: 'Multimedia Downloader\n互動專案指南。', intro: '認識這款原始碼可得 App 的功能，再以瀏覽器模擬常見流程，無須先安裝。',
      demoLabel: '互動式 App 預覽', bannerAlt: 'Multimedia Downloader 官方橫幅，顯示 App 圖示、專案名稱與介面預覽。', simulated: '模擬操作 · 僅限本機', fieldGuide: '互動指南', mediaTools: '媒體工具', sourceAvailable: '原始碼可得', inBrowser: '瀏覽器示範', localSimulation: '本機模擬',
      tabDownload: '下載', tabConvert: '轉檔', tabAssistant: 'AI 助理', urlLabel: '媒體網址', urlPlaceholder: '貼上影片或音訊連結', formatLabel: '輸出格式', startDownload: '執行模擬下載', startConvert: '執行模擬轉檔', askAssistant: '產生計畫草稿',
      queueTitle: '活動記錄', queueEmpty: '下一個範例會顯示在這裡。', sampleTitle: '範例項目', sampleDetail: '示範媒體 · 1080p', ready: '等待預覽', running: '正在模擬…', complete: '範例已完成', output: '範例輸出',
      expand: '展開完整介面', close: '關閉完整介面', demoNotice: '這是純瀏覽器模擬，不會連線至媒體網站、下載檔案或轉換媒體。',
      workflowTitle: '三種流程，共用一個佇列。', workflowIntro: '探索真實 App 的基本操作：提供輸入、選擇輸出、檢視結果。此處的數值與檔案皆為虛構範例。',
      downloadTitle: '加入媒體連結', downloadBody: '真實 App 透過 yt-dlp 擷取支援的影片和音訊來源，並可設定畫質、字幕與必要的 Cookie。',
      convertTitle: '轉換媒體格式', convertBody: '選擇來源檔案和輸出格式。真實 App 使用 ffmpeg 擷取音訊並轉換媒體格式。',
      assistantTitle: '確認後才執行', assistantBody: '描述批次工作，AI 助理會先產生佇列草稿。真實 App 也必須在你確認計畫後才會執行。',
      assistantPlaceholder: '例如：將這些影片轉成 MP4', planReady: '計畫草稿', confirm: '確認模擬計畫', cancel: '清除計畫', confirmation: '計畫已確認，虛構範例已加入活動記錄。',
      sourceFile: '範例來源檔案', selectExample: '選擇示範檔案', formatMp4: 'MP4 影片', formatMp3: 'MP3 音訊', formatWav: 'WAV 音訊', formatFlac: 'FLAC 音訊', formatWebm: 'WebM 影片',
      aboutTitle: '跨平台下載與轉檔工具。', aboutBody: 'Multimedia Downloader 將 yt-dlp 與 ffmpeg 整合於原始碼可得的 App，支援 Windows、macOS、Linux 與 Web。專案亦包含可選用的 AI 助理，協助規劃批次工作。',
      facts: ['影片及音訊下載', '格式轉換與音訊擷取', '逐項顯示進度的批次佇列', 'English、繁體中文、简体中文'],
      stepsTitle: '輕鬆走過 App 工作流程。', steps: [{ title: '加入輸入項目', body: '貼上支援的媒體網址，或選擇本機檔案。' }, { title: '設定輸出', body: '選擇格式及符合任務需求的選項。' }, { title: '檢視佇列', body: '完成前確認範例項目與處理進度。' }],
      sourceTitle: '取得實際 App 與使用手冊。', sourceBody: '本網站介紹專案，並以虛構範例模擬操作流程；不會連線媒體網站、下載或轉換檔案。請前往 Releases 取得 App，並閱讀使用手冊了解設定。', sourceCta: '查看原始碼', releaseCta: '查看 Releases', manualCta: '閱讀使用手冊', apiCta: 'API 參考文件', communityCta: '加入 Discord 社群', language: '語言', footer: '© 2026 Kingsley · 官方專案指南。', source: '專案原始碼', community: 'Discord 社群', contentLicense: '內容：CC BY-NC-SA 4.0', codeLicense: '程式碼：PolyForm Noncommercial 1.0.0',
      urlType: '網址', videoSource: '影片來源', resolution: '1080p · MP4', recording: '示範錄音', stereo: '48 kHz · 立體聲', proposedQueue: '計畫佇列', reviewRequired: '需要確認', sampleClipA: '範例片段 A', sampleClipB: '範例片段 B', nothingRuns: '確認計畫前不會執行。', confirmPlan: '確認計畫',
      mockTag: '虛構範例', inputRequired: '請先輸入示範網址。', invalidPrompt: '請先簡短描述任務。', dropped: '拖曳範例項目至此',
    },
    'zh-CN': {
      pageTitle: 'Multimedia Downloader — 官方项目指南', homeLabel: 'Multimedia Downloader 首页', navigationLabel: '主导航', projectIndexLabel: '项目索引', skipToContent: '跳至主要内容',
      navProject: '项目', navWorkflows: '工作流程', navAbout: '关于', navResources: '项目资源', tryDemo: '试用模拟 App', tryFlow: '体验此流程',
      title: 'Multimedia Downloader\n互动项目指南。', intro: '了解这款源代码可得 App 的功能，再通过浏览器模拟体验常见流程，无需先安装。',
      demoLabel: '互动式 App 预览', bannerAlt: 'Multimedia Downloader 官方横幅，展示 App 图标、项目名称和界面预览。', simulated: '模拟操作 · 仅限本地', fieldGuide: '互动指南', mediaTools: '媒体工具', sourceAvailable: '源代码可得', inBrowser: '浏览器演示', localSimulation: '本地模拟',
      tabDownload: '下载', tabConvert: '转换', tabAssistant: 'AI 助手', urlLabel: '媒体网址', urlPlaceholder: '粘贴视频或音频链接', formatLabel: '输出格式', startDownload: '运行模拟下载', startConvert: '运行模拟转换', askAssistant: '生成计划草稿',
      queueTitle: '活动记录', queueEmpty: '下一个示例会显示在这里。', sampleTitle: '示例项目', sampleDetail: '演示媒体 · 1080p', ready: '等待预览', running: '正在模拟…', complete: '示例已完成', output: '示例输出',
      expand: '展开完整界面', close: '关闭完整界面', demoNotice: '这是纯浏览器模拟，不会连接媒体网站、下载文件或转换媒体。',
      workflowTitle: '三种流程，共用一个队列。', workflowIntro: '探索真实 App 的基本操作：提供输入、选择输出、查看结果。此处的数值和文件都是虚构示例。',
      downloadTitle: '添加媒体链接', downloadBody: '真实 App 通过 yt-dlp 获取受支持的视频和音频来源，并可设置画质、字幕和必要的 Cookie。',
      convertTitle: '转换媒体格式', convertBody: '选择源文件和输出格式。真实 App 使用 ffmpeg 提取音频并转换媒体格式。',
      assistantTitle: '确认后才运行', assistantBody: '描述批量任务，AI 助手会先生成队列草稿。真实 App 也必须在你确认计划后才会运行。',
      assistantPlaceholder: '例如：将这些视频转换为 MP4', planReady: '计划草稿', confirm: '确认模拟计划', cancel: '清除计划', confirmation: '计划已确认，虚构示例已添加到活动记录。',
      sourceFile: '示例源文件', selectExample: '选择演示文件', formatMp4: 'MP4 视频', formatMp3: 'MP3 音频', formatWav: 'WAV 音频', formatFlac: 'FLAC 音频', formatWebm: 'WebM 视频',
      aboutTitle: '跨平台下载与转换工具。', aboutBody: 'Multimedia Downloader 将 yt-dlp 与 ffmpeg 整合到源代码可得的 App 中，支持 Windows、macOS、Linux 和 Web。项目还包含可选的 AI 助手，用于规划批量任务。',
      facts: ['视频和音频下载', '格式转换与音频提取', '逐项显示进度的批量队列', 'English、繁體中文、简体中文'],
      stepsTitle: '轻松体验 App 工作流程。', steps: [{ title: '添加输入项', body: '粘贴受支持的媒体网址，或选择本地文件。' }, { title: '设置输出', body: '选择格式和符合任务需求的选项。' }, { title: '查看队列', body: '完成前确认示例项目和处理进度。' }],
      sourceTitle: '获取实际 App 与使用手册。', sourceBody: '本网站介绍项目，并用虚构示例模拟操作流程；不会连接媒体网站、下载或转换文件。请前往 Releases 获取 App，并阅读用户手册了解设置。', sourceCta: '查看源代码', releaseCta: '查看 Releases', manualCta: '阅读用户手册', apiCta: 'API 参考文档', communityCta: '加入 Discord 社区', language: '语言', footer: '© 2026 Kingsley · 官方项目指南。', source: '项目源代码', community: 'Discord 社区', contentLicense: '内容：CC BY-NC-SA 4.0', codeLicense: '代码：PolyForm Noncommercial 1.0.0',
      urlType: '网址', videoSource: '视频来源', resolution: '1080p · MP4', recording: '演示录音', stereo: '48 kHz · 立体声', proposedQueue: '计划队列', reviewRequired: '需要确认', sampleClipA: '示例片段 A', sampleClipB: '示例片段 B', nothingRuns: '确认计划前不会运行。', confirmPlan: '确认计划',
      mockTag: '虚构示例', inputRequired: '请先输入演示网址。', invalidPrompt: '请先简短描述任务。', dropped: '拖动示例项目至此',
    },
  } as const;

  // OpenAI-Codex_Website: add localized policy disclosures and direct in-page destinations.
  const policyCopy = {
    en: {
      title: 'Website policies', updated: 'Last updated: 12 December 2026',
      termsTitle: 'Terms of use',
      terms: [
        'These terms apply to this static project guide and its browser-only simulation. The site has no account registration, checkout, payment, or submission feature. The simulation uses fictional examples; it does not access local files, contact media services, download media, or convert files. The actual application is a separate product governed by its own license and documentation.',
        'Pages and features may change, become unavailable, or be removed. Site information is general information, is not professional advice, and is provided without a promise that it is complete or current. To the extent permitted by applicable law, the project owner disclaims warranties and liability for losses arising from use of this site. Rights that cannot legally be limited remain unaffected.',
        'No governing law or court venue has been selected for this website. No consent checkbox is used because the site has no registration or checkout flow.',
      ],
      privacyTitle: 'Privacy',
      privacy: [
        'The site has no account, contact, newsletter, or payment form, and its application code contains no analytics, advertising, or media-service API integration. Demo state and the selected language exist only in the current page session; this app does not write them to browser storage. External destinations are contacted only when a visitor follows a link, and those providers apply their own policies.',
        'GitHub Pages hosts this site. GitHub states that it logs and stores visitors’ IP addresses for security, whether or not they are signed in. The project owner does not operate or control GitHub’s hosting logs. Review the',
        'GitHub Privacy Statement',
        'for GitHub’s platform privacy information and request channels. GitHub controls its hosting-data locations and processing; this project does not determine those locations or handle requests for GitHub-held hosting records.',
      ],
      cookiesTitle: 'Cookies and browser storage',
      cookies: [
        'The website application code does not set cookies or use local or session storage. It contains no consent-dependent analytics or marketing scripts, so there are no app-authored cookie entries to list.',
        'GitHub Pages and external destinations may process their own technical data or use their own storage. The project owner does not control or maintain a complete inventory of platform cookie names, purposes, or expiry periods. See the',
        'GitHub Privacy Statement',
        'and the notices of each destination. No site cookie preference control is provided; applicable requirements depend on context and have not been assessed for a particular jurisdiction.',
      ],
      disclaimerTitle: 'Disclaimer',
      disclaimer: [
        'This guide is for general information. The interactive preview is a fictional browser simulation and does not perform the real application’s downloads, conversions, or assistant tasks. No professional advice is provided, and the project does not guarantee that descriptions are complete, error-free, or current.',
        'Links to GitHub, Discord, the API reference, and other external services lead to third-party sites. The project does not operate or control those sites or warrant their content, availability, or security. Review each provider’s terms and privacy information before using it.',
      ],
      copyrightTitle: 'Copyright and intellectual property',
      copyright: [
        'Copyright © 2026 Kingsley. Unless a specific notice says otherwise, website code is licensed under PolyForm Noncommercial License 1.0.0, while original website text, translations, and visuals are licensed under CC BY-NC-SA 4.0. Third-party materials retain their own notices and license terms.',
        'Review the applicable',
        'PolyForm Noncommercial License',
        'and',
        'CC BY-NC-SA 4.0 license',
        'before reuse. For a copyright complaint concerning material hosted on GitHub, use GitHub’s published',
        'DMCA request process',
        '. GitHub handles requests under its own process; no response time is promised here.',
      ],
      accessibilityTitle: 'Accessibility',
      accessibility: [
        'WCAG 2.2 Level AA is the project’s design target, not a claim of conformance or certification. The site has not had a complete independent accessibility audit or screen-reader evaluation. The page includes semantic landmarks, visible keyboard focus, a skip link, language updates, and reduced-motion support; browser and assistive-technology combinations still need further evaluation.',
        'Report an accessibility issue through public',
        'GitHub Issues',
        'WCAG 2.2 Recommendation',
        '. Do not include personal or sensitive information in a public issue. This site does not provide a separate private accessibility contact channel.',
      ],
    },
    'zh-TW': {
      title: '網站政策', updated: '最後更新：2026 年 12 月 12 日',
      termsTitle: '使用條款',
      terms: [
        '本條款適用於這個靜態專案指南及其純瀏覽器模擬。本網站沒有帳號註冊、結帳、付款或資料提交功能。模擬內容皆為虛構範例，不會存取本機檔案、連線至媒體服務、下載媒體或轉換檔案。實際 App 是獨立產品，依其自身授權及文件使用。',
        '網站頁面及功能可能變更、暫時無法使用或移除。網站資訊僅供一般參考，不構成專業建議，亦不保證完整或即時。在適用法律允許的範圍內，專案擁有人不對使用本網站引起的損失承擔保證或責任；法律上不可排除或限制的權利不受影響。',
        '本網站未指定準據法或管轄法院。由於本網站沒有註冊或結帳流程，因此沒有使用同意勾選框。',
      ],
      privacyTitle: '私隱與隱私',
      privacy: [
        '本網站沒有帳號、聯絡、電子報或付款表單；網站程式碼沒有分析、廣告或媒體服務 API 整合。模擬狀態及所選語言只存在於目前頁面工作階段，程式不會將其寫入瀏覽器儲存空間。只有訪客點擊外部連結時才會前往外部網站，該網站會依其自身政策處理資料。',
        '本網站由 GitHub Pages 託管。GitHub 說明，無論訪客是否登入，都會為安全目的記錄並儲存訪客 IP 位址。專案擁有人不營運或控制 GitHub 的託管記錄。請參閱',
        'GitHub 私隱聲明',
        '了解 GitHub 平台的私隱資料及其聯絡渠道。GitHub 控制託管資料的儲存地點及處理方式；本專案無法決定這些地點，也不處理 GitHub 持有的託管記錄查詢。',
      ],
      cookiesTitle: 'Cookie 與瀏覽器儲存',
      cookies: [
        '網站程式碼不會設定 Cookie，也不使用 localStorage 或 sessionStorage。程式沒有依賴同意機制才啟用的分析或行銷腳本，因此沒有由本網站程式設定的 Cookie 項目可列出。',
        'GitHub Pages 及外部網站可能處理各自的技術資料或使用其儲存機制。專案擁有人無法控制平台 Cookie，也沒有維護完整的名稱、用途及到期時間清單。請參閱',
        'GitHub 私隱聲明',
        '及各外部網站的公告。本網站沒有提供 Cookie 偏好設定；特定司法管轄區的適用要求未經評估。',
      ],
      disclaimerTitle: '免責聲明',
      disclaimer: [
        '本指南只供一般參考。互動預覽是虛構的瀏覽器模擬，不會執行實際 App 的下載、轉檔或助理工作。本網站不提供專業建議，也不保證說明完整、毫無錯誤或即時更新。',
        'GitHub、Discord、API 參考文件及其他外部連結會前往第三方網站。專案不營運或控制該等網站，也不保證其內容、可用性或安全性。使用前請查看各服務的條款及私隱資料。',
      ],
      copyrightTitle: '版權與智慧財產權',
      copyright: [
        '版權所有 © 2026 Kingsley。除非特定聲明另有說明，網站程式碼採用 PolyForm Noncommercial License 1.0.0 授權；原創網站文字、翻譯及視覺素材採用 CC BY-NC-SA 4.0 授權。第三方素材仍受其自身聲明及授權條款約束。',
        '重用前請查看適用的',
        'PolyForm Noncommercial License',
        '及',
        'CC BY-NC-SA 4.0 授權',
        '。若要就 GitHub 託管的內容提出版權通知，請使用 GitHub 公布的',
        'DMCA 申訴程序',
        '。通知由 GitHub 按其程序處理；本網站不承諾回覆時間。',
      ],
      accessibilityTitle: '無障礙聲明',
      accessibility: [
        '本專案以 WCAG 2.2 AA 作為設計目標，並非宣稱已符合標準或取得認證。本網站尚未接受完整的獨立無障礙稽核或螢幕閱讀器評估。頁面包含語意化區域、可見鍵盤焦點、跳至主要內容連結、語言更新及減少動態效果支援；不同瀏覽器與輔助科技組合仍需進一步驗證。',
        '請透過公開的',
        'GitHub Issues',
        'WCAG 2.2 建議標準',
        '回報無障礙問題。請勿在公開議題中提供個人或敏感資料。本網站沒有獨立的私密無障礙聯絡管道。',
      ],
    },
    'zh-CN': {
      title: '网站政策', updated: '最后更新：2026 年 12 月 12 日',
      termsTitle: '使用条款',
      terms: [
        '本条款适用于这个静态项目指南及其纯浏览器模拟。本网站没有账号注册、结账、付款或资料提交功能。模拟内容均为虚构示例，不会访问本地文件、连接媒体服务、下载媒体或转换文件。实际 App 是独立产品，依其自身许可及文档使用。',
        '网站页面及功能可能变更、暂时无法使用或移除。网站信息仅供一般参考，不构成专业建议，也不保证完整或即时。在适用法律允许的范围内，项目所有者不对使用本网站引起的损失承担保证或责任；法律上不可排除或限制的权利不受影响。',
        '本网站未指定准据法或管辖法院。由于本网站没有注册或结账流程，因此没有使用同意复选框。',
      ],
      privacyTitle: '隐私政策',
      privacy: [
        '本网站没有账号、联系、电子报或付款表单；网站代码没有分析、广告或媒体服务 API 集成。模拟状态及所选语言只存在于当前页面会话，程序不会将其写入浏览器存储空间。只有访客点击外部链接时才会前往外部网站，该网站会依其自身政策处理数据。',
        '本网站由 GitHub Pages 托管。GitHub 说明，无论访客是否登录，都会为安全目的记录并存储访客 IP 地址。项目所有者不运营或控制 GitHub 的托管记录。请参阅',
        'GitHub 隐私声明',
        '了解 GitHub 平台的隐私资料及其联系渠道。GitHub 控制托管数据的存储地点及处理方式；本项目无法决定这些地点，也不处理 GitHub 持有的托管记录查询。',
      ],
      cookiesTitle: 'Cookie 与浏览器存储',
      cookies: [
        '网站代码不会设置 Cookie，也不使用 localStorage 或 sessionStorage。程序没有依赖同意机制才启用的分析或营销脚本，因此没有由本网站程序设置的 Cookie 项目可列出。',
        'GitHub Pages 及外部网站可能处理各自的技术数据或使用其存储机制。项目所有者无法控制平台 Cookie，也没有维护完整的名称、用途及到期时间清单。请参阅',
        'GitHub 隐私声明',
        '及各外部网站的公告。本网站没有提供 Cookie 偏好设置；特定司法管辖区的适用要求未经评估。',
      ],
      disclaimerTitle: '免责声明',
      disclaimer: [
        '本指南只供一般参考。互动预览是虚构的浏览器模拟，不会执行实际 App 的下载、转换或助手任务。本网站不提供专业建议，也不保证说明完整、毫无错误或即时更新。',
        'GitHub、Discord、API 参考文档及其他外部链接会前往第三方网站。项目不运营或控制这些网站，也不保证其内容、可用性或安全性。使用前请查看各服务的条款及隐私资料。',
      ],
      copyrightTitle: '版权与知识产权',
      copyright: [
        '版权所有 © 2026 Kingsley。除非特定声明另有说明，网站代码采用 PolyForm Noncommercial License 1.0.0 许可；原创网站文字、翻译及视觉素材采用 CC BY-NC-SA 4.0 许可。第三方素材仍受其自身声明及许可条款约束。',
        '重用前请查看适用的',
        'PolyForm Noncommercial License',
        '及',
        'CC BY-NC-SA 4.0 许可',
        '。若要就 GitHub 托管的内容提出版权通知，请使用 GitHub 公布的',
        'DMCA 申诉程序',
        '。通知由 GitHub 按其程序处理；本网站不承诺回复时间。',
      ],
      accessibilityTitle: '无障碍声明',
      accessibility: [
        '本项目以 WCAG 2.2 AA 作为设计目标，并非宣称已符合标准或取得认证。本网站尚未接受完整的独立无障碍审核或屏幕阅读器评估。页面包含语义区域、可见键盘焦点、跳转至主要内容链接、语言更新及减少动态效果支持；不同浏览器与辅助技术组合仍需进一步验证。',
        '请通过公开的',
        'GitHub Issues',
        'WCAG 2.2 建议标准',
        '报告无障碍问题。请勿在公开议题中提供个人或敏感数据。本网站没有独立的私密无障碍联系渠道。',
      ],
    },
  } as const;

  let locale = $state<Locale>('en');
  let mode = $state<Mode>('download');
  let url = $state('https://video.example/watch/sample');
  let format = $state('mp4');
  let sourceFile = $state('field-recording.wav');
  let prompt = $state('');
  let plan = $state(false);
  let notice = $state('');
  let expanded = $state(false);
  let progress = $state(0);
  let jobs = $state<Job[]>([]);
  let timer: ReturnType<typeof setInterval> | undefined;
  const t = $derived(copy[locale]);
  const p = $derived(policyCopy[locale]);
  const isRunning = $derived(jobs.some((job) => job.status === 'running'));

  function outputName(input: string, nextFormat: string) {
    const safeName = input.split('/').pop()?.split('?')[0]?.replace(/\.[^.]+$/, '') || 'sample-media';
    return `${safeName}.${nextFormat}`;
  }

  function runExample(input: string, detail: string, nextFormat: string) {
    if (timer) clearInterval(timer);
    const name = outputName(input, nextFormat);
    jobs = [{ name, detail, status: 'running', progress: 0 }, ...jobs.filter((job) => job.status !== 'running')].slice(0, 4);
    progress = 0;
    timer = setInterval(() => {
      progress = Math.min(progress + 8, 100);
      jobs = jobs.map((job, index) => index === 0 ? { ...job, progress, status: progress === 100 ? 'complete' : 'running' } : job);
      if (progress === 100 && timer) {
        clearInterval(timer);
        timer = undefined;
      }
    }, 180);
  }

  function startDownload() {
    if (!url.trim()) {
      notice = t.inputRequired;
      return;
    }
    notice = '';
    runExample(url, t.sampleDetail, format);
  }

  function startConvert() {
    notice = '';
    runExample(sourceFile, t.sourceFile, format);
  }

  function draftPlan() {
    if (!prompt.trim()) {
      notice = t.invalidPrompt;
      plan = false;
      return;
    }
    notice = '';
    plan = true;
  }

  function confirmPlan() {
    plan = false;
    notice = t.confirmation;
    runExample('sample-clips', t.planReady, 'mp4');
  }

  $effect(() => {
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : locale === 'zh-CN' ? 'zh-Hans' : 'en';
  });
  onDestroy(() => { if (timer) clearInterval(timer); });
</script>

<!-- OpenAI-Codex: localize page titles and navigation labels. -->
<svelte:head>
  <title>{t.pageTitle}</title>
</svelte:head>

<a class="skip-link" href="#top">{t.skipToContent}</a>
<header class="topbar">
  <a class="wordmark" href="#top" aria-label={t.homeLabel}><img class="brand-icon" src="/Multimedia_Downloader/app-icon.png" alt="" /><span>Multimedia<br />Downloader</span></a>
  <nav aria-label={t.navigationLabel}>
    <a href="#project">{t.navProject}</a><a href="#workflows">{t.navWorkflows}</a><a href="#about">{t.navAbout}</a><a href="#resources">{t.navResources}</a>
  </nav>
  <div class="top-actions">
    <label class="language-picker"><span class="sr-only">{t.language}</span><select bind:value={locale} aria-label={t.language}><option value="en">EN</option><option value="zh-TW">繁體</option><option value="zh-CN">简体</option></select></label>
    <a class="top-cta" href="#demo">{t.tryDemo}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a>
  </div>
</header>

<main id="top">
  <section class="hero page-grid" id="project">
    <!-- OpenAI-Codex: use the official banner at its full aspect ratio. -->
    <img class="brand-banner" src="/Multimedia_Downloader/brand-banner.png" alt={t.bannerAlt} />
    <div class="hero-copy">
      <h1>{t.title}</h1>
      <p class="hero-intro">{t.intro}</p>
      <!-- OpenAI-Codex: align the simulated app version with Source_Code. -->
      <div class="hero-links"><a class="text-link" href="#workflows">{t.navWorkflows}<svg class="arrow-icon down-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M8 2v11M4 9l4 4 4-4" /></svg></a><a class="text-link" href="#resources">{t.navResources}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a><span class="source-available"><span class="status-dot"></span> {t.sourceAvailable}</span></div>
    </div>
    <div class="hero-index" role="group" aria-label={t.projectIndexLabel}><span>{t.fieldGuide}</span><b>MD / 043</b><span>{t.mediaTools}</span></div>
  </section>

  <section class="demo-section" id="demo" aria-labelledby="demo-heading">
    <div class="section-heading page-grid">
      <h2 id="demo-heading">{t.demoLabel}</h2>
      <span class="simulation-flag"><span class="status-dot"></span>{t.simulated}</span>
    </div>
    <div class:demo-expanded={expanded} class="demo-workspace" data-ui>
      <div class="app-topline">
        <div class="app-title"><img class="brand-icon" src="/Multimedia_Downloader/app-icon.png" alt="" /><strong>Multimedia Downloader</strong><span class="app-version">v4.3</span></div>
        <div class="app-window-actions"><span class="window-led"></span><button class="plain-button" aria-expanded={expanded} onclick={() => expanded = !expanded}>{expanded ? t.close : t.expand}</button></div>
      </div>
      <div class="app-body">
        <div class="workbench">
          <div class="mode-tabs" role="group" aria-label={t.navWorkflows}>
            <button class:active={mode === 'download'} aria-pressed={mode === 'download'} onclick={() => { mode = 'download'; notice = ''; }}>{t.tabDownload}</button>
            <button class:active={mode === 'convert'} aria-pressed={mode === 'convert'} onclick={() => { mode = 'convert'; notice = ''; }}>{t.tabConvert}</button>
            <button class:active={mode === 'assistant'} aria-pressed={mode === 'assistant'} onclick={() => { mode = 'assistant'; notice = ''; }}>{t.tabAssistant}</button>
          </div>
          {#if mode === 'download'}
            <div class="form-panel">
              <label class="field-label" for="media-url">{t.urlLabel}</label>
              <div class="input-with-index"><span class="input-index">{t.urlType}</span><input id="media-url" type="url" bind:value={url} placeholder={t.urlPlaceholder} /></div>
              <label class="field-label" for="download-format">{t.formatLabel}</label>
              <div class="form-row"><select id="download-format" bind:value={format}><option value="mp4">{t.formatMp4}</option><option value="webm">{t.formatWebm}</option><option value="mp3">{t.formatMp3}</option><option value="wav">{t.formatWav}</option></select><button class="primary-button" onclick={startDownload} disabled={isRunning}>{t.startDownload}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M2 8h11M9 3l5 5-5 5" /></svg></button></div>
            </div>
          {:else if mode === 'convert'}
            <div class="form-panel">
              <span class="field-label">{t.sourceFile}</span>
              <div class="file-select"><span class="file-icon" aria-hidden="true">WAV</span><select aria-label={t.selectExample} bind:value={sourceFile}><option value="field-recording.wav">field-recording.wav</option><option value="night-train.mkv">night-train.mkv</option><option value="studio-session.mov">studio-session.mov</option></select><span class="mock-chip">{t.mockTag}</span></div>
              <label class="field-label" for="convert-format">{t.formatLabel}</label>
              <div class="form-row"><select id="convert-format" bind:value={format}><option value="mp4">{t.formatMp4}</option><option value="mp3">{t.formatMp3}</option><option value="wav">{t.formatWav}</option><option value="flac">{t.formatFlac}</option><option value="webm">{t.formatWebm}</option></select><button class="primary-button" onclick={startConvert} disabled={isRunning}>{t.startConvert}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M2 8h11M9 3l5 5-5 5" /></svg></button></div>
            </div>
          {:else}
            <div class="form-panel assistant-panel">
              <label class="field-label" for="assistant-prompt">{t.tabAssistant}</label>
              <textarea id="assistant-prompt" bind:value={prompt} placeholder={t.assistantPlaceholder} rows="2"></textarea>
              {#if plan}
                <div class="plan-review"><span class="plan-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8 3.2 3.2L13 4.5" /></svg></span><div><strong>{t.planReady}</strong><p>{prompt}</p></div><button class="confirm-button" onclick={confirmPlan}>{t.confirm}</button></div>
              {:else}
                <button class="primary-button" onclick={draftPlan}>{t.askAssistant}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M2 8h11M9 3l5 5-5 5" /></svg></button>
              {/if}
            </div>
          {/if}
          {#if notice}<p class="notice" role="status">{notice}</p>{/if}
          <p class="demo-disclaimer">{t.demoNotice}</p>
        </div>
        <aside class="activity-panel" aria-label={t.queueTitle}>
          <div class="activity-heading"><h3>{t.queueTitle}</h3><span class="activity-count">{jobs.length}</span></div>
          {#if jobs.length === 0}
            <div class="empty-activity"><span class="empty-mark" aria-hidden="true">+</span><p>{t.queueEmpty}</p></div>
            <div class="activity-row sample-row"><span class="media-symbol" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m5 3 8 5-8 5z" /></svg></span><div class="job-info"><strong>{t.sampleTitle}</strong><span>{t.sampleDetail}</span></div><span class="job-state">{t.ready}</span></div>
          {:else}
            {#each jobs as job, i}
              <div class="activity-row" class:current={i === 0}>
                <span class="media-symbol" aria-hidden="true">{#if job.status === 'complete'}<svg viewBox="0 0 16 16"><path d="m3 8 3.2 3.2L13 4.5" /></svg>{:else}<svg viewBox="0 0 16 16"><path d="m5 3 8 5-8 5z" /></svg>{/if}</span><div class="job-info"><strong>{job.name}</strong><span>{job.detail}</span>{#if job.status === 'running'}<span class="progress-track"><i style={`width:${job.progress}%`}></i></span>{/if}</div><span class="job-state">{job.status === 'running' ? `${job.progress}%` : job.status === 'complete' ? t.complete : t.ready}</span>
              </div>
            {/each}
          {/if}
          <div class="activity-footer"><span class="storage-led"></span><span>{t.output}: <b>browser preview</b></span></div>
        </aside>
      </div>
    </div>
    <p class="demo-caption page-grid"><span>{t.inBrowser}</span><span>{t.demoNotice}</span><span>{t.localSimulation}</span></p>
  </section>

  <section class="workflows content-section" id="workflows">
    <div class="section-lead page-grid"><h2>{t.workflowTitle}</h2><p>{t.workflowIntro}</p></div>
    <div class="workflow-list">
      <article class="workflow-row">
        <div class="workflow-copy"><h3>{t.downloadTitle}</h3><p>{t.downloadBody}</p><button class="workflow-action" onclick={() => { mode = 'download'; document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' }); }}>{t.tryFlow}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></button></div>
        <div class="workflow-fragment" data-ui><div class="fragment-head"><span>{t.urlType}</span><span class="mini-led"></span></div><div class="fragment-line"><b>video.example</b><span>/watch/sample</span></div><div class="fragment-meta"><span>{t.videoSource}</span><span>{t.resolution}</span></div></div>
      </article>
      <article class="workflow-row reverse">
        <div class="workflow-copy"><h3>{t.convertTitle}</h3><p>{t.convertBody}</p><button class="workflow-action" onclick={() => { mode = 'convert'; document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' }); }}>{t.tryFlow}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></button></div>
        <div class="workflow-fragment format-fragment" data-ui><div class="format-track"><span>WAV</span><i aria-hidden="true"><svg class="format-arrow" viewBox="0 0 18 16"><path d="M2 8h13M10 3l5 5-5 5" /></svg></i><strong>MP3</strong></div><div class="fragment-meta"><span>{t.recording}</span><span>{t.stereo}</span></div><div class="waveform" aria-hidden="true">{#each Array(40) as _, i}<i style={`--bar:${15 + ((i * 37 + 11) % 76)}%`}></i>{/each}</div></div>
      </article>
      <article class="workflow-row">
        <div class="workflow-copy"><h3>{t.assistantTitle}</h3><p>{t.assistantBody}</p><button class="workflow-action" onclick={() => { mode = 'assistant'; document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' }); }}>{t.tryFlow}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></button></div>
        <div class="workflow-fragment plan-fragment" data-ui><div class="fragment-head"><span>{t.proposedQueue}</span><span>{t.reviewRequired}</span></div><div class="plan-step"><span class="step-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8 3.2 3.2L13 4.5" /></svg></span><span>{t.sampleClipA}</span><b>MP4</b></div><div class="plan-step"><span class="step-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8 3.2 3.2L13 4.5" /></svg></span><span>{t.sampleClipB}</span><b>MP4</b></div><div class="fragment-actions"><span>{t.nothingRuns}</span><button disabled>{t.confirmPlan}</button></div></div>
      </article>
    </div>
  </section>

  <section class="steps-section content-section">
    <div class="section-lead page-grid"><h2>{t.stepsTitle}</h2></div>
    <ol class="steps-list">{#each t.steps as step}<li><h3>{step.title}</h3><p>{step.body}</p><svg class="arrow-icon step-arrow" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 3v10h10M8 8l5 5" /></svg></li>{/each}</ol>
  </section>

  <!-- OpenAI-Codex: updated repository links. -->
  <section class="about-section content-section" id="about">
    <div class="about-copy"><h2>{t.aboutTitle}</h2><p>{t.aboutBody}</p><a class="text-link" href="https://github.com/KingsleyHK0323/Multimedia_Downloader" target="_blank" rel="noreferrer">{t.sourceCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a></div>
    <ul class="facts-list">{#each t.facts as fact}<li><span class="fact-mark" aria-hidden="true"></span>{fact}</li>{/each}</ul>
  </section>

  <section class="source-callout content-section" id="resources">
    <div><h2>{t.sourceTitle}</h2><p>{t.sourceBody}</p></div>
    <div class="source-actions"><a class="top-cta" href="https://github.com/KingsleyHK0323/Multimedia_Downloader/releases" target="_blank" rel="noreferrer">{t.releaseCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a><a class="resource-link" href="https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki" target="_blank" rel="noreferrer">{t.manualCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a><a class="resource-link" href="https://kingsleyhk0323.github.io/Multimedia_Downloader/api/" target="_blank" rel="noreferrer">{t.apiCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a><a class="resource-link" href="https://github.com/KingsleyHK0323/Multimedia_Downloader" target="_blank" rel="noreferrer">{t.sourceCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a><a class="community-link" href="https://discord.gg/aaUQVJeCgC" target="_blank" rel="noreferrer">{t.communityCta}<svg class="arrow-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 13 13 3M5 3h8v8" /></svg></a></div>
  </section>

  <section class="policies-section" aria-labelledby="policies-heading">
    <div class="page-grid">
      <div class="policies-heading"><h2 id="policies-heading">{p.title}</h2><p>{p.updated}</p></div>
      <div class="policy-grid">
        <article class="policy-card" id="terms" tabindex="-1" aria-labelledby="terms-heading"><h3 id="terms-heading">{p.termsTitle}</h3>{#each p.terms as paragraph}<p>{paragraph}</p>{/each}</article>
        <article class="policy-card" id="privacy" tabindex="-1" aria-labelledby="privacy-heading"><h3 id="privacy-heading">{p.privacyTitle}</h3><p>{p.privacy[0]}</p><p>{p.privacy[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noreferrer">{p.privacy[2]}</a> {p.privacy[3]}</p></article>
        <article class="policy-card" id="cookies" tabindex="-1" aria-labelledby="cookies-heading"><h3 id="cookies-heading">{p.cookiesTitle}</h3><p>{p.cookies[0]}</p><p>{p.cookies[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noreferrer">{p.cookies[2]}</a> {p.cookies[3]}</p></article>
        <article class="policy-card" id="disclaimer" tabindex="-1" aria-labelledby="disclaimer-heading"><h3 id="disclaimer-heading">{p.disclaimerTitle}</h3>{#each p.disclaimer as paragraph}<p>{paragraph}</p>{/each}</article>
        <article class="policy-card" id="copyright" tabindex="-1" aria-labelledby="copyright-heading">
          <h3 id="copyright-heading">{p.copyrightTitle}</h3><p>{p.copyright[0]}</p>
          <p>{p.copyright[1]} <a href="https://polyformproject.org/licenses/noncommercial/1.0.0/" target="_blank" rel="noreferrer">{p.copyright[2]}</a> {p.copyright[3]} <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">{p.copyright[4]}</a> {p.copyright[5]} <a href="https://github.com/contact/dmca" target="_blank" rel="noreferrer">{p.copyright[6]}</a>{p.copyright[7]}</p>
        </article>
        <article class="policy-card" id="accessibility" tabindex="-1" aria-labelledby="accessibility-heading">
          <h3 id="accessibility-heading">{p.accessibilityTitle}</h3><p>{p.accessibility[0]} <a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noreferrer">{p.accessibility[3]}</a>.</p>
          <p>{p.accessibility[1]} <a href="https://github.com/KingsleyHK0323/Multimedia_Downloader/issues" target="_blank" rel="noreferrer">{p.accessibility[2]}</a>{p.accessibility[4]}</p>
        </article>
      </div>
    </div>
  </section>

  <footer class="site-footer"><a class="footer-name" href="#top">Multimedia Downloader<span> / {t.fieldGuide}</span></a><span>{t.footer}</span><div class="footer-links"><a href="#terms">{p.termsTitle}</a><a href="#privacy">{p.privacyTitle}</a><a href="#cookies">{p.cookiesTitle}</a><a href="#disclaimer">{p.disclaimerTitle}</a><a href="#copyright">{p.copyrightTitle}</a><a href="#accessibility">{p.accessibilityTitle}</a><a href="https://github.com/KingsleyHK0323/Multimedia_Downloader" target="_blank" rel="noreferrer">{t.source}</a><a href="https://discord.gg/aaUQVJeCgC" target="_blank" rel="noreferrer">{t.community}</a><a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">{t.contentLicense}</a><a href="https://polyformproject.org/licenses/noncommercial/1.0.0/" target="_blank" rel="noreferrer">{t.codeLicense}</a></div></footer>
</main>
