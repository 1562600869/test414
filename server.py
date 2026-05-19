#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import http.server
import socketserver
import json
import os
import urllib.parse
import re
import random
import time
import threading

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
STATIC_DIR = os.path.join(BASE_DIR, 'static')

DATA_FILES = {
    'users': os.path.join(DATA_DIR, 'users.json'),
    'projects': os.path.join(DATA_DIR, 'projects.json'),
    'keys': os.path.join(DATA_DIR, 'keys.json'),
    'translations': os.path.join(DATA_DIR, 'translations.json'),
    'notifications': os.path.join(DATA_DIR, 'notifications.json'),
}

lock = threading.Lock()


def load_data(name):
    with lock:
        with open(DATA_FILES[name], 'r', encoding='utf-8') as f:
            return json.load(f)


def save_data(name, data):
    with lock:
        with open(DATA_FILES[name], 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)


def generate_id(prefix='id'):
    return f"{prefix}_{int(time.time() * 1000)}_{random.randint(1000, 9999)}"


def json_response(handler, data, status=200):
    handler.send_response(status)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    handler.send_header('Access-Control-Allow-Origin', '*')
    handler.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    handler.send_header('Access-Control-Allow-Headers', 'Content-Type')
    handler.end_headers()
    handler.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))


def read_body(handler):
    content_length = int(handler.headers.get('Content-Length', 0))
    return handler.rfile.read(content_length).decode('utf-8')


def mock_libre_translate(text, source_lang, target_lang):
    translations = {
        'hello': {'zh-CN': '你好', 'ja-JP': 'こんにちは', 'fr-FR': 'bonjour'},
        'world': {'zh-CN': '世界', 'ja-JP': '世界', 'fr-FR': 'monde'},
        'welcome': {'zh-CN': '欢迎', 'ja-JP': '歓迎', 'fr-FR': 'bienvenue'},
        'submit': {'zh-CN': '提交', 'ja-JP': '送信', 'fr-FR': 'soumettre'},
        'cancel': {'zh-CN': '取消', 'ja-JP': 'キャンセル', 'fr-FR': 'annuler'},
        'save': {'zh-CN': '保存', 'ja-JP': '保存', 'fr-FR': 'enregistrer'},
        'delete': {'zh-CN': '删除', 'ja-JP': '削除', 'fr-FR': 'supprimer'},
        'edit': {'zh-CN': '编辑', 'ja-JP': '編集', 'fr-FR': 'éditer'},
        'confirm': {'zh-CN': '确认', 'ja-JP': '確認', 'fr-FR': 'confirmer'},
        'close': {'zh-CN': '关闭', 'ja-JP': '閉じる', 'fr-FR': 'fermer'},
    }
    words = text.lower().split()
    result = []
    for word in words:
        if word in translations and target_lang in translations[word]:
            result.append(translations[word][target_lang])
        else:
            result.append(f"[{target_lang}]{word}")
    return ' '.join(result)


