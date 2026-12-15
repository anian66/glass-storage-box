/**
 * src/core/domGuards.js — 零依赖 DOM 停泊态与内嵌面板只读谓词（打破 scanner ↔ dockEngine 循环依赖）
 */

export function isElParked(el) {
  if (!el || el.nodeType !== 1) return false;
  return (
    el.classList.contains('st-dock-parked') ||
    el.getAttribute('data-st-dock-parked') === '1' ||
    el.getAttribute('data-st-dock-reparented') === '1'
  );
}

export function hasEmbeddedPopupOrPanel(el) {
  if (!el || el.nodeType !== 1) return false;
  try {
    if (el.querySelector && el.querySelector('[id*="panel" i], [id*="modal" i], [id*="menu" i], [id*="drawer" i], [id*="popup" i], [class*="panel" i], [class*="modal" i], [class*="drawer" i], [class*="popup" i]')) {
      return true;
    }
    const children = el.children;
    if (!children || children.length < 2) return false;
    let interactiveCount = 0;
    let hiddenBlockCount = 0;
    for (let i = 0; i < Math.min(children.length, 20); i++) {
      const ch = children[i];
      if (!ch || ch.nodeType !== 1) continue;
      const tag = (ch.tagName || '').toLowerCase();
      if (tag === 'button' || tag === 'a' || tag === 'input' || ch.getAttribute('role') === 'button') {
        interactiveCount++;
      } else if (tag === 'div' || tag === 'section' || tag === 'aside' || tag === 'nav') {
        const inlineDisp = (ch.style && ch.style.display) || '';
        if (inlineDisp === 'none' || ch.hidden || ch.classList.contains('hidden')) {
          hiddenBlockCount++;
        }
      }
    }
    return interactiveCount >= 1 && hiddenBlockCount >= 1;
  } catch (_) {
    return false;
  }
}
