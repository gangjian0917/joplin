import createTestEditor from '../../testing/createTestEditor';
import joplinEditablePlugin, { editSourceBlockAt, hideSourceBlockEditor } from './joplinEditablePlugin';
import { Second } from '@joplin/utils/time';
import { EditorView } from 'prosemirror-view';
import selectFirstInstanceOfNode from '../../utils/selectFirstInstanceOfNode';
import mockEditorApi from '../../testing/mockEditorApi';

const createEditor = (html: string) => {
	const editorApi = mockEditorApi();
	const editor = createTestEditor({
		plugins: [joplinEditablePlugin, editorApi.plugin],
		html,
	});
	editorApi.setup(editor);
	return editor;
};

const findEditButton = (editor: EditorView): HTMLButtonElement => {
	return editor.dom.parentElement.querySelector('.floating-button-bar:not(.-hidden) > .edit-button');
};

const findEditorDialog = () => {
	const dialog = document.querySelector('dialog.joplin-dialog');
	if (!dialog) {
		return null;
	}

	const editor = dialog.querySelector('textarea');
	const submitButton = dialog.querySelector('button');

	return {
		dialog,
		editor,
		submitButton,
	};
};

const codeBlockHtml = '<div class="joplin-editable"><pre class="joplin-source" hidden data-joplin-language="js" data-joplin-source-open="```js&#10;" data-joplin-source-close="&#10;```">const answer = 42;</pre><pre class="hljs" contenteditable="true"><code>const answer = 42;</code></pre></div>';