class I18nHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == '/' or path == '/index.html':
            return self.serve_static('/index.html')

        if path.startswith('/api/'):
            return self.handle_api_get(path, parsed)

        if path.startswith('/css/') or path.startswith('/js/'):
            return self.serve_static(path)

        return json_response(self, {'error': 'Not found'}, 404)

    def serve_static(self, path):
        file_path = os.path.join(STATIC_DIR, path.lstrip('/'))
        if not os.path.exists(file_path) or not os.path.isfile(file_path):
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b'404 Not Found')
            return

        ext = os.path.splitext(file_path)[1]
        content_types = {
            '.html': 'text/html; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.gif': 'image/gif',
            '.svg': 'image/svg+xml',
        }
        content_type = content_types.get(ext, 'application/octet-stream')

        with open(file_path, 'rb') as f:
            content = f.read()

        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def handle_api_get(self, path, parsed):
        query = urllib.parse.parse_qs(parsed.query)

        if path == '/api/users':
            return json_response(self, load_data('users'))

        if path == '/api/projects':
            projects = load_data('projects')
            return json_response(self, projects)

        if path == '/api/keys':
            project_id = query.get('project_id', [None])[0]
            keys = load_data('keys')
            if project_id:
                keys = [k for k in keys if k['project_id'] == project_id]
            return json_response(self, keys)

        if path == '/api/translations':
            project_id = query.get('project_id', [None])[0]
            language = query.get('language', [None])[0]
            translations = load_data('translations')
            if project_id:
                translations = [t for t in translations if t['project_id'] == project_id]
            if language:
                translations = [t for t in translations if t['language'] == language]
            return json_response(self, translations)

        if path == '/api/notifications':
            user_id = query.get('user_id', [None])[0]
            notifications = load_data('notifications')
            if user_id:
                notifications = [n for n in notifications if n['user_id'] == user_id]
            notifications.sort(key=lambda x: x['created_at'], reverse=True)
            return json_response(self, notifications)

        if path == '/api/statistics':
            project_id = query.get('project_id', [None])[0]
            version = query.get('version', [None])[0]
            return json_response(self, self.get_statistics(project_id, version))

        if path == '/api/export':
            project_id = query.get('project_id', [None])[0]
            language = query.get('language', [None])[0]
            fmt = query.get('format', ['json'])[0]
            return self.handle_export(project_id, language, fmt)

        return json_response(self, {'error': 'Not found'}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith('/api/'):
            return self.handle_api_post(path)

        return json_response(self, {'error': 'Not found'}, 404)

    def handle_api_post(self, path):
        body = read_body(self)
        data = json.loads(body) if body else {}

        if path == '/api/projects':
            projects = load_data('projects')
            project = {
                'id': generate_id('proj'),
                'name': data['name'],
                'base_language': data['base_language'],
                'target_languages': data['target_languages'],
                'versions': data.get('versions', ['v1.0']),
                'current_version': data.get('current_version', 'v1.0'),
                'created_at': time.time()
            }
            projects.append(project)
            save_data('projects', projects)
            return json_response(self, project)

        if path == '/api/keys':
            keys = load_data('keys')
            key = {
                'id': generate_id('key'),
                'project_id': data['project_id'],
                'namespace': data.get('namespace', 'default'),
                'key': data['key'],
                'description': data.get('description', ''),
                'screenshot_url': data.get('screenshot_url', ''),
                'max_chars': data.get('max_chars', 0),
                'base_text': data.get('base_text', ''),
                'version': data.get('version', 'v1.0'),
                'created_at': time.time(),
                'updated_at': time.time()
            }
            keys.append(key)
            save_data('keys', keys)
            self.notify_key_change(key, 'created')
            return json_response(self, key)

        if path == '/api/translations':
            keys = load_data('keys')
            key = next((k for k in keys if k['id'] == data['key_id']), None)
            source_text = key['base_text'] if key else ''
            target_text = data.get('text', '')

            source_placeholders = set(re.findall(r'\{\{.+?\}\}|%[sd]', source_text))
            target_placeholders = set(re.findall(r'\{\{.+?\}\}|%[sd]', target_text))

            if source_placeholders != target_placeholders:
                missing = source_placeholders - target_placeholders
                extra = target_placeholders - source_placeholders
                error_msg = '占位符不匹配'
                if missing:
                    error_msg += f'，缺少：{", ".join(missing)}'
                if extra:
                    error_msg += f'，多余：{", ".join(extra)}'
                return json_response(self, {'status': 'error', 'message': error_msg}, 400)

            translations = load_data('translations')
            existing = None
            for t in translations:
                if (t['key_id'] == data['key_id'] and
                    t['language'] == data['language'] and
                    t['project_id'] == data['project_id']):
                    existing = t
                    break

            if existing:
                existing['text'] = data['text']
                existing['status'] = 'pending'
                existing['translator_id'] = data.get('translator_id')
                existing['submitted_at'] = time.time()
            else:
                translation = {
                    'id': generate_id('trans'),
                    'project_id': data['project_id'],
                    'key_id': data['key_id'],
                    'language': data['language'],
                    'text': data['text'],
                    'status': 'pending',
                    'translator_id': data.get('translator_id'),
                    'reviewer_id': None,
                    'reject_reason': None,
                    'submitted_at': time.time(),
                    'reviewed_at': None
                }
                translations.append(translation)

            save_data('translations', translations)
            return json_response(self, {'status': 'success'})

        if path == '/api/translations/review':
            translations = load_data('translations')
            for t in translations:
                if t['id'] == data['translation_id']:
                    t['status'] = data['status']
                    t['reviewer_id'] = data.get('reviewer_id')
                    t['reject_reason'] = data.get('reject_reason')
                    t['reviewed_at'] = time.time()
                    break
            save_data('translations', translations)
            return json_response(self, {'status': 'success'})

        if path == '/api/translate':
            text = data.get('text', '')
            source = data.get('source_lang', 'en')
            target = data.get('target_lang', 'zh-CN')
            translated = mock_libre_translate(text, source, target)
            return json_response(self, {'translatedText': translated})

        if path == '/api/notifications/read':
            notifications = load_data('notifications')
            for n in notifications:
                if n['id'] == data['id']:
                    n['read'] = True
                    break
            save_data('notifications', notifications)
            return json_response(self, {'status': 'success'})

        return json_response(self, {'error': 'Not found'}, 404)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith('/api/'):
            return self.handle_api_put(path)

        return json_response(self, {'error': 'Not found'}, 404)

    def handle_api_put(self, path):
        body = read_body(self)
        data = json.loads(body) if body else {}

        if path.startswith('/api/projects/'):
            project_id = path.split('/')[-1]
            projects = load_data('projects')
            for p in projects:
                if p['id'] == project_id:
                    p.update(data)
                    p['updated_at'] = time.time()
                    save_data('projects', projects)
                    return json_response(self, p)
            return json_response(self, {'error': 'Not found'}, 404)

        if path.startswith('/api/keys/'):
            key_id = path.split('/')[-1]
            keys = load_data('keys')
            for k in keys:
                if k['id'] == key_id:
                    old_key = dict(k)
                    k.update(data)
                    k['updated_at'] = time.time()
                    save_data('keys', keys)
                    self.notify_key_change(k, 'updated', old_key)
                    return json_response(self, k)
            return json_response(self, {'error': 'Not found'}, 404)

        return json_response(self, {'error': 'Not found'}, 404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith('/api/'):
            return self.handle_api_delete(path)

        return json_response(self, {'error': 'Not found'}, 404)

    def handle_api_delete(self, path):
        if path.startswith('/api/projects/'):
            project_id = path.split('/')[-1]
            projects = load_data('projects')
            projects = [p for p in projects if p['id'] != project_id]
            save_data('projects', projects)

            keys = load_data('keys')
            keys = [k for k in keys if k['project_id'] != project_id]
            save_data('keys', keys)

            translations = load_data('translations')
            translations = [t for t in translations if t['project_id'] != project_id]
            save_data('translations', translations)

            return json_response(self, {'status': 'success'})

        if path.startswith('/api/keys/'):
            key_id = path.split('/')[-1]
            keys = load_data('keys')
            keys = [k for k in keys if k['id'] != key_id]
            save_data('keys', keys)

            translations = load_data('translations')
            translations = [t for t in translations if t['key_id'] != key_id]
            save_data('translations', translations)

            return json_response(self, {'status': 'success'})

        return json_response(self, {'error': 'Not found'}, 404)

    def notify_key_change(self, key, action, old_key=None):
        projects = load_data('projects')
        project = next((p for p in projects if p['id'] == key['project_id']), None)
        if not project:
            return

        users = load_data('users')
        notifications = load_data('notifications')

        for lang in project['target_languages']:
            translators = [u for u in users if u['role'] == 'translator' and lang in u.get('languages', [])]
            for translator in translators:
                notification = {
                    'id': generate_id('notif'),
                    'user_id': translator['id'],
                    'type': 'key_' + action,
                    'project_id': project['id'],
                    'project_name': project['name'],
                    'key_id': key['id'],
                    'key_name': key['key'],
                    'language': lang,
                    'message': f"项目「{project['name']}」的键「{key['key']}」已{action == 'created' and '创建' or '更新'}",
                    'read': False,
                    'created_at': time.time()
                }
                notifications.append(notification)

        save_data('notifications', notifications)

    def get_statistics(self, project_id=None, version=None):
        projects = load_data('projects')
        keys = load_data('keys')
        translations = load_data('translations')

        if project_id:
            projects = [p for p in projects if p['id'] == project_id]
            keys = [k for k in keys if k['project_id'] == project_id]
            translations = [t for t in translations if t['project_id'] == project_id]

        if version:
            keys = [k for k in keys if k.get('version') == version]

        stats = {}
        for project in projects:
            proj_keys = [k for k in keys if k['project_id'] == project['id']]
            total_keys = len(proj_keys)

            trans_grouped = {}
            for t in translations:
                lang = t['language']
                if lang not in trans_grouped:
                    trans_grouped[lang] = {'translated': 0, 'approved': 0}
                if t['status'] in ('pending', 'approved'):
                    trans_grouped[lang]['translated'] += 1
                if t['status'] == 'approved':
                    trans_grouped[lang]['approved'] += 1

            lang_stats = {}
            for lang in project['target_languages']:
                counts = trans_grouped.get(lang, {'translated': 0, 'approved': 0})
                lang_stats[lang] = {
                    'total': total_keys,
                    'translated': counts['translated'],
                    'approved': counts['approved'],
                    'translation_rate': counts['translated'] / total_keys if total_keys > 0 else 0,
                    'approval_rate': counts['approved'] / total_keys if total_keys > 0 else 0
                }

            stats[project['id']] = {
                'project_name': project['name'],
                'languages': lang_stats
            }

        return stats

    def handle_export(self, project_id, language, fmt):
        if not project_id or not language:
            return json_response(self, {'error': 'Missing parameters'}, 400)

        keys = load_data('keys')
        translations = load_data('translations')

        proj_keys = [k for k in keys if k['project_id'] == project_id]
        proj_trans = [t for t in translations if t['project_id'] == project_id and t['language'] == language]
        trans_map = {t['key_id']: t for t in proj_trans}

        result = {}
        for k in proj_keys:
            ns = k.get('namespace', 'default')
            if ns not in result:
                result[ns] = {}
            text = trans_map.get(k['id'], {}).get('text', '')
            result[ns][k['key']] = text

        content = ''
        filename = f'export_{language}'
        if fmt == 'json':
            content = json.dumps(result, ensure_ascii=False, indent=2)
            filename += '.json'
            mime = 'application/json'
        elif fmt == 'yaml':
            content = self.to_yaml(result)
            filename += '.yaml'
            mime = 'text/yaml'
        elif fmt == 'po':
            content = self.to_po(proj_keys, trans_map, language)
            filename += '.po'
            mime = 'text/plain'
        else:
            return json_response(self, {'error': 'Unsupported format'}, 400)

        self.send_response(200)
        self.send_header('Content-Type', f'{mime}; charset=utf-8')
        self.send_header('Content-Disposition', f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(content.encode('utf-8'))

    def to_yaml(self, data, indent=0):
        lines = []
        prefix = '  ' * indent
        if isinstance(data, dict):
            for k, v in data.items():
                if isinstance(v, dict):
                    lines.append(f'{prefix}{k}:')
                    lines.append(self.to_yaml(v, indent + 1))
                else:
                    escaped = str(v).replace('"', '\\"')
                    lines.append(f'{prefix}{k}: "{escaped}"')
        return '\n'.join(lines)

    def to_po(self, keys, trans_map, language):
        lines = [
            f'msgid ""',
            f'msgstr ""',
            f'"Language: {language}\\n"',
            f'"Content-Type: text/plain; charset=UTF-8\\n"',
            f''
        ]
        for k in keys:
            t = trans_map.get(k['id'], {})
            text = t.get('text', '')
            if k.get('description'):
                lines.append(f'#. {k["description"]}')
            lines.append(f'msgid "{k["key"]}"')
            content = text.replace('\\', '\\\\').replace('"', '\\"')
            lines.append(f'msgstr "{content}"')
            lines.append('')
        return '\n'.join(lines)

    def log_message(self, format, *args):
        pass


def main():
    PORT = 8080
    with socketserver.ThreadingTCPServer(("", PORT), I18nHandler) as httpd:
        print(f"i18n Management Platform running at http://localhost:{PORT}")
        print("Press Ctrl+C to stop")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped")
            httpd.shutdown()


if __name__ == '__main__':
    main()
