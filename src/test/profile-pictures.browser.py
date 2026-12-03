import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=90000)
async def loaded_avatar(page):
 await expect(page.locator('main img').first).to_be_visible()
 await page.wait_for_function("()=>{const e=document.querySelector('main img'); return e && e.complete && e.naturalWidth>0}")
 return await page.locator('main img').first.evaluate('(e)=>new URL(e.src).pathname')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True); c=await signed_in_context(b); page=await c.new_page()
  await page.goto('http://localhost:8080/settings'); await expect(page.get_by_role('button',name='SAVE PROFILE')).to_be_visible()
  Path('/tmp/browser/profile').mkdir(parents=True, exist_ok=True)
  await page.locator('input[type=file]').nth(0).set_input_files(str(Path(__file__).resolve().parents[2] / 'public' / 'icon-512.png'))
  await page.locator('input[type=file]').nth(2).set_input_files(str(Path(__file__).resolve().parents[2] / 'public' / 'icon-192.png'))
  await page.get_by_role('button',name='SAVE PROFILE').click()
  await expect(page.get_by_role('button',name='SAVE PROFILE')).to_be_enabled()
  await expect(page.get_by_text('BACKGROUND READY',exact=True)).not_to_be_visible()
  await expect(page.get_by_label('Preview')).to_have_attribute('style',__import__('re').compile('url\\('))
  first=await loaded_avatar(page)
  # Re-select and save the same image twice: each selection must produce a new upload.
  for _ in range(2):
   await page.locator('input[type=file]').nth(0).set_input_files(str(Path(__file__).resolve().parents[2] / 'public' / 'icon-512.png'))
   await expect(page.get_by_text('PICTURE READY',exact=True)).to_be_visible()
   await page.get_by_role('button',name='SAVE PROFILE').click()
   await expect(page.get_by_role('button',name='SAVE PROFILE')).to_be_enabled()
   await expect(page.get_by_text('CHANGE PICTURE',exact=True)).to_be_visible()
   current=await loaded_avatar(page); assert current!=first,'Avatar did not change'; first=current
   await expect(page.get_by_label('Preview')).to_have_attribute('style',__import__('re').compile('url\\('))
  await page.reload(); await expect(page.get_by_role('button',name='SAVE PROFILE')).to_be_visible()
  assert await loaded_avatar(page)==first
  await expect(page.get_by_label('Preview')).to_have_attribute('style',__import__('re').compile('url\\('))
  await page.screenshot(path='/tmp/browser/profile/verified-settings.png')
  await page.get_by_role('link',name='VIEW PUBLIC PROFILE').click(); await expect(page.locator('main h1')).to_be_visible()
  await loaded_avatar(page)
  await expect(page.locator('div.bg-fixed')).to_have_attribute('style',__import__('re').compile('url\\('))
  for width,height in [(1280,1800),(390,620)]:
   await page.set_viewport_size({'width':width,'height':height})
   assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'Horizontal overflow'
   await page.screenshot(path=f'/tmp/browser/profile/verified-profile-{width}.png')
  print('PASS: same picture reselected twice, distinct uploads, saved background preserved after edits and refresh, public profile pictures loaded at desktop and mobile sizes.')
  await b.close()
asyncio.run(main())
