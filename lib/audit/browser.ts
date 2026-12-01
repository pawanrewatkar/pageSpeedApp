import 'server-only';
import fs from 'node:fs';
import { chromium, type Browser } from 'playwright-core';

/** Vercel/AWS: serverless Chromium. Locally: CHROME_PATH or an installed Chrome/Edge. */
export async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const sparticuz = (await import('@sparticuz/chromium')).default;
    return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args, headless: true });
  }
  const path = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((p) => p && fs.existsSync(p));
  if (!path) throw new Error('No Chrome or Edge browser found on this computer. Set CHROME_PATH in .env.local.');
  return chromium.launch({ executablePath: path, headless: true });
}
