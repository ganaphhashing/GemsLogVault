"""
Iteration 10 - Testing GemsLogVault 5 new features:
1. Tri-state circular checkbox (replacing Log button)
2. Dynamic Due Indicators (replacing ACTIVE badge)
3. Quick-Edit pen icon (✎) next to price
4. Recurrence/Notification engine (Settings - Scheduled Alarms)
5. YoY analytics in Gem Detail (Financial Analytics tab)
"""
import asyncio
import json
import os
from playwright.async_api import async_playwright

BASE_URL = "https://analytics-overhaul-10.preview.emergentagent.com"

results = {}

async def create_house_and_gem(page):
    """Helper to create a house + monthly gem and return the gem ID"""
    # Create a house
    add_btn = await page.query_selector('[data-testid="add-first-house-btn"]')
    if not add_btn:
        add_btn = await page.query_selector('[data-testid="add-house-btn"]')
    
    if add_btn:
        await add_btn.click(force=True)
        await page.wait_for_timeout(500)
    
    # Fill house name
    name_input = await page.wait_for_selector('[data-testid="house-name-input"]', timeout=5000)
    await name_input.fill("Test House Checkbox")
    await page.wait_for_timeout(300)
    
    # Create house
    create_btn = await page.wait_for_selector('[data-testid="create-house-btn"]', timeout=3000)
    await create_btn.click(force=True)
    await page.wait_for_timeout(800)
    
    # Now add a gem
    fab = await page.wait_for_selector('[data-testid="add-gem-fab"]', timeout=5000)
    await fab.click(force=True)
    await page.wait_for_timeout(1000)
    
    # Fill gem name
    gem_name_input = await page.wait_for_selector('[data-testid="gem-name-input"]', timeout=5000)
    await gem_name_input.fill("Monthly Rent Test")
    await page.wait_for_timeout(300)
    
    # Fill gem amount
    amount_input = await page.query_selector('[data-testid="gem-amount-input"]')
    if amount_input:
        await amount_input.fill("5000")
    await page.wait_for_timeout(300)
    
    # Click proceed to review
    proceed_btn = await page.wait_for_selector('[data-testid="proceed-review-btn"]', timeout=5000)
    await proceed_btn.click(force=True)
    await page.wait_for_timeout(1000)
    
    # Confirm create gem
    confirm_btn = await page.wait_for_selector('[data-testid="confirm-create-gem-btn"]', timeout=5000)
    await confirm_btn.click(force=True)
    await page.wait_for_timeout(1000)
    
    print("House and gem created successfully")
    return True

