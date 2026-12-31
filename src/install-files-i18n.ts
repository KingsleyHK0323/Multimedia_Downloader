// OpenAI-Codex: localized installation file guide.
import type { Locale } from "./messages";

const textKeys = [
  "title", "intro", "back", "search", "searchHint", "platform", "format",
  "version", "locationKind", "visibility", "lifecycle", "purpose", "verification",
  "sources", "copy", "copied", "copyFailed", "empty", "all", "path", "scopeNote",
] as const;
const platformKeys = ["windows", "macos", "linux"] as const;
const formatKeys = ["exe", "msi", "dmg", "deb", "rpm", "appimage"] as const;
const versionKeys = ["4.3.30", "4.3.31"] as const;
const locationKeys = ["default", "custom", "dynamic"] as const;
const visibilityKeys = ["visible", "hidden", "variable"] as const;
const lifecycleKeys = ["installed", "runtime"] as const;
const purposeKeys = ["application", "configuration", "cache", "logs", "data", "shortcut", "other"] as const;
const verificationKeys = ["verified", "documented", "unverified"] as const;

type Labels<K extends readonly string[]> = { [I in keyof K]: string };
type LabelMap<K extends readonly string[]> = Record<K[number], string>;

export type InstallFilesCopy = LabelMap<typeof textKeys> & {
  platforms: LabelMap<typeof platformKeys>;
  formats: LabelMap<typeof formatKeys>;
  versions: LabelMap<typeof versionKeys>;
  locationKinds: LabelMap<typeof locationKeys>;
  visibilities: LabelMap<typeof visibilityKeys>;
  lifecycles: LabelMap<typeof lifecycleKeys>;
  purposes: LabelMap<typeof purposeKeys>;
  verifications: LabelMap<typeof verificationKeys>;
};

function labels<K extends readonly string[]>(keys: K, values: Labels<K>): LabelMap<K> {
  return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as LabelMap<K>;
}

function copy(
  text: Labels<typeof textKeys>,
  platforms: Labels<typeof platformKeys>,
  formats: Labels<typeof formatKeys>,
  versions: Labels<typeof versionKeys>,
  locations: Labels<typeof locationKeys>,
  visibilities: Labels<typeof visibilityKeys>,
  lifecycles: Labels<typeof lifecycleKeys>,
  purposes: Labels<typeof purposeKeys>,
  verifications: Labels<typeof verificationKeys>,
): InstallFilesCopy {
  return {
    ...labels(textKeys, text),
    platforms: labels(platformKeys, platforms), formats: labels(formatKeys, formats),
    versions: labels(versionKeys, versions), locationKinds: labels(locationKeys, locations),
    visibilities: labels(visibilityKeys, visibilities), lifecycles: labels(lifecycleKeys, lifecycles),
    purposes: labels(purposeKeys, purposes), verifications: labels(verificationKeys, verifications),
  };
}

