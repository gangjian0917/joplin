const storageKey = 'joplin-webapp-state-v1';

const $ = (selector) => document.querySelector(selector);
const elements = {
	app: $('.app-shell'),
	folderList: $('#folderList'),
	notesList: $('#notesList'),
	viewTitle: $('#viewTitle'),
	search: $('#searchInput'),
	title: $('#noteTitle'),
	body: $('#noteBody'),
	meta: $('#editorMeta'),
	pin: $('#pinButton'),
	settingsModal: $('#settingsModal'),
	syncStatus: $('#syncStatus'),
	toast: $('#toast'),
};

const defaultState = {
	folders: [],
	notes: [],
	view: 'all',
	selectedId: null,
	webdav: { url: '', username: '', encryptionEnabled: false },
};

const state = loadState();
let webdavPassword = '';
let masterKeyPassword = '';
const unlockedMasterKeys = new Map();
const remoteBatchSize = 20;
let remoteFileNames = [];
let remoteFileOffset = 0;
let loadingRemoteItems = false;
let remoteLoadError = false;
if (!state.selectedId && state.notes.length) state.selectedId = state.notes[0].id;

function loadState() {
	try {
		const saved = JSON.parse(localStorage.getItem(storageKey));
		const state = saved ? { ...defaultState, ...saved, webdav: { ...defaultState.webdav, ...saved.webdav } } : structuredClone(defaultState);
		delete state.server;
		return state;
	} catch {
		return structuredClone(defaultState);
	}
}

function saveState() {
	localStorage.setItem(storageKey, JSON.stringify(state));
}

function escapeHtml(value) {
	const node = document.createElement('div');
	node.textContent = value;
	return node.innerHTML;
}

function formatDate(timestamp) {
	const date = new Date(timestamp);
	const today = new Date();
	if (date.toLocaleDateString() === today.toLocaleDateString()) return '今天';
	if (date.getFullYear() === today.getFullYear()) return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
	return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
}

function notePreview(note) {
	return note.body.replace(/\s+/g, ' ').trim().slice(0, 80) || '无附加文本';
}

function countForView(view) {
	if (view === 'all') return state.notes.length;
	if (view === 'recent') return state.notes.filter((note) => note.updatedTime > Date.now() - 7 * 24 * 60 * 60 * 1000).length;
	if (view === 'pinned') return state.notes.filter((note) => note.pinned).length;
	return state.notes.filter((note) => note.parentId === view).length;
}

function renderFolders() {
	const views = [
		{ id: 'all', title: '所有备忘录', icon: 'folder' },
		{ id: 'pinned', title: '置顶备忘录', icon: 'pin' },
		{ id: 'recent', title: '最近删除', icon: 'clock' },
	];

	const icon = (type) => {
		if (type === 'pin') return '<svg viewBox="0 0 24 24"><path d="M8 3h8l-1 5 3 3v2H6v-2l3-3zM12 13v8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
		if (type === 'clock') return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
		return '<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
	};

	const builtIn = views.map((view) => `
		<button class="folder-item ${state.view === view.id ? 'active' : ''}" data-view="${view.id}">
			${icon(view.icon)}<span>${view.title}</span><span class="count">${countForView(view.id)}</span>
		</button>
	`).join('');

	const custom = state.folders.map((folder) => `
		<button class="folder-item user-folder ${state.view === folder.id ? 'active' : ''}" data-view="${folder.id}">
			<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
			<span>${escapeHtml(folder.title)}</span><span class="count">${countForView(folder.id)}</span>
		</button>
	`).join('');

	elements.folderList.innerHTML = builtIn + custom;
}

function filteredNotes() {
	const query = elements.search.value.trim().toLowerCase();
	let notes = [...state.notes];
	if (state.view === 'pinned') notes = notes.filter((note) => note.pinned);
	else if (state.view === 'recent') notes = notes.filter((note) => note.updatedTime > Date.now() - 7 * 24 * 60 * 60 * 1000);
	else if (state.view !== 'all') notes = notes.filter((note) => note.parentId === state.view);
	if (query) notes = notes.filter((note) => `${note.title}\n${note.body}`.toLowerCase().includes(query));
	return notes.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedTime - a.updatedTime);
}

