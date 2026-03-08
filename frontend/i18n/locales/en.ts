const en = {
  // ── Language Meta ────────────────────────────────────────────────────────────
  language: {
    label: 'Language',
    select: 'Select Language',
    languages: {
      en: 'English',
      hi: 'हिन्दी (Hindi)',
      zh: '普通话 (Mandarin)',
      es: 'Español (Spanish)',
      ar: 'العربية (Arabic)',
      fr: 'Français (French)',
      bn: 'বাংলা (Bengali)',
      pt: 'Português (Portuguese)',
      ru: 'Русский (Russian)',
      de: 'Deutsch (German)',
      ja: '日本語 (Japanese)',
      ko: '한국어 (Korean)',
      te: 'తెలుగు (Telugu)',
      ta: 'தமிழ் (Tamil)',
      mr: 'मराठी (Marathi)',
    },
  },

  // ── Legal Consent Gate ───────────────────────────────────────────────────────
  legal: {
    title: 'CRITICAL DISCLAIMER & TERMS OF USE',
    subtitle: 'Please read carefully before proceeding',
    scroll_hint: 'Scroll to bottom to enable acceptance',

    section1: {
      title: 'USE AT OWN RISK',
      text: 'This App is provided "AS IS." By using this App, you acknowledge that you do so at your own sole risk. The makers and service providers are NOT responsible for any consequences arising from the use or misuse of this tool.',
    },
    section2: {
      title: 'ASSISTIVE TOOL ONLY',
      text: 'This App is a mere assistive tool for personal organization and record-keeping. It is NOT a medical device, a professional health monitor, or a certified financial accounting tool.',
    },
    section3: {
      title: 'MEDICATION & HEALTH WARNING',
      text: 'If using "Gems" to track medication or health-critical tasks, you acknowledge that the App is NOT a substitute for professional medical advice or treatment. Never rely solely on App notifications for life-critical schedules.',
    },
    section4: {
      title: 'LIMITATION OF LIABILITY',
      text: 'Under no circumstances shall the makers or service providers be liable for any direct, indirect, incidental, or consequential loss, damage, or injury—including but not limited to health complications, financial loss, or data corruption—regardless of the cause.',
    },
    section5: {
      title: 'NO DEPENDENCY',
      text: 'The user acknowledges that the App serves as a mere assistive tool. The user shall neither depend on the accuracy of the data nor the functionality of the App (including but not limited to alarms, notifications, and data storage). Users are responsible for maintaining independent backups of all critical data.',
    },

    consent_checkbox: 'I have read the disclaimer and I agree to use this app at my own risk, acknowledging its assistive nature and my lack of dependency on its functionality.',
    continue_btn: 'Continue to Dashboard',
    continue_btn_disabled_hint: 'Read all sections & check the box to continue',
  },

  // ── About This App ───────────────────────────────────────────────────────────
  about: {
    page_title: 'About This App',

    philosophy: {
      header: 'The GemsLogVault Philosophy',
      text: 'GemsLogVault is not just a logger; it is a secure, local-first space for your life\'s data. Designed for those who demand absolute control over their records, the app transforms mundane tasks into "Life Gems"—valuable data assets stored in your personal device.',
    },
    scheduler: {
      header: 'Powerful & Cyclic Scheduling',
      text: 'At the core of the app is a sophisticated scheduling engine designed for the complexity of real life. Whether it is a daily task Gem, a monthly recurring expenditure, or a cyclic habit tracker, the engine manages repetitive tasks with precision. From simple reminders to complex financial audits, the scheduler adapts to your unique rhythm.',
    },
    use_cases: {
      header: 'Diverse Use Cases',
      text: 'The flexibility of the Gem architecture allows for broad use case applications. Use it to track health and personal schedules, monitor house-hold budgets, log fitness milestones, or audit business transactions. If it can be measured and timed, it can be a Gem.',
    },
    privacy: {
      header: 'Absolute Privacy & Sovereignty',
      text: 'Your data is yours alone. Unlike cloud-based tools, GemsLogVault operates on a Zero-Cloud, Local-First principle. Only the user has control and visibility over their logs and task gems. We do not track, sell, or upload your data to external servers. Your data stays on your device unless you choose to share it.',
    },

    version: 'v1.0.0',
    made_for: 'Made for the User',
  },

  // ── Settings ─────────────────────────────────────────────────────────────────
  settings: {
    about_app: 'About the App',
    language: 'App Language',
    re_read_disclaimer: 'Re-read Disclaimer',
  },

  nav: {
    houses: 'Houses',
    wallet: 'Wallet',
    settings: 'Settings',
  },

  // ── Settings Page ─────────────────────────────────────────────────────────
  sp: {
    title: 'Settings',
    eagles_view: "Eagle's View",
    total_overdue: 'Total Overdue Actions',
    overdue_desc: 'Active gems that have missed their scheduled logging cycle across all houses.',
    alarms: 'Scheduled Alarms',
    alarms_refresh: 'Refresh',
    alarms_web: 'Alarm scheduling is active on mobile devices. Open GemsLogVault on your phone to view scheduled gem notifications.',
    alarms_empty: 'No alarms scheduled. Enable alarms on your gems to receive notifications.',
    alarms_cancel: 'Cancel Alarm',
    backup: 'Local Backup',
    backup_desc: 'Your data is encrypted with your device fingerprint (AES-256). Backups are tied to this device only. The 72-hour freshness rule ensures only recent backups can be restored.',
    export_btn: 'Export .glv Backup',
    export_sub: 'Save encrypted backup to your device',
    import_btn: 'Import .glv Backup',
    import_sub: 'Restore from a backup file (≤ 72h old)',
    security: 'Security & Privacy',
    about_section: 'About',
    houses_limit: 'Up to 15',
    gems_limit: 'Up to 50',
    lang_region: 'Language & Region',
    lang_desc: 'Select your preferred language. Arabic (العربية) uses right-to-left layout.',
    lang_label: 'App Language',
    about_app_section: 'About the App',
    about_app_btn: 'About This App',
    about_app_sub: 'Philosophy, features & privacy',
    disclaimer_btn: 'Re-read Disclaimer',
    disclaimer_sub: 'View legal terms of use again',
    community: 'Community',
    rate_btn: 'Rate / Give Feedback in Store',
    rate_sub: 'Opens App Store or Google Play directly',
    share_btn: 'Share App',
    share_sub: 'Invite friends to try GemsLogVault',
  },

  // ── Wallet Page ───────────────────────────────────────────────────────────
  wp: {
    title: 'Bar Wallet',
    subtitle: 'Your local economy for Gem operations',
    available: 'Available Bars',
    reserved: 'bars reserved for active drafts',
    economy: 'Bar Economy',
    gem_create: 'Gem Create',
    edit_gem: 'Edit Gem',
    max_cap: 'Max Capacity',
    bar_cost: '1 Bar Consumed',
    add_bars: 'Add More Bars',
    exceed: 'Would exceed 300 limit',
    notice: 'This is a local wallet. Bars are stored on-device only and never synced to the cloud.',
    disclaimer: 'Note: All Bar purchases are final and non-refundable due to the local-only nature of the vault storage.',
  },

  // ── Dashboard ─────────────────────────────────────────────────────────────
  dp: {
    loading: 'Opening Vault...',
    search: 'Search gems...',
    vault_empty: 'Your vault is empty',
    vault_hint: 'Secure your first House to begin logging.',
    create_house: 'Create House',
    add_gem: '+ Gem',
    sort: 'Sort Gems',
    report: 'Report',
    edit: 'Edit',
    done: 'Done',
    delete: 'Delete',
    cancel: 'Cancel',
    save: 'Save',
    no_gems: 'No Gems in this House yet.',
    new_house: 'New House',
    house_name_ph: 'House Name',
    desc_ph: 'Description (optional)',
    choose_theme: 'Choose Theme',
    create: 'Create',
    house_info: 'House Info',
    edit_house: 'Edit House',
    name: 'Name',
    desc: 'Description',
    theme: 'Theme',
    master_report: 'Master Report',
    log_entry: 'Log Entry',
    status: 'Status',
    clear: 'Clear',
    missed: 'Missed',
    amount: 'Amount',
    quantity: 'Quantity',
    penalty_amt: 'Penalty Amount (negative cost)',
    penalty_qty: 'Penalty Quantity',
    adjustment: 'Adjustment (±)',
    notes: 'Notes (optional)',
    hold_to_log: 'Hold to Log',
    one_time: 'One Time',
    no_desc: 'No description provided.',
    delete_house: 'Delete House',
    delete_house_msg: 'This house must be empty. Continue?',
  },
};

export default en;
