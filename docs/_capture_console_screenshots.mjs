#!/usr/bin/env node
/**
 * Capture Lobster Console Config Dashboard screenshots for documentation.
 * Requires: Vite on :5173 and stub/backend on :3000 with /api/auth/status { required: false }.
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const OUT = process.env.SHOT_DIR || '/opt/cursor/artifacts/docs-screenshots';
const BASE = process.env.CONSOLE_URL || 'http://127.0.0.1:5173/';
fs.mkdirSync(OUT, { recursive: true });

async function shot(page, name, fullPage = true) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage });
  console.log('saved', file);
  return file;
}

async function clickTab(page, label) {
  // Tab buttons show label text
  const tab = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
  await tab.click({ timeout: 15000 });
  await page.waitForTimeout(800);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);

  // Setup wizard if present
  const phone = page.locator('input[type="tel"], input[placeholder*="phone" i], input[name*="phone" i]').first();
  if (await phone.count() && await phone.isVisible().catch(() => false)) {
    await phone.fill('+15551234567');
    const name = page.locator('input[placeholder*="name" i], input[name*="name" i]').first();
    if (await name.count()) await name.fill('Demo User');
    const next = page.getByRole('button', { name: /continue|next|start|save|finish|done/i }).first();
    if (await next.count()) await next.click();
    await page.waitForTimeout(1000);
  }

  // Unlock gate if somehow still shown — try empty skip
  const unlock = page.getByRole('button', { name: /unlock|continue/i }).first();
  if (await unlock.count() && await unlock.isVisible().catch(() => false)) {
    console.warn('Access gate still visible — auth stub may not be working');
  }

  await shot(page, '00-console-landing.png', true);

  const tabs = [
    ['General', '01-general.png'],
    ['Chief of Staff', '02-chief-of-staff.png'],
    ['Chanakya', '03-chanakya.png'],
    ['Henry', '04-henry.png'],
    ['Beer Mule', '05-beer-mule.png'],
    ['StarkNavigator', '06-stark-navigator.png'],
    ['Kandidly', '07-kandidly.png'],
  ];

  for (const [label, file] of tabs) {
    try {
      await clickTab(page, label);
      await shot(page, file, true);
    } catch (e) {
      console.error('tab failed', label, e.message);
    }
  }

  // Chanakya deep sections
  try {
    await clickTab(page, 'Chanakya');
    const prep = page.getByText(/Meeting prep/i).first();
    if (await prep.count()) {
      await prep.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await shot(page, '03b-chanakya-meeting-prep.png', false);
    }
    const minutes = page.getByText(/Meeting minutes/i).first();
    if (await minutes.count()) {
      await minutes.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await shot(page, '03c-chanakya-meeting-minutes.png', false);
    }
  } catch (e) {
    console.error('chanakya deep shots failed', e.message);
  }

  await browser.close();
  console.log('done', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
