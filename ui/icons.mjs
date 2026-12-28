// SIDiver monochrome line icon set — 24px grid, 1.7 stroke, round caps.
// The brand mark (canopy + pilot dot) matches assets/icon.svg.
const paths = {
  back: '<path d="M14.5 5.5 8 12l6.5 6.5M8 12h11.5"/>',
  next: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  logo:
    '<path fill="currentColor" stroke="none" d="M3.2 12.1c2.7-4.4 7.3-6.6 12.1-5.9 3.5.5 6.1 2.6 7.5 6.1-2.6-1.4-4.9-.9-6.3 1.3-1.8-2.2-5.4-2.3-8.5-.4-1.7-1-3.3-1.4-4.8-1.1Z"/><circle cx="12.55" cy="16.35" r="1.55" fill="currentColor" stroke="none"/>',
  display:
    '<rect x="3" y="4.5" width="18" height="12.5" rx="2.2"/><path d="M8.5 20.5h7M12 17v3.5"/>',
  ridge: '<path d="m2 19 7.2-12.4 4 6.8 2.3-3.4L21.5 19H2ZM7.6 11.4l2.6 1.7 1.7-2.5"/>',
  reset: '<path d="M4 5.5v5h5M4.6 10.3a8 8 0 1 1 1.6 7.4"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 8.6l6.2-.9L12 3Z"/>',
  mic: '<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  up: '<path d="M12 20V4.5M5.5 11 12 4.5 18.5 11"/>',
  single: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none"/>',
  dual: '<circle cx="8.5" cy="12" r="6.3"/><circle cx="15.5" cy="12" r="6.3"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" stroke="none"/>',
  circle: '<path d="M15.8 4.6c-5.6-.9-12.8 3.7-12.8 9.2 0 3.7 3.6 5.6 7.4 5.6 5.5 0 10.9-4.6 10.9-9.3 0-3.7-6.3-5.5-9.9-1.8"/>',
  type: '<path d="M4.5 8V5h15v3M12 5v14m-2.8 0h5.6"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.2m0 14.6v2.2M2.5 12h2.2m14.6 0h2.2M5.3 5.3l1.6 1.6m10.2 10.2 1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  pointer:
    '<path d="M4 3 20 11.6c.7.4.5 1.4-.3 1.5l-6 1-2.7 5.5c-.3.7-1.3.6-1.6-.1Z" fill="currentColor" stroke="white" stroke-width="1.2"/>',
  cursor:
    '<path d="M4.4 3.3 20 11.5c.7.4.5 1.4-.3 1.5l-5.8.9-2.6 5.4c-.3.7-1.3.6-1.6-.1L4 4.6c-.2-.7.2-1.5.4-1.3Z" fill="currentColor" stroke="none"/>',
  tune: '<path d="M3.5 7.5h3.2m4 0h9.8M3.5 16.5h9m3.8 0h4.2"/><circle cx="8.8" cy="7.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/>',
  eraser:
    '<path d="m4 13.5 9.4-9.4a1.8 1.8 0 0 1 2.6 0l3.9 3.9a1.8 1.8 0 0 1 0 2.6l-7.6 7.6H8.6L4 14.6a1.8 1.8 0 0 1 0-2.6ZM8.4 9.6l7 6.8M11.5 19.5h8"/>',
  play: '<path d="M7.5 5v14l11-7Z" fill="currentColor" stroke-linejoin="round"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  drag: '<path stroke-width="2.6" d="M8.5 6h.01M15.5 6h.01M8.5 12h.01M15.5 12h.01M8.5 18h.01M15.5 18h.01"/>',
  list: '<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
  save: '<path d="M5 4h10.5L19 7.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 4v5h7V4M8 20v-6.5h8V20"/>',
}
export function icons() {
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
      paths[el.dataset.icon] +
      '</svg>'
  }
}