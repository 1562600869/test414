let state = {
    currentUser: null,
    users: [],
    projects: [],
    keys: [],
    translations: [],
    notifications: [],
    editingProjectId: null,
    editingKeyId: null,
    pendingRejectId: null
};

async function api(url, options = {}) {
    const defaultOptions = {
        headers: { 'Content-Type': 'application/json' }
    };
    if (options.body) {
        options.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const res = await fetch(url, { ...defaultOptions, ...options });
    return await res.json();
}

async function loadAllData() {
    state.users = await api('/api/users');
    state.projects = await api('/api/projects');
    state.keys = await api('/api/keys');
    state.translations = await api('/api/translations');
    
    if (state.currentUser) {
        state.notifications = await api(`/api/notifications?user_id=${state.currentUser.id}`);
    }
    
    updateNotificationBadge();
    populateFilters();
    renderCurrentView();
}

function updateNotificationBadge() {
    const unread = state.notifications.filter(n => !n.read).length;
    document.getElementById('notificationCount').textContent = unread;
}

function populateUserSelect() {
    const select = document.getElementById('currentUser');
    select.innerHTML = state.users.map(u => 
        `<option value="${u.id}">${u.name} (${u.role})</option>`
    ).join('');
    
    select.onchange = () => {
        const userId = select.value;
        state.currentUser = state.users.find(u => u.id === userId);
        loadAllData();
    };
    
    if (state.users.length > 0) {
        state.currentUser = state.users[0];
        select.value = state.currentUser.id;
    }
}

function populateFilters() {
    const projectFilters = ['keyProjectFilter', 'workProjectFilter', 'reviewProjectFilter', 'statProjectFilter', 'exportProjectFilter', 'keyProject'];
    projectFilters.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const currentVal = el.value;
            el.innerHTML = `<option value="">选择项目</option>` + 
                state.projects.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
            if (currentVal && state.projects.some(p => p.id === currentVal)) {
                el.value = currentVal;
            }
        }
    });

    const workLangFilter = document.getElementById('workLanguageFilter');
    if (workLangFilter) {
        const projectId = document.getElementById('workProjectFilter').value;
        const project = state.projects.find(p => p.id === projectId);
        if (project) {
            workLangFilter.innerHTML = `<option value="">选择目标语言</option>` +
                project.target_languages.map(l => `<option value="${l}">${l}</option>`).join('');
        } else {
            workLangFilter.innerHTML = `<option value="">选择目标语言</option>`;
        }
    }

    const reviewLangFilter = document.getElementById('reviewLanguageFilter');
    if (reviewLangFilter) {
        const projectId = document.getElementById('reviewProjectFilter').value;
        const project = state.projects.find(p => p.id === projectId);
        if (project) {
            reviewLangFilter.innerHTML = `<option value="">选择语言</option>` +
                project.target_languages.map(l => `<option value="${l}">${l}</option>`).join('');
        } else {
            reviewLangFilter.innerHTML = `<option value="">选择语言</option>`;
        }
    }

    const keyVersionFilter = document.getElementById('keyVersionFilter');
    if (keyVersionFilter) {
        const projectId = document.getElementById('keyProjectFilter').value;
        const project = state.projects.find(p => p.id === projectId);
        if (project) {
            keyVersionFilter.innerHTML = `<option value="">选择版本</option>` +
                (project.versions || ['v1.0']).map(v => `<option value="${v}">${v}</option>`).join('');
        } else {
            keyVersionFilter.innerHTML = `<option value="">选择版本</option>`;
        }
    }
}

function initNavigation() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
            item.classList.add('active');
            const viewId = 'view-' + item.dataset.view;
            document.getElementById(viewId).classList.add('active');
            renderCurrentView();
        });
    });

    document.getElementById('notificationBtn').addEventListener('click', () => {
        renderNotifications();
        openModal('notificationModal');
    });
}

function renderCurrentView() {
    const activeView = document.querySelector('.view.active');
    if (!activeView) return;
    
    switch (activeView.id) {
        case 'view-projects': renderProjects(); break;
        case 'view-keys': renderKeys(); break;
        case 'view-workbench': renderWorkbench(); break;
        case 'view-review': renderReview(); break;
        case 'view-statistics': renderStatistics(); break;
    }
}