function viewTitle() {
	if (state.view === 'all') return '所有备忘录';
	if (state.view === 'pinned') return '置顶备忘录';
	if (state.view === 'recent') return '最近删除';
	return state.folders.find((folder) => folder.id === state.view)?.title || '备忘录';
}

function renderNotes() {
	const notes = filteredNotes();
	elements.viewTitle.textContent = viewTitle();
	const noteMarkup = notes.length ? notes.map((note) => `
		<button class="note-card ${state.selectedId === note.id ? 'active' : ''}" data-note-id="${note.id}">
			<span class="note-card-title">${escapeHtml(note.title || '新建备忘录')}</span>
			<span class="note-card-meta">
				<span class="note-card-date">${formatDate(note.updatedTime)}</span>
				<span class="note-card-preview">${escapeHtml(notePreview(note))}</span>
			</span>
		</button>
	`).join('') : '<div class="empty-list">没有备忘录</div>';
	const loadingMarkup = remoteFileOffset < remoteFileNames.length
		? `<div class="list-loading">${loadingRemoteItems ? '正在加载更多备忘录…' : remoteLoadError ? '加载失败，请点击同步重试' : '向下滚动加载更多备忘录'}</div>`
		: '';
	elements.notesList.innerHTML = noteMarkup + loadingMarkup;
}

function selectedNote() {
	return state.notes.find((note) => note.id === state.selectedId) || null;
}

function renderEditor() {
	const note = selectedNote();
	if (!note) {
		elements.title.value = '';
		elements.body.value = '';
		elements.meta.textContent = '';
		return;
	}
	elements.title.value = note.title;
	elements.body.value = note.body;
	elements.meta.textContent = new Date(note.updatedTime).toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	elements.pin.classList.toggle('active', Boolean(note.pinned));
}

function render() {
	renderFolders();
	renderNotes();
	renderEditor();
	saveState();
}

elements.folderList.addEventListener('click', async (event) => {
	const button = event.target.closest('[data-view]');
	if (!button) return;
	state.view = button.dataset.view;
	render();
	await loadMoreIfListIsShort();
});

elements.notesList.addEventListener('click', (event) => {
	const button = event.target.closest('[data-note-id]');
	if (!button) return;
	state.selectedId = button.dataset.noteId;
	render();
	if (window.innerWidth <= 720) elements.app.classList.add('editor-open');
});

elements.notesList.addEventListener('scroll', async () => {
	if (elements.notesList.scrollHeight - elements.notesList.scrollTop - elements.notesList.clientHeight < 120) {
		try {
			await loadMoreRemoteItems();
		} catch (error) {
			elements.syncStatus.textContent = error.message;
			showToast(error.message);
		}
	}
});

elements.search.addEventListener('input', async () => {
	renderNotes();
	await loadMoreIfListIsShort();
});
$('#mobileBackButton').addEventListener('click', () => elements.app.classList.remove('editor-open'));

$('#settingsButton').addEventListener('click', openSettings);
$('#closeSettingsButton').addEventListener('click', closeSettings);
$('#disconnectButton').addEventListener('click', disconnectWebdav);
$('#connectButton').addEventListener('click', connectWebdav);

elements.settingsModal.addEventListener('click', (event) => {
	if (event.target === elements.settingsModal) closeSettings();
});

function openSettings() {
	$('#webdavUrl').value = state.webdav.url || '';
	$('#webdavUsername').value = state.webdav.username || '';
	$('#webdavPassword').value = webdavPassword;
	$('#masterKeyPassword').value = masterKeyPassword;
	elements.syncStatus.textContent = webdavPassword ? 'WebDAV 已连接' : '请输入 WebDAV 凭据';
	elements.settingsModal.hidden = false;
}

