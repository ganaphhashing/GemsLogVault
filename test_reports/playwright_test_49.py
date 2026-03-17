"""
Playwright test for iteration 49: Credit System & Strict Input Validation
Tests:
T1: App loads without crashes
T2: Quick-log modal shows blue credit field (financial: 'Credit Amount', measurement: 'Credits')
T3: Amount/quantity inputs use decimal-pad keyboard
T4: Calendar modal shows blue credit field for completed entries
T5: Calendar day cell shows blue dot when credit_amount > 0
T6: Bulk Entry button is GONE from CalendarAudit screen
T7: Analytics shows Credit Ledger Summary section with 5 rows
T8: Custom date picker prefills with today's date when first opened
"""
import asyncio
import sys

async def run_tests(page):
    await page.set_viewport_size({"width": 1920, "height": 1080})
    
    results = {}
    
    # Wait for app load
    await page.wait_for_timeout(5000)
    
    # T1: App loads without crash
    try:
        body_text = await page.text_content("body")
        if body_text and len(body_text) > 0:
            print("T1: PASS - App loaded, body has content")
            results["T1"] = "PASS"
        else:
            print("T1: FAIL - Empty body")
            results["T1"] = "FAIL"
    except Exception as e:
        print(f"T1: FAIL - {e}")
        results["T1"] = "FAIL"
    
    # Create House
    try:
        create_btn = await page.query_selector('text="Create House"')
        if create_btn:
            await create_btn.click()
            await page.wait_for_timeout(1000)
        
        name_input = await page.query_selector('input[placeholder="House Name"]')
        if name_input:
            await name_input.fill("Test House")
            await page.wait_for_timeout(300)
            create = await page.query_selector('text="Create"')
            if create:
                await create.click()
                await page.wait_for_timeout(1500)
                print("Setup: House created successfully")
        else:
            print("Setup: House Name input not found - house may already exist")
    except Exception as e:
        print(f"Setup: House creation exception: {e}")
    
    # Create a Financial Gem
    try:
        fab = await page.query_selector('[testid="add-gem-fab"]')
        if not fab:
            fab = await page.query_selector('text="+ Gem"')
        if fab:
            await fab.click()
            await page.wait_for_timeout(2000)
            print("Setup: Clicked + Gem FAB, navigating to gem creation")
        else:
            print("Setup: + Gem FAB not found")
    except Exception as e:
        print(f"Setup: FAB exception: {e}")
    
    await page.screenshot(path=".screenshots/gem_create_page.png", quality=40, full_page=False)
    
    # Fill gem creation form
    try:
        # Fill gem name
        gem_name_input = await page.query_selector('input[placeholder*="Gem Name"]')
        if not gem_name_input:
            gem_name_input = await page.query_selector('input[placeholder*="name"], input[placeholder*="Name"]')
        if gem_name_input:
            await gem_name_input.fill("Financial Test Gem")
            await page.wait_for_timeout(300)
            print("Setup: Filled gem name")
        else:
            print("Setup: Gem name input not found")
        
        # Check page content to understand the form
        current_url = page.url
        print(f"Setup: Current URL: {current_url}")
        
    except Exception as e:
        print(f"Setup: Gem form exception: {e}")
    
    await page.screenshot(path=".screenshots/gem_form.png", quality=40, full_page=False)
    
    # Check if we can find Activate/Create button  
    try:
        page_text = await page.text_content("body")
        # Look for important form elements
        has_financial = "Financial" in (page_text or "")
        has_measurement = "Measurement" in (page_text or "")
        print(f"Setup: Page has 'Financial': {has_financial}, 'Measurement': {has_measurement}")
        
        # Find save/activate button
        activate_btn = await page.query_selector('text="Activate"')
        if not activate_btn:
            activate_btn = await page.query_selector('text="Create Gem"')
        if not activate_btn:
            activate_btn = await page.query_selector('text="Save"')
        if activate_btn:
            await activate_btn.click()
            await page.wait_for_timeout(2000)
            print("Setup: Gem activation attempted")
        else:
            print("Setup: No activation button found yet")
    except Exception as e:
        print(f"Setup: Activation exception: {e}")

# Run the tests
asyncio.run(run_tests(page))
