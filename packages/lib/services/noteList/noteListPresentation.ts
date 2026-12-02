import time from '../../time';
import { _ } from '../../locale';

export type NoteListGroup = 'today'|'past30days';

export const noteUpdatedTime = (note: { user_updated_time?: number; updated_time?: number }) => note.user_updated_time || note.updated_time || 0;

export const noteListGroup = (timestamp: number, now = Date.now()): NoteListGroup => {
	const noteDate = new Date(timestamp);
	const today = new Date(now);
	return noteDate.getFullYear() === today.getFullYear() &&
		noteDate.getMonth() === today.getMonth() &&
		noteDate.getDate() === today.getDate() ? 'today' : 'past30days';
};

export const noteListDateLabel = (timestamp: number, now = Date.now()) => {
	const isToday = noteListGroup(timestamp, now) === 'today';
	const format = isToday ? time.timeFormat() : 'MM/DD';
	const date = time.formatMsToLocal(timestamp, format);
	return isToday ? `${_('Today')} ${date}` : date;
};

export const noteBodyToPreviewText = (body: string) => {
	return (body || '')
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
		.replace(/(`+)(.*?)\1/g, '$2')
		.replace(/(^|\n)\s{0,3}#{1,6}\s+/g, '$1')
		.replace(/(^|\s)[>#*+-]\s/g, ' ')
		.replace(/[*_~#]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
};
