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
	test('edits a code block using the TinyMCE dialog', async () => {
		const root = document.createElement('div');
		root.innerHTML = '<div class="joplin-editable"><pre class="joplin-source" data-joplin-language="js" data-joplin-source-open="````js {code}&#10;" data-joplin-source-close="&#10;````&#10;">const value = 1;</pre><pre class="hljs">const value = 1;</pre></div>';
		const editable = root.querySelector('.joplin-editable');
		const openDialog = jest.fn();
		const editor = {
			fire: jest.fn(),
			getBody: () => root,
			getContainer: () => root,
			windowManager: { open: openDialog },
		} as unknown as Editor;
		const markupToHtmlHandler = jest.fn().mockResolvedValue({
			html: '<div class="joplin-editable"><pre class="joplin-source" data-joplin-language="python" data-joplin-source-open="```python&#10;" data-joplin-source-close="&#10;```">print(1)</pre><pre class="hljs"><code>print(1)</code></pre></div>',
		});
		const markupToHtml = {
			current: markupToHtmlHandler,
		} as unknown as RefObject<MarkupToHtmlHandler>;
		const dispatchDidUpdate = jest.fn();
		const { result } = renderHook(() => useEditDialog({ editor, markupToHtml, dispatchDidUpdate }));

		act(() => result.current.editExisting(editable));
		expect(openDialog).toHaveBeenCalledWith(expect.objectContaining({
			title: 'Edit',
			initialData: {
				codeTextArea: 'const value = 1;',
				languageInput: 'js',
			},
		}));
		const dialogConfig = openDialog.mock.calls[0][0] as unknown as {
			onSubmit: (dialogApi: {
				getData: ()=> { languageInput: string; codeTextArea: string };
				close: jest.Mock;
			})=> Promise<void>;
		};
		const dialogApi = {
			getData: () => ({ languageInput: 'python', codeTextArea: 'print(1)' }),
			close: jest.fn(),
		};

		await act(async () => dialogConfig.onSubmit(dialogApi));

		expect(editable.querySelector('.joplin-source').getAttribute('data-joplin-language')).toBe('python');
		expect(editable.querySelector('.joplin-code-block-edit')).toBeTruthy();
		expect(dialogApi.close).toHaveBeenCalled();
		expect(editor.fire).toHaveBeenCalled();
		expect(dispatchDidUpdate).toHaveBeenCalledWith(editor);
		expect(markupToHtmlHandler.mock.calls[0][1]).toBe('````python {code}\nprint(1)\n````\n');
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
			windowManager: { open: jest.fn() },
		} as unknown as Editor;
		const markupToHtml = { current: jest.fn() } as unknown as RefObject<MarkupToHtmlHandler>;
		const dispatchDidUpdate = jest.fn();
		const { result } = renderHook(() => useEditDialog({ editor, markupToHtml, dispatchDidUpdate }));

		act(() => result.current.editExisting(clone.querySelector('.joplin-source')));
		expect(editor.windowManager.open).not.toHaveBeenCalled();
		expect(markupToHtml.current).not.toHaveBeenCalled();
	});
});
