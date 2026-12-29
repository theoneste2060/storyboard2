export function initializeZoom(board, wrap) {
    let scale = 1;
    function zoom(next, x, y) {
        const rect = wrap.getBoundingClientRect();
        const px = x - rect.left, py = y - rect.top;
        const wx = (wrap.scrollLeft + px) / scale;
        const wy = (wrap.scrollTop + py) / scale;
        scale = Math.max(0.5, Math.min(2, next));
        board.style.zoom = String(scale);
        wrap.scrollLeft = wx * scale - px;
        wrap.scrollTop = wy * scale - py;
    }
    wrap.addEventListener('wheel', function (event) {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
        zoom(scale * Math.exp(-delta * 0.0015), event.clientX, event.clientY);
    }, { passive: false });
    const pointers = new Map();
    let previousDistance = 0;
    wrap.addEventListener('pointerdown', function (event) {
        if (event.pointerType !== 'touch') return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    wrap.addEventListener('pointermove', function (event) {
        if (!pointers.has(event.pointerId)) return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.size !== 2) return;
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (previousDistance) zoom(scale * distance / previousDistance, (a.x + b.x) / 2, (a.y + b.y) / 2);
        previousDistance = distance;
    });
    function end(event) { pointers.delete(event.pointerId); previousDistance = 0; }
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    const getScale = () => scale;
    // Bottom-bar zoom buttons (mockup chrome) zoom around the viewport centre.
    getScale.zoomTo = function (next) {
        const rect = wrap.getBoundingClientRect();
        zoom(next, rect.left + rect.width / 2, rect.top + rect.height / 2);
    };
    return getScale;
}