function renderProjects() {
    const container = document.getElementById('projectsList');
    if (state.projects.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">📁</span>暂无项目，点击右上角"新建项目"开始</div>`;
        return;
    }

    container.innerHTML = state.projects.map(p => {
        const projKeys = state.keys.filter(k => k.project_id === p.id);
        const stats = calculateProjectStats(p);
        
        return `
            <div class="card">
                <h3>${escapeHtml(p.name)}</h3>
                <div class="card-meta">
                    <div>基准语言: <span class="tag">${p.base_language}</span></div>
                    <div>目标语言: ${p.target_languages.map(l => `<span class="tag">${l}</span>`).join('')}</div>
                    <div>版本: ${(p.versions || ['v1.0']).map(v => `<span class="tag">${v}</span>`).join('')}</div>
                    <div>翻译键: ${projKeys.length} 个</div>
                </div>
                <div class="progress-bar">
                    <div class="progress-fill" style="width: ${stats.avgTranslation * 100}%"></div>
                </div>
                <div class="card-meta" style="margin-top: 8px;">
                    平均完成率: ${(stats.avgTranslation * 100).toFixed(1)}%
                </div>
                <div class="card-actions">
                    <button class="btn btn-primary btn-sm" onclick="editProject('${p.id}')">编辑</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteProject('${p.id}')">删除</button>
                </div>
            </div>
        `;
    }).join('');
}

function calculateProjectStats(project) {
    const projKeys = state.keys.filter(k => k.project_id === project.id);
    const totalKeys = projKeys.length;
    if (totalKeys === 0) return { avgTranslation: 0, avgApproval: 0 };

    let totalTranslation = 0;
    let totalApproval = 0;

    project.target_languages.forEach(lang => {
        const langTrans = state.translations.filter(t => t.project_id === project.id && t.language === lang);
        const transMap = {};
        langTrans.forEach(t => transMap[t.key_id] = t);
        
        let translated = 0, approved = 0;
        projKeys.forEach(k => {
            if (transMap[k.id]) {
                if (transMap[k.id].status !== 'rejected') translated++;
                if (transMap[k.id].status === 'approved') approved++;
            }
        });
        
        totalTranslation += translated / totalKeys;
        totalApproval += approved / totalKeys;
    });

    return {
        avgTranslation: totalTranslation / project.target_languages.length,
        avgApproval: totalApproval / project.target_languages.length
    };
}

function openProjectModal() {
    state.editingProjectId = null;
    document.getElementById('projectModalTitle').textContent = '新建项目';
    document.getElementById('projectName').value = '';
    document.getElementById('projectBaseLang').value = 'en';
    document.getElementById('projectTargetLangs').selectedIndex = -1;
    document.getElementById('projectVersions').value = 'v1.0';
    openModal('projectModal');
}

function editProject(id) {
    const project = state.projects.find(p => p.id === id);
    if (!project) return;
    
    state.editingProjectId = id;
    document.getElementById('projectModalTitle').textContent = '编辑项目';
    document.getElementById('projectName').value = project.name;
    document.getElementById('projectBaseLang').value = project.base_language;
    
    const targetSelect = document.getElementById('projectTargetLangs');
    Array.from(targetSelect.options).forEach(opt => {
        opt.selected = project.target_languages.includes(opt.value);
    });
    
    document.getElementById('projectVersions').value = (project.versions || ['v1.0']).join(', ');
    openModal('projectModal');
}

async function saveProject() {
    const name = document.getElementById('projectName').value.trim();
    const base_language = document.getElementById('projectBaseLang').value;
    const targetSelect = document.getElementById('projectTargetLangs');
    const target_languages = Array.from(targetSelect.selectedOptions).map(o => o.value);
    const versionsStr = document.getElementById('projectVersions').value;
    const versions = versionsStr.split(',').map(v => v.trim()).filter(v => v);

    if (!name) {
        alert('请输入项目名称');
        return;
    }
    if (target_languages.length === 0) {
        alert('请选择至少一个目标语言');
        return;
    }

    const body = { name, base_language, target_languages, versions, current_version: versions[0] || 'v1.0' };

    if (state.editingProjectId) {
        await api(`/api/projects/${state.editingProjectId}`, { method: 'PUT', body });
    } else {
        await api('/api/projects', { method: 'POST', body });
    }

    closeModal('projectModal');
    loadAllData();
}

