import { Editor, EditorEvent } from 'tinymce';
import { EditDialogControl } from './useEditDialog';
import { useEffect } from 'react';
import { TinyMceEditorEvents } from './types';
import { addCodeBlockControls, isFencedCodeBlock, setCodeBlockContentEditable } from './codeBlockUtils';

const useEditDialogEventListeners = (editor: Editor|null, editDialog: EditDialogControl) => {
	useEffect(() => {
		if (!editor) return () => {};

		const updateCodeBlockButtons = () => {
			addCodeBlockControls(editor.getBody(), editable => editDialog.editExisting(editable));
		};
		const prepareCodeBlockSerialization = () => setCodeBlockContentEditable(editor.getBody(), false);
		const restoreCodeBlockSelection = () => updateCodeBlockButtons();
		updateCodeBlockButtons();
		editor.on('SetContent', updateCodeBlockButtons);
		editor.on('BeforeGetContent', prepareCodeBlockSerialization);
		editor.on('GetContent', restoreCodeBlockSelection);

		// TinyMCE renders the control selection of a contenteditable=false region by
		// deep-cloning the region into an in-body `.mce-offscreen-selection` container
		// and moving the DOM selection into the clone. That clone must never be created
		// for fenced code blocks: they have their own edit controls, and once the
		// inline editor is open the clone contains a stale copy of it. Clicking Edit
		// repeatedly then pressing Done leaves the selection anchored inside the clone,
		// which makes the note uneditable. Cancelling ObjectSelected skips TinyMCE's
		// control selection for these blocks entirely.
		const objectSelectedHandler = (event: EditorEvent<{ target: Node }>) => {
			const target = event.target;
			if (target instanceof Element && isFencedCodeBlock(target)) {
				event.preventDefault();
			}
		};
		editor.on('ObjectSelected', objectSelectedHandler);

		const dblClickHandler = (event: Event) => {
			const target = event.target as Element|null;
			if (!target || typeof target.closest !== 'function') return;
			if (target.closest('.joplin-code-block-actions, .joplin-code-block-editor')) return;
			if (target.closest('.joplin-code-block pre.hljs')) return;
			editDialog.editExisting(target);
		};

		const keyDownHandler = (event: KeyboardEvent) => {
			const target = event.target as Element|null;
			if (target && typeof target.closest === 'function' && target.closest('.joplin-code-block-editor')) return;

			const hasModifiers = event.shiftKey || event.altKey || event.ctrlKey || event.metaKey;
			if (event.code === 'Enter' && !event.isComposing && !hasModifiers) {
				const selection = editor.selection.getNode();
				if (editDialog.isEditable(selection)) {
					editDialog.editExisting(selection);
					event.preventDefault();
				}
			}
		};

		editor.on(TinyMceEditorEvents.KeyDown, keyDownHandler);
		editor.on('DblClick', dblClickHandler);
		return () => {
			editor.off(TinyMceEditorEvents.KeyDown, keyDownHandler);
			editor.off('DblClick', dblClickHandler);
			editor.off('SetContent', updateCodeBlockButtons);
			editor.off('BeforeGetContent', prepareCodeBlockSerialization);
			editor.off('GetContent', restoreCodeBlockSelection);
			editor.off('ObjectSelected', objectSelectedHandler);
		};
	}, [editor, editDialog]);
};

export default useEditDialogEventListeners;
