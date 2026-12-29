export function initializeSelection(board) {
    let selectedKey = null;
    function select(key) {
        selectedKey = key;
        board.querySelectorAll('.note').forEach(note => {
            note.classList.toggle('selected', note.dataset.key === selectedKey);
        });
    }
    document.addEventListener('pointerdown', event => {
        if (!(event.target instanceof Element)) return;
        const note = event.target.closest('.note');
        if (note && board.contains(note)) select(note.dataset.key);
        else if (!event.target.closest('.overlay')) select(null);
    }, true);
    board.addEventListener('focusin', event => {
        if (!(event.target instanceof Element)) return;
        const note = event.target.closest('.note');
        if (note) select(note.dataset.key);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !document.querySelector('.overlay.open')) select(null);
    });
    return {
        restore() { select(selectedKey); },
    };
}
