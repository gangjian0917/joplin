import { _ } from '../../locale';
import { noteBodyToPreviewText, noteListDateLabel, noteListGroup } from './noteListPresentation';

describe('noteListPresentation', () => {
	test('groups notes by local calendar day and formats their update time', () => {
		const now = new Date(2026, 10, 27, 15, 0).getTime();
		const today = new Date(2026, 10, 27, 9, 47).getTime();
		const yesterday = new Date(2026, 10, 26, 23, 59).getTime();

		expect(noteListGroup(today, now)).toBe('today');
		expect(noteListGroup(yesterday, now)).toBe('past30days');
		expect(noteListDateLabel(today, now)).toBe(`${_('Today')} 09:47`);
		expect(noteListDateLabel(yesterday, now)).toBe('11/26');
	});

	test('converts note markdown to a concise text preview', () => {
		expect(noteBodyToPreviewText('## Heading\n\nA **bold** [link](https://example.com) ![photo](:/resource)\n\n```js\nconst x = 1;\n```'))
			.toBe('Heading A bold link');
	});
});
