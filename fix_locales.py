#!/usr/bin/env python3
"""Fix missing translations in all 14 non-English locale files."""
import re

LOCALES_DIR = '/app/frontend/i18n/locales'

# Wallet button translations per language
WALLET_FIXES = {
    'bn': {
        'max_bars': '300 বার',
        'add_100': '+ 100 বার',
        'add_200': '+ 200 বার',
        'after_total': 'পরে: {{n}}/300',
    },
    'de': {
        'max_bars': '300 Balken',
        'add_100': '+ 100 Balken',
        'add_200': '+ 200 Balken',
        # after_total already ok
    },
    'es': {
        'max_bars': '300 Barras',
        'add_100': '+ 100 Barras',
        'add_200': '+ 200 Barras',
        'after_total': 'Después: {{n}}/300',
    },
    'fr': {
        'max_bars': '300 Barres',
        'add_100': '+ 100 Barres',
        'add_200': '+ 200 Barres',
        'after_total': 'Après: {{n}}/300',
    },
    'ja': {
        'max_bars': '300 バー',
        'add_100': '+ 100 バー',
        'add_200': '+ 200 バー',
        'after_total': '後: {{n}}/300',
    },
    'ko': {
        'max_bars': '300 바',
        'add_100': '+ 100 바',
        'add_200': '+ 200 바',
        'after_total': '이후: {{n}}/300',
    },
    'mr': {
        'max_bars': '300 बार',
        'add_100': '+ 100 बार',
        'add_200': '+ 200 बार',
        'after_total': 'नंतर: {{n}}/300',
    },
    'pt': {
        'max_bars': '300 Barras',
        'add_100': '+ 100 Barras',
        'add_200': '+ 200 Barras',
        'after_total': 'Depois: {{n}}/300',
    },
    'ru': {
        'max_bars': '300 баров',
        'add_100': '+ 100 баров',
        'add_200': '+ 200 баров',
        'after_total': 'После: {{n}}/300',
    },
    'te': {
        'max_bars': '300 బార్‌లు',
        'add_100': '+ 100 బార్‌లు',
        'add_200': '+ 200 బార్‌లు',
        'after_total': 'తర్వాత: {{n}}/300',
    },
    'zh': {
        'max_bars': '300 积分',
        'add_100': '+ 100 积分',
        'add_200': '+ 200 积分',
        'after_total': '之后: {{n}}/300',
    },
}

# Day and month key sets per language
CALENDAR_FIXES = {
    'bn': {
        'days': ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'],
        'months': ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
        'months_short': ['জান', 'ফেব', 'মার', 'এপ্র', 'মে', 'জুন', 'জুল', 'আগ', 'সেপ', 'অক্ট', 'নভ', 'ডিস'],
    },
    'de': {
        'days': ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
        'months': ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
        'months_short': ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'],
    },
    'es': {
        'days': ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
        'months': ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
        'months_short': ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
    },
    'fr': {
        'days': ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
        'months': ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
        'months_short': ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'],
    },
    'ja': {
        'days': ['日', '月', '火', '水', '木', '金', '土'],
        'months': ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
        'months_short': ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
    },
    'ko': {
        'days': ['일', '월', '화', '수', '목', '금', '토'],
        'months': ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
        'months_short': ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
    },
    'mr': {
        'days': ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरू', 'शुक्र', 'शनि'],
        'months': ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'],
        'months_short': ['जाने', 'फेब्रु', 'मार्च', 'एप्रि', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'],
    },
    'pt': {
        'days': ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
        'months': ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
        'months_short': ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
    },
    'ru': {
        'days': ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
        'months': ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
        'months_short': ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'],
    },
    'te': {
        'days': ['ఆది', 'సోమ', 'మంగళ', 'బుధ', 'గురు', 'శుక్ర', 'శని'],
        'months': ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
        'months_short': ['జన', 'ఫిబ్ర', 'మార్చ', 'ఏప్రి', 'మే', 'జూన్', 'జూలై', 'ఆగ', 'సెప్', 'అక్టో', 'నవ', 'డిసె'],
    },
    'zh': {
        'days': ['日', '一', '二', '三', '四', '五', '六'],
        'months': ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'],
        'months_short': ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'],
    },
}


def fix_wallet_keys(content, lang):
    fixes = WALLET_FIXES.get(lang, {})
    for key, value in fixes.items():
        # Match the key with current English value and replace
        pattern = rf"(    {key}: ')((?:After:|Danach:|\+ 100|\+ 200|300)[^']*)',"
        replacement = rf"\g<1>{value}',"
        new_content = re.sub(pattern, replacement, content)
        if new_content == content:
            # Try broader pattern
            pattern2 = rf"(    {key}: ')[^']*',"
            replacement2 = rf"\g<1>{value}',"
            new_content = re.sub(pattern2, replacement2, content)
        content = new_content
    return content


def build_calendar_block(lang):
    cal = CALENDAR_FIXES[lang]
    lines = []
    for i, d in enumerate(cal['days']):
        lines.append(f"    day_{i}: '{d}',")
    for i, m in enumerate(cal['months']):
        lines.append(f"    month_{i}: '{m}',")
    for i, m in enumerate(cal['months_short']):
        lines.append(f"    month_short_{i}: '{m}',")
    return '\n'.join(lines)


def insert_calendar_keys(content, lang):
    """Insert calendar keys before gem_badge/master_report/export_complete closing gn section."""
    if lang not in CALENDAR_FIXES:
        return content
    # Check if keys already exist
    if 'day_0:' in content:
        print(f"  {lang}: calendar keys already present, skipping")
        return content
    cal_block = build_calendar_block(lang)
    # Insert before '    gem_badge:' line inside gn section
    # Find the gem_badge line
    marker = '    gem_badge:'
    if marker in content:
        content = content.replace(marker, cal_block + '\n' + marker, 1)
        return content
    # Fallback: insert before '    master_report:' 
    marker2 = '    master_report:'
    if marker2 in content:
        content = content.replace(marker2, cal_block + '\n' + marker2, 1)
        return content
    print(f"  WARNING: could not find insertion point for calendar keys in {lang}")
    return content


def process_locale(lang):
    filepath = f'{LOCALES_DIR}/{lang}.ts'
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()
    except FileNotFoundError:
        print(f"  SKIP: {filepath} not found")
        return

    original = content

    # Fix wallet keys
    if lang in WALLET_FIXES:
        content = fix_wallet_keys(content, lang)
        print(f"  {lang}: wallet keys patched")

    # Insert calendar keys if missing
    content = insert_calendar_keys(content, lang)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"  {lang}: SAVED ✓")
    else:
        print(f"  {lang}: no changes needed")


if __name__ == '__main__':
    langs = ['bn', 'de', 'es', 'fr', 'ja', 'ko', 'mr', 'pt', 'ru', 'te', 'zh']
    for lang in langs:
        print(f"Processing {lang}...")
        process_locale(lang)
    print("\nDone!")