describe('joplinEditablePlugin', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		document.body.replaceChildren();
	});

	test.each([
		// Inline
		'<span class="joplin-editable"><pre class="joplin-source">test</pre>rendered</span>',
		// Block
		'<div class="joplin-editable"><pre class="joplin-source">test</pre>rendered</div>',
		// Nested inline
		'<p>Test: <mark><span class="joplin-editable"><pre class="joplin-source">test</pre>rendered</span></mark></p>',
	])('should show an edit button on source blocks (case %#)', (htmlSource) => {
		const editor = createEditor(htmlSource);

		selectFirstInstanceOfNode(editor, 'joplinEditableInline');
		selectFirstInstanceOfNode(editor, 'joplinEditableBlock');

		const editButton = findEditButton(editor);
		expect(editButton.textContent).toBe('Edit');
	});

	test('clicking the edit button should show an editor dialog', () => {
		const editor = createEditor('<span class="joplin-editable"><pre class="joplin-source">test source</pre>rendered</span>');
		selectFirstInstanceOfNode(editor, 'joplinEditableInline');

		const editButton = findEditButton(editor);
		editButton.click();

		// Should show the dialog
		const dialog = findEditorDialog();
		expect(dialog.editor).toBeTruthy();
		expect(dialog.submitButton).toBeTruthy();
	});

	test('code blocks should have a copy button', async () => {
		const writeText = jest.fn(async () => {});
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText },
		});
		const editor = createEditor(codeBlockHtml);
		const copyButton = editor.dom.querySelector<HTMLButtonElement>('.copy-code-button');

		copyButton.click();

		expect(writeText).toHaveBeenCalledWith('const answer = 42;');
		await Promise.resolve();
		await Promise.resolve();
		expect(copyButton.textContent).toBe('');
		expect(copyButton.querySelector('svg').getAttribute('data-code-block-icon')).toBe('check');
		expect(copyButton.classList).toContain('-copied');
		await jest.advanceTimersByTimeAsync(3000);
		expect(copyButton.querySelector('svg').getAttribute('data-code-block-icon')).toBe('copy');
		expect(copyButton.classList).not.toContain('-copied');
	});

	test('code blocks should edit inline instead of opening a dialog', async () => {
		const editor = createEditor(codeBlockHtml);
		editor.dom.querySelector<HTMLButtonElement>('.edit-code-button').click();

		const inlineEditor = editor.dom.querySelector<HTMLTextAreaElement>('.source-code-editor textarea');
		expect(inlineEditor).toBeTruthy();
		expect(findEditorDialog()).toBeNull();
		expect(editor.dom.querySelector('.joplin-editable-content').getAttribute('contenteditable')).toBe('false');
		expect(editor.dom.querySelector('.joplin-editable-content pre.hljs').hasAttribute('contenteditable')).toBe(false);

		const languageSelect = editor.dom.querySelector<HTMLSelectElement>('.source-code-language select');
		languageSelect.value = 'python';
		languageSelect.dispatchEvent(new Event('change'));
		expect(editor.state.doc.toJSON()).toMatchObject({
			content: [{
				type: 'joplinEditableBlock',
				attrs: {
					language: 'python',
					openCharacters: '```python\n',
				},
			}],
		});

		inlineEditor.value = 'console.log("updated");';
		inlineEditor.dispatchEvent(new Event('input'));
		expect(editor.state.doc.toJSON()).toMatchObject({
			content: [{
				type: 'joplinEditableBlock',
				attrs: { source: 'console.log("updated");' },
			}],
		});

		await jest.advanceTimersByTimeAsync(Second);
		const doneButton = editor.dom.querySelector<HTMLButtonElement>('.source-code-editor > .done');
		expect(doneButton.textContent).toBe('Done');
		doneButton.click();
		expect(editor.dom.querySelector('.source-code-editor')).toBeNull();
		expect(editor.dom.querySelector<HTMLElement>('.joplin-editable-content').hidden).toBe(false);
	});

	test('code block wrap control should toggle wrapping', () => {
		const editor = createEditor(codeBlockHtml);
		const wrapButton = editor.dom.querySelector<HTMLButtonElement>('.wrap-code-button');
		expect(editor.dom.querySelectorAll('.code-block-editable > .actions button')).toHaveLength(3);

		wrapButton.click();
		expect(editor.dom.querySelector('.code-block-editable').classList).toContain('joplin-code-block-wrapped');
		expect(wrapButton.getAttribute('aria-pressed')).toBe('true');

		wrapButton.click();
		expect(editor.dom.querySelector('.code-block-editable').classList).not.toContain('joplin-code-block-wrapped');
		expect(wrapButton.getAttribute('aria-pressed')).toBe('false');
	});

	test('editing the content of an editor dialog should update the source block', async () => {
		const editor = createEditor('<div class="joplin-editable"><pre class="joplin-source">test source</pre>rendered</div>');

		const editButton = findEditButton(editor);
		editButton.click();

		const dialog = findEditorDialog();
		dialog.editor.value = 'Updated!';
		dialog.editor.dispatchEvent(new Event('input'));

		// Should update the editor state with the new source immediately.
		expect(editor.state.doc.toJSON()).toMatchObject({
			content: [{
				type: 'joplinEditableBlock',
				attrs: {
					source: 'Updated!',
				},
			}],
		});

		// Should render and update the display within a short amount of time
		await jest.advanceTimersByTimeAsync(Second);
		const renderedEditable = editor.dom.querySelector('.joplin-editable');
		// Should render the updated content
		expect(renderedEditable.querySelector('.test-content').innerHTML).toBe('Mocked!');
	});

	test('should make #hash links clickable', () => {
		const editor = createEditor(`
			<div class="joplin-editable">
				<a href="#test-heading-1">Test</a>
				<a href="#test-heading-2">Test</a>
			</div>
			<h1>Test heading 1</h1>
			<h1>Test heading 2</h1>
		`);
		const hashLinks = editor.dom.querySelectorAll<HTMLAnchorElement>('a[href^="#test"]');

		hashLinks[0].click();
		expect(editor.state.selection.$from.parent.textContent).toBe('Test heading 1');

		hashLinks[1].click();
		expect(editor.state.selection.$from.parent.textContent).toBe('Test heading 2');
	});

	test('should support toggling the editor dialog externally', () => {
		const editor = createEditor('<div class="joplin-editable"><pre class="joplin-source">test source</pre>rendered</div>');
		editSourceBlockAt(0)(editor.state, editor.dispatch, editor);

		const dialog = findEditorDialog();
		expect(dialog.editor).toBeTruthy();

		hideSourceBlockEditor(editor.state, editor.dispatch, editor);
		expect(findEditorDialog()).toBeNull();
	});
});