async function deleteProject(id) {
    if (!confirm('确定要删除这个项目吗？所有相关的翻译键和翻译内容都将被删除。')) return;
    await api(`/api/projects/${id}`, { method: 'DELETE' });
    loadAllData();
}

function renderKeys() {
    const container = document.getElementById('keysList');
    const projectId = document.getElementById('keyProjectFilter').value;
    const version = document.getElementById('keyVersionFilter').value;
    const search = document.getElementById('keySearch').value.toLowerCase();

    let keys = state.keys;
    if (projectId) keys = keys.filter(k => k.project_id === projectId);
    if (version) keys = keys.filter(k => k.version === version);
    if (search) keys = keys.filter(k => k.key.toLowerCase().includes(search) || k.description.toLowerCase().includes(search));

    if (keys.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">🔑</span>暂无翻译键</div>`;
        return;
    }

    container.innerHTML = `
        <table>
            <thead>
                <tr>
                    <th>项目</th>
                    <th>命名空间</th>
                    <th>键名</th>
                    <th>基准文本</th>
                    <th>描述</th>
                    <th>最大字符</th>
                    <th>版本</th>
                    <th>操作</th>
                </tr>
            </thead>
            <tbody>
                ${keys.map(k => {
                    const project = state.projects.find(p => p.id === k.project_id);
                    return `
                        <tr>
                            <td>${project ? escapeHtml(project.name) : '-'}</td>
                            <td><span class="tag">${escapeHtml(k.namespace || 'default')}</span></td>
                            <td><code>${escapeHtml(k.key)}</code></td>
                            <td>${escapeHtml(k.base_text || '-')}</td>
                            <td>${escapeHtml(k.description || '-')}</td>
                            <td>${k.max_chars || 0}</td>
                            <td><span class="tag">${k.version || 'v1.0'}</span></td>
                            <td>
                                <button class="btn btn-primary btn-sm" onclick="editKey('${k.id}')">编辑</button>
                                <button class="btn btn-danger btn-sm" onclick="deleteKey('${k.id}')">删除</button>
                            </td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

function openKeyModal() {
    if (state.projects.length === 0) {
        alert('请先创建一个项目');
        return;
    }
    
    state.editingKeyId = null;
    document.getElementById('keyModalTitle').textContent = '新建翻译键';
    document.getElementById('keyProject').value = state.projects[0].id;
    document.getElementById('keyNamespace').value = 'default';
    document.getElementById('keyName').value = '';
    document.getElementById('keyBaseText').value = '';
    document.getElementById('keyDescription').value = '';
    document.getElementById('keyScreenshot').value = '';
    document.getElementById('keyMaxChars').value = '0';
    updateKeyVersionOptions();
    openModal('keyModal');
}

function updateKeyVersionOptions() {
    const projectId = document.getElementById('keyProject').value;
    const project = state.projects.find(p => p.id === projectId);
    const versionSelect = document.getElementById('keyVersion');
    if (project) {
        versionSelect.innerHTML = (project.versions || ['v1.0']).map(v => `<option value="${v}">${v}</option>`).join('');
    }
}

function editKey(id) {
    const key = state.keys.find(k => k.id === id);
    if (!key) return;
    
    state.editingKeyId = id;
    document.getElementById('keyModalTitle').textContent = '编辑翻译键';
    document.getElementById('keyProject').value = key.project_id;
    updateKeyVersionOptions();
    document.getElementById('keyVersion').value = key.version || 'v1.0';
    document.getElementById('keyNamespace').value = key.namespace || 'default';
    document.getElementById('keyName').value = key.key;
    document.getElementById('keyBaseText').value = key.base_text || '';
    document.getElementById('keyDescription').value = key.description || '';
    document.getElementById('keyScreenshot').value = key.screenshot_url || '';
    document.getElementById('keyMaxChars').value = key.max_chars || 0;
    openModal('keyModal');
}

async function saveKey() {
    const project_id = document.getElementById('keyProject').value;
    const version = document.getElementById('keyVersion').value;
    const namespace = document.getElementById('keyNamespace').value.trim() || 'default';
    const key = document.getElementById('keyName').value.trim();
    const base_text = document.getElementById('keyBaseText').value.trim();
    const description = document.getElementById('keyDescription').value.trim();
    const screenshot_url = document.getElementById('keyScreenshot').value.trim();
    const max_chars = parseInt(document.getElementById('keyMaxChars').value) || 0;

    if (!project_id) {
        alert('请选择项目');
        return;
    }
    if (!key) {
        alert('请输入键名');
        return;
    }

    const body = { project_id, version, namespace, key, base_text, description, screenshot_url, max_chars };

    if (state.editingKeyId) {
        await api(`/api/keys/${state.editingKeyId}`, { method: 'PUT', body });
    } else {
        await api('/api/keys', { method: 'POST', body });
    }

    closeModal('keyModal');
    loadAllData();
}

async function deleteKey(id) {
    if (!confirm('确定要删除这个翻译键吗？相关的翻译内容也将被删除。')) return;
    await api(`/api/keys/${id}`, { method: 'DELETE' });
    loadAllData();
}

function highlightPlaceholders(text) {
    if (!text) return '';
    let escaped = escapeHtml(text);
    escaped = escaped.replace(/\{\{(\w+)\}\}/g, '<span class="placeholder">{{$1}}</span>');
    escaped = escaped.replace(/%[sdf]/g, '<span class="placeholder">$&</span>');
    escaped = escaped.replace(/%\(\w+\)s/g, '<span class="placeholder">$&</span>');
    return escaped;
}

function renderWorkbench() {
    const container = document.getElementById('workbenchList');
    const projectId = document.getElementById('workProjectFilter').value;
    const language = document.getElementById('workLanguageFilter').value;
    const statusFilter = document.getElementById('workStatusFilter').value;

    if (!projectId || !language) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">💻</span>请选择项目和目标语言</div>`;
        return;
    }

    let projectKeys = state.keys.filter(k => k.project_id === projectId);
    const langTrans = state.translations.filter(t => t.project_id === projectId && t.language === language);
    const transMap = {};
    langTrans.forEach(t => transMap[t.key_id] = t);

    let items = projectKeys.map(k => {
        const translation = transMap[k.id];
        let status = 'untranslated';
        if (translation) {
            status = translation.status;
        }
        return { key: k, translation, status };
    });

    if (statusFilter !== 'all') {
        items = items.filter(item => item.status === statusFilter);
    }

    if (items.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">📝</span>没有符合条件的翻译项</div>`;
        return;
    }

    container.innerHTML = items.map(item => {
        const k = item.key;
        const t = item.translation;
        const currentText = t ? t.text : '';
        const charCount = currentText.length;
        const maxChars = k.max_chars || 0;
        let charClass = '';
        if (maxChars > 0) {
            if (charCount > maxChars) charClass = 'error';
            else if (charCount > maxChars * 0.9) charClass = 'warning';
        }

        return `
            <div class="workbench-item" data-key-id="${k.id}">
                <div class="workbench-item-header">
                    <div>
                        <h4>${escapeHtml(k.namespace || 'default')}:${escapeHtml(k.key)}</h4>
                        ${k.description ? `<div class="key-description">📝 ${escapeHtml(k.description)}</div>` : ''}
                        ${k.screenshot_url ? `<img src="${escapeHtml(k.screenshot_url)}" class="screenshot-preview" alt="截图" onerror="this.style.display='none'">` : ''}
                    </div>
                    <div class="workbench-item-meta">
                        <span class="status-badge status-${item.status}">${getStatusText(item.status)}</span>
                        ${t && t.reject_reason ? `<div class="reject-reason">❌ ${escapeHtml(t.reject_reason)}</div>` : ''}
                    </div>
                </div>
                <div class="workbench-item-body">
                    <div>
                        <h5>基准文本</h5>
                        <div class="text-box">${highlightPlaceholders(k.base_text || k.key)}</div>
                    </div>
                    <div>
                        <h5>翻译 (${language})</h5>
                        <textarea class="translation-input" 
                            data-key-id="${k.id}" 
                            placeholder="请输入翻译..."
                            oninput="updateCharCount(this, ${maxChars})"
                            onkeydown="handleTranslationKeydown(event, this, '${projectId}', '${language}', '${k.id}')"
                        >${escapeHtml(currentText)}</textarea>
                        <div class="char-count ${charClass}" data-char-count="${k.id}">
                            ${charCount}${maxChars > 0 ? ` / ${maxChars}` : ''} 字符
                        </div>
                    </div>
                </div>
                <div class="workbench-item-footer">
                    <button class="btn btn-secondary btn-sm" onclick="suggestTranslation('${k.id}', '${projectId}', '${language}')">🤖 机器翻译</button>
                    <div class="workbench-actions">
                        <button class="btn btn-primary btn-sm" onclick="saveTranslation('${projectId}', '${k.id}', '${language}')">💾 保存提交</button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function updateCharCount(textarea, maxChars) {
    const keyId = textarea.dataset.keyId;
    const countEl = document.querySelector(`[data-char-count="${keyId}"]`);
    const count = textarea.value.length;
    
    countEl.textContent = `${count}${maxChars > 0 ? ` / ${maxChars}` : ''} 字符`;
    countEl.className = 'char-count';
    
    if (maxChars > 0) {
        if (count > maxChars) countEl.classList.add('error');
        else if (count > maxChars * 0.9) countEl.classList.add('warning');
    }
}

function handleTranslationKeydown(event, textarea, projectId, language, keyId) {
    if (event.ctrlKey && event.key === 'Enter') {
        event.preventDefault();
        saveTranslation(projectId, keyId, language);
    }
}

async function saveTranslation(projectId, keyId, language) {
    const textarea = document.querySelector(`.translation-input[data-key-id="${keyId}"]`);
    const text = textarea.value.trim();
    
    if (!text) {
        alert('翻译内容不能为空');
        return;
    }

    const key = state.keys.find(k => k.id === keyId);
    if (key && key.max_chars > 0 && text.length > key.max_chars) {
        if (!confirm(`翻译内容(${text.length}字符)超过了最大字符限制(${key.max_chars}字符)，确定要提交吗？`)) {
            return;
        }
    }

    const res = await fetch('/api/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            project_id: projectId,
            key_id: keyId,
            language,
            text,
            translator_id: state.currentUser ? state.currentUser.id : null
        })
    });

    const data = await res.json();
    if (res.ok && data.status === 'success') {
        loadAllData();
    } else {
        alert(data.message || '保存失败');
    }
}

async function suggestTranslation(keyId, projectId, language) {
    const key = state.keys.find(k => k.id === keyId);
    if (!key) return;

    const sourceText = key.base_text || key.key;
    const textarea = document.querySelector(`.translation-input[data-key-id="${keyId}"]`);
    
    textarea.placeholder = '正在获取机器翻译...';
    textarea.disabled = true;

    try {
        const result = await api('/api/translate', {
            method: 'POST',
            body: {
                text: sourceText,
                source_lang: 'en',
                target_lang: language
            }
        });
        
        textarea.value = result.translatedText;
        updateCharCount(textarea, key.max_chars || 0);
    } catch (e) {
        alert('机器翻译失败');
    } finally {
        textarea.disabled = false;
        textarea.placeholder = '请输入翻译...';
    }
}

function renderReview() {
    const container = document.getElementById('reviewList');
    const projectId = document.getElementById('reviewProjectFilter').value;
    const language = document.getElementById('reviewLanguageFilter').value;

    if (!projectId) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">✅</span>请选择项目</div>`;
        return;
    }

    let translations = state.translations.filter(t => t.project_id === projectId && t.status === 'pending');
    if (language) {
        translations = translations.filter(t => t.language === language);
    }

    if (translations.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">🎉</span>没有待审核的翻译</div>`;
        return;
    }

    container.innerHTML = translations.map(t => {
        const key = state.keys.find(k => k.id === t.key_id);
        const project = state.projects.find(p => p.id === t.project_id);
        if (!key) return '';

        return `
            <div class="review-item">
                <div class="review-item-header">
                    <div>
                        <h4>${escapeHtml(key.namespace || 'default')}:${escapeHtml(key.key)}</h4>
                        <span class="tag">${t.language}</span>
                        <span class="tag">${project ? project.name : ''}</span>
                    </div>
                    <div>
                        ${key.description ? `<div class="key-description">📝 ${escapeHtml(key.description)}</div>` : ''}
                    </div>
                </div>
                <div class="review-content">
                    <div>
                        <h5>基准文本</h5>
                        <div class="text-box">${highlightPlaceholders(key.base_text || key.key)}</div>
                    </div>
                    <div>
                        <h5>翻译内容</h5>
                        <div class="text-box">${highlightPlaceholders(t.text)}</div>
                        <div class="char-count">${t.text.length} 字符${key.max_chars ? ` / ${key.max_chars}` : ''}</div>
                    </div>
                </div>
                <div class="review-actions">
                    <button class="btn btn-danger btn-sm" onclick="openRejectModal('${t.id}')">❌ 拒绝</button>
                    <button class="btn btn-success btn-sm" onclick="approveTranslation('${t.id}')">✅ 通过</button>
                </div>
            </div>
        `;
    }).join('');
}

function openRejectModal(translationId) {
    state.pendingRejectId = translationId;
    document.getElementById('rejectReason').value = '';
    openModal('rejectModal');
}

async function confirmReject() {
    const reason = document.getElementById('rejectReason').value.trim();
    if (!reason) {
        alert('请填写拒绝理由');
        return;
    }

    await api('/api/translations/review', {
        method: 'POST',
        body: {
            translation_id: state.pendingRejectId,
            status: 'rejected',
            reject_reason: reason,
            reviewer_id: state.currentUser ? state.currentUser.id : null
        }
    });

    closeModal('rejectModal');
    loadAllData();
}

async function approveTranslation(translationId) {
    await api('/api/translations/review', {
        method: 'POST',
        body: {
            translation_id: translationId,
            status: 'approved',
            reviewer_id: state.currentUser ? state.currentUser.id : null
        }
    });
    loadAllData();
}

function renderStatistics() {
    const projectId = document.getElementById('statProjectFilter').value;
    
    if (!projectId) {
        document.getElementById('statsTable').innerHTML = `<div class="empty-state"><span class="emoji">📊</span>请选择项目查看统计</div>`;
        clearCharts();
        return;
    }

    const project = state.projects.find(p => p.id === projectId);
    const projKeys = state.keys.filter(k => k.project_id === projectId);
    const totalKeys = projKeys.length;

    if (totalKeys === 0) {
        document.getElementById('statsTable').innerHTML = `<div class="empty-state"><span class="emoji">📊</span>该项目暂无翻译键</div>`;
        clearCharts();
        return;
    }

    const langStats = project.target_languages.map(lang => {
        const langTrans = state.translations.filter(t => t.project_id === projectId && t.language === lang);
        const transMap = {};
        langTrans.forEach(t => transMap[t.key_id] = t);
        
        let translated = 0, approved = 0;
        projKeys.forEach(k => {
            if (transMap[k.id]) {
                if (transMap[k.id].status !== 'rejected') translated++;
                if (transMap[k.id].status === 'approved') approved++;
            }
        });

        return {
            language: lang,
            total: totalKeys,
            translated,
            approved,
            translationRate: (translated / totalKeys * 100).toFixed(1),
            approvalRate: (approved / totalKeys * 100).toFixed(1)
        };
    });

    document.getElementById('statsTable').innerHTML = `
        <table>
            <thead>
                <tr>
                    <th>语言</th>
                    <th>总键数</th>
                    <th>已翻译</th>
                    <th>已通过</th>
                    <th>翻译完成率</th>
                    <th>审核通过率</th>
                </tr>
            </thead>
            <tbody>
                ${langStats.map(s => `
                    <tr>
                        <td><span class="tag">${s.language}</span></td>
                        <td>${s.total}</td>
                        <td>${s.translated}</td>
                        <td>${s.approved}</td>
                        <td>${s.translationRate}%</td>
                        <td>${s.approvalRate}%</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;

    drawCharts(langStats);
}

function clearCharts() {
    const c1 = document.getElementById('translationChart');
    const c2 = document.getElementById('approvalChart');
    const ctx1 = c1.getContext('2d');
    const ctx2 = c2.getContext('2d');
    ctx1.clearRect(0, 0, c1.width, c1.height);
    ctx2.clearRect(0, 0, c2.width, c2.height);
}

function drawCharts(langStats) {
    const labels = langStats.map(s => s.language);
    const transRates = langStats.map(s => parseFloat(s.translationRate));
    const approvRates = langStats.map(s => parseFloat(s.approvalRate));

    drawBarChart(document.getElementById('translationChart'), labels, transRates, '#667eea', '翻译完成率 (%)');
    drawBarChart(document.getElementById('approvalChart'), labels, approvRates, '#67c23a', '审核通过率 (%)');
}

function drawBarChart(canvas, labels, data, color, title) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const padding = { top: 40, right: 40, bottom: 60, left: 60 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#303133';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, width / 2, 20);

    ctx.strokeStyle = '#ebeef5';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = padding.top + (chartHeight / 5) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();

        ctx.fillStyle = '#909399';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText((100 - i * 20) + '%', padding.left - 10, y + 4);
    }

    const barWidth = Math.min(60, chartWidth / labels.length * 0.6);
    const gap = chartWidth / labels.length;

    labels.forEach((label, i) => {
        const x = padding.left + gap * i + (gap - barWidth) / 2;
        const barHeight = (data[i] / 100) * chartHeight;
        const y = padding.top + chartHeight - barHeight;

        const gradient = ctx.createLinearGradient(x, y, x, y + barHeight);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, color + '88');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 4);
        ctx.fill();

        ctx.fillStyle = '#303133';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(data[i] + '%', x + barWidth / 2, y - 8);

        ctx.fillStyle = '#606266';
        ctx.font = '11px sans-serif';
        ctx.fillText(label, x + barWidth / 2, height - padding.bottom + 20);
    });

    ctx.strokeStyle = '#dcdfe6';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, height - padding.bottom);
    ctx.lineTo(width - padding.right, height - padding.bottom);
    ctx.stroke();
}

