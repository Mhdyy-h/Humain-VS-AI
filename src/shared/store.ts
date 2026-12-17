// Le stockage peut être bloqué (navigation privée) : les jeux marchent quand même.
export function load(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* tant pis */ }
}
export const bestOf = (game: string) => Number(load(`${game}.best`)) || 0;