function closeSettings() {
	elements.settingsModal.hidden = true;
}

function disconnectWebdav() {
	webdavPassword = '';
	masterKeyPassword = '';
	unlockedMasterKeys.clear();
	remoteFileNames = [];
	remoteFileOffset = 0;
	remoteLoadError = false;
	renderNotes();
	elements.syncStatus.textContent = '已断开连接';
	showToast('已断开 WebDAV');
}

function showToast(message) {
	elements.toast.textContent = message;
	elements.toast.classList.add('show');
	clearTimeout(showToast.timer);
	showToast.timer = setTimeout(() => elements.toast.classList.remove('show'), 2600);
}

function utf8ToBase64(value) {
	const bytes = new TextEncoder().encode(value);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function base64ToBytes(value) {
	const binary = atob(value);
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToHex(bytes) {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function bytesToUtf16(bytes) {
	if (bytes.length % 2) throw new Error('无效的 UTF-16LE 加密数据');
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let output = '';
	const blockSize = 8192;
	for (let offset = 0; offset < bytes.length; offset += blockSize * 2) {
		const chars = [];
		for (let i = offset; i < Math.min(offset + blockSize * 2, bytes.length); i += 2) chars.push(view.getUint16(i, true));
		output += String.fromCharCode(...chars);
	}
	return output;
}

async function deriveJoplinKey(password, salt, iterations) {
	const rawKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'PBKDF2', salt, iterations, hash: 'SHA-512' },
		rawKey,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt'],
	);
}

async function decryptGcm(password, serialized, iterations) {
	const data = JSON.parse(serialized);
	const key = await deriveJoplinKey(password, base64ToBytes(data.salt), iterations);
	return new Uint8Array(await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: base64ToBytes(data.iv), tagLength: 128 },
		key,
		base64ToBytes(data.ct),
	));
}

async function decryptMasterKey(masterKey, password) {
	if (masterKey.encryption_method === 8) {
		return bytesToHex(await decryptGcm(password, masterKey.content, 220000));
	}
	if (masterKey.encryption_method >= 1 && masterKey.encryption_method <= 7 && window.sjcl) {
		const plainText = window.sjcl.json.decrypt(password, masterKey.content);
		if (masterKey.encryption_method === 2) {
			const checksum = bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plainText))));
			if (checksum !== masterKey.checksum) throw new Error('主密钥校验和不匹配');
		}
		return plainText;
	}
	throw new Error(`暂不支持主密钥加密算法：${masterKey.encryption_method}`);
}

async function decryptJoplinString(cipherText) {
	if (!cipherText.startsWith('JED01')) throw new Error('密文不是有效的 Joplin E2EE 数据');
	const metadataLength = Number.parseInt(cipherText.slice(5, 11), 16);
	const metadata = cipherText.slice(11, 11 + metadataLength);
	if (metadata.length !== metadataLength || metadata.length < 34) throw new Error('Joplin E2EE 数据头损坏');
	const method = Number.parseInt(metadata.slice(0, 2), 16);
	const masterKeyId = metadata.slice(2, 34);
	const masterKey = unlockedMasterKeys.get(masterKeyId);
	if (!masterKey) throw new Error(`未解锁主密钥 ${masterKeyId}`);

	let offset = 11 + metadataLength;
	let output = '';
	while (offset < cipherText.length) {
		const length = Number.parseInt(cipherText.slice(offset, offset + 6), 16);
		if (!Number.isFinite(length) || length < 1) throw new Error('Joplin E2EE 加密块长度错误');
		offset += 6;
		const block = cipherText.slice(offset, offset + length);
		if (block.length !== length) throw new Error('Joplin E2EE 加密块不完整');
		offset += length;

		if (method === 10) {
			output += bytesToUtf16(await decryptGcm(masterKey, block, 3));
		} else if (method >= 1 && method <= 7 && window.sjcl) {
			let decrypted = window.sjcl.json.decrypt(masterKey, block);
			if (method === 5 || method === 7) decrypted = unescape(decrypted);
			output += decrypted;
		} else {
			throw new Error(`暂不支持笔记加密算法：${method}`);
		}
	}
	return output;
}

