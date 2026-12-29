import { setTextAlign, setTextPosition, textAlign, textPosition } from './storyboard-note-state.js';

const ICONS = {
    color: '<circle cx="12" cy="12" r="8"/><circle cx="8" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="14" r="1" fill="currentColor" stroke="none"/><path d="M12 20c-2 0-3-1-3-2s1-2 3-2h2a2 2 0 0 0 0-4h-1"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2"/>',
    duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    archive: '<path d="M4 7h16v4H4zM6 11v9h12v-9M9 15h6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 5 5"/>',
    draw: '<path d="m4 20 4-1 11-11-3-3L5 16l-1 4ZM14 6l3 3M4 20l4-1"/>',
    voice: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    'align-left': '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
    'align-center': '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
    'align-right': '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
    'position-left': '<rect x="3" y="5" width="7" height="14" rx="1"/><path d="M14 8h7M14 12h7M14 16h7"/>',
    'position-right': '<rect x="14" y="5" width="7" height="14" rx="1"/><path d="M3 8h7M3 12h7M3 16h7"/>',
    'position-above': '<rect x="5" y="13" width="14" height="7" rx="1"/><path d="M4 4h16M4 8h16"/>',
    'position-below': '<rect x="5" y="4" width="14" height="7" rx="1"/><path d="M4 16h16M4 20h16"/>',
    crop: '<path d="M6 2v16h16M2 6h16v16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    page: '<path d="M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6"/>',
};

export function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.image) + '</svg>';
}

export function setButtonTip(button, label) {
    button.setAttribute('aria-label', label);
    button.setAttribute('data-tip', label);
    button.title = label;
}

/** A square, icon-only button with a tooltip and an accessible name. */
export function iconButton(name, label, onClick, options = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = options.className || 'iconbtn';
    button.innerHTML = icon(name);
    setButtonTip(button, label);
    if (options.pressed !== undefined) button.setAttribute('aria-pressed', String(options.pressed));
    if (options.disabled) button.disabled = true;
    if (onClick) button.addEventListener('click', onClick);
    return button;
}

/** Grow with the writing instead of introducing a textarea scrollbar. */
export function autoSizeTextarea(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = Math.max(64, textarea.scrollHeight) + 'px';
    textarea.style.overflow = 'hidden';
}

function toolGroup(label, className = '') {
    const group = document.createElement('div');
    group.className = 'note-tool-group ' + className;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    return group;
}

/** Text alignment always; image-relative placement when an attachment exists. */
export function createNoteLayoutTools(note, onChange, options = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'note-tools note-layout-tools';
    wrap.setAttribute('aria-label', 'Sticky layout tools');
    const textGroup = toolGroup('Text alignment', 'text-align-tools');
    [['left', 'Align text left'], ['center', 'Align text center'], ['right', 'Align text right']].forEach(function ([value, label]) {
        const button = iconButton('align-' + value, label, function () {
            if (setTextAlign(note, value) && onChange) onChange();
        }, { pressed: textAlign(note) === value, disabled: !!note.locked });
        button.dataset.layout = 'text-' + value;
        textGroup.appendChild(button);
    });
    wrap.appendChild(textGroup);
    if (options.withImage) {
        const divider = document.createElement('span');
        divider.className = 'note-tool-divider';
        divider.setAttribute('aria-hidden', 'true');
        wrap.appendChild(divider);
        const positionGroup = toolGroup('Text position relative to image', 'text-position-tools');
        [['left', 'Text left of image', 'position-left'], ['right', 'Text right of image', 'position-right'], ['above', 'Text above image', 'position-above'], ['below', 'Text below image', 'position-below']].forEach(function ([value, label, iconName]) {
            const button = iconButton(iconName, label, function () {
                if (setTextPosition(note, value) && onChange) onChange();
            }, { pressed: textPosition(note) === value, disabled: !!note.locked });
            button.dataset.layout = 'position-' + value;
            positionGroup.appendChild(button);
        });
        wrap.appendChild(positionGroup);
    }
    return wrap;
}
