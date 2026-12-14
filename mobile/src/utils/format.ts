/** 1240 → "1.240" (milhar com ponto). */
export function formatNumber(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Carga para mostrar: 40 → "40 kg"; null → "corpo". */
export function formatLoad(loadKg: number | null): string {
  return loadKg == null ? 'corpo' : `${formatNumber(loadKg)} kg`;
}

/** Meta do exercício, ex.: "4 × 10 · 40 kg". */
export function formatTarget(sets: number, reps: number, loadKg: number | null): string {
  return `${sets} × ${reps} · ${formatLoad(loadKg)}`;
}

/** Segundos → "38:12" ou "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** "Bom dia", "Boa tarde" ou "Boa noite" pela hora do aparelho. */
export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
