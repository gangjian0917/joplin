import { Plugin } from 'prosemirror-state';
import { Node as ProseMirrorNode, NodeSpec, TagParseRule } from 'prosemirror-model';
import { EditorView } from 'prosemirror-view';
import sanitizeHtml from '../../utils/sanitizeHtml';
import createEditorDialog from './utils/createEditorDialog';
import { getEditorApi } from '../joplinEditorApiPlugin';
import { msleep } from '@joplin/utils/time';
import postProcessRenderedHtml from './utils/postProcessRenderedHtml';
import makeLinksClickableInElement from '../../utils/makeLinksClickableInElement';
import SelectableNodeView from '../../utils/SelectableNodeView';
import createExternalEditorPlugin, { OnHide } from '../utils/createExternalEditorPlugin';
import createFloatingButtonPlugin, { ToolbarType } from '../utils/createFloatingButtonPlugin';
import createButton from '../../utils/dom/createButton';
import { EditorLanguageType } from '../../../types';
import { focus } from '@joplin/lib/utils/focusHandler';
import allLanguages from '../../../CodeMirror/utils/markdown/codeBlockLanguages/allLanguages';

// See the fold example for more information about
// writing similar ProseMirror plugins:
// https://prosemirror.net/examples/fold/


const createEditorDialogForNode = (nodePosition: number, view: EditorView, onHide: OnHide) => {
	let saveCounter = 0;

	const getNode = () => (
		view.state.doc.nodeAt(nodePosition)
	);

	const openCharacters = getNode().attrs.openCharacters ?? '';
	const { dismiss } = createEditorDialog({
		editorApi: getEditorApi(view.state),
		source: [
			openCharacters,
			getNode().attrs.source,
			getNode().attrs.closeCharacters ?? '',
		].join(''),
		cursor: openCharacters.length,
		onSave: async (source) => {
			view.dispatch(
				view.state.tr.setNodeAttribute(
					nodePosition, 'source', source,
				).setNodeAttribute(
					nodePosition, 'openCharacters', '',
				).setNodeAttribute(
					nodePosition, 'closeCharacters', '',
				),
			);

			saveCounter ++;
			const initialSaveCounter = saveCounter;
			const cancelled = () => saveCounter !== initialSaveCounter;

			// Debounce rendering
			await msleep(400);
			if (cancelled()) return;

			const rendered = await getEditorApi(view.state).renderer.renderMarkupToHtml(
				source,
				{ forceMarkdown: true, isFullPageRender: false },
			);
			if (cancelled()) return;

			const html = postProcessRenderedHtml(rendered.html, getNode().isInline);
			view.dispatch(
				view.state.tr.setNodeAttribute(
					nodePosition, 'contentHtml', html,
				),
			);

			// Certain rendered blocks (e.g. ABC sheet music) have an external script that listen for "joplin-noteDidUpdate"
			// to re-render the block content.
			document.dispatchEvent(new Event('joplin-noteDidUpdate'));
		},
		onDismiss: () => {
			onHide();
		},
	});

	return {
		onPositionChange: (newPosition: number) => {
			nodePosition = newPosition;
		},
		dismiss,
	};
};

const isCodeBlock = (node: ProseMirrorNode) => {
	return node.type.name === 'joplinEditableBlock' && node.attrs.openCharacters?.startsWith('```');
};

type CodeBlockIcon = 'copy'|'edit'|'wrap'|'check';

const createCodeBlockIcon = (icon: CodeBlockIcon) => {
	const paths: Record<CodeBlockIcon, string> = {
		copy: '<rect x="6.5" y="6.5" width="8" height="9" rx="1.5"/><path d="M11 6.5V5.25A1.75 1.75 0 0 0 9.25 3.5h-4A1.75 1.75 0 0 0 3.5 5.25v7A1.75 1.75 0 0 0 5.25 14h1.25"/>',
		edit: '<path d="m3.5 12.8 8.6-8.6a1.7 1.7 0 0 1 2.4 2.4l-8.6 8.6L3 16l.5-3.2Z"/><path d="m10.9 5.4 2.7 2.7"/>',
		wrap: '<path d="M3 4.5h11.5a1.5 1.5 0 0 1 0 3H8.5a1.5 1.5 0 0 0 0 3H14"/><path d="m11.5 8.5 2.5 2-2.5 2"/><path d="M3 14.5h5"/>',
		check: '<path d="m3.5 9.5 3.5 3.5 7.5-7.5"/>',
	};
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 18 18');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('focusable', 'false');
	svg.setAttribute('data-code-block-icon', icon);
	svg.innerHTML = paths[icon];
	return svg;
};

