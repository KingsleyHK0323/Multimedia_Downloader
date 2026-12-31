// OpenAI-Codex_Website_3: in-page sample selection without device access.
type PickerKind = "output" | "files" | "folder" | "urls" | "cookies";
type Choice = { label: string; value: string };

const choices: Record<PickerKind, Choice[]> = {
  output: [
    { label: "Demo / Exports", value: "C:\\Demo\\Exports" },
    { label: "Demo / Archive", value: "C:\\Demo\\Archive" },
  ],
  folder: [{ label: "Demo / Media", value: "C:\\Demo\\Media" }],
  files: [
    { label: "Harbor.mkv", value: "C:\\Demo\\Media\\Harbor.mkv" },
    { label: "Harbor.mov", value: "C:\\Demo\\Media\\Harbor.mov" },
    { label: "Rain.wav", value: "C:\\Demo\\Media\\Rain.wav" },
  ],
  urls: [
    { label: "Harbor", value: "https://media.example.invalid/watch/item-1" },
    { label: "Rain", value: "https://media.example.invalid/watch/item-2" },
    { label: "Night train", value: "https://media.example.invalid/watch/item-3" },
    { label: "Studio playlist", value: "https://media.example.invalid/playlist/studio" },
    { label: "Retry sample", value: "https://media.example.invalid/watch/retry" },
    { label: "Unavailable sample", value: "https://media.example.invalid/watch/unavailable" },
  ],
  cookies: [{ label: "Sample cookies.txt", value: "C:\\Demo\\Samples\\cookies.txt" }],
};

const words = {
  en: { title: "Select a sample", hint: "These choices exist only in the preview.", confirm: "Select", cancel: "Cancel", notice: "External links are disabled in this preview.", close: "Close" },
  tw: { title: "選取示例", hint: "這些選項僅存在於示範中。", confirm: "選取", cancel: "取消", notice: "此示範不會開啟外部連結。", close: "關閉" },
  cn: { title: "选择示例", hint: "这些选项仅存在于演示中。", confirm: "选择", cancel: "取消", notice: "此演示不会打开外部链接。", close: "关闭" },
};

function copy() {
  const lang = document.documentElement.lang.toLowerCase();
  return lang.includes("hant") || lang.includes("tw") ? words.tw :
    lang.includes("hans") || lang.includes("cn") ? words.cn : words.en;
}

function makeDialog(title: string, hint: string) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = document.createElement("dialog");
  dialog.className = "mmdl-demo-picker";
  const style = document.createElement("style");
  style.textContent = `
    .mmdl-demo-picker{box-sizing:border-box;width:min(92vw,28rem);max-height:85vh;overflow:auto;
      border:1px solid #718096;border-radius:12px;padding:20px;background:#fff;color:#18212f;
      font:inherit;box-shadow:0 16px 48px #0005;z-index:1000}
    .dark .mmdl-demo-picker{background:#18181b;color:#fafafa;border-color:#52525b}
    .mmdl-demo-picker::backdrop{background:#0008}
    .mmdl-demo-picker h2{font-size:1.2rem;margin:0 0 8px}
    .mmdl-demo-picker p{font-size:.9rem;margin:0 0 14px}
    .mmdl-demo-picker label{display:flex;align-items:center;gap:10px;padding:9px;border:1px solid #8793a1;
      border-radius:6px;margin:6px 0;overflow-wrap:anywhere;cursor:pointer}
    .mmdl-demo-picker input{accent-color:#4f46e5}
    .mmdl-demo-picker footer{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
    .mmdl-demo-picker button{font:inherit;padding:8px 14px;border:1px solid #718096;border-radius:6px;
      background:transparent;color:inherit;cursor:pointer}
    .mmdl-demo-picker button[value=confirm]{background:#4338ca;color:white;border-color:#4338ca}
    .mmdl-demo-picker :focus-visible{outline:2px solid #6366f1;outline-offset:2px}
  `;
  const heading = document.createElement("h2");
  heading.id = "mmdl-demo-picker-title";
  heading.textContent = title;
  dialog.setAttribute("aria-labelledby", heading.id);
  const description = document.createElement("p");
  description.textContent = hint;
  dialog.append(style, heading, description);
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") event.stopPropagation();
  });
  document.body.append(dialog);
  const cleanup = () => { dialog.remove(); previous?.focus(); };
  return { dialog, cleanup };
}

export function demoPick(kind: PickerKind): Promise<string[]> {
  const t = copy();
  const { dialog, cleanup } = makeDialog(t.title, t.hint);
  const multiple = kind === "files" || kind === "urls";
  const inputs: HTMLInputElement[] = [];
  for (const [index, choice] of choices[kind].entries()) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = multiple ? "checkbox" : "radio";
    input.name = "demo-sample";
    input.checked = index === 0;
    input.value = choice.value;
    inputs.push(input);
    label.append(input, document.createTextNode(choice.label));
    dialog.append(label);
  }
  const footer = document.createElement("footer");
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.textContent = t.cancel;
  const confirm = document.createElement("button");
  confirm.type = "button"; confirm.value = "confirm"; confirm.textContent = t.confirm;
  footer.append(cancel, confirm); dialog.append(footer);
  return new Promise((resolve) => {
    let result: string[] = [];
    cancel.onclick = () => dialog.close();
    confirm.onclick = () => { result = inputs.filter((input) => input.checked).map((input) => input.value); dialog.close(); };
    dialog.addEventListener("close", () => { cleanup(); resolve(result); }, { once: true });
    dialog.showModal();
    inputs[0]?.focus();
  });
}

export function demoNotice(): Promise<void> {
  const t = copy();
  const { dialog, cleanup } = makeDialog(t.close, t.notice);
  const button = document.createElement("button");
  button.type = "button"; button.textContent = t.close;
  button.onclick = () => dialog.close();
  dialog.append(button);
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => { cleanup(); resolve(); }, { once: true });
    dialog.showModal(); button.focus();
  });
}

export function demoFolderFiles(folder: string): string[] {
  return folder === "C:\\Demo\\Media" ? choices.files.map((choice) => choice.value) : [];
}
