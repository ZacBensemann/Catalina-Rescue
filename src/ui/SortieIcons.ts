// The gaps in each silhouette show the button beneath, including its selected state.
const glyphs = new Map<string, string>([
  ['run', `
    <circle cx="12" cy="12" r="9.75" stroke="currentColor" fill="none" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="5.25" stroke="currentColor" fill="none" stroke-width="1.5"/>
    <path d="M9 2h6l-1.5 5h-3zM9 22h6l-1.5-5h-3zM2 9v6l5-1.5v-3zM22 9v6l-5-1.5v-3z"/>`],
  ['dogfight', `
    <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M11 1h2v7h-2zM11 16h2v7h-2zM1 11h7v2H1zM16 11h7v2h-7zM12 9.5l2.5 2.5-2.5 2.5L9.5 12z"/>`],
  ['free', `
    <path d="M12 1c1.2 0 2 1.8 2 4v2l7.5 1.5Q23 9 23 10v2l-9.3-.2-.7 6.1 3.5 1.3.5 2.3-4-.5-1 2-1-2-4 .5.5-2.3 3.5-1.3-.7-6.1L1 12v-2q0-1 1.5-1.5L10 7V5c0-2.2.8-4 2-4z"/>`],
  ['circuit', `
    <path d="M3 2h2v20H3z"/>
    <path fill-rule="evenodd" d="M4 2h18v14H4zM5 3v4h4V3zM13 3v4h4V3zM9 7v4h4V7zM17 7v4h4V7zM5 11v4h4v-4zM13 11v4h4v-4z"/>`],
  ['tasman', `
    <path fill-rule="evenodd" d="M1 17 10 2l5 8 2.5-3L23 17zM10 6l-3.5 6 3.5-1.5 3.5 1.5z"/>
    <path d="M2 19h20l-1 2H3z"/>`],
  ['launch', `
    <path d="M21.8 2.2c.8.8-.1 3-1.6 4.5l-4 3.9 2.1 8.9-2.1 2.1-4.7-6.9-4.1 3.5.2 3.2-1.5 1.4-1.8-3.1-3.1-1.8 1.4-1.5 3.2.2 3.5-4.1-6.9-4.7 2.1-2.1 8.9 2.1 3.9-4c1.5-1.5 3.7-2.4 4.5-1.6z"/>`],
]);

export function sortieIcon(id: string): string {
  const glyph = glyphs.get(id);
  return glyph
    ? `<svg class="sortie-icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" focusable="false">${glyph}</svg>`
    : '';
}
