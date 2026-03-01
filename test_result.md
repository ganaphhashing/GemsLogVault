#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

user_problem_statement: |
  Build a high-end, local-first domestic ledger app called GemsLogVault.
  Advanced features Phase 3 implementation:
  - Priority Zero: Fix crash (blank screen with loading circle) in Gem creation/detail screens
  - Task 1: Frequency-Aware Overdue Badge ('!' badge on Gem Cards)
  - Task 2: Monthly Comparison Widget in Financial Analytics
  - Task 3: Bulk Date Log Entry (Bulk Fill button in Calendar view)
  - Task 4: Multi-House PDF Batch Export (Export All button on dashboard)
  - Task 5: Eagle's View Settings Update (Total Overdue Actions counter in Settings)

backend:
  - task: "No backend (local-first app)"
    implemented: true
    working: "NA"
    file: "backend/server.py"
    stuck_count: 0
    priority: "low"
    needs_retesting: false

frontend:
  - task: "Fix Gem Detail screen crash (blank loading circle)"
    implemented: true
    working: true
    file: "frontend/app/gem/[gemId].tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: false
        agent: "main"
        comment: "loadGem callback returned early without setLoading(false) when gemId was undefined. Fixed with try/finally pattern."
      - working: true
        agent: "main"
        comment: "Added try/finally to ensure setLoading(false) is always called regardless of early return or errors."

  - task: "Frequency-Aware Overdue Badge on Gem Cards"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/index.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added red '!' badge on gem cards. Created overdueUtils.ts with isGemOverdue logic. Added getLastLogDates() to all 3 DB files. Badge clears on quick-log."

  - task: "Monthly Comparison Widget in Financial Analytics"
    implemented: true
    working: true
    file: "frontend/components/gem/FinancialAnalytics.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added 'This Month vs Last Month' widget with color-coded arrows (green=less, red=more) and % change."

  - task: "Bulk Date Log Entry in Calendar view"
    implemented: true
    working: true
    file: "frontend/components/gem/CalendarAudit.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added 'Bulk' button in calendar header. Opens modal with start/end date and amount. Fills all unlogged days in range."

  - task: "Multi-House PDF Batch Export (Export All)"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/index.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added 📤 Export All button in dashboard header. Uses existing exportAllHousesPDF() from pdfExport.ts."

  - task: "Eagle's View - Total Overdue Actions in Settings"
    implemented: true
    working: true
    file: "frontend/app/(tabs)/settings.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added Eagle's View section in Settings showing total overdue gem count across all houses. Red color when >0."

  - task: "getLastLogDates DB function (all 3 DB files)"
    implemented: true
    working: true
    file: "frontend/services/database.native.ts"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
      - working: true
        agent: "main"
        comment: "Added getLastLogDates(gem_ids) to database.native.ts, database.web.ts, and database.ts. Returns map of gem_id -> last log date."

metadata:
  created_by: "main_agent"
  version: "1.0"
  test_sequence: 1
  run_ui: true

test_plan:
  current_focus:
    - "Fix Gem Detail screen crash"
    - "Frequency-Aware Overdue Badge on Gem Cards"
    - "Monthly Comparison Widget in Financial Analytics"
    - "Bulk Date Log Entry in Calendar view"
    - "Multi-House PDF Batch Export"
    - "Eagle's View - Total Overdue Actions in Settings"
  stuck_tasks: []
  test_all: true
  test_priority: "high_first"

agent_communication:
  - agent: "main"
    message: |
      Implemented all Select Days frequency + Final Integrity & Feature Sync.
      
      NEW in this session:
      1. SELECT DAYS frequency added to all 3 DB files (native/web/ts)
      2. Schema migration in database.native.ts (ALTER TABLE, safe try/catch)
      3. overdueUtils.ts: select_days overdue case (look back 14 days for last scheduled weekday)
      4. new.tsx: "Select Days" wide button + 7-day picker (Sun-Sat toggles) + selectedDays state + toggleDay
      5. [gemId].tsx: shows comma-separated day names (e.g., Mon, Wed, Fri) in gem hero
      6. CalendarAudit.tsx: Props updated, Bulk Fill pre-fills defaultAmount, smart filter for select_days
      7. pdfExport.ts: formatGemFreq helper, shows day names in PDF instead of 'select_days'
      8. house/[houseId]/report.tsx: shows day names in Intent table
      
      VERIFY:
      - Create a gem with "Select Days" frequency → day picker (Sun Mon Tue Wed Thu Fri Sat) appears
      - Select Mon, Wed, Fri → gem shows "/Mon, Wed, Fri" in detail screen hero
      - Select Days overdue badge triggers if Mon/Wed/Fri hasn't been logged this week
      - Bulk Fill in Calendar auto-filters to only Mon/Wed/Fri
      - PDF report shows "Mon, Wed, Fri" not "select_days"
      - Foundation checks still passing (SQLite, smallest index, HMAC)

      
      Changes made:
      1. CRASH FIX: gem/[gemId].tsx - Added try/finally to loadGem callback. Previously returned early without setLoading(false).
      2. DB: Added getLastLogDates(gem_ids) to all 3 DB files (native, web, ts).
      3. NEW FILE: frontend/utils/overdueUtils.ts - isGemOverdue() utility function.
      4. Overdue Badge: index.tsx - Red '!' badge on active gem cards that are overdue.
      5. Export All: index.tsx - 📤 button in header exports all houses as single PDF.
      6. Monthly Comparison: FinancialAnalytics.tsx - New widget below 30-day trend.
      7. Bulk Fill: CalendarAudit.tsx - 'Bulk' button in calendar header with range picker modal.
      8. Eagle's View: settings.tsx - Shows total overdue actions count in red when >0.
      
      Test flow:
      - Create a house, create a gem (verify no crash)
      - Check overdue badge appears on old active gems
      - Check Analytics tab shows Monthly Comparison widget
      - Check Calendar tab shows Bulk Fill button, fill a range
      - Check Settings > Eagle's View shows overdue count
      - Use 📤 button on dashboard to export all PDF
