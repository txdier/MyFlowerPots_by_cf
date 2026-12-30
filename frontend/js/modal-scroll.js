// Mark the outer layer (including its backdrop) with data-modal-layer.
// Vue transitions, teleports and nested dialogs keep the lock until the last layer leaves.
(() => {
    const layer = '[data-modal-layer]';
    const active = '[data-modal-layer]:not([hidden], [aria-hidden="true"], dialog:not([open]))';
    const root = document.documentElement;
    let saved = null;
    let lastY = 0;

    function start(event) {
        if (event.touches.length === 1) lastY = event.touches[0].clientY;
    }

    // On iOS a swipe at either edge can otherwise scroll the underlying viewport.
    // Keep taps, pinch gestures and JS gallery handlers intact.
    function move(event) {
        if (!event.cancelable || event.touches.length !== 1) return;
        const y = event.touches[0].clientY;
        const delta = lastY - y;
        lastY = y;
        if (!delta) return;
        const boundary = event.target.closest?.(active);
        if (boundary) {
            for (let node = event.target; node; node = node.parentElement) {
                const max = node.scrollHeight - node.clientHeight;
                if (max > 0 && (delta > 0 ? node.scrollTop < max - 0.5 : node.scrollTop > 0)
                    && /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY)) return;
                if (node === boundary) break;
            }
        }
        event.preventDefault();
    }

    function sync() {
        const open = !!document.querySelector(active);
        if (open === !!saved) return;
        if (open) {
            saved = { x: window.scrollX, y: window.scrollY };
            root.style.setProperty('--modal-offset-y', -saved.y + 'px');
            root.style.setProperty('--modal-offset-x', -saved.x + 'px');
            root.setAttribute('data-modal-locked', '');
            document.addEventListener('touchstart', start, { capture: true, passive: true });
            document.addEventListener('touchmove', move, { capture: true, passive: false });
        } else {
            document.removeEventListener('touchstart', start, true);
            document.removeEventListener('touchmove', move, true);
            root.removeAttribute('data-modal-locked');
            root.style.removeProperty('--modal-offset-y');
            root.style.removeProperty('--modal-offset-x');
            window.scrollTo({ left: saved.x, top: saved.y, behavior: 'instant' });
            saved = null;
        }
    }

    function install() {
        // Some administration pages use standalone styles instead of app.css.
        const style = document.createElement('style');
        style.textContent = `
            html[data-modal-locked] { overflow: hidden; overscroll-behavior: none; }
            html[data-modal-locked] body {
                position: fixed; top: var(--modal-offset-y); left: var(--modal-offset-x);
                width: 100%; overflow: visible; overscroll-behavior: none;
            }
            [data-modal-layer] { overscroll-behavior: contain; }
        `;
        document.head.appendChild(style);
        const containsLayer = node => node.nodeType === 1 && (node.matches(layer) || node.querySelector(layer));
        new MutationObserver(changes => {
            for (const change of changes) {
                if (change.type === 'attributes' ? change.target.matches(layer)
                    : Array.from(change.addedNodes).some(containsLayer) || Array.from(change.removedNodes).some(containsLayer)) {
                    sync();
                    break;
                }
            }
        }).observe(document.body, {
            subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'hidden', 'aria-hidden']
        });
        sync();
    }

    // Deferred scripts can run before Vue removes the original v-if templates.
    if (document.readyState === 'loading' || document.querySelector('#app[v-cloak]')) {
        document.addEventListener('DOMContentLoaded', install, { once: true });
    } else {
        install();
    }
})();
