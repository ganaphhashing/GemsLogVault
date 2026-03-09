#!/usr/bin/env python3
"""
Translate the new sp and wp keys added to en.ts into all 14 other locale files.
Uses googletrans for automated translation.
"""
import re
import sys

try:
    from googletrans import Translator
except ImportError:
    import subprocess
    subprocess.run([sys.executable, '-m', 'pip', 'install', 'googletrans==4.0.0rc1'], check=True)
    from googletrans import Translator

LOCALES_DIR = '/app/frontend/i18n/locales'

# Language codes mapped to Google Translate codes
LANG_MAP = {
    'ar': 'ar',
    'hi': 'hi',
    'zh': 'zh-cn',
    'es': 'es',
    'fr': 'fr',
    'bn': 'bn',
    'pt': 'pt',
    'ru': 'ru',
    'de': 'de',
    'ja': 'ja',
    'ko': 'ko',
    'te': 'te',
    'ta': 'ta',
    'mr': 'mr',
}

# New keys to add to 'sp' section in each locale
NEW_SP_KEYS = {
    'alarm_cancel_body': 'Cancel this alarm?',
    'keep': 'Keep',
    'export_success': '✓ Exported',
    'export_fail': 'Export Failed',
    'restore_title': 'Restore Backup',
    'restore_msg': 'This will REPLACE all current data. This action cannot be undone.',
    'import_confirm': 'Import',
    'restore_success': '✓ Restored',
    'restore_fail': 'Import Failed',
    'reread_title': 'Re-read Disclaimer',
    'reread_msg': 'This will show the full Legal Disclaimer & Terms of Use. Your acceptance will be reset and you will need to agree again.',
    'show_disclaimer': 'Show Disclaimer',
    'disclaimer_reset_title': 'Disclaimer Reset',
    'disclaimer_reset_msg': 'The disclaimer will appear the next time you restart the app.',
    'sec_storage': 'Storage',
    'sec_storage_val': 'SQLite — Local only',
    'sec_encryption': 'Encryption',
    'sec_encryption_val': 'AES-256 (Device Fingerprint)',
    'sec_integrity': 'Integrity',
    'sec_integrity_val': 'HMAC-SHA256 signing',
    'sec_fifo': 'FIFO Purge',
    'sec_fifo_val': '3-year rolling window',
    'sec_cloud': 'Cloud Sync',
    'sec_cloud_val': 'None — Zero cloud',
    'sec_analytics_key': 'Analytics',
    'sec_analytics_val': 'None — Zero telemetry',
    'about_app_key': 'App',
    'about_version_key': 'Version',
    'houses_limit_key': 'Houses',
    'gems_limit_key': 'Gems/House',
}

# New keys to add to 'wp' section in each locale
NEW_WP_KEYS = {
    'max_bars': '300 Bars',
    'add_100': '+ 100 Bars',
    'add_200': '+ 200 Bars',
    'after_total': 'After: {{n}}/300',
    'bars_added': '✓ Bars Added',
    'cannot_purchase': 'Cannot Purchase',
}

# Keys that should NOT be translated (technical terms / template strings)
NO_TRANSLATE = {
    'sec_storage_val',   # 'SQLite — Local only' — brand name
    'sec_encryption_val', # 'AES-256...' — technical spec
    'sec_integrity_val', # 'HMAC-SHA256...' — technical spec
    'after_total',       # template with {{n}}
    'max_bars',          # '300 Bars' — number stays
    'add_100',           # '+ 100 Bars' — number stays
    'add_200',           # '+ 200 Bars' — number stays
    'bars_added',        # keep checkmark
    'restore_success',   # keep checkmark
    'export_success',    # keep checkmark
}

translator = Translator()

def translate_text(text, dest_lang):
    """Translate text, preserving {{placeholders}}."""
    if dest_lang == 'en':
        return text
    # Protect placeholders
    placeholders = re.findall(r'\{\{[^}]+\}\}', text)
    protected = text
    for i, ph in enumerate(placeholders):
        protected = protected.replace(ph, f'__PH{i}__')
    try:
        result = translator.translate(protected, dest=dest_lang)
        translated = result.text
        # Restore placeholders
        for i, ph in enumerate(placeholders):
            translated = translated.replace(f'__PH{i}__', ph)
            translated = translated.replace(f'__ph{i}__', ph)
            translated = translated.replace(f'__ PH{i} __', ph)
        return translated
    except Exception as e:
        print(f"  Translation error ({dest_lang}): {e}")
        return text  # fallback to English

def escape_ts(text):
    """Escape single quotes for TypeScript string literals."""
    return text.replace("'", "\\'")

def key_exists_in_section(content, section, key):
    """Check if a key already exists in a section of the locale file."""
    pattern = rf"{re.escape(section)}:\s*\{{[^}}]*{re.escape(key)}\s*:"
    return bool(re.search(pattern, content, re.DOTALL))

def add_keys_to_section(content, section, keys_dict, gt_lang, no_translate_set):
    """Add missing keys to a section. Returns updated content."""
    # Find the section and its closing brace
    section_pattern = rf'(\s+{re.escape(section)}:\s*\{{)(.*?)(\n\s+\}})'
    match = re.search(section_pattern, content, re.DOTALL)
    if not match:
        print(f"  WARNING: Section '{section}' not found!")
        return content

    section_open = match.group(1)
    section_body = match.group(2)
    section_close = match.group(3)

    new_lines = []
    for key, en_value in keys_dict.items():
        # Skip if key already exists
        if f"    {key}:" in section_body or f"\n    {key}:" in section_body:
            continue

        if key in no_translate_set or gt_lang == 'en':
            translated = en_value
        else:
            print(f"  Translating '{key}': {en_value[:40]}...")
            translated = translate_text(en_value, gt_lang)

        escaped = escape_ts(translated)
        new_lines.append(f"\n    {key}: '{escaped}',")

    if new_lines:
        updated_body = section_body + ''.join(new_lines)
        content = content[:match.start()] + section_open + updated_body + section_close + content[match.end():]

    return content

def process_locale(lang_code, gt_lang):
    path = f'{LOCALES_DIR}/{lang_code}.ts'
    print(f"\n{'='*50}")
    print(f"Processing {lang_code} ({gt_lang})...")

    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()

    # Add to sp section
    content = add_keys_to_section(content, 'sp', NEW_SP_KEYS, gt_lang, NO_TRANSLATE)
    # Add to wp section
    content = add_keys_to_section(content, 'wp', NEW_WP_KEYS, gt_lang, NO_TRANSLATE)

    with open(path, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f"  Done: {lang_code}")

if __name__ == '__main__':
    for lang_code, gt_lang in LANG_MAP.items():
        try:
            process_locale(lang_code, gt_lang)
        except Exception as e:
            print(f"ERROR processing {lang_code}: {e}")
            import traceback
            traceback.print_exc()

    print("\n\nAll locale files updated!")
