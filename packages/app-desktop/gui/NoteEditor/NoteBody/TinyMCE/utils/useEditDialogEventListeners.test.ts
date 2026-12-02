import { renderHook } from '@testing-library/react';
import type { Editor } from 'tinymce';
import { EditDialogControl } from './useEditDialog';
import useEditDialogEventListeners from './useEditDialogEventListeners';

type MockEventHandler = (event: unknown)=> void;

const createMockEditor = (root: HTMLElement) => {
	const listeners = new Map<string, MockEventHandler[]>();
	return {
		listeners,
		editor: {
			on: (name: string, handler: MockEventHandler) => {
				const existing = listeners.get(name) ?? [];
				existing.push(handler);
				listeners.set(name, existing);
			},
			off: (name: string, handler: MockEventHandler) => {
				const existing = (listeners.get(name) ?? []).filter(h => h !== handler);
				listeners.set(name, existing);
			},
			getBody: () => root,
			getDoc: () => document,
		} as unknown as Editor,
	};
};

const codeBlockHtml = `
	<div class="joplin-editable">
		<pre class="joplin-source" data-joplin-language="js" data-joplin-source-open="\`\`\`js&#10;" data-joplin-source-close="&#10;\`\`\`">const value = 1;</pre>
		<pre class="hljs"><code>const value = 1;</code></pre>
	</div>
	<div class="joplin-editable">
		<pre class="joplin-source" data-joplin-language="katex" data-joplin-source-open="$$&#10;" data-joplin-source-close="&#10;$$">x = 1</pre>
	</div>
`;

const dispatchObjectSelected = (listeners: Map<string, MockEventHandler[]>, target: Node) => {
	const handlers = listeners.get('ObjectSelected');
	expect(handlers).toBeTruthy();
	const event = { target, preventDefault: jest.fn() };
	for (const handler of handlers) handler(event);
	return event;
};

describe('useEditDialogEventListeners', () => {
	let root: HTMLElement;
	let editDialog: EditDialogControl;
	let mock: ReturnType<typeof createMockEditor>;
	let firstRender: { unmount: ()=> void };

	beforeEach(() => {
		root = document.createElement('div');
		root.innerHTML = codeBlockHtml;
		document.body.replaceChildren(root);
		editDialog = {
			editNew: jest.fn(),
			editExisting: jest.fn(),
			isEditable: () => true,
		};
		mock = createMockEditor(root);
		firstRender = renderHook(() => useEditDialogEventListeners(mock.editor, editDialog));
	});

	test('cancels TinyMCE control selection for fenced code blocks', () => {
		// addCodeBlockControls ran when the listeners were registered:
		expect(root.querySelector('.joplin-code-block-edit')).toBeTruthy();

		const codeBlock = root.querySelector('.joplin-editable') as HTMLElement;
		const event = dispatchObjectSelected(mock.listeners, codeBlock);
		expect(event.preventDefault).toHaveBeenCalled();
	});

	test('keeps normal control selection for other editable blocks', () => {
		const katexBlock = root.querySelectorAll('.joplin-editable')[1];
		const event = dispatchObjectSelected(mock.listeners, katexBlock);
		expect(event.preventDefault).not.toHaveBeenCalled();
	});

	test('removes its listeners on unmount', () => {
		firstRender.unmount();
		expect(mock.listeners.get('ObjectSelected')).toHaveLength(0);
	});
});
