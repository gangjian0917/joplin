jest.mock('electron', () => ({
	clipboard: {
		writeText: jest.fn(),
	},
}));

import { clipboard } from 'electron';
import { addCodeBlockControls } from './codeBlockUtils';

describe('codeBlockUtils', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test('adds code block controls and handles copy, edit, and wrap actions', () => {
		const root = document.createElement('div');
		const onEdit = jest.fn();
		root.innerHTML = `
			<div class="joplin-editable">
				<pre class="joplin-source" data-joplin-source-open="\`\`\`js&#10;" data-joplin-source-close="&#10;\`\`\`">const x = 1;</pre>
				<pre class="hljs"><code>const x = 1;</code></pre>
			</div>
			<div class="joplin-editable">
				<pre class="joplin-source" data-joplin-source-open="---&#10;">key: value</pre>
			</div>
		`;

		addCodeBlockControls(root, onEdit);
		addCodeBlockControls(root, onEdit);
		root.querySelector<HTMLButtonElement>('.joplin-code-block-copy').click();

		expect(root.querySelectorAll('.joplin-code-block-copy')).toHaveLength(1);
		expect(root.querySelectorAll('.joplin-code-block-actions')).toHaveLength(1);
		expect(root.querySelectorAll('.joplin-code-block-actions button')).toHaveLength(3);
		expect(clipboard.writeText).toHaveBeenCalledWith('const x = 1;');
		const copyButton = root.querySelector('.joplin-code-block-copy');
		const editable = root.querySelector<HTMLElement>('.joplin-code-block');
		const renderedCode = root.querySelector<HTMLElement>('.joplin-code-block pre.hljs');
		expect(renderedCode.getAttribute('contenteditable')).toBe('false');
		expect(copyButton.parentElement.getAttribute('data-mce-bogus')).toBe('all');
		expect(root.querySelectorAll('.joplin-code-block-actions button svg')).toHaveLength(3);
		expect(copyButton.textContent).toBe('');
		expect(copyButton.querySelector('svg').getAttribute('data-code-block-icon')).toBe('check');
		expect(copyButton.classList).toContain('-copied');

		jest.advanceTimersByTime(3000);
		expect(copyButton.querySelector('svg').getAttribute('data-code-block-icon')).toBe('copy');
		expect(copyButton.classList).not.toContain('-copied');

		root.querySelector<HTMLButtonElement>('.joplin-code-block-edit').click();
		expect(onEdit).toHaveBeenCalledWith(editable);

		const wrapButton = root.querySelector<HTMLButtonElement>('.joplin-code-block-wrap');
		wrapButton.click();
		expect(editable.classList).toContain('joplin-code-block-wrapped');
		expect(wrapButton.getAttribute('aria-pressed')).toBe('true');
		wrapButton.click();
		expect(editable.classList).not.toContain('joplin-code-block-wrapped');
		expect(wrapButton.getAttribute('aria-pressed')).toBe('false');
	});

	test('does not add controls to code blocks cloned into TinyMCE selection scaffolding', () => {
		const root = document.createElement('div');
		root.innerHTML = `
			<div class="mce-offscreen-selection" data-mce-bogus="all">
				<div class="joplin-editable">
					<pre class="joplin-source" data-joplin-source-open="\`\`\`js&#10;" data-joplin-source-close="&#10;\`\`\`">const x = 1;</pre>
					<pre class="hljs"><code>const x = 1;</code></pre>
				</div>
			</div>
		`;

		addCodeBlockControls(root, jest.fn());

		expect(root.querySelectorAll('.joplin-code-block-actions')).toHaveLength(0);
		expect(root.querySelector('.joplin-editable').classList).not.toContain('joplin-code-block');
	});
});