const createInlineCodeEditor = (nodePosition: number, view: EditorView, onHide: OnHide) => {
	let saveCounter = 0;
	const getNode = () => view.state.doc.nodeAt(nodePosition);
	const node = getNode();
	const nodeDom = view.nodeDOM(nodePosition);
	const content = nodeDom instanceof HTMLElement ? nodeDom.querySelector<HTMLElement>('.joplin-editable-content') : null;
	if (!node || !content) {
		throw new Error('Unable to find the code block to edit.');
	}

	content.hidden = true;

	const api = getEditorApi(view.state);
	const editorContainer = document.createElement('div');
	editorContainer.classList.add('source-code-editor');
	const languageLabel = document.createElement('label');
	languageLabel.classList.add('source-code-language');
	const languageLabelText = document.createTextNode('Language');
	languageLabel.appendChild(languageLabelText);
	const languageSelect = document.createElement('select');
	void (async () => {
		const label = await api.localize('Language');
		languageLabelText.textContent = label;
		languageSelect.setAttribute('aria-label', label);
	})();
	const languageOptions = Array.from(new Set([
		'',
		...allLanguages.map(language => language.name.toLowerCase()),
		node.attrs.language,
	])).sort((a, b) => a.localeCompare(b));
	for (const language of languageOptions) {
		const option = document.createElement('option');
		option.value = language;
		option.textContent = language || 'Plain text';
		if (!language) {
			void (async () => {
				const label = await api.localize('Plain text');
				option.textContent = label;
			})();
		}
		languageSelect.appendChild(option);
	}
	languageSelect.value = node.attrs.language ?? '';
	languageLabel.appendChild(languageSelect);
	editorContainer.appendChild(languageLabel);
	const editorHost = document.createElement('div');
	editorContainer.appendChild(editorHost);

	const editor = api.createCodeEditor(editorHost, EditorLanguageType.Markdown, (source) => {
		const currentNode = getNode();
		if (!currentNode) return;

		view.dispatch(view.state.tr.setNodeAttribute(nodePosition, 'source', source));

		renderSource(source);
	});

	const renderSource = (source: string) => {
		const currentNode = getNode();
		if (!currentNode) return;

		saveCounter ++;
		const initialSaveCounter = saveCounter;
		const cancelled = () => saveCounter !== initialSaveCounter;

		void (async () => {
			await msleep(400);
			if (cancelled()) return;

			const current = getNode();
			if (!current) return;
			const markup = [
				current.attrs.openCharacters ?? '',
				source,
				current.attrs.closeCharacters ?? '',
			].join('');
			const rendered = await getEditorApi(view.state).renderer.renderMarkupToHtml(
				markup,
				{ forceMarkdown: true, isFullPageRender: false },
			);
			if (cancelled()) return;

			view.dispatch(
				view.state.tr.setNodeAttribute(
					nodePosition,
					'contentHtml',
					postProcessRenderedHtml(rendered.html, false),
				),
			);
			document.dispatchEvent(new Event('joplin-noteDidUpdate'));
		})();
	};

	languageSelect.addEventListener('change', () => {
		const currentNode = getNode();
		if (!currentNode) return;
		const openCharacters = currentNode.attrs.openCharacters ?? '';
		const fence = openCharacters.match(/^(`{3,}|~{3,})([^\n]*)\n?$/);
		if (!fence) {
			throw new Error('Unable to determine the code fence.');
		}
		const openingInfoSuffix = fence[2].replace(/^\s*\S*/, '');
		const language = languageSelect.value;
		view.dispatch(
			view.state.tr
				.setNodeAttribute(nodePosition, 'language', language)
				.setNodeAttribute(nodePosition, 'openCharacters', `${fence[1]}${language}${openingInfoSuffix}\n`),
		);
		renderSource(currentNode.attrs.source);
	});

	editor.updateBody(node.attrs.source);
	editor.select(node.attrs.source.length, node.attrs.source.length);

	const doneButton = createButton('Done', onHide);
	doneButton.type = 'button';
	doneButton.classList.add('done');
	editorContainer.appendChild(doneButton);
	const root = content.parentElement;
	if (!root) {
		throw new Error('Unable to find the code block container.');
	}
	root.appendChild(editorContainer);
	focus('createInlineCodeEditor', editor);

	return {
		onPositionChange: (newPosition: number) => {
			nodePosition = newPosition;
		},
		dismiss: () => {
			editor.remove();
			editorContainer.remove();
			content.hidden = false;
		},
	};
};


export interface JoplinEditableAttributes {
	contentHtml: string;
	source: string;
	language: string;
	openCharacters: string;
	closeCharacters: string;
	readOnly: boolean;
}

const joplinEditableAttributes = {
	contentHtml: { default: '', validate: 'string' },
	source: { default: '', validate: 'string' },
	language: { default: '', validate: 'string' },
	openCharacters: { default: '', validate: 'string' },
	closeCharacters: { default: '', validate: 'string' },
	readOnly: { default: false, validate: 'boolean' },
} satisfies Record<keyof JoplinEditableAttributes, unknown>;

const makeJoplinEditableSpec = (
	inline: boolean,
	// Additional tags that should be interpreted as joplinEditable-like blocks.
	additionalParseRules: TagParseRule[],
): NodeSpec => ({
	group: inline ? 'inline' : 'block',
	inline: inline,
	draggable: true,
	attrs: joplinEditableAttributes,
	parseDOM: [
		{
			tag: `${inline ? 'span' : 'div'}.joplin-editable`,
			getAttrs: (node): Partial<JoplinEditableAttributes> => {
				const sourceNode = node.querySelector('.joplin-source');
				return {
					contentHtml: node.innerHTML,
					source: sourceNode?.textContent,
					openCharacters: sourceNode?.getAttribute('data-joplin-source-open'),
					closeCharacters: sourceNode?.getAttribute('data-joplin-source-close'),
					language: sourceNode?.getAttribute('data-joplin-language'),
					readOnly: !!node.hasAttribute('data-joplin-readonly'),
				};
			},
		},
		...additionalParseRules,
	],
	toDOM: node => {
		const attrs = node.attrs as JoplinEditableAttributes;
		const content = document.createElement(inline ? 'span' : 'div');
		content.classList.add('joplin-editable');
		content.innerHTML = sanitizeHtml(attrs.contentHtml);

		const getSourceNode = () => {
			let sourceNode = content.querySelector('.joplin-source');
			// If the node has a "source" attribute, its content still needs to be saved
			if (!sourceNode && attrs.source) {
				sourceNode = document.createElement(inline ? 'span' : 'div');
				sourceNode.classList.add('joplin-source');
				content.appendChild(sourceNode);
			}
			return sourceNode;
		};

		const sourceNode = getSourceNode();
		if (sourceNode) {
			sourceNode.textContent = attrs.source;
			sourceNode.setAttribute('data-joplin-source-open', attrs.openCharacters);
			sourceNode.setAttribute('data-joplin-source-close', attrs.closeCharacters);
		}

		if (attrs.readOnly) {
			content.setAttribute('data-joplin-readonly', 'true');
		}

		return content;
	},
});

export const nodeSpecs = {
	joplinEditableInline: makeJoplinEditableSpec(true, []),
	joplinEditableBlock: makeJoplinEditableSpec(false, [
		// Table of contents regions are also handled as block editable regions
		{
			tag: 'nav.table-of-contents',
			getAttrs: (node): false|Partial<JoplinEditableAttributes> => {
				// Additional validation to check that this is indeed a [toc].
				if (node.children.length !== 1 || node.children[0]?.tagName !== 'UL') {
					return false; // The rule doesn't match
				}

				return {
					contentHtml: node.innerHTML,
					source: '[toc]',
					// Disable the [toc]'s default rerendering behavior -- table of contents rendering
					// requires the document's full content and won't work if "[toc]" is rendered on its
					// own.
					readOnly: true,
				};
			},
		},
	]),
};

class EditableSourceBlockView extends SelectableNodeView {
	private contentElement: HTMLElement|null = null;

	public constructor(
		private node: ProseMirrorNode,
		inline: boolean,
		view: EditorView,
		private getPosition: ()=> number|undefined,
	) {
		if ((node.attrs.contentHtml ?? undefined) === undefined) {
			throw new Error(`Unable to create a SourceBlockView for a node lacking contentHtml. Node: ${node}.`);
		}

		super(inline);

		this.dom.classList.add('joplin-editable');
		if (isCodeBlock(node)) {
			this.dom.classList.add('code-block-editable');
			this.contentElement = document.createElement('div');
			this.contentElement.classList.add('joplin-editable-content');
			this.contentElement.setAttribute('contenteditable', 'false');
			this.dom.appendChild(this.contentElement);

			const actions = document.createElement('div');
			actions.classList.add('actions');
			const { localize } = getEditorApi(view.state);
			let copyFeedbackTimeout: number|null = null;
			const copyButton = createButton({ icon: createCodeBlockIcon('copy'), label: localize('Copy') }, () => {
				void (async () => {
					try {
						await navigator.clipboard.writeText(this.node.attrs.source);
					} catch (error) {
						console.error('Unable to copy code block.', error);
						return;
					}
					copyButton.replaceChildren(createCodeBlockIcon('check'));
					copyButton.classList.add('-copied');
					const copiedLabel = await localize('Copied');
					copyButton.setAttribute('aria-label', copiedLabel);
					copyButton.title = copiedLabel;
					if (copyFeedbackTimeout !== null) window.clearTimeout(copyFeedbackTimeout);
					copyFeedbackTimeout = window.setTimeout(() => {
						void (async () => {
							const copyLabel = await localize('Copy');
							copyButton.replaceChildren(createCodeBlockIcon('copy'));
							copyButton.classList.remove('-copied');
							copyButton.setAttribute('aria-label', copyLabel);
							copyButton.title = copyLabel;
							copyFeedbackTimeout = null;
						})();
					}, 3000);
				})();
			});
			copyButton.type = 'button';
			copyButton.classList.add('copy-code-button');
			actions.appendChild(copyButton);

			const editButton = createButton({ icon: createCodeBlockIcon('edit'), label: localize('Edit') }, () => {
				const position = this.getPosition();
				if (position === undefined) return;
				editAt(position)(view.state, view.dispatch, view);
			});
			editButton.type = 'button';
			editButton.classList.add('edit-code-button');
			actions.appendChild(editButton);

			const wrapButton = createButton({ icon: createCodeBlockIcon('wrap'), label: localize('Word wrap') }, () => {
				const wrapped = this.dom.classList.toggle('joplin-code-block-wrapped');
				wrapButton.classList.toggle('-active', wrapped);
				wrapButton.setAttribute('aria-pressed', String(wrapped));
			});
			wrapButton.type = 'button';
			wrapButton.classList.add('wrap-code-button');
			wrapButton.setAttribute('aria-pressed', 'false');
			actions.appendChild(wrapButton);
			this.dom.appendChild(actions);
		}

		// The link tooltip used for other in-editor links won't be shown for links within a
		// rendered source block -- these links need custom logic to be clickable:
		makeLinksClickableInElement(this.dom, view);

		this.updateContent_();
	}

	public stopEvent(event: Event) {
		if (!event.target || !this.dom.contains(event.target as globalThis.Node)) return false;
		return ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'dragstart', 'dragend'].includes(event.type);
	}

	private updateContent_() {
		const content = this.contentElement ?? this.dom;
		const setDomContentSafe = (html: string) => {
			content.innerHTML = sanitizeHtml(html);
		};

		const attrs = this.node.attrs as JoplinEditableAttributes;
		setDomContentSafe(attrs.contentHtml);
		if (isCodeBlock(this.node)) {
			for (const element of content.querySelectorAll<HTMLElement>('[contenteditable]')) {
				element.removeAttribute('contenteditable');
			}
		}
		postProcessRenderedHtml(content, this.node.isInline);
	}

	public update(node: ProseMirrorNode) {
		if (node.type.spec !== this.node.type.spec) {
			return false;
		}

		this.node = node;
		this.updateContent_();

		return true;
	}
}

const { plugin: externalEditorPlugin, hideEditor, editAt } = createExternalEditorPlugin({
	canEdit: (node: ProseMirrorNode) => {
		return (node.type.name === 'joplinEditableInline' || node.type.name === 'joplinEditableBlock') && !node.attrs.readOnly;
	},
	showEditor: (nodePosition, view, onHide) => {
		const node = view.state.doc.nodeAt(nodePosition);
		return node && isCodeBlock(node) ?
			createInlineCodeEditor(nodePosition, view, onHide) :
			createEditorDialogForNode(nodePosition, view, onHide);
	},
});

export { hideEditor as hideSourceBlockEditor, editAt as editSourceBlockAt };

export default [
	externalEditorPlugin,
	new Plugin({
		props: {
			nodeViews: {
				joplinEditableInline: (node, view, getPosition) => new EditableSourceBlockView(node, true, view, getPosition),
				joplinEditableBlock: (node, view, getPosition) => new EditableSourceBlockView(node, false, view, getPosition),
			},
		},
	}),
	...['joplinEditableInline', 'joplinEditableBlock'].map(nodeName => (
		createFloatingButtonPlugin(nodeName, [
			{
				label: _ => _('Edit'),
				className: 'edit-button',
				command: (_node, offset) => editAt(offset),
			},
		], ToolbarType.AnchorTopRight)
	)),
];
