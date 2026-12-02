jest.mock('electron', () => ({
	clipboard: {
		writeText: jest.fn(),
	},
}));

import { act, renderHook } from '@testing-library/react';
import { RefObject } from 'react';
import type { Editor } from 'tinymce';
import { MarkupToHtmlHandler } from '../../../utils/types';
import useEditDialog from './useEditDialog';

describe('useEditDialog', () => {
	test('allows changing the language while editing a code block inline', () => {
		const root = document.createElement('div');
		root.innerHTML = '<div class="joplin-editable"><pre class="joplin-source" data-joplin-language="js" data-joplin-source-open="```js&#10;" data-joplin-source-close="&#10;```">const value = 1;</pre><pre class="hljs">const value = 1;</pre></div>';
		const editable = root.querySelector('.joplin-editable');
		const source = root.querySelector('.joplin-source');
		const editor = {
			fire: jest.fn(),
			getBody: () => root,
		} as unknown as Editor;
		const markupToHtml = { current: jest.fn() } as unknown as RefObject<MarkupToHtmlHandler>;
		const dispatchDidUpdate = jest.fn();
		const { result } = renderHook(() => useEditDialog({ editor, markupToHtml, dispatchDidUpdate }));

		act(() => result.current.editExisting(editable));
		const editorContainer = editable.querySelector('.joplin-code-block-editor');
		act(() => result.current.editExisting(editable));
		expect(editable.querySelectorAll('.joplin-code-block-editor')).toHaveLength(1);
		expect(editable.querySelector('.joplin-code-block-editor')).toBe(editorContainer);
		expect(editorContainer.getAttribute('contenteditable')).toBe('true');
		expect(editorContainer.getAttribute('data-mce-bogus')).toBe('all');
		expect(editorContainer.querySelector('.joplin-code-block-editor-done').textContent).toBe('Done');
		const languageSelect = editorContainer.querySelector<HTMLSelectElement>('.joplin-code-block-editor-language select');
		expect(languageSelect.value).toBe('js');
		expect([...languageSelect.options].map(option => option.value)).toContain('python');

		act(() => {
			languageSelect.value = 'python';
			languageSelect.dispatchEvent(new Event('change'));
		});

		expect(source.getAttribute('data-joplin-language')).toBe('python');
		expect(source.getAttribute('data-joplin-source-open')).toBe('```python\n');
		expect(editor.fire).toHaveBeenCalled();
	});

	test('does not open an editor for a code block cloned into TinyMCE selection scaffolding', () => {
		const root = document.createElement('div');
		root.innerHTML = `
			<div class="joplin-editable"><pre class="joplin-source" data-joplin-language="js" data-joplin-source-open="\`\`\`js&#10;" data-joplin-source-close="&#10;\`\`\`">const value = 1;</pre></div>
			<div class="mce-offscreen-selection" data-mce-bogus="all">
				<div class="joplin-editable"><pre class="joplin-source" data-joplin-language="js" data-joplin-source-open="\`\`\`js&#10;" data-joplin-source-close="&#10;\`\`\`">const value = 1;</pre></div>
			</div>
		`;
		const clone = root.querySelector('.mce-offscreen-selection .joplin-editable');
		const editor = {
			fire: jest.fn(),
			getBody: () => root,
		} as unknown as Editor;
		const markupToHtml = { current: jest.fn() } as unknown as RefObject<MarkupToHtmlHandler>;
		const dispatchDidUpdate = jest.fn();
		const { result } = renderHook(() => useEditDialog({ editor, markupToHtml, dispatchDidUpdate }));

		act(() => result.current.editExisting(clone.querySelector('.joplin-source')));
		expect(clone.querySelector('.joplin-code-block-editor')).toBeNull();
		expect(markupToHtml.current).not.toHaveBeenCalled();
	});
});
