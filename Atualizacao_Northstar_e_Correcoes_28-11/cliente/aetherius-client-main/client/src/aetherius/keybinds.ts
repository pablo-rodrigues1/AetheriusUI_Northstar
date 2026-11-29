import * as sp from "skyrimPlatform";

// Atalhos do Aetherius remapeáveis pelo launcher (Configurações → Atalhos).
// O launcher grava AETHERIUS_KEYBINDS no ambiente do usuário (mesmo caminho do
// AETHERIUS_NOISE_SUPPRESSION), como JSON {ação: scancode DirectInput}. Lido
// uma vez na inicialização; ação ausente, valor inválido ou tecla reservada
// volta ao padrão, e tecla repetida devolve tudo ao padrão.
// TAB é do Tween Menu Overhaul (jogo) e 1–9 (favoritos) do plugin nativo da UI CORE; F1/F2/F6 também
// são capturadas pela página do navegador (bootstrap.js): ficam fixas.
export const KEYBIND_DEFAULTS = {
  voice: 0x2f,      // V   segurar para falar
  voiceRange: 0x16, // U   alcance/volume da voz (sussurro, normal, grito); era N, que é do Helmet Toggle
  interact: 0x2d,   // X   apresentar-se / interagir (SkySocial)
  group: 0x22,      // G   painel do grupo (SkySocial)
  emotes: 0x25,     // K   roda de gestos
  adminPanel: 0x41, // F7  painel da staff
  aid: 0x12,        // E   erguer jogador caído (SkyDeath)
  loot: 0x23,       // H   saquear caído / revistar rendido (SkyDeath, SkyRobbery)
  handsUp: 0x30,    // B   mãos ao alto (SkyRobbery)
  helmet: 0x31,     // N   tirar / pôr o elmo (helmetToggleService)
} as const;

export type KeybindAction = keyof typeof KEYBIND_DEFAULTS;
type Keybinds = Record<KeybindAction, number>;
const ACTIONS = Object.keys(KEYBIND_DEFAULTS) as KeybindAction[];

// Esc, 1–9, TAB, Enter, F1, F2, F6 e F10 (diagnóstico) têm dono fixo.
const RESERVED = new Set<number>([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0f, 0x1c, 0x3b, 0x3c, 0x40, 0x44]);

// scancode DirectInput → [KeyboardEvent.code, nome na tela]. A mesma tabela
// está no launcher (src/keybinds.ts); só estas teclas podem ser escolhidas.
const KEYS: Record<number, [string, string]> = (() => {
  const keys: Record<number, [string, string]> = {
    0x0b: ["Digit0", "0"], 0x0c: ["Minus", "-"], 0x0d: ["Equal", "="], 0x0e: ["Backspace", "Backspace"],
    0x1a: ["BracketLeft", "´"], 0x1b: ["BracketRight", "["], 0x27: ["Semicolon", "Ç"], 0x28: ["Quote", "~"],
    0x29: ["Backquote", "'"], 0x2b: ["Backslash", "]"], 0x33: ["Comma", ","], 0x34: ["Period", "."],
    0x35: ["Slash", ";"], 0x56: ["IntlBackslash", "\\"], 0x73: ["IntlRo", "/"], 0x39: ["Space", "Espaço"],
    0x3a: ["CapsLock", "Caps Lock"], 0x46: ["ScrollLock", "Scroll Lock"],
    0x47: ["Numpad7", "Num 7"], 0x48: ["Numpad8", "Num 8"], 0x49: ["Numpad9", "Num 9"], 0x4a: ["NumpadSubtract", "Num -"],
    0x4b: ["Numpad4", "Num 4"], 0x4c: ["Numpad5", "Num 5"], 0x4d: ["Numpad6", "Num 6"], 0x4e: ["NumpadAdd", "Num +"],
    0x4f: ["Numpad1", "Num 1"], 0x50: ["Numpad2", "Num 2"], 0x51: ["Numpad3", "Num 3"], 0x52: ["Numpad0", "Num 0"],
    0x53: ["NumpadDecimal", "Num ,"], 0x37: ["NumpadMultiply", "Num *"], 0xb5: ["NumpadDivide", "Num /"],
    0x9c: ["NumpadEnter", "Num Enter"], 0x57: ["F11", "F11"], 0x58: ["F12", "F12"],
    0xc7: ["Home", "Home"], 0xc9: ["PageUp", "Page Up"], 0xcf: ["End", "End"], 0xd1: ["PageDown", "Page Down"],
    0xd2: ["Insert", "Insert"], 0xd3: ["Delete", "Delete"], 0xc8: ["ArrowUp", "↑"], 0xd0: ["ArrowDown", "↓"],
    0xcb: ["ArrowLeft", "←"], 0xcd: ["ArrowRight", "→"],
    0x2a: ["ShiftLeft", "Shift"], 0x36: ["ShiftRight", "Shift dir."], 0x1d: ["ControlLeft", "Ctrl"],
    0x9d: ["ControlRight", "Ctrl dir."], 0x38: ["AltLeft", "Alt"], 0xb8: ["AltRight", "Alt Gr"],
  };
  const row = (letters: string, first: number) =>
    letters.split("").forEach((c, i) => keys[first + i] = [`Key${c}`, c]);
  row("QWERTYUIOP", 0x10);
  row("ASDFGHJKL", 0x1e);
  row("ZXCVBNM", 0x2c);
  for (let i = 0; i < 10; i++) keys[0x3b + i] = [`F${i + 1}`, `F${i + 1}`];
  // Botões do mouse (Input Script do SKSE: 256 + índice do DirectInput). Esquerdo (256) e direito
  // (257) são ataque e ficam de fora; não têm KeyboardEvent.code, então a página não os trata.
  keys[258] = ["", "Botão do meio"]; keys[259] = ["", "Mouse lateral 1"]; keys[260] = ["", "Mouse lateral 2"];
  keys[261] = ["", "Mouse botão 5"]; keys[262] = ["", "Mouse botão 6"]; keys[263] = ["", "Mouse botão 7"];
  return keys;
})();