function parseJex(text) {
	const separator = text.lastIndexOf('\n\n');
	const propertiesText = separator >= 0 ? text.slice(separator + 2) : text;
	const contentText = separator >= 0 ? text.slice(0, separator) : '';
	const titleSeparator = contentText.indexOf('\n\n');
	const title = (titleSeparator >= 0 ? contentText.slice(0, titleSeparator) : contentText).replace(/\r$/, '');
	const body = titleSeparator >= 0 ? contentText.slice(titleSeparator + 2) : '';
	const properties = {};
	for (const line of propertiesText.split(/\r?\n/)) {
		const colon = line.indexOf(':');
		if (colon > 0) properties[line.slice(0, colon)] = line.slice(colon + 1).trim();
	}
	const readTime = (value) => /^\d+$/.test(value || '') ? Number(value) : Date.parse(value) || 0;
	return {
		...properties,
		id: properties.id || '',
		type: Number(properties.type_ || 1),
		title,
		body,
		parentId: properties.parent_id || '',
		createdTime: readTime(properties.created_time || properties.user_created_time),
		updatedTime: readTime(properties.updated_time || properties.user_updated_time),
		deletedTime: Number(properties.deleted_time || 0),
		encryptionApplied: Number(properties.encryption_applied || 0),
	};
}

function basicAuthHeader() {
	if (!webdavPassword) throw new Error('请先输入 WebDAV 密码');
	return `Basic ${utf8ToBase64(`${state.webdav.username}:${webdavPassword}`)}`;
}

function webdavRoot() {
	const root = new URL(state.webdav.url);
	if (!['http:', 'https:'].includes(root.protocol)) throw new Error('WebDAV 地址必须使用 HTTP 或 HTTPS');
	root.hash = '';
	root.search = '';
	if (!root.pathname.endsWith('/')) root.pathname += '/';
	return root;
}

async function webdavFetch(method, path = '', body = null, headers = {}) {
	if (method !== 'GET' && method !== 'PROPFIND') throw new Error(`只读模式禁止 WebDAV ${method}`);
	const url = new URL(path.split('/').map(encodeURIComponent).join('/'), webdavRoot());
	const response = await fetch(url, {
		method,
		body,
		headers: { Authorization: basicAuthHeader(), ...headers },
	});
	return response;
}

async function webdavGet(path, allowMissing = false) {
	const response = await webdavFetch('GET', path);
	if (allowMissing && response.status === 404) return null;
	if (!response.ok) throw new Error(`WebDAV 读取失败（${response.status}）：${path}`);
	return response.text();
}

