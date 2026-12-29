import { expect, it } from 'vitest';
import { initializeSelection } from '../../public/storyboard-selection.js';

it('selects one sticky, restores selection after redraw, and clears on outside click', () => {
    const board = document.createElement('div');
    document.body.appendChild(board);
    board.innerHTML = '<div class="note" data-key="one"><textarea></textarea></div><div class="note" data-key="two"><textarea></textarea></div>';
    const selection = initializeSelection(board);
    const one = board.querySelector('[data-key="one"]');
    const two = board.querySelector('[data-key="two"]');
    expect(one.classList.contains('selected')).toBe(false);
    one.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(one.classList.contains('selected')).toBe(true);
    two.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(one.classList.contains('selected')).toBe(false);
    expect(two.classList.contains('selected')).toBe(true);
    two.classList.remove('selected');
    selection.restore();
    expect(two.classList.contains('selected')).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(two.classList.contains('selected')).toBe(false);
    one.querySelector('textarea').dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(one.classList.contains('selected')).toBe(true);
    board.remove();
});
