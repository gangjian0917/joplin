import { _ } from '../../locale';
import CommandService from '../CommandService';
import { ItemFlow, ListRenderer, OnClickEvent } from '../plugins/api/noteListType';
import checkboxPieCss from './checkboxPieCss';
import isNoteLockEnabled from '../noteLock/isNoteLockEnabled';
import Resource from '../../models/Resource';
import markdownUtils from '../../markdownUtils';
import { toForwardSlashes } from '@joplin/utils/path';
import { noteBodyToPreviewText, noteListDateLabel, noteUpdatedTime } from './noteListPresentation';

interface CheckboxStats {
	total: number;
	checked: number;
	percent: number;
	isComplete: boolean;
}

interface Props {
	note: {
		id: string;
		title: string;
		is_todo: number;
		todo_completed: number;
		is_locked: number;
		checkboxes: CheckboxStats | null;
		body: string;
		updated_time?: number;
		user_updated_time?: number;
		previewText?: string;
		previewImageUrl?: string;
		displayDate?: string;
	};
	item: {
		// index: number;
		size: {
			height: number;
		};
		selected: boolean;
	};
}

const renderer: ListRenderer = {
	id: 'compact',

	label: async () => _('Compact'),

	flow: ItemFlow.TopToBottom,

	itemSize: {
		width: 0,
		height: 90,
	},

	dependencies: [
		// 'item.index',
		'item.selected',
		'item.size.height',
		'note.checkboxes',
		'note.id',
		'note.is_locked',
		'note.is_published',
		'note.is_shared',
		'note.is_todo',
		'note.isWatched',
		'note.title',
		'note.todo_completed',
		'note.todoStatusText',
		'note.body',
		'note.updated_time',
		'note.user_updated_time',
	],

	itemCss: // css
		`
		& {
			box-sizing: border-box;
			position: relative;
			padding: 3px 12px;
		}

		> .content {
			display: flex;
			box-sizing: border-box;
			position: relative;
			width: 100%;
			height: 100%;
			border-radius: 8px;
			align-items: center;
			gap: 10px;
			padding: 1px 12px;
			transition: background-color 0.12s ease;

			> .details {
				flex: 1 1 0%;
				min-width: 0;
				overflow: hidden;
			}

			> .thumbnail {
				width: 60px;
				height: 60px;
				flex: 0 0 60px;
				border-radius: 7px;
				object-fit: cover;
			}
	
			> .checkbox {
				display: flex;
				align-items: center;

				> input {
					margin: 0px 10px 1px 0px;
					accent-color: var(--joplin-selected-color2);
				}
			}
	
			.title {
				font-family: var(--joplin-font-family);
				font-size: 16px;
				font-weight: 650;
				text-decoration: none;
				color: var(--joplin-color);
				cursor: default;
				white-space: nowrap;
				min-width: 0;
				display: flex;
				align-items: center;
				overflow: hidden;

				> span {
					overflow: hidden;
					text-overflow: ellipsis;
					white-space: nowrap;
				}

				> .watchedicon {
					display: none;
					padding-right: 4px;
					color: var(--joplin-color);
				}

				> .lockedicon {
					padding-right: 4px;
					color: var(--joplin-color);
				}
			}

			> .details > .preview {
				margin-top: 4px;
				color: var(--joplin-color-faded);
				font-family: var(--joplin-font-family);
				font-size: 13px;
				font-weight: 300;
				line-height: 1.45;
				display: -webkit-box;
				-webkit-box-orient: vertical;
				-webkit-line-clamp: 2;
				overflow: hidden;
				overflow-wrap: anywhere;
			}

			> .details > .preview > .date {
				margin-right: 5px;
				color: var(--joplin-color);
				font-weight: 400;
			}

			> .checkbox-pie {
				display: flex;
				align-items: center;
				padding-left: 8px;
			}
		}

		${checkboxPieCss}

		> .content.-selected,
		&:hover > .content:not(.-selected),
		&.-focus-visible > .content:not(.-selected) {
			background-color: var(--joplin-note-list-selected-background-color, var(--joplin-selected-color));
		}

		&:hover > .content:not(.-selected),
		&.-focus-visible > .content:not(.-selected) {
			background-color: var(--joplin-background-color-hover3);
		}

		> .content.-shared .title {
			color: var(--joplin-color-warn3);
		}

		> .content.-published .title {
			color: var(--joplin-color4);
		}

		> .content.-selected .title {
			font-weight: 600;
		}

		> .content.-selected .title,
		> .content.-published.-selected .title,
		> .content.-shared.-selected .title,
		> .content.-selected .title > .watchedicon,
		> .content.-selected .title > .lockedicon {
			color: var(--joplin-note-list-selected-text-color, var(--joplin-selected-text-color, var(--joplin-color)));
		}

		> .content.-completed .title {
			opacity: 0.5;
		}

		> .content.-watched .title > .watchedicon {
			display: inline;
		}
	`,

	headerTemplate: // html
		`
		<button data-id="title">Title</button><button data-id="updated">Updated</button>
	`,

	onHeaderClick: async (event: OnClickEvent) => {
		const field = event.elementId === 'title' ? 'title' : 'user_updated_time';
		void CommandService.instance().execute('toggleNotesSortOrderField', field);
	},

	itemTemplate: // html
		`
		<div class="content {{#item.selected}}-selected{{/item.selected}} {{#note.is_shared}}-shared{{/note.is_shared}} {{#note.is_published}}-published{{/note.is_published}} {{#note.todo_completed}}-completed{{/note.todo_completed}} {{#note.isWatched}}-watched{{/note.isWatched}}">
			{{#note.is_todo}}
				<div class="checkbox">
					<input
						data-id="todo-checkbox"
						type="checkbox"
						aria-label="{{note.todoStatusText}}"
						tabindex="-1"
						{{#note.todo_completed}}checked="checked"{{/note.todo_completed}}
					>
				</div>
			{{/note.is_todo}}
			<div class="details">
				<div class="title" data-id="{{note.id}}">
					<i class="watchedicon fa fa-share-square"></i>
					{{#note.is_locked}}<i class="lockedicon fa fa-lock"></i>{{/note.is_locked}}
					<span>{{note.title}}</span>
				</div>
				<div class="preview"><span class="date">{{note.displayDate}}</span>{{note.previewText}}</div>
			</div>
			{{#note.previewImageUrl}}<img class="thumbnail" src="{{note.previewImageUrl}}" alt="">{{/note.previewImageUrl}}
			{{#checkboxStats}}
				<div class="checkbox-pie" title="{{checked}}/{{total}}">
					{{#isComplete}}
						<div class="pie -complete">✓</div>
					{{/isComplete}}
					{{^isComplete}}
						<div class="pie" style="--percent: {{percent}};"></div>
					{{/isComplete}}
				</div>
			{{/checkboxStats}}
		</div>
	`,

	onRenderNote: async (props: Props) => {
		const updatedTime = noteUpdatedTime(props.note);
		const noteBody = props.note.body ?? '';
		let previewImageUrl = '';
		const imageUrls = [
			...markdownUtils.extractImageUrls(noteBody),
			...[...noteBody.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]),
		];
		for (const imageUrl of imageUrls) {
			if (!Resource.isResourceUrl(imageUrl)) continue;
			const resource = await Resource.load(Resource.urlToId(imageUrl), {
				fields: ['id', 'mime', 'file_extension', 'encryption_blob_encrypted'],
			});
			if (!resource || !Resource.isSupportedImageMimeType(resource.mime) || resource.encryption_blob_encrypted) continue;
			if (await Resource.readyStatus(resource) !== 'ok') continue;
			const path = toForwardSlashes(Resource.fullPath(resource));
			previewImageUrl = `joplin-content://note-viewer/${encodeURI(path)}`;
			break;
		}

		return {
			...props,
			note: {
				...props.note,
				is_locked: isNoteLockEnabled() ? props.note.is_locked : 0,
				previewText: noteBodyToPreviewText(noteBody),
				previewImageUrl,
				displayDate: noteListDateLabel(updatedTime),
			},
			checkboxStats: props.note.checkboxes,
		};
	},
};

export default renderer;
