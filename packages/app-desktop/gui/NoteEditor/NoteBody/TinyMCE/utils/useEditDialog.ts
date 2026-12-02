import { RefObject, useMemo } from 'react';
import type { Editor } from 'tinymce';
import { DispatchDidUpdateCallback, TinyMceEditorEvents } from './types';
import { MarkupToHtmlHandler } from '../../../utils/types';
import { _ } from '@joplin/lib/locale';
import enableTextAreaTab, { TextAreaTabHandler } from './enableTextAreaTab';
import { MarkupToHtml } from '@joplin/renderer';
import { getGlobalSettings } from '@joplin/renderer/types';
import hljs from '@joplin/renderer/highlight';
import Setting from '@joplin/lib/models/Setting';
import { addCodeBlockControls, isFencedCodeBlock } from './codeBlockUtils';
import { focus } from '@joplin/lib/utils/focusHandler';

interface Props {
	editor: Editor;
	markupToHtml: RefObject<MarkupToHtmlHandler>;
	dispatchDidUpdate: DispatchDidUpdateCallback;
}

export interface EditDialogControl {
	editNew: ()=> void;
	editExisting: (elementInEditable: Node)=> void;
	isEditable: (element: Node)=> boolean;
}

interface SourceInfo {
	openCharacters: string;
	closeCharacters: string;
	content: string;
	node: Element;
	language: string;
}

function findBlockSource(node: Element): SourceInfo {
	const sources = node.getElementsByClassName('joplin-source');
	if (!sources.length) throw new Error('No source for node');
	const source = sources[0];

	return {
		openCharacters: source.getAttribute('data-joplin-source-open'),
		closeCharacters: source.getAttribute('data-joplin-source-close'),
		content: source.textContent,
		node: source,
		language: source.getAttribute('data-joplin-language') || '',
	};
}

function newBlockSource(language = '', content = '', previousSource: SourceInfo = null): SourceInfo {
	let fence = '```';

	if (language === 'katex') {
		if (previousSource && previousSource.openCharacters === '$') {
			fence = '$';
		} else {
			fence = '$$';
		}
	} else if (language === 'frontmatter') {
		// Frontmatter uses --- delimiters instead of code fences
		return {
			openCharacters: '---\n',
			closeCharacters: '\n---\n',
			content: content,
			node: null,
			language: language,
		};
	}

	const fenceLanguage = language === 'katex' ? '' : language;

	return {
		openCharacters: fence === '$' ? '$' : `\n${fence}${fenceLanguage}\n`,
		closeCharacters: fence === '$' ? '$' : `\n${fence}\n`,
		content: content,
		node: null,
		language: language,
	};
}

function editableInnerHtml(html: string): string {
	const temp = document.createElement('div');
	temp.innerHTML = html;
	const editable = temp.getElementsByClassName('joplin-editable');
	if (!editable.length) throw new Error(`Invalid joplin-editable: ${html}`);
	return editable[0].innerHTML;
}

