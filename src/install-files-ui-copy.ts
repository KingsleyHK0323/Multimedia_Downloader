// OpenAI-Codex: accessible loading and pagination labels for the installation reference.
import type { Locale } from "./messages";

type UiCopy = { loading: string; loadFailed: string; results: string; previous: string; next: string };
export const installFilesUi: Record<Locale, UiCopy> = {
  en: { loading: "Loading reference…", loadFailed: "The reference could not be loaded.", results: "Results", previous: "Previous", next: "Next" },
  "zh-Hant": { loading: "正在載入清單…", loadFailed: "無法載入清單。", results: "搜尋結果", previous: "上一頁", next: "下一頁" },
  "zh-Hans": { loading: "正在加载清单…", loadFailed: "无法加载清单。", results: "搜索结果", previous: "上一页", next: "下一页" },
  ja: { loading: "一覧を読み込み中…", loadFailed: "一覧を読み込めませんでした。", results: "検索結果", previous: "前へ", next: "次へ" },
  ko: { loading: "목록을 불러오는 중…", loadFailed: "목록을 불러올 수 없습니다.", results: "검색 결과", previous: "이전", next: "다음" },
  es: { loading: "Cargando la lista…", loadFailed: "No se pudo cargar la lista.", results: "Resultados", previous: "Anterior", next: "Siguiente" },
  fr: { loading: "Chargement de la liste…", loadFailed: "Impossible de charger la liste.", results: "Résultats", previous: "Précédent", next: "Suivant" },
  de: { loading: "Liste wird geladen…", loadFailed: "Die Liste konnte nicht geladen werden.", results: "Ergebnisse", previous: "Zurück", next: "Weiter" },
  "pt-BR": { loading: "Carregando a lista…", loadFailed: "Não foi possível carregar a lista.", results: "Resultados", previous: "Anterior", next: "Próxima" },
  it: { loading: "Caricamento dell’elenco…", loadFailed: "Impossibile caricare l’elenco.", results: "Risultati", previous: "Precedente", next: "Successivo" },
  nl: { loading: "Lijst wordt geladen…", loadFailed: "De lijst kon niet worden geladen.", results: "Resultaten", previous: "Vorige", next: "Volgende" },
  ru: { loading: "Загрузка списка…", loadFailed: "Не удалось загрузить список.", results: "Результаты", previous: "Назад", next: "Далее" },
  uk: { loading: "Завантаження списку…", loadFailed: "Не вдалося завантажити список.", results: "Результати", previous: "Назад", next: "Далі" },
  pl: { loading: "Ładowanie listy…", loadFailed: "Nie udało się wczytać listy.", results: "Wyniki", previous: "Poprzednia", next: "Następna" },
  tr: { loading: "Liste yükleniyor…", loadFailed: "Liste yüklenemedi.", results: "Sonuçlar", previous: "Önceki", next: "Sonraki" },
  id: { loading: "Memuat daftar…", loadFailed: "Daftar tidak dapat dimuat.", results: "Hasil", previous: "Sebelumnya", next: "Berikutnya" },
  vi: { loading: "Đang tải danh sách…", loadFailed: "Không thể tải danh sách.", results: "Kết quả", previous: "Trước", next: "Tiếp" },
  ar: { loading: "جارٍ تحميل القائمة…", loadFailed: "تعذر تحميل القائمة.", results: "النتائج", previous: "السابق", next: "التالي" },
};