function updateExportLanguages() {
    const projectId = document.getElementById('exportProjectFilter').value;
    const project = state.projects.find(p => p.id === projectId);
    const langFilter = document.getElementById('exportLanguageFilter');
    
    if (project) {
        langFilter.innerHTML = `<option value="">选择语言</option>` +
            project.target_languages.map(l => `<option value="${l}">${l}</option>`).join('');
    } else {
        langFilter.innerHTML = `<option value="">选择语言</option>`;
    }
}

function handleExport() {
    const projectId = document.getElementById('exportProjectFilter').value;
    const language = document.getElementById('exportLanguageFilter').value;
    const format = document.getElementById('exportFormat').value;

    if (!projectId || !language) {
        alert('请选择项目和语言');
        return;
    }

    window.open(`/api/export?project_id=${projectId}&language=${language}&format=${format}`, '_blank');
}

function renderNotifications() {
    const container = document.getElementById('notificationList');
    if (state.notifications.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">🔔</span>暂无通知</div>`;
        return;
    }

    container.innerHTML = state.notifications.slice(0, 50).map(n => `
        <div class="notification-item ${n.read ? '' : 'unread'}" onclick="markAsRead('${n.id}')">
            <div class="notif-title">${escapeHtml(n.message)}</div>
            <div class="notif-time">${formatTime(n.created_at)}</div>
        </div>
    `).join('');
}

async function markAsRead(id) {
    await api('/api/notifications/read', { method: 'POST', body: { id } });
    loadAllData();
}

function openModal(id) {
    document.getElementById(id).classList.add('show');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('show');
}

function getStatusText(status) {
    const map = {
        untranslated: '未翻译',
        pending: '待审核',
        approved: '已通过',
        rejected: '已拒绝'
    };
    return map[status] || status;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp * 1000);
    return date.toLocaleString('zh-CN');
}

document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal')) {
        e.target.classList.remove('show');
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    initNavigation();
    await loadAllData();
    populateUserSelect();
    
    document.getElementById('keyProject').addEventListener('change', updateKeyVersionOptions);
    document.getElementById('workProjectFilter').addEventListener('change', () => {
        populateFilters();
        renderWorkbench();
    });
    document.getElementById('reviewProjectFilter').addEventListener('change', () => {
        populateFilters();
        renderReview();
    });
    document.getElementById('keyProjectFilter').addEventListener('change', () => {
        populateFilters();
        renderKeys();
    });
});