export const installFilesCopy: Record<Locale, InstallFilesCopy> = {
  en: copy(
    ["Installation files", "Find documented files and locations used by Multimedia Downloader.", "Back", "Search", "Search paths or purposes", "Platform", "Format", "Version", "Location type", "Visibility", "Lifecycle", "Purpose", "Verification", "Sources", "Copy path", "Copied", "Could not copy", "No matching files", "All", "Path", "Locations can depend on installation choices and environment. Dynamic paths may vary. This guide lists only sourced entries, does not scan your computer, and cannot guarantee every operating system artifact is listed."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Default", "Custom", "Dynamic"], ["Visible", "Hidden", "Varies"], ["Installed", "Runtime"],
    ["Application", "Configuration", "Cache", "Logs", "Data", "Shortcut", "Other"], ["Verified", "Documented", "Unverified"],
  ),
  "zh-Hant": copy(
    ["安裝後檔案", "查閱 Multimedia Downloader 有來源記載的檔案與位置。", "返回", "搜尋", "搜尋路徑或用途", "平台", "格式", "版本", "位置類型", "可見性", "生命週期", "用途", "驗證狀態", "來源", "複製路徑", "已複製", "無法複製", "沒有符合的檔案", "全部", "路徑", "位置可能取決於安裝選項及環境，動態路徑亦可能改變。本指南僅列有來源的項目，不會掃描電腦，無法保證列盡作業系統產物。"],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["預設", "自訂", "動態"], ["可見", "隱藏", "視環境而定"], ["已安裝", "執行期間"],
    ["應用程式", "設定", "快取", "日誌", "資料", "捷徑", "其他"], ["已驗證", "有文件記載", "未驗證"],
  ),
  "zh-Hans": copy(
    ["安装后文件", "查看 Multimedia Downloader 有来源记载的文件和位置。", "返回", "搜索", "搜索路径或用途", "平台", "格式", "版本", "位置类型", "可见性", "生命周期", "用途", "验证状态", "来源", "复制路径", "已复制", "无法复制", "没有匹配的文件", "全部", "路径", "位置可能取决于安装选项和环境，动态路径也可能变化。本指南仅列有来源的项目，不会扫描电脑，无法保证列尽操作系统产物。"],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["默认", "自定义", "动态"], ["可见", "隐藏", "视环境而定"], ["已安装", "运行期间"],
    ["应用程序", "配置", "缓存", "日志", "数据", "快捷方式", "其他"], ["已验证", "有文档记载", "未验证"],
  ),
  ja: copy(
    ["インストール後のファイル", "Multimedia Downloader の資料に記載されたファイルと場所を確認します。", "戻る", "検索", "パスまたは用途を検索", "プラットフォーム", "形式", "バージョン", "場所の種類", "表示状態", "ライフサイクル", "用途", "検証状況", "出典", "パスをコピー", "コピーしました", "コピーできませんでした", "一致するファイルはありません", "すべて", "パス", "場所はインストール設定や環境に依存し、動的なパスは変わる場合があります。出典のある項目のみを掲載しています。端末のスキャンは行わず、OS の生成物をすべて網羅する保証はありません。"],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["既定", "カスタム", "動的"], ["表示", "非表示", "環境による"], ["インストール済み", "実行時"],
    ["アプリケーション", "設定", "キャッシュ", "ログ", "データ", "ショートカット", "その他"], ["検証済み", "文書に記載", "未検証"],
  ),
  ko: copy(
    ["설치 후 파일", "Multimedia Downloader의 출처가 있는 파일과 위치를 확인합니다.", "뒤로", "검색", "경로 또는 용도 검색", "플랫폼", "형식", "버전", "위치 유형", "표시 여부", "수명 주기", "용도", "검증 상태", "출처", "경로 복사", "복사됨", "복사할 수 없음", "일치하는 파일 없음", "전체", "경로", "위치는 설치 선택과 환경에 따라 달라지며 동적 경로도 바뀔 수 있습니다. 출처가 있는 항목만 표시합니다. 컴퓨터를 검사하지 않으며 모든 운영 체제 생성물을 포함한다고 보장할 수 없습니다."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["기본값", "사용자 지정", "동적"], ["표시", "숨김", "환경에 따라 다름"], ["설치됨", "실행 중"],
    ["애플리케이션", "설정", "캐시", "로그", "데이터", "바로 가기", "기타"], ["검증됨", "문서화됨", "미검증"],
  ),
  es: copy(
    ["Archivos de instalación", "Consulta archivos y ubicaciones de Multimedia Downloader con fuentes disponibles.", "Volver", "Buscar", "Buscar rutas o usos", "Plataforma", "Formato", "Versión", "Tipo de ubicación", "Visibilidad", "Ciclo de vida", "Uso", "Verificación", "Fuentes", "Copiar ruta", "Copiada", "No se pudo copiar", "No hay archivos coincidentes", "Todos", "Ruta", "Las ubicaciones dependen de las opciones y del entorno. Las rutas dinámicas pueden variar. Solo se incluyen entradas con fuentes. No se analiza el equipo ni se garantiza una lista completa de los archivos del sistema operativo."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Predeterminada", "Personalizada", "Dinámica"], ["Visible", "Oculta", "Variable"], ["Instalado", "En ejecución"],
    ["Aplicación", "Configuración", "Caché", "Registros", "Datos", "Acceso directo", "Otro"], ["Verificado", "Documentado", "Sin verificar"],
  ),
  fr: copy(
    ["Fichiers d’installation", "Consultez les fichiers et emplacements de Multimedia Downloader accompagnés de sources.", "Retour", "Rechercher", "Rechercher des chemins ou usages", "Plateforme", "Format", "Version", "Type d’emplacement", "Visibilité", "Cycle de vie", "Usage", "Vérification", "Sources", "Copier le chemin", "Copié", "Copie impossible", "Aucun fichier correspondant", "Tous", "Chemin", "Les emplacements dépendent des choix d’installation et de l’environnement. Les chemins dynamiques peuvent varier. Seules les entrées sourcées sont présentées. Aucun ordinateur n’est analysé et l’exhaustivité des fichiers du système n’est pas garantie."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Par défaut", "Personnalisé", "Dynamique"], ["Visible", "Masqué", "Variable"], ["Installé", "À l’exécution"],
    ["Application", "Configuration", "Cache", "Journaux", "Données", "Raccourci", "Autre"], ["Vérifié", "Documenté", "Non vérifié"],
  ),
  de: copy(
    ["Installationsdateien", "Dokumentierte Dateien und Speicherorte von Multimedia Downloader ansehen.", "Zurück", "Suchen", "Pfade oder Zwecke suchen", "Plattform", "Format", "Version", "Ortstyp", "Sichtbarkeit", "Lebenszyklus", "Zweck", "Prüfstatus", "Quellen", "Pfad kopieren", "Kopiert", "Kopieren fehlgeschlagen", "Keine passenden Dateien", "Alle", "Pfad", "Speicherorte hängen von Installationswahl und Umgebung ab. Dynamische Pfade können variieren. Nur belegte Einträge werden aufgeführt. Der Computer wird nicht durchsucht und eine vollständige Liste der Betriebssystemdateien ist nicht garantiert."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Standard", "Benutzerdefiniert", "Dynamisch"], ["Sichtbar", "Ausgeblendet", "Variabel"], ["Installiert", "Zur Laufzeit"],
    ["Anwendung", "Konfiguration", "Cache", "Protokolle", "Daten", "Verknüpfung", "Sonstiges"], ["Verifiziert", "Dokumentiert", "Ungeprüft"],
  ),
  "pt-BR": copy(
    ["Arquivos de instalação", "Consulte arquivos e locais do Multimedia Downloader com fontes disponíveis.", "Voltar", "Pesquisar", "Pesquisar caminhos ou usos", "Plataforma", "Formato", "Versão", "Tipo de local", "Visibilidade", "Ciclo de vida", "Finalidade", "Verificação", "Fontes", "Copiar caminho", "Copiado", "Não foi possível copiar", "Nenhum arquivo correspondente", "Todos", "Caminho", "Os locais dependem das opções de instalação e do ambiente. Caminhos dinâmicos podem variar. Apenas itens com fontes são listados. O computador não é examinado e não há garantia de listar todos os arquivos do sistema operacional."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Padrão", "Personalizado", "Dinâmico"], ["Visível", "Oculto", "Variável"], ["Instalado", "Em execução"],
    ["Aplicativo", "Configuração", "Cache", "Logs", "Dados", "Atalho", "Outro"], ["Verificado", "Documentado", "Não verificado"],
  ),
  it: copy(
    ["File di installazione", "Consulta i file e i percorsi di Multimedia Downloader corredati da fonti.", "Indietro", "Cerca", "Cerca percorsi o utilizzi", "Piattaforma", "Formato", "Versione", "Tipo di posizione", "Visibilità", "Ciclo di vita", "Scopo", "Verifica", "Fonti", "Copia percorso", "Copiato", "Impossibile copiare", "Nessun file corrispondente", "Tutti", "Percorso", "Le posizioni dipendono dalle scelte di installazione e dall’ambiente. I percorsi dinamici possono variare. Sono elencate solo voci con fonti. Il computer non viene analizzato e non è garantito un elenco completo dei file del sistema operativo."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Predefinita", "Personalizzata", "Dinamica"], ["Visibile", "Nascosta", "Variabile"], ["Installato", "In esecuzione"],
    ["Applicazione", "Configurazione", "Cache", "Registri", "Dati", "Collegamento", "Altro"], ["Verificato", "Documentato", "Non verificato"],
  ),
  nl: copy(
    ["Installatiebestanden", "Bekijk bestanden en locaties van Multimedia Downloader met bronvermelding.", "Terug", "Zoeken", "Zoek paden of doelen", "Platform", "Formaat", "Versie", "Locatietype", "Zichtbaarheid", "Levenscyclus", "Doel", "Verificatie", "Bronnen", "Pad kopiëren", "Gekopieerd", "Kopiëren mislukt", "Geen overeenkomende bestanden", "Alle", "Pad", "Locaties hangen af van installatiekeuzes en de omgeving. Dynamische paden kunnen variëren. Alleen items met bronnen worden vermeld. De computer wordt niet gescand en volledigheid van besturingssysteembestanden is niet gegarandeerd."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Standaard", "Aangepast", "Dynamisch"], ["Zichtbaar", "Verborgen", "Variabel"], ["Geïnstalleerd", "Tijdens uitvoering"],
    ["Toepassing", "Configuratie", "Cache", "Logboeken", "Gegevens", "Snelkoppeling", "Overig"], ["Geverifieerd", "Gedocumenteerd", "Niet geverifieerd"],
  ),
  ru: copy(
    ["Файлы установки", "Просмотрите файлы и расположения Multimedia Downloader с указанием источников.", "Назад", "Поиск", "Поиск путей или назначений", "Платформа", "Формат", "Версия", "Тип расположения", "Видимость", "Жизненный цикл", "Назначение", "Проверка", "Источники", "Копировать путь", "Скопировано", "Не удалось скопировать", "Нет подходящих файлов", "Все", "Путь", "Расположение зависит от выбора при установке и среды. Динамические пути могут меняться. Приведены только сведения с источниками. Компьютер не сканируется, полнота списка файлов ОС не гарантируется."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["По умолчанию", "Пользовательское", "Динамическое"], ["Видимый", "Скрытый", "Переменный"], ["Установлен", "При выполнении"],
    ["Приложение", "Настройки", "Кэш", "Журналы", "Данные", "Ярлык", "Другое"], ["Проверено", "Документировано", "Не проверено"],
  ),
  uk: copy(
    ["Файли встановлення", "Перегляньте файли й розташування Multimedia Downloader із джерелами.", "Назад", "Пошук", "Пошук шляхів або призначень", "Платформа", "Формат", "Версія", "Тип розташування", "Видимість", "Життєвий цикл", "Призначення", "Перевірка", "Джерела", "Копіювати шлях", "Скопійовано", "Не вдалося скопіювати", "Немає відповідних файлів", "Усі", "Шлях", "Розташування залежать від вибору під час встановлення та середовища. Динамічні шляхи можуть змінюватися. Наведено лише записи з джерелами. Комп’ютер не сканується, повнота переліку файлів ОС не гарантується."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Типове", "Власне", "Динамічне"], ["Видимий", "Прихований", "Змінний"], ["Встановлено", "Під час виконання"],
    ["Застосунок", "Налаштування", "Кеш", "Журнали", "Дані", "Ярлик", "Інше"], ["Перевірено", "Задокументовано", "Не перевірено"],
  ),
  pl: copy(
    ["Pliki instalacji", "Sprawdź pliki i lokalizacje Multimedia Downloader wraz ze źródłami.", "Wstecz", "Szukaj", "Szukaj ścieżek lub zastosowań", "Platforma", "Format", "Wersja", "Typ lokalizacji", "Widoczność", "Cykl życia", "Przeznaczenie", "Weryfikacja", "Źródła", "Kopiuj ścieżkę", "Skopiowano", "Nie udało się skopiować", "Brak pasujących plików", "Wszystkie", "Ścieżka", "Lokalizacje zależą od wyborów instalacji i środowiska. Dynamiczne ścieżki mogą się zmieniać. Uwzględniono tylko pozycje ze źródłami. Komputer nie jest skanowany, a kompletność listy plików systemu nie jest gwarantowana."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Domyślna", "Niestandardowa", "Dynamiczna"], ["Widoczny", "Ukryty", "Zmienny"], ["Zainstalowany", "Podczas działania"],
    ["Aplikacja", "Konfiguracja", "Pamięć podręczna", "Dzienniki", "Dane", "Skrót", "Inne"], ["Zweryfikowano", "Udokumentowano", "Niezweryfikowane"],
  ),
  tr: copy(
    ["Kurulum dosyaları", "Multimedia Downloader için kaynakları belirtilen dosya ve konumları inceleyin.", "Geri", "Ara", "Yol veya amaç ara", "Platform", "Biçim", "Sürüm", "Konum türü", "Görünürlük", "Yaşam döngüsü", "Amaç", "Doğrulama", "Kaynaklar", "Yolu kopyala", "Kopyalandı", "Kopyalanamadı", "Eşleşen dosya yok", "Tümü", "Yol", "Konumlar kurulum seçimlerine ve ortama bağlıdır. Dinamik yollar değişebilir. Yalnızca kaynaklı kayıtlar listelenir. Bilgisayar taranmaz ve tüm işletim sistemi dosyalarının listelendiği garanti edilmez."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Varsayılan", "Özel", "Dinamik"], ["Görünür", "Gizli", "Değişken"], ["Kurulu", "Çalışma zamanı"],
    ["Uygulama", "Yapılandırma", "Önbellek", "Günlükler", "Veri", "Kısayol", "Diğer"], ["Doğrulandı", "Belgelenmiş", "Doğrulanmadı"],
  ),
  id: copy(
    ["Berkas instalasi", "Lihat berkas dan lokasi Multimedia Downloader yang memiliki sumber.", "Kembali", "Cari", "Cari jalur atau kegunaan", "Platform", "Format", "Versi", "Jenis lokasi", "Visibilitas", "Siklus hidup", "Kegunaan", "Verifikasi", "Sumber", "Salin jalur", "Disalin", "Gagal menyalin", "Tidak ada berkas yang cocok", "Semua", "Jalur", "Lokasi bergantung pada pilihan instalasi dan lingkungan. Jalur dinamis dapat berubah. Hanya entri bersumber yang dicantumkan. Komputer tidak dipindai dan kelengkapan daftar berkas sistem operasi tidak dijamin."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Bawaan", "Kustom", "Dinamis"], ["Terlihat", "Tersembunyi", "Bervariasi"], ["Terpasang", "Saat berjalan"],
    ["Aplikasi", "Konfigurasi", "Tembolok", "Log", "Data", "Pintasan", "Lainnya"], ["Terverifikasi", "Terdokumentasi", "Belum diverifikasi"],
  ),
  vi: copy(
    ["Tệp cài đặt", "Xem tệp và vị trí của Multimedia Downloader có nguồn tham chiếu.", "Quay lại", "Tìm kiếm", "Tìm đường dẫn hoặc mục đích", "Nền tảng", "Định dạng", "Phiên bản", "Loại vị trí", "Hiển thị", "Vòng đời", "Mục đích", "Xác minh", "Nguồn", "Sao chép đường dẫn", "Đã sao chép", "Không thể sao chép", "Không có tệp phù hợp", "Tất cả", "Đường dẫn", "Vị trí phụ thuộc vào lựa chọn cài đặt và môi trường. Đường dẫn động có thể thay đổi. Chỉ liệt kê mục có nguồn. Trang không quét máy tính và không bảo đảm liệt kê đủ mọi tệp của hệ điều hành."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["Mặc định", "Tùy chỉnh", "Động"], ["Hiển thị", "Ẩn", "Thay đổi"], ["Đã cài đặt", "Khi chạy"],
    ["Ứng dụng", "Cấu hình", "Bộ nhớ đệm", "Nhật ký", "Dữ liệu", "Lối tắt", "Khác"], ["Đã xác minh", "Có tài liệu", "Chưa xác minh"],
  ),
  ar: copy(
    ["ملفات التثبيت", "اطّلع على ملفات Multimedia Downloader ومواقعها التي تتوفر لها مصادر.", "رجوع", "بحث", "ابحث عن المسارات أو الأغراض", "المنصة", "التنسيق", "الإصدار", "نوع الموقع", "إمكانية الظهور", "دورة الحياة", "الغرض", "التحقق", "المصادر", "نسخ المسار", "تم النسخ", "تعذر النسخ", "لا توجد ملفات مطابقة", "الكل", "المسار", "تعتمد المواقع على خيارات التثبيت والبيئة، وقد تتغير المسارات الديناميكية. تُعرض العناصر ذات المصادر فقط. لا تفحص الصفحة جهازك ولا تضمن حصر جميع ملفات نظام التشغيل."],
    ["Windows", "macOS", "Linux"], ["EXE", "MSI", "DMG", "DEB", "RPM", "AppImage"], ["4.3.30", "4.3.31"],
    ["افتراضي", "مخصص", "ديناميكي"], ["ظاهر", "مخفي", "متغير"], ["مثبت", "أثناء التشغيل"],
    ["التطبيق", "الإعدادات", "ذاكرة التخزين المؤقت", "السجلات", "البيانات", "اختصار", "أخرى"], ["تم التحقق", "موثق", "غير متحقق"],
  ),
};