async function listWebdavFiles() {
	const body = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/><d:resourcetype/></d:prop></d:propfind>';
	const response = await webdavFetch('PROPFIND', '', body, { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' });
	if (!response.ok) throw new Error(`WebDAV 目录读取失败（${response.status}）`);
	const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
	if (xml.querySelector('parsererror')) throw new Error('WebDAV 返回了无效的目录 XML');
	const root = webdavRoot();
	const rootPath = decodeURIComponent(root.pathname);
	return [...xml.getElementsByTagNameNS('DAV:', 'response')].map((resource) => {
		const href = resource.getElementsByTagNameNS('DAV:', 'href')[0]?.textContent || '';
		if (!href) return '';
		const path = decodeURIComponent(new URL(href, root).pathname);
		if (!path.startsWith(rootPath)) return '';
		return path.slice(rootPath.length).replace(/\/+$/, '');
	}).filter((path) => path && !path.includes('/'));
}

function parseSyncInfo(text) {
	if (!text) return null;
	let info;
	try {
		info = JSON.parse(text);
	} catch {
		throw new Error('WebDAV 的 info.json 不是有效的 Joplin 同步信息');
	}
	if (!info || typeof info !== 'object' || !('version' in info)) throw new Error('WebDAV info.json 缺少版本信息');
	return info;
}

async function prepareEncryption(info) {
	const remoteEnabled = Boolean(info.e2ee?.value);
	masterKeyPassword = $('#masterKeyPassword').value;
	state.webdav.encryptionEnabled = remoteEnabled;
	if (!remoteEnabled) {
		state.webdav.encryptionEnabled = false;
		unlockedMasterKeys.clear();
		return;
	}
	if (!masterKeyPassword) throw new Error('此 WebDAV 目录启用了 Joplin E2EE，请输入主密钥密码以解密');

	const keys = Array.isArray(info.masterKeys) ? info.masterKeys : [];
	if (!keys.length) {
		throw new Error('同步信息启用了 E2EE，但没有找到主密钥，无法解密');
	}

	unlockedMasterKeys.clear();
	for (const masterKey of keys) {
		try {
			unlockedMasterKeys.set(masterKey.id, await decryptMasterKey(masterKey, masterKeyPassword));
		} catch {
			throw new Error(`主密钥 ${masterKey.id} 解密失败；请检查密码。若此密钥使用了另一密码，本网页暂不支持分别解锁多个密码`);
		}
	}
	const activeId = info.activeMasterKeyId?.value;
	if (!activeId || !unlockedMasterKeys.has(activeId)) {
		throw new Error('同步信息中的活动主密钥不存在或无法解锁');
	}
	state.webdav.activeMasterKeyId = activeId;
}

async function loadRemoteItems(fileNames) {
	const remoteFolders = [];
	const remoteNotes = [];
	for (const fileName of fileNames) {
		if (!/^[0-9a-f]{32}\.md$/i.test(fileName)) continue;
		const raw = await webdavGet(fileName);
		if (!raw) continue;
		let item = parseJex(raw);
		if (item.encryptionApplied) {
			const outerItem = item;
			const decryptedItem = parseJex(await decryptJoplinString(item.encryption_cipher_text));
			item = {
				...outerItem,
				...decryptedItem,
				id: outerItem.id,
				parentId: outerItem.parentId,
				updatedTime: outerItem.updatedTime || decryptedItem.updatedTime,
				deletedTime: outerItem.deletedTime,
				type: outerItem.type,
				encryptionApplied: 1,
			};
		}
		item.createdTime ||= item.updatedTime || Date.now();
		item.updatedTime ||= item.createdTime;
		if (item.type === 2) {
			remoteFolders.push({ id: item.id, title: item.title, parentId: item.parentId, createdTime: item.createdTime, updatedTime: item.updatedTime, encryptionApplied: item.encryptionApplied });
		} else if (item.type === 1) {
			remoteNotes.push({ id: item.id, title: item.title, body: item.body, parentId: item.parentId, createdTime: item.createdTime, updatedTime: item.updatedTime, pinned: false, encryptionApplied: item.encryptionApplied, deletedTime: item.deletedTime });
		}
	}
	return { remoteFolders, remoteNotes };
}

async function loadMoreRemoteItems() {
	if (loadingRemoteItems || remoteLoadError || remoteFileOffset >= remoteFileNames.length) return;

	const batch = remoteFileNames.slice(remoteFileOffset, remoteFileOffset + remoteBatchSize);
	loadingRemoteItems = true;
	renderNotes();
	try {
		const { remoteFolders, remoteNotes } = await loadRemoteItems(batch);
		remoteFileOffset += batch.length;
		state.folders.push(...remoteFolders.filter((folder) => !state.folders.some((existing) => existing.id === folder.id)));
		state.notes.push(...remoteNotes.filter((note) => !note.deletedTime && !state.notes.some((existing) => existing.id === note.id)));
		if (!state.selectedId || !state.notes.some((note) => note.id === state.selectedId)) {
			state.selectedId = state.notes[0]?.id || null;
		}
		if (remoteFileOffset >= remoteFileNames.length
			&& state.view !== 'all'
			&& state.view !== 'pinned'
			&& state.view !== 'recent'
			&& !state.folders.some((folder) => folder.id === state.view)) {
			state.view = 'all';
		}
	} catch (error) {
		remoteLoadError = true;
		throw error;
	} finally {
		loadingRemoteItems = false;
		render();
	}

	if (remoteFileOffset < remoteFileNames.length
		&& elements.notesList.clientHeight > 0
		&& elements.notesList.scrollHeight <= elements.notesList.clientHeight) {
		await loadMoreRemoteItems();
	}
}

async function loadMoreIfListIsShort() {
	if (loadingRemoteItems
		|| remoteLoadError
		|| remoteFileOffset >= remoteFileNames.length
		|| elements.notesList.clientHeight <= 0
		|| elements.notesList.scrollHeight > elements.notesList.clientHeight) return;
	try {
		await loadMoreRemoteItems();
	} catch (error) {
		elements.syncStatus.textContent = error.message;
		showToast(error.message);
	}
}

async function syncWithWebdav() {
	const fileNames = await listWebdavFiles();
	const infoText = await webdavGet('info.json', true);
	const hasSyncFiles = fileNames.some((name) => /^[0-9a-f]{32}\.md$/i.test(name));
	if (!infoText && hasSyncFiles) throw new Error('此 WebDAV 目录已有 Joplin 数据但缺少 info.json，已停止同步以避免损坏数据');

	const info = parseSyncInfo(infoText) || {
		version: 3,
		e2ee: { value: false, updatedTime: 0 },
		activeMasterKeyId: { value: '', updatedTime: 0 },
		masterKeys: [],
		noteLockKey: null,
		ppk: { value: null, updatedTime: 0 },
		appMinVersion: '3.7.0',
		revisionServiceEnabled: { value: true, updatedTime: 0 },
		revisionServiceTtlDays: { value: 90, updatedTime: 0 },
	};

	await prepareEncryption(info);
	remoteFileNames = fileNames.filter((name) => /^[0-9a-f]{32}\.md$/i.test(name));
	remoteFileOffset = 0;
	remoteLoadError = false;
	state.folders = [];
	state.notes = [];
	state.selectedId = null;
	elements.notesList.scrollTop = 0;
	elements.syncStatus.textContent = '正在读取可见备忘录...';
	render();
	await loadMoreRemoteItems();
}

async function connectWebdav() {
	const url = $('#webdavUrl').value.trim();
	const username = $('#webdavUsername').value.trim();
	webdavPassword = $('#webdavPassword').value;
	masterKeyPassword = $('#masterKeyPassword').value;
	if (!url || !username || !webdavPassword) {
		elements.syncStatus.textContent = '请填写 WebDAV 地址、用户名和密码';
		return;
	}
	state.webdav = {
		url,
		username,
	};
	saveState();
	elements.syncStatus.textContent = '正在连接 WebDAV...';
	try {
		const response = await webdavFetch('PROPFIND', '', '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>', {
			Depth: '0',
			'Content-Type': 'application/xml; charset=utf-8',
		});
		if (!response.ok) throw new Error(`WebDAV 连接失败（${response.status}）`);
		await syncWithWebdav();
		elements.syncStatus.textContent = state.webdav.encryptionEnabled ? '只读拉取完成（Joplin E2EE）' : '只读拉取完成（未加密）';
		closeSettings();
		showToast('只读拉取完成');
	} catch (error) {
		elements.syncStatus.textContent = error.message;
		showToast(error.message);
	}
}

$('#syncButton').addEventListener('click', async () => {
	if (!webdavPassword || !state.webdav.url) return openSettings();
	try {
		masterKeyPassword = $('#masterKeyPassword').value || masterKeyPassword;
		await syncWithWebdav();
		elements.syncStatus.textContent = state.webdav.encryptionEnabled ? '只读拉取完成（Joplin E2EE）' : '只读拉取完成（未加密）';
		showToast('只读拉取完成');
	} catch (error) {
		elements.syncStatus.textContent = error.message;
		showToast(error.message);
	}
});

render();
