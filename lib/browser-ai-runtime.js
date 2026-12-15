const fs = require('fs');
const path = require('path');

const CHROME_CANDIDATES = [
  process.env.AW_CHROME_PATH,
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);

const CHROMIUM_RELEASE = 'v158.0.1';
const CHROMIUM_PACK_FILENAME = `chromium-${CHROMIUM_RELEASE}-pack.x64.tar`;

function browserExecutable() {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate));
}

function isServerlessRuntime(env = process.env) {
  return Boolean(env.AWS_LAMBDA_FUNCTION_NAME) ||
    /^AWS_Lambda_nodejs/.test(env.AWS_EXECUTION_ENV || '');
}

async function launchBrowser(chromiumPackUrl) {
  const { chromium } = await import('playwright-core');
  if (!isServerlessRuntime()) {
    const executablePath = browserExecutable();
    if (!executablePath) {
      throw new Error('Não encontrei o Chrome ou Edge. Define AW_CHROME_PATH com o caminho do browser.');
    }
    return chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
  }

  const serverlessChromium = (await import('@sparticuz/chromium-min')).default;
  if (!chromiumPackUrl) {
    throw new Error('Não foi configurado o endereço do pacote Chromium para a Function.');
  }
  const executablePath = await serverlessChromium.executablePath(chromiumPackUrl);
  return chromium.launch({
    args: serverlessChromium.args,
    executablePath,
    headless: true,
  });
}

async function launchAnonymousBrowserContext(provider, { chromiumPackUrl } = {}) {
  if (!['google', 'gemini', 'chatgpt'].includes(provider)) {
    throw new Error('Fornecedor de IA não suportado.');
  }
  const browser = await launchBrowser(chromiumPackUrl);
  try {
    return await browser.newContext({
      viewport: { width: 1365, height: 900 },
      locale: 'pt-PT',
    });
  } catch (error) {
    await browser.close();
    throw error;
  }
}

module.exports = {
  launchAnonymousBrowserContext,
  isServerlessRuntime,
  CHROMIUM_RELEASE,
  CHROMIUM_PACK_FILENAME,
};
