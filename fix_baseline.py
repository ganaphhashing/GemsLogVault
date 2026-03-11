#!/usr/bin/env python3
"""Add fa.baseline keys to all non-English locale files."""
import re

LOCALES_DIR = '/app/frontend/i18n/locales'

BASELINE_TRANSLATIONS = {
    'ar': {'baseline': 'خط الأساس', 'baseline_hint': 'يعرض المبلغ المخطط كمرجع على مخطط 30 يومًا'},
    'bn': {'baseline': 'বেসলাইন', 'baseline_hint': '৩০ দিনের চার্টে পরিকল্পিত পরিমাণ রেফারেন্স হিসাবে দেখায়'},
    'de': {'baseline': 'Basislinie', 'baseline_hint': 'Zeigt geplanten Betrag als Referenz im 30-Tage-Diagramm'},
    'es': {'baseline': 'Línea Base', 'baseline_hint': 'Muestra el monto planificado como referencia en la gráfica de 30 días'},
    'fr': {'baseline': 'Référence', 'baseline_hint': 'Affiche le montant planifié comme référence sur le graphique de 30 jours'},
    'hi': {'baseline': 'आधार रेखा', 'baseline_hint': '30-दिन चार्ट पर नियोजित राशि को संदर्भ के रूप में दिखाता है'},
    'ja': {'baseline': '基準線', 'baseline_hint': '30日間チャートに計画金額を参照として表示'},
    'ko': {'baseline': '기준선', 'baseline_hint': '30일 차트에 계획된 금액을 기준으로 표시'},
    'mr': {'baseline': 'आधाररेषा', 'baseline_hint': '30-दिवस चार्टवर नियोजित रक्कम संदर्भ म्हणून दाखवते'},
    'pt': {'baseline': 'Linha Base', 'baseline_hint': 'Mostra o valor planejado como referência no gráfico de 30 dias'},
    'ru': {'baseline': 'Базовая линия', 'baseline_hint': 'Показывает плановую сумму как ориентир на 30-дневном графике'},
    'ta': {'baseline': 'அடிப்படை கோடு', 'baseline_hint': '30 நாள் விளக்கப்படத்தில் திட்டமிட்ட தொகையை குறிப்பாக காட்டுகிறது'},
    'te': {'baseline': 'మూల రేఖ', 'baseline_hint': '30-రోజుల చార్ట్‌లో ప్రణాళికా మొత్తాన్ని సూచనగా చూపిస్తుంది'},
    'zh': {'baseline': '基准线', 'baseline_hint': '在30天图表上显示计划金额作为参考'},
}

for lang, vals in BASELINE_TRANSLATIONS.items():
    filepath = f'{LOCALES_DIR}/{lang}.ts'
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    if 'baseline:' in content:
        print(f'{lang}: already has baseline, skipping')
        continue
    # Insert before yoy_view line in fa section
    old = "    yoy_view:"
    new = f"    baseline: '{vals['baseline']}',\n    baseline_hint: '{vals['baseline_hint']}',\n    yoy_view:"
    if old in content:
        content = content.replace(old, new, 1)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f'{lang}: baseline added ✓')
    else:
        print(f'{lang}: WARNING - could not find yoy_view')

print("Done!")
