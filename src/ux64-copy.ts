// OpenAI-Codex: localized website guidance for the download and sample workflows.
import type { Locale } from './messages';

const keys = [
  'title', 'intro', 'video', 'videoHelp', 'audio', 'audioHelp',
  'convert', 'convertHelp', 'aiHelp', 'languageScope', 'steps', 'guide'
] as const;

const rows: Record<Locale, readonly string[]> = {
  en: [
    'Download video, extract audio, and batch convert files.',
    'Manage media tasks and output formats in the desktop app. Explore the workflow here with fictional examples.',
    'Download video', "Choose a built-in video example, run the simulation, and view results. Enter real URLs in the desktop app.",
    'Extract audio', "Choose a built-in audio example, run the simulation, and view results.",
    'Convert files', "Choose a built-in file example, run the simulation, and view results.",
    'Choose a preset task and review its simulated plan. No AI service is contacted.',
    'Website language · preview supports English and Chinese',
    'Choose an example → Run → View results', 'Installation guide'
  ],
  'zh-Hant': [
    '下載影片、擷取音訊，批次轉換檔案。',
    '使用桌面 App 管理媒體任務與輸出格式。在此以虛構範例探索操作流程。',
    '下載影片', "選擇內建影片範例，執行模擬並查看結果。實際網址可在桌面 App 輸入。",
    '擷取音訊', "選擇內建音訊範例，執行模擬並查看結果。",
    '轉換檔案', "選擇內建檔案範例，執行模擬並查看結果。",
    '選擇預設任務並檢視模擬計畫，不會連接 AI 服務。',
    '網站語言 · 示範支援英文及中文',
    '選擇範例 → 執行 → 查看結果', '安裝教學'
  ],
  'zh-Hans': [
    '下载视频、提取音频，批量转换文件。',
    '使用桌面 App 管理媒体任务和输出格式。在此用虚构示例了解操作流程。',
    '下载视频', "选择内置视频示例，运行模拟并查看结果。实际网址可在桌面 App 输入。",
    '提取音频', "选择内置音频示例，运行模拟并查看结果。",
    '转换文件', "选择内置文件示例，运行模拟并查看结果。",
    '选择预设任务并查看模拟计划，不会连接 AI 服务。',
    '网站语言 · 演示支持英文和中文',
    '选择示例 → 运行 → 查看结果', '安装指南'
  ],
  ja: [
    '動画のダウンロード、音声抽出、ファイルの一括変換。',
    'デスクトップアプリでメディアのタスクと出力形式を管理します。ここでは架空の例で操作を体験できます。',
    '動画をダウンロード', "内蔵の動画例を選び、シミュレーションを実行して結果を確認します。実際の URL はデスクトップアプリで入力します。",
    '音声を抽出', "内蔵の音声例を選び、シミュレーションを実行して結果を確認します。",
    'ファイルを変換', "内蔵のファイル例を選び、シミュレーションを実行して結果を確認します。",
    '定型タスクを選んで模擬計画を確認します。AI サービスには接続しません。',
    'サイトの言語 · デモは英語と中国語に対応',
    '例を選択 → 実行 → 結果を確認', 'インストールガイド'
  ],
  ko: [
    '동영상 다운로드, 오디오 추출, 파일 일괄 변환.',
    '데스크톱 앱에서 미디어 작업과 출력 형식을 관리하세요. 여기서는 가상 예제로 과정을 살펴볼 수 있습니다.',
    '동영상 다운로드', "내장 동영상 예제를 선택하고 시뮬레이션을 실행해 결과를 확인하세요. 실제 URL은 데스크톱 앱에서 입력합니다.",
    '오디오 추출', "내장 오디오 예제를 선택하고 시뮬레이션을 실행해 결과를 확인하세요.",
    '파일 변환', "내장 파일 예제를 선택하고 시뮬레이션을 실행해 결과를 확인하세요.",
    '사전 설정 작업을 선택하고 모의 계획을 검토하세요. AI 서비스에 연결하지 않습니다.',
    '웹사이트 언어 · 미리보기는 영어와 중국어 지원',
    '예제 선택 → 실행 → 결과 보기', '설치 안내'
  ],
  es: [
    'Descarga vídeos, extrae audio y convierte archivos por lotes.',
    'Gestiona tareas multimedia y formatos de salida en la aplicación de escritorio. Explora el proceso con ejemplos ficticios.',
    'Descargar vídeo', "Elige un vídeo incluido, ejecuta la simulación y ve los resultados. Introduce las URL reales en la aplicación.",
    'Extraer audio', "Elige un ejemplo de audio, ejecuta la simulación y ve los resultados.",
    'Convertir archivos', "Elige un archivo de ejemplo, ejecuta la simulación y ve los resultados.",
    'Elige una tarea predefinida y revisa su plan simulado. No se contacta con servicios de IA.',
    'Idioma del sitio · la vista previa admite inglés y chino',
    'Elegir ejemplo → Ejecutar → Ver resultados', 'Guía de instalación'
  ],
  fr: [
    'Téléchargez des vidéos, extrayez l’audio et convertissez des fichiers par lots.',
    'Gérez les tâches multimédias et les formats de sortie dans l’application de bureau. Découvrez le parcours avec des exemples fictifs.',
    'Télécharger une vidéo', "Choisissez une vidéo intégrée, lancez la simulation et consultez le résultat. Saisissez les URL réelles dans l’application.",
    'Extraire l’audio', "Choisissez un exemple audio, lancez la simulation et consultez le résultat.",
    'Convertir des fichiers', "Choisissez un fichier exemple, lancez la simulation et consultez le résultat.",
    'Choisissez une tâche prédéfinie et examinez son plan simulé. Aucun service d’IA n’est contacté.',
    'Langue du site · aperçu en anglais et en chinois',
    'Choisir un exemple → Exécuter → Voir les résultats', 'Guide d’installation'
  ],
  de: [
    'Videos herunterladen, Audio extrahieren und Dateien stapelweise konvertieren.',
    'Verwalte Medienaufgaben und Ausgabeformate in der Desktop-App. Hier kannst du den Ablauf mit fiktiven Beispielen erkunden.',
    'Video herunterladen', "Wähle ein integriertes Videobeispiel, starte die Simulation und sieh dir das Ergebnis an. Echte URLs gehören in die Desktop-App.",
    'Audio extrahieren', "Wähle ein Audiobeispiel, starte die Simulation und sieh dir das Ergebnis an.",
    'Dateien konvertieren', "Wähle eine Beispieldatei, starte die Simulation und sieh dir das Ergebnis an.",
    'Wähle eine Vorlage und prüfe den simulierten Plan. Es wird kein KI-Dienst kontaktiert.',
    'Website-Sprache · Vorschau auf Englisch und Chinesisch',
    'Beispiel wählen → Ausführen → Ergebnisse ansehen', 'Installationsanleitung'
  ],
  'pt-BR': [
    'Baixe vídeos, extraia áudio e converta arquivos em lote.',
    'Gerencie tarefas de mídia e formatos de saída no aplicativo de desktop. Explore o fluxo com exemplos fictícios.',
    'Baixar vídeo', "Escolha um vídeo integrado, execute a simulação e veja o resultado. Insira URLs reais no aplicativo.",
    'Extrair áudio', "Escolha um exemplo de áudio, execute a simulação e veja o resultado.",
    'Converter arquivos', "Escolha um arquivo de exemplo, execute a simulação e veja o resultado.",
    'Escolha uma tarefa predefinida e revise o plano simulado. Nenhum serviço de IA é contatado.',
    'Idioma do site · prévia em inglês e chinês',
    'Escolher exemplo → Executar → Ver resultados', 'Guia de instalação'
  ],
  it: [
    'Scarica video, estrai audio e converti file in batch.',
    'Gestisci attività multimediali e formati di uscita nell’app desktop. Esplora il flusso con esempi fittizi.',
    'Scarica video', "Scegli un video integrato, esegui la simulazione e guarda il risultato. Inserisci gli URL reali nell’app desktop.",
    'Estrai audio', "Scegli un esempio audio, esegui la simulazione e guarda il risultato.",
    'Converti file', "Scegli un file di esempio, esegui la simulazione e guarda il risultato.",
    'Scegli un’attività predefinita e rivedi il piano simulato. Nessun servizio AI viene contattato.',
    'Lingua del sito · anteprima in inglese e cinese',
    'Scegli esempio → Esegui → Vedi risultati', 'Guida all’installazione'
  ],
  nl: [
    'Download video, haal audio eruit en converteer bestanden in batches.',
    'Beheer mediataken en uitvoerformaten in de desktop-app. Verken de werkwijze met fictieve voorbeelden.',
    'Video downloaden', "Kies een ingebouwd videovoorbeeld, start de simulatie en bekijk het resultaat. Voer echte URL’s in de desktop-app in.",
    'Audio extraheren', "Kies een audiovoorbeeld, start de simulatie en bekijk het resultaat.",
    'Bestanden converteren', "Kies een voorbeeldbestand, start de simulatie en bekijk het resultaat.",
    'Kies een vooraf ingestelde taak en bekijk het gesimuleerde plan. Er wordt geen AI-dienst benaderd.',
    'Websitetaal · voorbeeld in Engels en Chinees',
    'Voorbeeld kiezen → Uitvoeren → Resultaten bekijken', 'Installatiehandleiding'
  ],
  ru: [
    'Скачивайте видео, извлекайте аудио и пакетно преобразуйте файлы.',
    'Управляйте медиазадачами и форматами вывода в настольном приложении. Здесь доступны вымышленные примеры.',
    'Скачать видео', "Выберите встроенный пример видео, запустите симуляцию и посмотрите результат. Реальные URL вводятся в приложении.",
    'Извлечь аудио', "Выберите пример аудио, запустите симуляцию и посмотрите результат.",
    'Преобразовать файлы', "Выберите пример файла, запустите симуляцию и посмотрите результат.",
    'Выберите готовую задачу и проверьте её план. Запросы к ИИ не отправляются.',
    'Язык сайта · пример на английском и китайском',
    'Выбрать пример → Запустить → Смотреть результат', 'Руководство по установке'
  ],
  uk: [
    'Завантажуйте відео, витягуйте аудіо й пакетно перетворюйте файли.',
    'Керуйте медіазавданнями й форматами в настільному застосунку. Тут можна переглянути вигадані приклади.',
    'Завантажити відео', "Виберіть вбудований приклад відео, запустіть симуляцію й перегляньте результат. Справжні URL вводяться в застосунку.",
    'Витягти аудіо', "Виберіть приклад аудіо, запустіть симуляцію й перегляньте результат.",
    'Перетворити файли', "Виберіть приклад файлу, запустіть симуляцію й перегляньте результат.",
    'Виберіть готове завдання й перевірте його план. Запити до ШІ не надсилаються.',
    'Мова сайту · приклад англійською та китайською',
    'Вибрати приклад → Запустити → Переглянути результат', 'Посібник зі встановлення'
  ],
  pl: [
    'Pobieraj filmy, wyodrębniaj dźwięk i konwertuj pliki wsadowo.',
    'Zarządzaj zadaniami i formatami wyjściowymi w aplikacji komputerowej. Poznaj działanie na fikcyjnych przykładach.',
    'Pobierz wideo', "Wybierz wbudowany przykład wideo, uruchom symulację i zobacz wynik. Prawdziwe adresy URL wpisuje się w aplikacji.",
    'Wyodrębnij dźwięk', "Wybierz przykład audio, uruchom symulację i zobacz wynik.",
    'Konwertuj pliki', "Wybierz przykładowy plik, uruchom symulację i zobacz wynik.",
    'Wybierz gotowe zadanie i sprawdź symulowany plan. Usługi AI nie są wywoływane.',
    'Język witryny · podgląd po angielsku i chińsku',
    'Wybierz przykład → Uruchom → Zobacz wyniki', 'Przewodnik instalacji'
  ],
  tr: [
    'Video indirin, ses çıkarın ve dosyaları toplu dönüştürün.',
    'Masaüstü uygulamasında medya görevlerini ve çıktı biçimlerini yönetin. Akışı kurgusal örneklerle keşfedin.',
    'Video indir', "Yerleşik video örneğini seçin, benzetimi çalıştırın ve sonucu görün. Gerçek URL’leri masaüstü uygulamasına girin.",
    'Ses çıkar', "Bir ses örneği seçin, benzetimi çalıştırın ve sonucu görün.",
    'Dosyaları dönüştür', "Bir dosya örneği seçin, benzetimi çalıştırın ve sonucu görün.",
    'Hazır bir görev seçip benzetim planını inceleyin. Yapay zekâ hizmetine bağlanılmaz.',
    'Site dili · önizleme İngilizce ve Çince',
    'Örnek seç → Çalıştır → Sonuçları gör', 'Kurulum kılavuzu'
  ],
  id: [
    'Unduh video, ekstrak audio, dan konversi berkas secara massal.',
    'Kelola tugas media dan format keluaran di aplikasi desktop. Jelajahi alurnya dengan contoh fiktif.',
    'Unduh video', "Pilih contoh video bawaan, jalankan simulasi, dan lihat hasilnya. Masukkan URL nyata di aplikasi desktop.",
    'Ekstrak audio', "Pilih contoh audio, jalankan simulasi, dan lihat hasilnya.",
    'Konversi berkas', "Pilih berkas contoh, jalankan simulasi, dan lihat hasilnya.",
    'Pilih tugas prasetel dan tinjau rencana simulasi. Tidak ada layanan AI yang dihubungi.',
    'Bahasa situs · pratinjau dalam bahasa Inggris dan Tionghoa',
    'Pilih contoh → Jalankan → Lihat hasil', 'Panduan instalasi'
  ],
  vi: [
    'Tải video, trích xuất âm thanh và chuyển đổi tệp hàng loạt.',
    'Quản lý tác vụ và định dạng đầu ra trong ứng dụng máy tính. Khám phá quy trình bằng ví dụ hư cấu.',
    'Tải video', "Chọn video mẫu tích hợp, chạy mô phỏng và xem kết quả. Nhập URL thật trong ứng dụng máy tính.",
    'Trích xuất âm thanh', "Chọn mẫu âm thanh, chạy mô phỏng và xem kết quả.",
    'Chuyển đổi tệp', "Chọn tệp mẫu, chạy mô phỏng và xem kết quả.",
    'Chọn tác vụ có sẵn và xem kế hoạch mô phỏng. Không liên hệ dịch vụ AI.',
    'Ngôn ngữ trang web · bản xem trước bằng tiếng Anh và tiếng Trung',
    'Chọn mẫu → Chạy → Xem kết quả', 'Hướng dẫn cài đặt'
  ],
  ar: [
    'نزّل الفيديو واستخرج الصوت وحوّل الملفات دفعة واحدة.',
    'أدر مهام الوسائط وصيغ الإخراج في تطبيق سطح المكتب. استكشف الخطوات بأمثلة خيالية.',
    'تنزيل فيديو', "اختر مثال فيديو مضمّنًا وشغّل المحاكاة واعرض النتيجة. أدخل الروابط الحقيقية في تطبيق سطح المكتب.",
    'استخراج الصوت', "اختر مثالًا صوتيًا وشغّل المحاكاة واعرض النتيجة.",
    'تحويل الملفات', "اختر ملفًا نموذجيًا وشغّل المحاكاة واعرض النتيجة.",
    'اختر مهمة جاهزة وراجع خطتها المحاكاة. لا يتم الاتصال بخدمات الذكاء الاصطناعي.',
    'لغة الموقع · المعاينة بالإنجليزية والصينية',
    'اختر مثالًا ← شغّل ← اعرض النتائج', 'دليل التثبيت'
  ]
};

export const ux64Copy = Object.fromEntries(
  Object.entries(rows).map(([locale, row]) => {
    if (row.length !== keys.length || row.some(value => !value.trim())) throw new Error('Invalid website guidance');
    return [locale, Object.fromEntries(keys.map((key, index) => [key, row[index]]))];
  })
) as Record<Locale, Record<(typeof keys)[number], string>>;
