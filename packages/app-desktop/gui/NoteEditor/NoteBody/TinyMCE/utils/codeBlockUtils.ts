import { clipboard } from 'electron';
import { _ } from '@joplin/lib/locale';

type CodeBlockIcon = 'copy'|'edit'|'wrap'|'check';

const createCodeBlockIcon = (ownerDocument: Document, icon: CodeBlockIcon) => {
	const paths: Record<CodeBlockIcon, string> = {
		copy: '<rect x="6.5" y="6.5" width="8" height="9" rx="1.5"/><path d="M11 6.5V5.25A1.75 1.75 0 0 0 9.25 3.5h-4A1.75 1.75 0 0 0 3.5 5.25v7A1.75 1.75 0 0 0 5.25 14h1.25"/>',
		edit: '<path d="m3.5 12.8 8.6-8.6a1.7 1.7 0 0 1 2.4 2.4l-8.6 8.6L3 16l.5-3.2Z"/><path d="m10.9 5.4 2.7 2.7"/>',
		wrap: '<path d="M3 4.5h11.5a1.5 1.5 0 0 1 0 3H8.5a1.5 1.5 0 0 0 0 3H14"/><path d="m11.5 8.5 2.5 2-2.5 2"/><path d="M3 14.5h5"/>',
		check: '<path d="m3.5 9.5 3.5 3.5 7.5-7.5"/>',
	};
	const svg = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 18 18');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('focusable', 'false');
	svg.setAttribute('data-code-block-icon', icon);
	svg.innerHTML = paths[icon];
	return svg;
};

export const isFencedCodeBlock = (editable: Element) => {
	const source = editable.querySelector('.joplin-source');
	return source?.getAttribute('data-joplin-source-open')?.startsWith('```') ?? false;
};

export const setCodeBlockContentEditable = (root: HTMLElement, enabled: boolean) => {
	for (const code of root.querySelectorAll<HTMLElement>('.joplin-code-block > pre.hljs')) {
		if (enabled) {
			code.setAttribute('contenteditable', 'true');
		} else {
			code.removeAttribute('contenteditable');
		}
	}
};

export const addCodeBlockControls = (
	root: HTMLElement,
	onEdit: (editable: HTMLElement)=> void,
) => {
	for (const editable of root.querySelectorAll<HTMLElement>('.joplin-editable')) {
		if (!isFencedCodeBlock(editable)) continue;

		// TinyMCE clones contenteditable=false regions into an in-body
		// `.mce-offscreen-selection` container to render their control selection.
		// Those clones are selection scaffolding, not note content.
		if (editable.closest('.mce-offscreen-selection')) continue;

		editable.classList.add('joplin-code-block');
		const renderedCode = editable.querySelector<HTMLElement>('pre.hljs');
		if (renderedCode) {
			renderedCode.setAttribute('contenteditable', 'false');
		}

		if (editable.querySelector('.joplin-code-block-actions')) continue;

		const actions = editable.ownerDocument.createElement('div');
		actions.classList.add('joplin-code-block-actions');
		actions.setAttribute('data-mce-bogus', 'all');

		const button = editable.ownerDocument.createElement('button');
		button.type = 'button';
		button.classList.add('joplin-code-block-copy');
		button.setAttribute('aria-label', _('Copy'));
		button.title = _('Copy');
		button.appendChild(createCodeBlockIcon(editable.ownerDocument, 'copy'));
		let feedbackTimeout: number|null = null;
		button.addEventListener('click', event => {
			event.preventDefault();
			event.stopPropagation();
			const source = editable.querySelector('.joplin-source');
			clipboard.writeText(source?.textContent ?? '');
			button.replaceChildren(createCodeBlockIcon(editable.ownerDocument, 'check'));
			button.classList.add('-copied');
			button.setAttribute('aria-label', _('Copied'));
			button.title = _('Copied');
			if (feedbackTimeout !== null) window.clearTimeout(feedbackTimeout);
			feedbackTimeout = window.setTimeout(() => {
				button.replaceChildren(createCodeBlockIcon(editable.ownerDocument, 'copy'));
				button.classList.remove('-copied');
				button.setAttribute('aria-label', _('Copy'));
				button.title = _('Copy');
				feedbackTimeout = null;
			}, 3000);
		});
		actions.appendChild(button);

		const editButton = editable.ownerDocument.createElement('button');
		editButton.type = 'button';
		editButton.classList.add('joplin-code-block-edit');
		editButton.setAttribute('aria-label', _('Edit'));
		editButton.title = _('Edit');
		editButton.appendChild(createCodeBlockIcon(editable.ownerDocument, 'edit'));
		editButton.addEventListener('click', event => {
			event.preventDefault();
			event.stopPropagation();
			onEdit(editable);
		});
		actions.appendChild(editButton);

		const wrapButton = editable.ownerDocument.createElement('button');
		wrapButton.type = 'button';
		wrapButton.classList.add('joplin-code-block-wrap');
		wrapButton.setAttribute('aria-label', _('Word wrap'));
		wrapButton.title = _('Word wrap');
		wrapButton.setAttribute('aria-pressed', 'false');
		wrapButton.appendChild(createCodeBlockIcon(editable.ownerDocument, 'wrap'));
		wrapButton.addEventListener('click', event => {
			event.preventDefault();
			event.stopPropagation();
			const wrapped = editable.classList.toggle('joplin-code-block-wrapped');
			wrapButton.classList.toggle('-active', wrapped);
			wrapButton.setAttribute('aria-pressed', String(wrapped));
		});
		actions.appendChild(wrapButton);
		editable.appendChild(actions);
	}
};
