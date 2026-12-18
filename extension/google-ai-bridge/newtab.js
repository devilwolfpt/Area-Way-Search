'use strict';

const DEFAULT_URL = 'https://area-way-search.netlify.app/';
const STORAGE_KEY = 'aw-new-tab-url';

chrome.storage.sync.get(STORAGE_KEY).then((values) => {
  const configured = typeof values[STORAGE_KEY] === 'string'
    ? values[STORAGE_KEY].trim()
    : '';
  let target = DEFAULT_URL;
  try {
    const url = new URL(configured || DEFAULT_URL);
    if (url.protocol === 'https:' || url.protocol === 'http:') target = url.href;
  } catch (error) {}
  location.replace(target);
}).catch(() => {
  location.replace(DEFAULT_URL);
});