function openInlineCodeEditor(
	editor: Editor,
	markupToHtml: RefObject<MarkupToHtmlHandler>,
	dispatchDidUpdate: DispatchDidUpdateCallback,
	editable: Element,
	onEdit: (editable: HTMLElement)=> void,
) {
	const existingEditor = editable.querySelector<HTMLTextAreaElement>('.joplin-code-block-editor-input');
	if (existingEditor) {
		focus('TinyMCE::inlineCodeEditor', existingEditor);
		return;
	}

	const source = findBlockSource(editable);
	const doc = editable.ownerDocument;
	const editorContainer = doc.createElement('div');
	editorContainer.classList.add('joplin-code-block-editor');
	editorContainer.setAttribute('contenteditable', 'true');
	editorContainer.setAttribute('data-mce-bogus', 'all');

	const languageLabel = doc.createElement('label');
	languageLabel.classList.add('joplin-code-block-editor-language');
	languageLabel.appendChild(doc.createTextNode(_('Language')));

	const languageSelect = doc.createElement('select');
	languageSelect.setAttribute('aria-label', _('Language'));
	const languages = Array.from(new Set([
		...hljs.listLanguages(),
		source.language,
	])).filter(Boolean).sort();
	for (const language of ['', ...languages]) {
		const option = doc.createElement('option');
		option.value = language;
		option.textContent = language || _('Plain text');
		languageSelect.appendChild(option);
	}
	languageSelect.value = source.language;
	languageLabel.appendChild(languageSelect);

	const textArea = doc.createElement('textarea');
	textArea.classList.add('joplin-code-block-editor-input');
	textArea.rows = 10;
	textArea.value = source.content;

	const doneButton = doc.createElement('button');
	doneButton.type = 'button';
	doneButton.classList.add('joplin-code-block-editor-done');
	doneButton.textContent = 'Done';

	for (const child of editable.children) {
		if (child !== source.node) child.setAttribute('hidden', '');
	}
	editorContainer.append(languageLabel, textArea, doneButton);
	editable.appendChild(editorContainer);

	const fence = source.openCharacters.match(/^(`{3,}|~{3,})/);
	if (!fence) {
		throw new Error('Unable to determine the code fence.');
	}
	const openingInfo = source.openCharacters.slice(fence[0].length).split('\n', 1)[0];
	const openingInfoSuffix = openingInfo.replace(/^\S*/, '');
	let language = source.language;
	const updateSourceLanguage = () => {
		language = languageSelect.value;
		source.node.setAttribute('data-joplin-language', language);
		source.node.setAttribute('data-joplin-source-open', `${fence[0]}${language}${openingInfoSuffix}\n`);
		editor.fire(TinyMceEditorEvents.JoplinChange);
		dispatchDidUpdate(editor);
	};
	languageSelect.addEventListener('change', updateSourceLanguage);

	const tabHandler = enableTextAreaTab([textArea]);
	textArea.addEventListener('input', () => {
		source.node.textContent = textArea.value;
		editor.fire(TinyMceEditorEvents.JoplinChange);
		dispatchDidUpdate(editor);
	});

	doneButton.addEventListener('click', async () => {
		const md = `${fence[0]}${language}${openingInfoSuffix}\n${textArea.value}${source.closeCharacters}`;
		const result = await markupToHtml.current(
			MarkupToHtml.MARKUP_LANGUAGE_MARKDOWN,
			md,
			{ bodyOnly: true, globalSettings: getGlobalSettings(Setting) },
		);
		editable.innerHTML = editableInnerHtml(result.html);
		addCodeBlockControls(editor.getBody(), onEdit);
		tabHandler.remove();
		editor.fire(TinyMceEditorEvents.JoplinChange);
		dispatchDidUpdate(editor);
	});

	focus('TinyMCE::inlineCodeEditor', textArea);
}

function openEditDialog(
	editor: Editor,
	markupToHtml: RefObject<MarkupToHtmlHandler>,
	dispatchDidUpdate: DispatchDidUpdateCallback,
	editable: Element,
) {
	const source = editable ? findBlockSource(editable) : newBlockSource();
	const languages = Array.from(new Set([
		...hljs.listLanguages(),
		'frontmatter',
		'katex',
		source.language,
	])).filter(Boolean).sort();
	let tabHandler: TextAreaTabHandler|null = null;

	editor.windowManager.open({
		title: _('Edit'),
		size: 'large',
		initialData: {
			codeTextArea: source.content,
			languageInput: source.language,
		},
		// eslint-disable-next-line @typescript-eslint/no-explicit-any -- TinyMCE dialog API is not exposed as a public type
		onSubmit: async (dialogApi: any) => {
			const newSource = newBlockSource(dialogApi.getData().languageInput, dialogApi.getData().codeTextArea, source);
			const md = `${newSource.openCharacters}${newSource.content}${newSource.closeCharacters}`;
			const result = await markupToHtml.current(MarkupToHtml.MARKUP_LANGUAGE_MARKDOWN, md, { bodyOnly: true, globalSettings: getGlobalSettings(Setting) });

			// markupToHtml will return the complete editable HTML, but we only
			// want to update the inner HTML, so as not to break additional props that
			// are added by TinyMCE on the main node.

			if (editable) {
				editable.innerHTML = editableInnerHtml(result.html);
			} else {
				editor.insertContent(result.html);
			}

			dialogApi.close();
			editor.fire(TinyMceEditorEvents.JoplinChange);
			dispatchDidUpdate(editor);
		},
		onClose: () => {
			tabHandler?.remove();
		},
		body: {
			type: 'panel',
			items: [
				{
					type: 'selectbox',
					name: 'languageInput',
					label: 'Language',
					items: [
						{ text: _('Plain text'), value: '' },
						...languages.map(language => ({ text: language, value: language })),
					],
					// Katex is a special case with special opening/closing tags
					// and we don't currently handle switching the language in this case.
					enabled: source.language !== 'katex',
				},
				{
					type: 'textarea',
					name: 'codeTextArea',
				},
			],
		},
		buttons: [
			{
				type: 'submit',
				text: 'OK',
			},
		],
	});

	window.requestAnimationFrame(() => {
		const containerDocument = editor.getContainer().ownerDocument;
		const textAreas = containerDocument.querySelectorAll<HTMLTextAreaElement>('.tox-textarea');
		tabHandler = enableTextAreaTab([...textAreas]);
	});
}

const findEditableContainer = (node: Node) => {
	if (node.nodeName.startsWith('#')) { // Not an element, e.g. #text
		node = node.parentElement;
	}
	const editable = (node as Element)?.closest('.joplin-editable');
	// `.joplin-editable` elements inside `.mce-offscreen-selection` are clones TinyMCE
	// creates to render the control selection, not the note's real content.
	if (editable?.closest('.mce-offscreen-selection')) return null;
	return editable;
};

const useEditDialog = ({
	editor, markupToHtml, dispatchDidUpdate,
}: Props): EditDialogControl => {
	return useMemo(() => {
		const edit = (editable: Element|null) => {
			if (editable && isFencedCodeBlock(editable)) {
				openInlineCodeEditor(editor, markupToHtml, dispatchDidUpdate, editable, edit);
				return;
			}
			openEditDialog(editor, markupToHtml, dispatchDidUpdate, editable);
		};

		return {
			isEditable: element => !!findEditableContainer(element),
			editExisting: (element: Node) => {
				const editable = findEditableContainer(element);
				if (editable) {
					edit(editable);
				}
			},
			editNew: () => {
				edit(null);
			},
		};
	}, [editor, markupToHtml, dispatchDidUpdate]);
};

export default useEditDialog;