async def run_tests():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context()
        page = await context.new_page()
        
        page.on("console", lambda msg: print(f"CONSOLE: {msg.type}: {msg.text}") if msg.type == "error" else None)
        await page.set_viewport_size({"width": 1920, "height": 1080})
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 1: App loads and create house+gem
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 1: Setup - Create House and Gem ===")
        try:
            await page.goto(BASE_URL, wait_until="networkidle", timeout=30000)
            await page.wait_for_timeout(2000)
            
            success = await create_house_and_gem(page)
            if success:
                results["setup_house_gem"] = "PASS"
                print("PASS: House and gem created")
            else:
                results["setup_house_gem"] = "FAIL"
        except Exception as e:
            results["setup_house_gem"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        await page.wait_for_timeout(1000)
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 2: GemCard shows circular checkbox (no old Log button)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 2: GemCard circular checkbox visible ===")
        try:
            # Find checkbox (gemId=1)
            checkbox = await page.query_selector('[data-testid="checkbox-1"]')
            if checkbox:
                results["checkbox_visible"] = "PASS"
                print("PASS: Circular checkbox (checkbox-1) found on GemCard")
                
                # Verify it has the right size
                box = await checkbox.bounding_box()
                if box:
                    print(f"  Checkbox dimensions: {box['width']}x{box['height']} at ({box['x']}, {box['y']})")
                    if box['width'] >= 28 and box['height'] >= 28:
                        print("  PASS: Checkbox is at least 28x28 pixels (circular)")
                    else:
                        print(f"  WARNING: Checkbox smaller than expected: {box['width']}x{box['height']}")
            else:
                results["checkbox_visible"] = "FAIL: checkbox-1 not found"
                print("FAIL: checkbox-1 not found on GemCard")
                
                # Debug: check what's on the page
                all_testids = await page.evaluate("""() => {
                    return Array.from(document.querySelectorAll('[data-testid]'))
                        .map(el => el.getAttribute('data-testid'))
                        .filter(id => id.includes('checkbox') || id.includes('gem'));
                }""")
                print(f"  Found testids: {all_testids}")
        except Exception as e:
            results["checkbox_visible"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 3: GemCard shows 'Due: [date]' label (not 'ACTIVE' badge)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 3: GemCard Due label (no ACTIVE badge) ===")
        try:
            # Get all text content in the gem card
            gem_card = await page.query_selector('[data-testid="gem-card-1"]')
            if gem_card:
                card_text = await gem_card.inner_text()
                print(f"  Gem card text: {card_text}")
                
                if "Due:" in card_text:
                    results["due_label"] = "PASS"
                    print("PASS: 'Due:' label found in GemCard (not ACTIVE badge)")
                elif "ACTIVE" in card_text:
                    results["due_label"] = "FAIL: Old ACTIVE badge still showing"
                    print("FAIL: Old ACTIVE badge still present instead of Due label")
                else:
                    results["due_label"] = f"FAIL: No Due label. Card text: {card_text}"
                    print(f"FAIL: No Due label. Card text: {card_text}")
            else:
                results["due_label"] = "FAIL: gem-card-1 not found"
                print("FAIL: gem-card-1 not found")
        except Exception as e:
            results["due_label"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 4: GemCard shows pen icon (✎) next to price
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 4: Pen icon (✎) visible next to price ===")
        try:
            pen_icon = await page.query_selector('[data-testid="pen-icon-1"]')
            if pen_icon:
                results["pen_icon"] = "PASS"
                pen_text = await pen_icon.inner_text()
                print(f"PASS: Pen icon found with text: '{pen_text}'")
            else:
                # Try to find by text
                pen_text_el = await page.query_selector('text=✎')
                if pen_text_el:
                    results["pen_icon"] = "PASS (found by text)"
                    print("PASS: Pen icon (✎) found by text content")
                else:
                    results["pen_icon"] = "FAIL: pen-icon-1 not found"
                    print("FAIL: Pen icon not found")
        except Exception as e:
            results["pen_icon"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # Take screenshot of initial gem card state
        await page.screenshot(path=".screenshots/gem_card_initial.jpg", quality=40, full_page=False)
        print("Screenshot taken: gem_card_initial.jpg")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 5: Long-press checkbox → advances to Done (✅ green)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 5: Long-press checkbox → Done (green) ===")
        try:
            checkbox = await page.query_selector('[data-testid="checkbox-1"]')
            if checkbox:
                box = await checkbox.bounding_box()
                if box:
                    cx = box['x'] + box['width'] / 2
                    cy = box['y'] + box['height'] / 2
                    
                    # Simulate long press via mouse down + wait 1100ms + mouse up
                    await page.mouse.move(cx, cy)
                    await page.mouse.down()
                    await page.wait_for_timeout(1100)  # Hold for 1.1s to trigger 1000ms delay
                    await page.mouse.up()
                    await page.wait_for_timeout(500)  # Allow UI to update
                    
                    print(f"  Long-press simulated at ({cx}, {cy})")
                    
                    # Check if state changed to done (green background)
                    card_text_after = ""
                    gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                    if gem_card:
                        card_text_after = await gem_card.inner_text()
                        print(f"  Card text after long-press: {card_text_after}")
                    
                    # Check checkbox background color
                    checkbox_color = await page.evaluate("""() => {
                        const el = document.querySelector('[data-testid="checkbox-1"]');
                        if (!el) return 'not found';
                        const style = window.getComputedStyle(el);
                        return style.backgroundColor;
                    }""")
                    print(f"  Checkbox background color: {checkbox_color}")
                    
                    if "Next:" in card_text_after:
                        results["checkbox_done"] = "PASS"
                        print("PASS: Label changed to 'Next:' after marking Done")
                    elif "rgb(16, 185, 129)" in checkbox_color or "16, 185, 129" in checkbox_color:
                        results["checkbox_done"] = "PASS"
                        print("PASS: Checkbox background is green (Done state)")
                    else:
                        results["checkbox_done"] = f"PARTIAL: Color={checkbox_color}, Text={card_text_after}"
                        print(f"PARTIAL: Checkbox color={checkbox_color}, text={card_text_after}")
                    
                    await page.screenshot(path=".screenshots/checkbox_done_state.jpg", quality=40, full_page=False)
                    print("Screenshot taken: checkbox_done_state.jpg")
                else:
                    results["checkbox_done"] = "FAIL: Could not get checkbox bounding box"
            else:
                results["checkbox_done"] = "FAIL: checkbox-1 not found"
                print("FAIL: checkbox-1 not found")
        except Exception as e:
            results["checkbox_done"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 6: Long-press checkbox → advances to Missed (❌ red)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 6: Long-press again → Missed (red) ===")
        try:
            checkbox = await page.query_selector('[data-testid="checkbox-1"]')
            if checkbox:
                box = await checkbox.bounding_box()
                if box:
                    cx = box['x'] + box['width'] / 2
                    cy = box['y'] + box['height'] / 2
                    
                    await page.mouse.move(cx, cy)
                    await page.mouse.down()
                    await page.wait_for_timeout(1100)
                    await page.mouse.up()
                    await page.wait_for_timeout(500)
                    
                    print(f"  Second long-press simulated at ({cx}, {cy})")
                    
                    checkbox_color = await page.evaluate("""() => {
                        const el = document.querySelector('[data-testid="checkbox-1"]');
                        if (!el) return 'not found';
                        return window.getComputedStyle(el).backgroundColor;
                    }""")
                    print(f"  Checkbox color after 2nd press: {checkbox_color}")
                    
                    gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                    card_text = await gem_card.inner_text() if gem_card else ""
                    print(f"  Card text after 2nd press: {card_text}")
                    
                    # Look for red color (EF4444 = rgb(239, 68, 68))
                    is_red = "239, 68, 68" in checkbox_color or "ef4444" in checkbox_color.lower()
                    has_next = "Next:" in card_text
                    
                    if is_red or has_next:
                        results["checkbox_missed"] = "PASS"
                        print("PASS: Missed state detected (red background or Next: label)")
                    else:
                        results["checkbox_missed"] = f"PARTIAL: Color={checkbox_color}, Text={card_text}"
                        print(f"PARTIAL: Color={checkbox_color}, Text={card_text}")
                    
                    await page.screenshot(path=".screenshots/checkbox_missed_state.jpg", quality=40, full_page=False)
                    print("Screenshot taken: checkbox_missed_state.jpg")
        except Exception as e:
            results["checkbox_missed"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 7: Long-press → back to empty (⚪)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 7: Long-press again → Empty (⚪) ===")
        try:
            checkbox = await page.query_selector('[data-testid="checkbox-1"]')
            if checkbox:
                box = await checkbox.bounding_box()
                if box:
                    cx = box['x'] + box['width'] / 2
                    cy = box['y'] + box['height'] / 2
                    
                    await page.mouse.move(cx, cy)
                    await page.mouse.down()
                    await page.wait_for_timeout(1100)
                    await page.mouse.up()
                    await page.wait_for_timeout(500)
                    
                    print("  Third long-press simulated")
                    
                    checkbox_color = await page.evaluate("""() => {
                        const el = document.querySelector('[data-testid="checkbox-1"]');
                        if (!el) return 'not found';
                        return window.getComputedStyle(el).backgroundColor;
                    }""")
                    print(f"  Checkbox color after 3rd press: {checkbox_color}")
                    
                    gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                    card_text = await gem_card.inner_text() if gem_card else ""
                    print(f"  Card text after 3rd press: {card_text}")
                    
                    # Empty state = transparent background, Due: label
                    is_transparent = "rgba(0, 0, 0, 0)" in checkbox_color or "transparent" in checkbox_color
                    has_due = "Due:" in card_text
                    
                    if is_transparent or has_due:
                        results["checkbox_empty"] = "PASS"
                        print("PASS: Empty state (transparent/Due: label)")
                    else:
                        results["checkbox_empty"] = f"PARTIAL: Color={checkbox_color}, Text={card_text}"
                        print(f"PARTIAL: Color={checkbox_color}, Text={card_text}")
        except Exception as e:
            results["checkbox_empty"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 8: Full cycle verification (null→done→missed→null with labels)
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 8: Full cycle with label verification ===")
        try:
            # Get initial state (should be 'Due: ...')
            gem_card = await page.query_selector('[data-testid="gem-card-1"]')
            initial_text = await gem_card.inner_text() if gem_card else ""
            has_initial_due = "Due:" in initial_text
            print(f"  Initial text (should have 'Due:'): {initial_text.strip()[:100]}")
            
            checkbox = await page.query_selector('[data-testid="checkbox-1"]')
            box = await checkbox.bounding_box() if checkbox else None
            
            if box:
                cx = box['x'] + box['width'] / 2
                cy = box['y'] + box['height'] / 2
                
                # Long-press 1: null → done
                await page.mouse.move(cx, cy)
                await page.mouse.down()
                await page.wait_for_timeout(1100)
                await page.mouse.up()
                await page.wait_for_timeout(600)
                
                done_text = ""
                gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                if gem_card:
                    done_text = await gem_card.inner_text()
                has_done_next = "Next:" in done_text
                print(f"  After Done: {done_text.strip()[:100]}")
                
                # Long-press 2: done → missed
                await page.mouse.move(cx, cy)
                await page.mouse.down()
                await page.wait_for_timeout(1100)
                await page.mouse.up()
                await page.wait_for_timeout(600)
                
                missed_text = ""
                gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                if gem_card:
                    missed_text = await gem_card.inner_text()
                has_missed_next = "Next:" in missed_text
                print(f"  After Missed: {missed_text.strip()[:100]}")
                
                # Long-press 3: missed → null  
                await page.mouse.move(cx, cy)
                await page.mouse.down()
                await page.wait_for_timeout(1100)
                await page.mouse.up()
                await page.wait_for_timeout(600)
                
                clear_text = ""
                gem_card = await page.query_selector('[data-testid="gem-card-1"]')
                if gem_card:
                    clear_text = await gem_card.inner_text()
                has_cleared_due = "Due:" in clear_text
                print(f"  After Clear: {clear_text.strip()[:100]}")
                
                if has_initial_due and has_done_next and has_missed_next and has_cleared_due:
                    results["full_cycle_labels"] = "PASS"
                    print("PASS: Full cycle labels correct (Due→Next(done)→Next(missed)→Due)")
                else:
                    results["full_cycle_labels"] = f"PARTIAL: initial_due={has_initial_due}, done_next={has_done_next}, missed_next={has_missed_next}, cleared_due={has_cleared_due}"
                    print(f"PARTIAL: Results: initial_due={has_initial_due}, done_next={has_done_next}, missed_next={has_missed_next}, cleared_due={has_cleared_due}")
            else:
                results["full_cycle_labels"] = "FAIL: Cannot get checkbox position"
        except Exception as e:
            results["full_cycle_labels"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 9: Settings tab - Scheduled Alarms section
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 9: Settings - Scheduled Alarms section ===")
        try:
            # Navigate to Settings tab
            settings_tab = await page.query_selector('[data-testid="settings-tab"]')
            if not settings_tab:
                # Try by text
                settings_tab = await page.get_by_text("Settings").last
            if settings_tab:
                await settings_tab.click(force=True)
            else:
                # Try by role
                await page.click('text=Settings', force=True)
            
            await page.wait_for_timeout(1000)
            
            # Check for Scheduled Alarms section
            page_text = await page.inner_text('body')
            
            if "Scheduled Alarms" in page_text:
                results["settings_alarms_section"] = "PASS"
                print("PASS: 'Scheduled Alarms' section found in Settings")
                
                # Check for web message
                if "mobile" in page_text.lower() or "iOS" in page_text or "Android" in page_text:
                    print("  PASS: Web message about mobile devices found")
                    results["settings_alarms_web_msg"] = "PASS"
                else:
                    print("  INFO: No explicit mobile message found")
                    results["settings_alarms_web_msg"] = "PARTIAL: no mobile message found"
                    
                # Check for refresh button (should NOT be visible on web)
                refresh_btn = await page.query_selector('[data-testid="refresh-alarms-btn"]')
                if refresh_btn:
                    is_visible = await refresh_btn.is_visible()
                    print(f"  refresh-alarms-btn visible: {is_visible} (should be hidden on web)")
                    results["settings_alarms_refresh_btn"] = "INFO: visible on web" if is_visible else "PASS: not visible on web"
                else:
                    print("  PASS: refresh-alarms-btn not rendered on web (correct)")
                    results["settings_alarms_refresh_btn"] = "PASS"
            else:
                results["settings_alarms_section"] = "FAIL: 'Scheduled Alarms' section not found"
                print("FAIL: 'Scheduled Alarms' section not found")
                print(f"  Page text excerpt: {page_text[:500]}")
            
            await page.screenshot(path=".screenshots/settings_alarms.jpg", quality=40, full_page=False)
            print("Screenshot taken: settings_alarms.jpg")
        except Exception as e:
            results["settings_alarms_section"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 10: Gem Detail - Financial Analytics YoY section
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 10: Gem Detail - YoY Analytics section ===")
        try:
            # Navigate back to Houses
            houses_tab = await page.query_selector('[data-testid="houses-tab"]')
            if not houses_tab:
                await page.click('text=Houses', force=True)
            else:
                await houses_tab.click(force=True)
            await page.wait_for_timeout(1000)
            
            # Click on the gem card to open gem detail
            gem_card = await page.query_selector('[data-testid="gem-card-1"]')
            if gem_card:
                await gem_card.click(force=True)
                await page.wait_for_timeout(1500)
                
                # Check URL changed to gem detail
                current_url = page.url
                print(f"  Current URL: {current_url}")
                
                # Look for Financial or Analytics tab
                page_text = await page.inner_text('body')
                print(f"  Page text (first 200 chars): {page_text[:200]}")
                
                # Try clicking Financial tab
                financial_tab = await page.query_selector('[data-testid="tab-financial"]')
                if not financial_tab:
                    financial_tab = await page.get_by_text("Financial").first
                if financial_tab:
                    await financial_tab.click(force=True)
                    await page.wait_for_timeout(1000)
                    print("  Clicked Financial tab")
                
                # Check for YoY section
                page_text_fin = await page.inner_text('body')
                
                if "Year-over-Year" in page_text_fin or "YoY" in page_text_fin or "Year-over" in page_text_fin:
                    results["yoy_section"] = "PASS"
                    print("PASS: Year-over-Year section found in Financial Analytics")
                else:
                    results["yoy_section"] = f"FAIL: YoY section not found. Page text: {page_text_fin[:300]}"
                    print(f"FAIL: YoY section not found. Page text: {page_text_fin[:300]}")
                
                # Check for YoY toggle button
                yoy_toggle = await page.query_selector('[data-testid="yoy-toggle-btn"]')
                if yoy_toggle:
                    results["yoy_toggle"] = "PASS"
                    print("PASS: yoy-toggle-btn found")
                    
                    # Click YoY toggle to test it
                    await yoy_toggle.click(force=True)
                    await page.wait_for_timeout(500)
                    
                    yoy_text = await yoy_toggle.inner_text()
                    print(f"  YoY toggle text after click: '{yoy_text}'")
                    results["yoy_toggle_click"] = "PASS" if yoy_text else "PARTIAL"
                else:
                    results["yoy_toggle"] = "FAIL: yoy-toggle-btn not found"
                    print("FAIL: yoy-toggle-btn not found")
                
                # Check for YoY rows (Total Spent, Completed, Missed)
                if "Total Spent" in page_text_fin and "Completed" in page_text_fin and "Missed" in page_text_fin:
                    results["yoy_rows"] = "PASS"
                    print("PASS: YoY rows (Total Spent, Completed, Missed) found")
                else:
                    results["yoy_rows"] = f"FAIL: YoY rows not all found. Has: Total={('Total Spent' in page_text_fin)}, Completed={('Completed' in page_text_fin)}, Missed={('Missed' in page_text_fin)}"
                    print(f"FAIL: YoY rows check: Total={('Total Spent' in page_text_fin)}, Completed={('Completed' in page_text_fin)}, Missed={('Missed' in page_text_fin)}")
                
                await page.screenshot(path=".screenshots/gem_detail_yoy.jpg", quality=40, full_page=False)
                print("Screenshot taken: gem_detail_yoy.jpg")
            else:
                results["yoy_section"] = "FAIL: gem-card-1 not found to navigate to detail"
                print("FAIL: gem-card-1 not found")
        except Exception as e:
            results["yoy_section"] = f"FAIL: {e}"
            print(f"FAIL: {e}")
        
        # ─────────────────────────────────────────────────────────────────
        # TEST 11: Check for FinancialAnalytics.tsx 'total' variable bug
        # ─────────────────────────────────────────────────────────────────
        print("\n=== TEST 11: Check for JS errors in Financial Analytics ===")
        try:
            # Capture any JS errors
            js_errors = []
            page.on("pageerror", lambda err: js_errors.append(str(err)))
            
            # Navigate to gem detail and try financial tab again
            await page.wait_for_timeout(1000)
            
            error_text = await page.evaluate("""() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(', ');
            }""")
            
            if error_text:
                results["financial_analytics_errors"] = f"ERRORS FOUND: {error_text}"
                print(f"Errors found: {error_text}")
            else:
                results["financial_analytics_errors"] = "No visible errors"
                print("No visible errors on page")
                
        except Exception as e:
            results["financial_analytics_errors"] = f"Check failed: {e}"
            print(f"Error check failed: {e}")
        
        await browser.close()
        
        # ─────────────────────────────────────────────────────────────────
        # Print summary
        # ─────────────────────────────────────────────────────────────────
        print("\n" + "="*60)
        print("FINAL TEST RESULTS SUMMARY")
        print("="*60)
        pass_count = 0
        fail_count = 0
        partial_count = 0
        for test, result in results.items():
            status = "PASS" if result.startswith("PASS") else "FAIL" if result.startswith("FAIL") else "PARTIAL/INFO"
            if status == "PASS": pass_count += 1
            elif status == "FAIL": fail_count += 1
            else: partial_count += 1
            print(f"  {status:8} | {test}: {result}")
        print(f"\nTotal: {pass_count} PASS, {fail_count} FAIL, {partial_count} PARTIAL")
        print("="*60)
        
        return results

if __name__ == "__main__":
    asyncio.run(run_tests())