// Atalhos em botões do mouse: o KeyboardEventsService também acompanha esses (ver lá).
export const MOUSE_FIRST = 256;

export const keyLabel = (code: number): string => KEYS[code]?.[1] ?? `Tecla ${code}`;
// Mouse vira "Mouse<scancode>" para a página comparar com MouseEvent.button (ver emotes.js).
export const keyDomCode = (code: number): string => code >= MOUSE_FIRST && KEYS[code] ? `Mouse${code}` : KEYS[code]?.[0] ?? "";

const readEnv = (): unknown => {
  try {
    const proc = (globalThis as any).process;
    const raw = proc && proc.env ? proc.env["AETHERIUS_KEYBINDS"] : undefined;
    return raw ? JSON.parse(String(raw)) : null;
  } catch {
    return null;
  }
};

const resolve = (): Keybinds => {
  const result = { ...KEYBIND_DEFAULTS } as Keybinds;
  const custom = readEnv();
  if (!custom || typeof custom !== "object") return result;
  ACTIONS.forEach((action) => {
    const value = (custom as Record<string, unknown>)[action];
    if (typeof value === "number" && KEYS[value] && !RESERVED.has(value)) result[action] = value;
  });
  const codes = ACTIONS.map((action) => result[action]);
  if (new Set(codes).size !== codes.length) return { ...KEYBIND_DEFAULTS } as Keybinds;
  return result;
};

const KEYBINDS = resolve();

export const keybind = (action: KeybindAction): number => KEYBINDS[action];
export const mouseKeybinds = (): number[] => ACTIONS.map((action) => KEYBINDS[action]).filter((code) => code >= MOUSE_FIRST);

// Scripts que o servidor manda ao cliente (SkySocial) leem de sp.storage.
export const publishKeybinds = (): void => {
  try { (sp.storage as any).aetheriusKeybinds = { ...KEYBINDS }; } catch { /* storage indisponível */ }
};

// Para as páginas do navegador: nomes (dicas na tela) e KeyboardEvent.code
// (atalho tratado pela própria página quando ela está com foco, ex. F7).
export const keybindPageScript = (): string => {
  const labels: Record<string, string> = {};
  const codes: Record<string, string> = {};
  ACTIONS.forEach((action) => { labels[action] = keyLabel(KEYBINDS[action]); codes[action] = keyDomCode(KEYBINDS[action]); });
  return `window.__aetheriusKeyLabels=${JSON.stringify(labels)};window.__aetheriusKeyCodes=${JSON.stringify(codes)};`;
};
