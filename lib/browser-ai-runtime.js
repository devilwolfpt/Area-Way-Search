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

function browserExecutable() {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate));
}

function isServerlessRuntime(env = process.env) {
  return Boolean(env.AWS_LAMBDA_FUNCTION_NAME) ||
    /^AWS_Lambda_nodejs/.test(env.AWS_EXECUTION_ENV || '');
}

async function launchBrowser() {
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
  const architecture = process.arch === 'arm64' ? 'arm64' : 'x64';
  const packUrl = `https://github.com/Sparticuz/chromium/releases/download/${CHROMIUM_RELEASE}/chromium-${CHROMIUM_RELEASE}-pack.${architecture}.tar`;
  const executablePath = await serverlessChromium.executablePath(packUrl);
  return chromium.launch({
    args: serverlessChromium.args,
    executablePath,
    headless: true,
  });
}

async function launchAnonymousBrowserContext(provider) {
  if (!['google', 'gemini', 'chatgpt'].includes(provider)) {
    throw new Error('Fornecedor de IA não suportado.');
  }
  const browser = await launchBrowser();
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

module.exports = { launchAnonymousBrowserContext, isServerlessRuntime };
